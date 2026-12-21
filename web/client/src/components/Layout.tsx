import type { Skill } from "../lib/constants.js";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useJobs } from "../context/JobsContext.tsx";
import { ACTIVE, CATEGORIES, skillById, skillByType, STATUS } from "../lib/constants.js";
import { ago } from "../lib/format.ts";
import { useParallax } from "../lib/motion.ts";
import { FLOWS } from "../lib/workflows.js";
import Backdrop from "./Backdrop.tsx";
const ChatWidget = lazy(() => import("./ChatWidget.tsx"));
import StarterGuide from "./StarterGuide.tsx"; // signed-in only: loads after the page
import UserMenu from "./UserMenu.tsx";
import { loginPath, useAuth } from "./AuthGate.tsx";
import CommandPalette, { fold } from "./CommandPalette.tsx";
import Footer from "./Footer.tsx";
import ConfirmDialog from "./ConfirmDialog.tsx";
import { useTheme } from "./NavExtras.tsx";
import { VirralLinks, VirralMobileMenu } from "./VirralNav.tsx";
import { CONTENT } from "../lib/routes.js";

const GROUPS = CATEGORIES.map((c) => ({ ...c, items: c.skills.map(skillById).filter((s) => s !== undefined) }));

const Icon = ({ d }: { d?: any; }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I = {
  grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  target: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 11.5v1",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  book: "M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM17 20h2V6",
  plus: "M12 5v14M5 12h14",
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-3.5-3.5",
  bolt: "M13 3L5 14h6l-1 7 8-11h-6z",
  chart: "M4 20V11M10 20V5M16 20v-6M3 20h18",
};

/** Virral mark: a megaphone on coral (same as the shared landing site). */
const VirralLogo = () => (
  <svg className="brand-logo virral-logo" viewBox="0 0 32 32" aria-hidden="true">
    <rect width="32" height="32" rx="9" fill="#e25d33" />
    <path d="M9 13.5v5h3l6 4v-13l-6 4H9z" fill="#fff8f2" />
    <path d="M21 12.5a5 5 0 0 1 0 7" stroke="#fff8f2" strokeWidth="2" fill="none" strokeLinecap="round" />
  </svg>
);

/** Typing in a field: global single-key shortcuts must not fire. */
const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable);

function ToolMenu({ onPick }: { onPick: (...args: any[]) => any; }) {
  const { jobs } = useJobs();
  const [q, setQ] = useState("");
  const input = useRef<any>(null);
  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  const terms = fold(q).split(/\s+/).filter(Boolean);
  const match = (s: { title: any; short: any; pitch: any; }) => terms.every((t) => fold(`${s.title} ${s.short} ${s.pitch}`).includes(t));
  const count = (s: Skill) => (s.type ? jobs.filter((j) => j.type === s.type) : []);
  const recent = jobs.slice(0, 3);
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter(match) })).filter((g) => g.items.length);

  return (
    <>
      <label className="mega-search">
        <Icon d={I.search} />
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm công cụ: video, livestream, đối thủ…" aria-label="Tìm công cụ" />
        <kbd>/</kbd>
      </label>
      <div className="mega-body">
        <div className="mega-grid">
          {groups.length === 0 && <p className="mega-empty">Không có công cụ nào khớp “{q}”.</p>}
          {groups.map((g) => (
            <section key={g.id} className="mega-col">
              <h3>{g.title}</h3>
              {g.items.map((s) => {
                const runs = count(s);
                const active = runs.filter((j) => ACTIVE.has(j.status)).length;
                return (
                  <Link key={s.id} className={s.status === "soon" ? "mega-item is-soon" : "mega-item"} to={s.path} data-tone={s.tone} onClick={onPick}>
                    <span className="mega-dot" aria-hidden="true" />
                    <span className="mega-text">
                      <b>
                        {s.title}
                        {s.status === "soon" && <em>Sắp có</em>}
                        {active > 0 && <em className="live">{active} đang chạy</em>}
                        {!active && runs.length > 0 && <em className="count">{runs.length} lần</em>}
                      </b>
                      <small>{s.pitch}</small>
                    </span>
                  </Link>
                );
              })}
            </section>
          ))}
        </div>
        {!terms.length && (
          <aside className="mega-side">
            <h3><Icon d={I.bolt} />Bắt đầu nhanh</h3>
            {FLOWS.map((f) => (
              <Link key={f.id} to={f.to} className="mega-flow" onClick={onPick}>
                <span className="flow-steps" aria-hidden="true">
                  {f.steps.map((id) => (
                    <i key={id} data-tone={skillById(id)?.tone} />
                  ))}
                </span>
                <b>{f.title}</b>
                <small>{f.hint}</small>
              </Link>
            ))}
            {recent.length > 0 && (
              <>
                <h3><Icon d={I.clock} />Gần đây</h3>
                {recent.map((j) => (
                  <Link key={j.id} to={`/aisocialmedia/runs/${j.id}`} className="mega-recent" data-tone={skillByType(j.type)?.tone} onClick={onPick}>
                    <span className="mega-recent-dot" aria-hidden="true" />
                    <span>
                      <b>{j.title}</b>
                      <small>{STATUS[j.status]} · {ago(j.createdAt)}</small>
                    </span>
                  </Link>
                ))}
              </>
            )}
          </aside>
        )}
      </div>
    </>
  );
}

/**
 * After a deploy the open tab keeps running the old bundle (the app never reloads itself). Check the
 * served index every 2 minutes; when its script changed, the next page change reloads the app.
 */
function useFreshBundle(pathname: string) {
  const stale = useRef(false);
  useEffect(() => {
    const mine = document.querySelector('script[type="module"][src*="/assets/"]')?.getAttribute("src");
    if (!mine) return; // dev server
    const check = () =>
      fetch("/", { cache: "no-store" })
        .then((r) => r.text())
        .then((html) => {
          const served = html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)?.[1];
          if (served && served !== mine) stale.current = true;
        })
        .catch(() => {});
    const t = setInterval(check, 120_000);
    const onFocus = () => check();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
    };
  }, []);
  useEffect(() => {
    if (stale.current) window.location.reload();
  }, [pathname]);
}

export default function Layout() {
  const { guest } = useAuth();
  const { jobs, credits } = useJobs();
  const running = jobs.filter((j) => ACTIVE.has(j.status)).length;
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [needCredits, setNeedCredits] = useState<any>(null); // the 402 message, while the top-up question is open
  const [menu, setMenu] = useState(false); // the full tools menu (45 tools, search)
  const [mobile, setMobile] = useState(false); // the burger panel: the Virral links on small screens
  const [palette, setPalette] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { toggle } = useTheme();
  const barRef = useRef<any>(null);
  const closePalette = useCallback(() => setPalette(false), []);
  useParallax();

  useEffect(() => {
    setMenu(false);
    setMobile(false);
  }, [pathname, search]);
  // The home page's "Tìm công cụ" box opens the tools menu.
  useEffect(() => {
    const open = () => {
      window.scrollTo({ top: 0 });
      setMenu(true);
    };
    window.addEventListener("open-tools", open);
    return () => window.removeEventListener("open-tools", open);
  }, []);
  useEffect(() => {
    const ask = (e: Event) => setNeedCredits((e as CustomEvent).detail || "Bạn đã dùng hết credit.");
    window.addEventListener("need-credits", ask);
    return () => window.removeEventListener("need-credits", ask);
  }, []);
  // A new page starts at the top (the browser keeps the old scroll offset on client-side navigation).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // ⌘K / Ctrl+K: palette anywhere. "/": tools menu with search, unless typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && !guest) {
        e.preventDefault();
        setMenu(false);
        setPalette((v) => !v);
      } else if (e.key === "/" && !typing(e) && !palette) {
        e.preventDefault();
        setMenu(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [palette, guest]);

  useFreshBundle(pathname);

  useEffect(() => {
    if (!menu && !mobile) return;
    const close = () => {
      setMenu(false);
      setMobile(false);
    };
    const onKey = (e: { key: string; }) => e.key === "Escape" && close();
    const onDown = (e: { target: any; }) => barRef.current && !barRef.current.contains(e.target) && close();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [menu, mobile]);

  return (
    <div className={guest ? "app" : "app has-tabbar"}>
      <Backdrop />
      <header ref={barRef} className={["topbar", scrolled && "is-scrolled", menu && "menu-open", !guest && "is-signed", credits !== null && "has-credits"].filter(Boolean).join(" ")}>
        {/* The shared Virral landing navbar (same on every Virral landing page). */}
        <Link className="brand" to="/" translate="no" onClick={() => pathname === "/" && window.scrollTo({ top: 0, behavior: "smooth" })}>
          <VirralLogo />
          <span>Virral</span>
        </Link>
        <VirralLinks />
        <div className="topbar-right" translate="no">
          {guest ? (
            <>
              <Link className="nav-signin" to={loginPath(pathname)}>Sign in</Link>
              <Link className="nav-join" to="/login?signup=1">Create free account</Link>
            </>
          ) : (
            <>
              <Link className="nav-join" to={CONTENT}>Open dashboard</Link>
              <UserMenu />
            </>
          )}
          <button type="button" className="nav-burger" aria-label={mobile ? "Close menu" : "Open menu"} aria-expanded={mobile} aria-controls="virral-menu" onClick={() => { setMenu(false); setMobile((v) => !v); }}>
            <Icon d={mobile ? I.close : I.menu} />
          </button>
        </div>
        {mobile && (
          <VirralMobileMenu
            onClose={() => setMobile(false)}
            actions={guest ? (
              <>
                <Link className="nav-signin" to={loginPath(pathname)}>Sign in</Link>
                <Link className="nav-join" to="/login?signup=1">Create free account</Link>
              </>
            ) : <Link className="nav-join" to={CONTENT}>Open dashboard</Link>}
          />
        )}
        {menu && (
          <div className="mega" id="tool-menu">
            <ToolMenu onPick={() => setMenu(false)} />
            {guest ? (
              <div className="mega-foot">
                <Link to="/dashboard" onClick={() => setMenu(false)}><Icon d={I.chart} />Tổng quan công cụ</Link>
                <Link to={loginPath(pathname)} onClick={() => setMenu(false)}>Đăng nhập để dùng công cụ</Link>
              </div>
            ) : (
              <div className="mega-foot">
                <Link to="/dashboard" onClick={() => setMenu(false)}><Icon d={I.chart} />Tổng quan công cụ</Link>
                {credits !== null && <Link to="/billing" onClick={() => setMenu(false)}><Icon d={I.bolt} />{credits} credit · Nạp thêm</Link>}
                <Link to="/history" onClick={() => setMenu(false)}><Icon d={I.clock} />Lịch sử chạy</Link>
                <Link to="/competitors" onClick={() => setMenu(false)}><Icon d={I.target} />Đối thủ</Link>
                <Link to="/library" onClick={() => setMenu(false)}><Icon d={I.book} />Thư viện</Link>
                <span><kbd>⌘</kbd><kbd>K</kbd> tìm cả kết quả cũ và bài đã lưu</span>
              </div>
            )}
          </div>
        )}
      </header>
      <main className="page">
        <Suspense fallback={<div className="page-loading" aria-label="Đang tải" />}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
      {/* Phones: the main places one thumb away (the top bar keeps only the brand, bell and menu). */}
      {!guest && (
        <nav className="tabbar" aria-label="Điều hướng nhanh">
          <NavLink to="/" end onClick={() => setMenu(false)}><Icon d={I.home} /><span>Trang chủ</span></NavLink>
          <button type="button" className={menu ? "active" : undefined} aria-expanded={menu} aria-controls="tool-menu" onClick={() => { setMenu((v) => !v); window.scrollTo({ top: 0 }); }}><Icon d={I.grid} /><span>Công cụ</span></button>
          <NavLink to="/history" onClick={() => setMenu(false)}>
            <Icon d={I.clock} /><span>Lịch sử</span>
            {running > 0 && <i className="tabbar-badge" aria-label={`${running} đang chạy`}>{running}</i>}
          </NavLink>
          <NavLink to="/competitors" onClick={() => setMenu(false)}><Icon d={I.target} /><span>Đối thủ</span></NavLink>
          <NavLink to="/account" onClick={() => setMenu(false)}><Icon d={I.user} /><span>Tài khoản</span></NavLink>
        </nav>
      )}
      {!guest && <Suspense fallback={null}><ChatWidget /></Suspense>}
      <StarterGuide />
      <CommandPalette open={palette} onClose={closePalette} onToggleTheme={toggle} />
      {needCredits && (
        <ConfirmDialog title="Hết credit" body={needCredits} okLabel="Nạp credit" cancelLabel="Để sau" okClass="primary" onOk={() => navigate("/billing")} onClose={() => setNeedCredits(null)} />
      )}
    </div>
  );
}
