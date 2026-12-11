import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight, BookOpen, Check, ChevronsLeft, ChevronsRight, ChevronsUpDown, Clock, Globe, Home, Languages, LogOut, Menu, Moon,
  PenLine, Plus, Search, Settings, Shield, Sparkles, Sun, Telescope, Users, X, Zap,
} from "lucide-react";
import { useJobs } from "../context/JobsContext.tsx";
import { CONTENT_TOOLS, goalOf } from "../lib/constants.js";
import { getLang, setLang } from "../lib/i18n.js";
import { CONTENT } from "../lib/routes.js";
import { logout, useAuth } from "./AuthGate.tsx";
import CommandPalette from "./CommandPalette.tsx";
import ConfirmDialog from "./ConfirmDialog.tsx";
import { Bell, useTheme } from "./NavExtras.tsx";
import { Logo } from "../virral/shared/Logo.tsx";
import { VIRRAL_APPS } from "../virral/shared/module.ts";
const ChatWidget = lazy(() => import("./ChatWidget.tsx"));

const COLLAPSE_KEY = "virral:sidebar";
const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable);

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

/** One sidebar row (36px, 18px icon; active = brand-50 background, brand-700 text). */
function Item({ to, icon: Icon, label, active, badge, collapsed }: { to?: any; icon?: any; label?: any; active?: any; badge?: any; collapsed?: any; }) {
  return (
    <NavLink className={({ isActive }) => ((active ?? isActive) ? "vx-item active" : "vx-item")} to={to} end title={collapsed ? label : undefined}>
      <Icon size={18} aria-hidden="true" />
      <span className="vx-label">{label}</span>
      {badge > 0 && <i className="vx-badge" aria-label={`${badge} mới`}>{badge > 9 ? "9+" : badge}</i>}
    </NavLink>
  );
}

/** The Virral apps, in the shared order. Only Content is live here; the others stay "Sắp có" until the apps are joined. */
const APP_ICONS = { social: ArrowLeftRight, content: PenLine, website: Globe };
const APPS = VIRRAL_APPS.map((a) => ({
  name: a.id === "content" ? "Skipli Content Media" : `Skipli ${a.name}`, // the full name only shows in the popover
  icon: APP_ICONS[a.id],
  current: a.id === "content",
}));

/**
 * App switcher (§2), as in Skipli Social: one trigger (logo, short name "Skipli Content", ⇅) and a 240px
 * popover with one line per app. Escape and outside click close it; Escape puts focus back on the trigger.
 */
function AppSwitcher({ collapsed }: { collapsed?: any; }) {
  const [open, setOpen] = useState(false);
  const box = useRef<any>(null);
  const trigger = useRef<any>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    setOpen(false);
  }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: { key: string; stopImmediatePropagation: () => void; }) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation(); // Escape closes this popover only, not the phone menu around it
      setOpen(false);
      trigger.current?.focus();
    };
    const onDown = (e: { target: any; }) => !box.current?.contains(e.target) && setOpen(false);
    window.addEventListener("keydown", onKey, true); // capture: runs before the shell's own Escape handler
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);
  return (
    <div className="vx-switch" ref={box}>
      <button ref={trigger} type="button" className="vx-switch-btn" aria-expanded={open} aria-haspopup="menu" aria-label="Đổi ứng dụng" onClick={() => setOpen((v) => !v)} title={collapsed ? "Skipli Content" : undefined}>
        <Logo className="vx-logo" size={28} />
        <span className="vx-switch-name" translate="no">Skipli Content</span>
        <ChevronsUpDown size={16} className="vx-switch-chev" aria-hidden="true" />
      </button>
      {open && (
        <div className="vx-switch-pop" role="menu">
          <div className="vx-switch-head">Ứng dụng Skipli</div>
          {APPS.map(({ name, icon: Icon, current }) => (
            <div key={name} className={current ? "vx-app is-current" : "vx-app"} role="menuitem" aria-disabled={!current} aria-current={current || undefined}>
              <Icon size={16} className="vx-app-icon" aria-hidden="true" />
              <span className="vx-app-name" translate="no">{name}</span>
              {current ? <Check size={16} className="vx-app-check" aria-label="Đang dùng" /> : <small className="vx-app-soon">Sắp có</small>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Footer: avatar, name and restaurant; opens the account menu (language, theme, credits, sign out). */
function AccountMenu({ collapsed }: { collapsed?: any; }) {
  const { user } = useAuth();
  const { credits } = useJobs();
  const { dark, toggle } = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<any>(null);
  useDismiss(open, setOpen, box);
  if (!user) return null;
  const label = user.name || user.contact;
  const initials = label.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
  const lang = getLang();
  return (
    <div className="vx-account" ref={box}>
      <button type="button" className="vx-account-btn" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((v) => !v)} title={collapsed ? label : undefined}>
        <span className="vx-avatar" aria-hidden="true">{initials}</span>
        <span className="vx-label vx-account-text">
          <b>{label}</b>
          {user.restaurant && <small translate="no">{user.restaurant}</small>}
        </span>
      </button>
      {open && (
        <div className="vx-pop vx-account-pop" role="menu">
          <div className="vx-pop-head">
            <b>{label}</b>
            <small>{user.contact}{user.role === "admin" ? " · Quản trị" : ""}</small>
          </div>
          <button type="button" role="menuitem" onClick={() => setLang(lang === "en" ? "vi" : "en")}><Languages size={16} /><span translate="no">{lang === "en" ? "Tiếng Việt" : "English"}</span></button>
          <button type="button" role="menuitem" onClick={toggle}>{dark ? <Sun size={16} /> : <Moon size={16} />}{dark ? "Giao diện sáng" : "Giao diện tối"}</button>
          {typeof credits === "number" && (
            <Link role="menuitem" to={`${CONTENT}/settings/billing`}><Zap size={16} />{credits} credit · Nạp thêm</Link>
          )}
          {user.role === "admin" && <Link role="menuitem" to={`${CONTENT}/admin`}><Shield size={16} />Quản lý tài khoản</Link>}
          <button type="button" role="menuitem" onClick={logout}><LogOut size={16} />Đăng xuất</button>
        </div>
      )}
    </div>
  );
}

function Sidebar({ collapsed, onCollapse, onSearch }: { collapsed?: any; onCollapse: (...args: any[]) => any; onSearch: (...args: any[]) => any; }) {
  const { pathname, search } = useLocation();
  const { notices } = useJobs();
  // On a tool page the sidebar follows the tool's goal: research and review tools light "Nghiên cứu"
  // (competitor research, §2.1), writing and video tools "Tạo nội dung".
  const tool = CONTENT_TOOLS.find((s) => s.path === pathname);
  const raw = tool ? goalOf(tool.id)?.id : new URLSearchParams(search).get("goal");
  const goal = raw === "reviews" ? "research" : raw;
  const onTools = pathname.startsWith(`${CONTENT}/tools`);
  const onRivals = pathname.startsWith(`${CONTENT}/competitors`);
  const unread = notices.filter((n) => !n.read).length; // runs that finished and are not opened yet
  // Only Content's own pages (§2): Social and Website live in the app switcher.
  const groups = [
    {
      items: [
        { to: CONTENT, icon: Home, label: "Trang chủ" },
        { to: `${CONTENT}/tools?goal=research`, icon: Telescope, label: "Nghiên cứu", active: (onTools && goal === "research") },
        { to: `${CONTENT}/tools?goal=create`, icon: Sparkles, label: "Tạo nội dung", active: onTools && goal !== "research" },
        { to: `${CONTENT}/history`, icon: Clock, label: "Lịch sử", badge: unread, active: pathname.startsWith(`${CONTENT}/history`) || pathname.startsWith(`${CONTENT}/runs`) },
      ],
    },
    {
      label: "Thư viện",
      items: [
        { to: `${CONTENT}/library`, icon: BookOpen, label: "Thư viện" },
        { to: `${CONTENT}/competitors`, icon: Users, label: "Đối thủ", active: onRivals },
      ],
    },
    {
      label: "Không gian làm việc",
      items: [{ to: `${CONTENT}/settings`, icon: Settings, label: "Cài đặt", active: pathname.startsWith(`${CONTENT}/settings`) || pathname.startsWith(`${CONTENT}/admin`) }],
    },
  ];
  return (
    <>
      <div className="vx-side-top">
        <AppSwitcher collapsed={collapsed} />
        <button type="button" className="vx-icon-btn vx-collapse" onClick={onCollapse} aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"} title={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}>
          {collapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
        </button>
      </div>
      <Link className="vx-btn primary vx-create-btn" to={`${CONTENT}/tools?goal=research`} title={collapsed ? "Nghiên cứu mới" : undefined}>
        <Plus size={16} aria-hidden="true" />
        <span className="vx-label">Nghiên cứu mới</span>
      </Link>
      <button type="button" className="vx-item vx-search" onClick={onSearch} title={collapsed ? "Tìm nhanh" : undefined}>
        <Search size={18} aria-hidden="true" />
        <span className="vx-label">Tìm nhanh</span>
        <kbd className="vx-label">⌘K</kbd>
      </button>
      <nav className="vx-nav" aria-label="Điều hướng">
        {groups.map((g, i) => (
          <div key={i} className="vx-group">
            {g.label && <span className="vx-group-label vx-label">{g.label}</span>}
            {g.items.map((it) => <Item key={it.label} {...it} collapsed={collapsed} />)}
          </div>
        ))}
      </nav>
      <div className="vx-side-foot">
        <AccountMenu collapsed={collapsed} />
        <Bell />
      </div>
    </>
  );
}

/**
 * Virral shell for Content (§2, §7): left sidebar (collapsible to an icon rail), a phone top bar with an
 * off-canvas menu, and the page area. No top bar, backdrop, footer or mascot inside the app.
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
  const [needCredits, setNeedCredits] = useState<any>(null);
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
    <div className={collapsed ? "vx is-collapsed" : "vx"}>
      <header className="vx-topbar">
        <button type="button" className="vx-icon-btn" onClick={() => setDrawer(true)} aria-label="Mở menu" aria-expanded={drawer}>
          <Menu size={20} />
        </button>
        <Link className="vx-brand" to={CONTENT}>
          <Logo className="vx-logo" size={28} />
          <span translate="no">Skipli Content Media</span>
        </Link>
        <Bell />
      </header>
      <aside className="vx-side" aria-label="Thanh bên">
        <Sidebar collapsed={collapsed} onCollapse={collapse} onSearch={() => setPalette(true)} />
      </aside>
      {drawer && (
        <div className="vx-drawer" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="vx-drawer-scrim" onClick={() => setDrawer(false)} />
          <aside className="vx-side vx-drawer-panel">
            <button type="button" className="vx-icon-btn vx-drawer-close" onClick={() => setDrawer(false)} aria-label="Đóng menu"><X size={18} /></button>
            <Sidebar collapsed={false} onCollapse={() => setDrawer(false)} onSearch={() => { setDrawer(false); setPalette(true); }} />
          </aside>
        </div>
      )}
      <main className="vx-main">
        <div className="vx-page">
          <Suspense fallback={<div className="page-loading" aria-label="Đang tải" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <Suspense fallback={null}><ChatWidget /></Suspense>
      <CommandPalette open={palette} onClose={closePalette} onToggleTheme={toggle} />
      {needCredits && (
        <ConfirmDialog title="Hết credit" body={needCredits} okLabel="Nạp credit" cancelLabel="Để sau" okClass="primary" onOk={() => navigate(`${CONTENT}/settings/billing`)} onClose={() => setNeedCredits(null)} />
      )}
    </div>
  );
}
