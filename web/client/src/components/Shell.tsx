import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight, BarChart3, BookOpen, Bot, CalendarDays, Check, ChevronsLeft, ChevronsRight, ChevronsUpDown, ClipboardCheck, Clock, FileText, Globe, Home,
  Images, Inbox, Languages, LogOut, Megaphone, Menu, Moon, PenLine, Plug, Search, Settings, Shield, Sparkles, SquarePen, Sun, Telescope, Users, X, Zap,
} from "lucide-react";
import { useJobs } from "../context/JobsContext.tsx";
import { cx } from "../lib/cx.ts";
import { CONTENT_TOOLS, goalOf } from "../lib/constants.js";
import { getLang, setLang } from "../lib/i18n.js";
import { APP_URLS, CONTENT } from "../lib/routes.js";
import { logout, useAuth } from "./AuthGate.tsx";
import CommandPalette from "./CommandPalette.tsx";
import ConfirmDialog from "./ConfirmDialog.tsx";
import { useTheme } from "./NavExtras.tsx";
import { Logo } from "../virral/shared/Logo.tsx";
import { VIRRAL_APPS } from "../virral/shared/module.ts";
const ChatWidget = lazy(() => import("./ChatWidget.tsx"));
// Skipli Social's sidebar counts and notifications bell (lazy: Social's data layer stays out of the first download).
const SocialSideExtras = lazy(() => import("../social/app/SocialChrome.tsx"));
const AppBell = lazy(() => import("../social/app/SocialChrome.tsx").then((m) => ({ default: m.AppBell })));
type SocialCounts = Record<string, number>;

/** Skipli Social's pages (src/social) inside this app: they bring their own AI chat, so Content's is hidden there. */
const SOCIAL_PAGE = /^\/aisocialmedia\/(agent|calendar|posts|approvals|inbox|campaigns|media|insights|channels)(\/|$)/;
export const isSocialPage = (path: string) =>
  path === CONTENT || path === `${CONTENT}/` || SOCIAL_PAGE.test(path) || (/^\/aisocialmedia\/settings\/[^/]/.test(path) && !/^\/aisocialmedia\/settings\/(usage|billing|account)$/.test(path));

const COLLAPSE_KEY = "virral:sidebar";
const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable);

// Shared class lists. Buttons name font-sans because there is no preflight, so form controls don't inherit the font.
/** Sidebar words in the UI language, worded like the pages they open (the page translator would pick generic ones). */
const tr = (vi: string, en: string) => (getLang() === "en" ? en : vi);
const ICON_BTN = "grid shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-subtle hover:bg-sunken hover:text-ink"; // + a size
const LOGO = "size-7 rounded-lg object-cover";
const POP = "absolute rounded-xl border border-line bg-surface";
const ROW = "relative flex h-9 cursor-pointer items-center gap-2.5 rounded-lg border-0 py-0 text-left font-sans text-[14px] leading-[normal] font-medium no-underline";
const MENU_ROW = "flex cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left font-sans text-[14px] leading-[normal] font-medium text-ink no-underline hover:bg-sunken [&>svg]:text-ink-subtle";

/** Close a popover on an outside click or Escape. */
function useDismiss(open: boolean, setOpen: (open: boolean) => void, box: RefObject<HTMLElement | null>) {
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname, setOpen]);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [open, setOpen, box]);
}

/** Sidebar text: gone on the collapsed rail, cut off with an ellipsis when too long. */
function Label({ collapsed, className, children }: { collapsed?: boolean; className?: string; children: ReactNode }) {
  return collapsed ? null : <span className={cx("truncate", className)}>{children}</span>;
}

interface NavItem {
  to: string;
  icon: LucideIcon;
  label: string;
  active?: boolean;
  badge?: number;
}

/** One sidebar row (36px, 18px icon; active = brand-50 background, brand-700 text). */
function Item({ to, icon: Icon, label, active, badge = 0, collapsed }: NavItem & { collapsed?: boolean }) {
  return (
    <NavLink
      to={to}
      end
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cx(
          ROW,
          collapsed ? "w-10 justify-center p-0" : "w-full px-2.5",
          (active ?? isActive) ? "bg-brand-50 text-brand-700 [&>svg]:text-brand-600" : "bg-transparent text-ink-muted hover:bg-sunken hover:text-ink [&>svg]:text-ink-subtle",
        )
      }
    >
      <Icon size={18} aria-hidden="true" />
      <Label collapsed={collapsed} className="min-w-0 flex-1">{label}</Label>
      {badge > 0 && (
        <i className={cx("h-[18px] min-w-[18px] rounded-full bg-brand-600 px-[5px] text-center text-[11px] leading-[18px] font-semibold text-white not-italic", collapsed && "absolute top-0.5 right-0")} aria-label={`${badge} mới`}>
          {badge > 9 ? "9+" : badge}
        </i>
      )}
    </NavLink>
  );
}

/** The Virral apps, in the shared order, without the old Skipli Social app. An app links out only when its address is set (VITE_WEBSITE_URL); otherwise "Sắp có". */
const APP_ICONS: Record<string, typeof Globe> = { content: PenLine, website: Globe };
const APPS = VIRRAL_APPS.filter((a) => a.id !== "social").map((a) => ({
  name: a.id === "content" ? "Skipli Social Media" : a.name, // Content's full name only shows in the popover
  icon: APP_ICONS[a.id] ?? Globe,
  current: a.id === "content",
  href: a.id === "content" ? null : (APP_URLS as Record<string, string | null>)[a.id] ?? null,
}));

/**
 * App switcher (§2), as in Skipli Social: one trigger (logo, short name "Skipli Content", ⇅) and a 240px
 * popover with one line per app. Escape and outside click close it; Escape puts focus back on the trigger.
 */
function AppSwitcher({ collapsed }: { collapsed?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation(); // Escape closes this popover only, not the phone menu around it
      setOpen(false);
      trigger.current?.focus();
    };
    const onDown = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", onKey, true); // capture: runs before the shell's own Escape handler
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  return (
    <div className="relative min-w-0" ref={box}>
      <button
        ref={trigger}
        type="button"
        className={cx("flex cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent [font:inherit] whitespace-nowrap text-ink hover:bg-sunken", collapsed ? "p-1" : "-ml-1 py-1 pr-2 pl-1")}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={tr("Đổi ứng dụng", "Switch app")}
        onClick={() => setOpen((v) => !v)}
        title={collapsed ? "Skipli Social Media" : undefined}
      >
        <Logo className={LOGO} size={28} />
        {!collapsed && (
          <>
            <span className="text-[15px] leading-[1.25] font-semibold tracking-[-.015em] whitespace-nowrap" translate="no">Skipli Social Media</span>
            <ChevronsUpDown size={16} className="shrink-0 text-ink-subtle" aria-hidden="true" />
          </>
        )}
      </button>
      {open && (
        <div className={cx(POP, "top-[calc(100%+6px)] left-0 z-40 w-60 p-1 shadow-[0_8px_24px_rgb(28_25_23/.12)]")} role="menu">
          <div className="px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-[.06em] text-ink-subtle uppercase">Ứng dụng Skipli</div>
          {APPS.map(({ name, icon: Icon, current, href }) =>
            href ? (
              <a key={name} href={href} role="menuitem" className={cx(MENU_ROW, "text-ink-muted hover:text-ink")}>
                <Icon size={16} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate" translate="no">{name}</span>
                <ArrowUpRight size={14} className="shrink-0" aria-hidden="true" />
              </a>
            ) : (
              <div
                key={name}
                className={cx("flex cursor-default items-center gap-2.5 rounded-lg px-2.5 py-2 text-[14px]", current ? "bg-sunken font-medium text-ink" : "text-ink-subtle")}
                role="menuitem"
                aria-disabled={!current}
                aria-current={current || undefined}
              >
                <Icon size={16} className="shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate" translate="no">{name}</span>
                {current ? <Check size={16} className="shrink-0 text-brand-600" aria-label="Đang dùng" /> : <small className="shrink-0 text-[11px] text-ink-subtle">Sắp có</small>}
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** Footer: avatar, name and restaurant; opens the account menu (language, theme, credits, sign out). */
function AccountMenu({ collapsed }: { collapsed?: boolean }) {
  const { user } = useAuth();
  const { credits } = useJobs();
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useDismiss(open, setOpen, box);
  if (!user) return null;
  const label = user.name || user.contact;
  const initials = label.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const lang = getLang();
  return (
    <div className="relative min-w-0 flex-1" ref={box}>
      <button
        type="button"
        className={cx("flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent text-left [font:inherit] text-ink hover:bg-sunken", collapsed ? "p-1" : "px-2 py-1.5")}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        title={collapsed ? label : undefined}
      >
        <span className="grid size-7 shrink-0 place-items-center rounded-full border border-line bg-sunken text-[11.5px] font-semibold text-ink-muted" aria-hidden="true">{initials}</span>
        <Label collapsed={collapsed} className="grid min-w-0 leading-[1.25]">
          <b className="truncate text-[13px] font-semibold">{label}</b>
          {user.restaurant && <small className="text-[12px] text-ink-subtle" translate="no">{user.restaurant}</small>}
        </Label>
      </button>
      {open && (
        <div className={cx(POP, "bottom-[calc(100%+8px)] left-0 z-30 grid w-62 gap-0.5 p-1.5 shadow-[0_12px_32px_-12px_rgb(28_25_23/.25)]")} role="menu">
          <div className="mb-1 grid border-b border-line px-2.5 pt-2 pb-2.5">
            <b className="text-[14px] font-semibold">{label}</b>
            <small className="text-[12px] font-normal text-ink-subtle">{user.contact}{user.role === "admin" ? " · Quản trị" : ""}</small>
          </div>
          <button type="button" role="menuitem" className={MENU_ROW} onClick={() => setLang(lang === "en" ? "vi" : "en")}>
            <Languages size={16} />
            <span className="grid leading-[1.3]" translate="no">{lang === "en" ? "Tiếng Việt" : "English"}</span>
          </button>
          <button type="button" role="menuitem" className={MENU_ROW} onClick={toggle}>{dark ? <Sun size={16} /> : <Moon size={16} />}{dark ? "Giao diện sáng" : "Giao diện tối"}</button>
          {typeof credits === "number" && (
            <Link role="menuitem" className={MENU_ROW} to={`${CONTENT}/settings/billing`}><Zap size={16} />{credits} credit · Nạp thêm</Link>
          )}
          {user.role === "admin" && <Link role="menuitem" className={MENU_ROW} to={`${CONTENT}/admin`}><Shield size={16} />Quản lý tài khoản</Link>}
          <button type="button" role="menuitem" className={MENU_ROW} onClick={logout}><LogOut size={16} />Đăng xuất</button>
        </div>
      )}
    </div>
  );
}

/** The sidebar column, as a sticky rail on wide screens or inside the phone drawer. `vx-side` stays as a hook for the bell's CSS. */
const SIDE = "vx-side flex flex-col gap-1.5 *:shrink-0 border-r border-line bg-surface pt-3.5 pb-3";
const SCROLL = "overflow-x-hidden overflow-y-auto";

function Sidebar({ collapsed = false, inDrawer = false, onCollapse, onSearch }: { collapsed?: boolean; inDrawer?: boolean; onCollapse: () => void; onSearch: () => void }) {
  const { pathname, search } = useLocation();
  const { notices } = useJobs();
  const [counts, setCounts] = useState<SocialCounts>({});
  // On a tool page the sidebar follows the tool's goal: research and review tools light "Nghiên cứu"
  // (competitor research, §2.1), writing and video tools "Tạo nội dung".
  const tool = CONTENT_TOOLS.find((s) => s.path === pathname);
  const raw = tool ? goalOf(tool.id)?.id : new URLSearchParams(search).get("goal");
  const goal = raw === "reviews" ? "research" : raw;
  const onTools = pathname.startsWith(`${CONTENT}/tools`);
  const under = (p: string) => pathname === `${CONTENT}/${p}` || pathname.startsWith(`${CONTENT}/${p}/`);
  const unread = notices.filter((n) => !n.read).length; // runs that finished and are not opened yet
  // Skipli Social Media: Content's tools and Skipli Social's pages, one sidebar (as in the Figma design).
  const groups: { label?: string; items: NavItem[] }[] = [
    {
      items: [
        { to: CONTENT, icon: Home, label: tr("Trang chủ", "Home") },
        { to: `${CONTENT}/agent`, icon: Bot, label: "AI Agent" },
      ],
    },
    {
      label: tr("Đăng bài", "Publishing"),
      items: [
        { to: `${CONTENT}/posts`, icon: FileText, label: tr("Bài đăng", "Posts"), active: under("posts") },
        { to: `${CONTENT}/calendar`, icon: CalendarDays, label: tr("Lịch đăng", "Calendar"), active: under("calendar") },
        { to: `${CONTENT}/approvals`, icon: ClipboardCheck, label: tr("Duyệt bài", "Approvals"), badge: counts[`${CONTENT}/approvals`] },
        { to: `${CONTENT}/inbox`, icon: Inbox, label: tr("Hộp thư", "Inbox"), badge: counts[`${CONTENT}/inbox`] },
        { to: `${CONTENT}/campaigns`, icon: Megaphone, label: tr("Chiến dịch", "Campaigns"), active: under("campaigns") },
      ],
    },
    {
      label: tr("Nghiên cứu", "Research"),
      items: [
        { to: `${CONTENT}/tools?goal=research`, icon: Telescope, label: tr("Nghiên cứu", "Research"), active: onTools && goal === "research" },
        { to: `${CONTENT}/tools?goal=create`, icon: Sparkles, label: tr("Tạo nội dung", "Create"), active: onTools && goal !== "research" },
        { to: `${CONTENT}/competitors`, icon: Users, label: tr("Đối thủ", "Competitors"), active: under("competitors") },
        { to: `${CONTENT}/insights`, icon: BarChart3, label: tr("Thống kê", "Insights"), active: under("insights") },
      ],
    },
    {
      label: tr("Thư viện", "Library"),
      items: [
        { to: `${CONTENT}/library`, icon: BookOpen, label: tr("Thư viện", "Library") },
        { to: `${CONTENT}/media`, icon: Images, label: tr("Ảnh & video", "Media") },
        { to: `${CONTENT}/history`, icon: Clock, label: tr("Lịch sử", "History"), badge: unread, active: under("history") || under("runs") },
      ],
    },
    {
      label: tr("Không gian làm việc", "Workspace"),
      items: [
        { to: `${CONTENT}/channels`, icon: Plug, label: tr("Kênh", "Channels"), badge: counts[`${CONTENT}/channels`], active: under("channels") },
        { to: `${CONTENT}/settings`, icon: Settings, label: tr("Cài đặt", "Settings"), active: under("settings") || under("admin") },
      ],
    },
  ];
  const collapseLabel = collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên";
  return (
    <>
      {/* top row: 64px tall, 16px from the left edge, 8px from the right (the sidebar pads 14px 12px) */}
      <div className={cx("flex items-center", collapsed ? "mb-2 flex-col justify-center gap-2" : "-mt-3.5 mr-[-4px] mb-0.5 ml-1 h-16 justify-between gap-1")}>
        <AppSwitcher collapsed={collapsed} />
        {!inDrawer && (
          <button type="button" className={cx(ICON_BTN, "size-9", !collapsed && "ml-auto")} onClick={onCollapse} aria-label={collapseLabel} title={collapseLabel}>
            {collapsed ? <ChevronsRight size={18} /> : <ChevronsLeft size={18} />}
          </button>
        )}
      </div>
      <Link
        className={cx(
          "mb-1 inline-flex h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border border-brand-600 bg-brand-600 font-sans text-[14px] leading-[normal] font-medium text-white no-underline hover:border-brand-700 hover:bg-brand-700",
          collapsed ? "w-10 p-0" : "w-full px-3.5",
        )}
        to={`${CONTENT}/posts/new`}
        title={collapsed ? tr("Bài đăng mới", "New post") : undefined}
      >
        <SquarePen size={16} aria-hidden="true" />
        <Label collapsed={collapsed}>{tr("Bài đăng mới", "New post")}</Label>
      </Link>
      <button
        type="button"
        className={cx(ROW, "bg-transparent text-ink-muted hover:bg-sunken hover:text-ink [&>svg]:text-ink-subtle", collapsed ? "w-10 justify-center p-0" : "w-full px-2.5")}
        onClick={onSearch}
        title={collapsed ? "Tìm nhanh" : undefined}
      >
        <Search size={18} aria-hidden="true" />
        <Label collapsed={collapsed} className="min-w-0 flex-1">Tìm nhanh</Label>
        {!collapsed && <kbd className="min-w-0 shrink-0 truncate rounded-[5px] border border-line px-[5px] py-px font-sans text-[11px] font-medium text-ink-subtle">⌘K</kbd>}
      </button>
      <nav className="mt-2 grid gap-3.5" aria-label="Điều hướng">
        {groups.map((g, i) => (
          <div key={i} className={cx("grid gap-0.5", collapsed && "justify-items-center", collapsed && i > 0 && "border-t border-line pt-3")}>
            {g.label && <Label collapsed={collapsed} className="px-2.5 pb-1 text-[11px] font-semibold tracking-[.06em] text-ink-subtle uppercase">{g.label}</Label>}
            {g.items.map((it) => <Item key={it.label} {...it} collapsed={collapsed} />)}
          </div>
        ))}
      </nav>
      {/* `vx-side-foot` stays as a hook for the bell's CSS */}
      <div className={cx("vx-side-foot mt-auto flex items-center gap-1.5 border-t border-line pt-2.5", collapsed && "flex-col")}>
        <AccountMenu collapsed={collapsed} />
        <Suspense fallback={null}><SocialSideExtras onCounts={setCounts} /><AppBell /></Suspense>
      </div>
    </>
  );
}

/**
 * Virral shell for Content (§2, §7): left sidebar (collapsible to an icon rail), a phone top bar with an
 * off-canvas menu, and the page area. No top bar, backdrop, footer or mascot inside the app.
 * `vx` on the root carries the page colours and font that the pages' own CSS still reads.
 */
export default function Shell() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const { toggle } = useTheme();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  const [needCredits, setNeedCredits] = useState<string | null>(null);
  const teamMember = !!useAuth().user?.team;
  const closePalette = useCallback(() => setPalette(false), []);

  useEffect(() => {
    setDrawer(false);
  }, [pathname, search]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    const ask = (e: Event) => setNeedCredits((e as CustomEvent).detail || "Bạn đã dùng hết credit.");
    window.addEventListener("need-credits", ask);
    return () => window.removeEventListener("need-credits", ask);
  }, []);
  // ⌘K / Ctrl+K: palette. "/": the tools list with its search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((v) => !v);
      } else if (e.key === "/" && !typing(e) && !palette) {
        e.preventDefault();
        navigate(`${CONTENT}/tools`);
      } else if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [palette, navigate]);

  function collapse() {
    setCollapsed((v) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1");
      } catch {
        /* storage blocked */
      }
      return !v;
    });
  }

  return (
    <div className={cx("vx grid min-h-dvh phone:grid-cols-[minmax(0,1fr)] phone:grid-rows-[auto_1fr]", collapsed ? "grid-cols-[64px_minmax(0,1fr)]" : "grid-cols-[256px_minmax(0,1fr)]")}>
      <header className="vx-topbar sticky top-0 z-20 hidden h-14 items-center justify-between gap-2 border-b border-line bg-surface px-2 phone:flex">
        <button type="button" className={cx(ICON_BTN, "size-8")} onClick={() => setDrawer(true)} aria-label="Mở menu" aria-expanded={drawer}>
          <Menu size={20} />
        </button>
        <Link className="inline-flex items-center gap-2.5 text-[15px] font-semibold tracking-[-.01em] text-ink no-underline" to={CONTENT}>
          <Logo className={LOGO} size={28} />
          <span translate="no">Skipli Social Media</span>
        </Link>
        <Suspense fallback={null}><AppBell side="bottom" /></Suspense>
      </header>
      {/* The collapsed rail doesn't scroll, so its menus can open over the page instead of being cut off at 64px. */}
      <aside className={cx(SIDE, "sticky top-0 h-dvh phone:hidden", collapsed ? "z-10 items-center overflow-visible px-2.5" : cx(SCROLL, "px-3"))} aria-label="Thanh bên">
        <Sidebar collapsed={collapsed} onCollapse={collapse} onSearch={() => setPalette(true)} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 bg-[rgb(28_25_23/.4)]" onClick={() => setDrawer(false)} />
          <aside className={cx(SIDE, SCROLL, "absolute inset-y-0 left-0 h-full w-[min(288px,86vw)] px-3 shadow-[8px_0_32px_-12px_rgb(28_25_23/.4)]")}>
            <button type="button" className={cx(ICON_BTN, "absolute top-3.5 right-2.5 z-1 size-8")} onClick={() => setDrawer(false)} aria-label="Đóng menu"><X size={18} /></button>
            <Sidebar inDrawer onCollapse={() => setDrawer(false)} onSearch={() => { setDrawer(false); setPalette(true); }} />
          </aside>
        </div>
      )}
      <main className="min-w-0">
        <div className="mx-auto max-w-[1240px] px-8 pt-8 pb-24 phone:px-4 phone:pt-5">
          <Suspense fallback={<div className="page-loading" aria-label="Đang tải" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      {!isSocialPage(pathname) && <Suspense fallback={null}><ChatWidget /></Suspense>}
      <CommandPalette open={palette} onClose={closePalette} onToggleTheme={toggle} />
      {needCredits && (
        // A team member spends the owner's credits and can't top up: just the message.
        <ConfirmDialog title="Hết credit" body={needCredits} okLabel={teamMember ? "Đã hiểu" : "Nạp credit"} cancelLabel={teamMember ? "Đóng" : "Để sau"} okClass="primary" onOk={() => (teamMember ? setNeedCredits(null) : navigate(`${CONTENT}/settings/billing`))} onClose={() => setNeedCredits(null)} />
      )}
    </div>
  );
}
