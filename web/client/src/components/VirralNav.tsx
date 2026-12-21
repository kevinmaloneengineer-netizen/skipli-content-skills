import { ArrowRight, BarChart3, CalendarCheck, ChevronDown, Download, GitFork, LayoutGrid, Mail, MessageSquareText, MousePointerClick, Search, Smartphone, Sparkles, WandSparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { SKILLS } from "../lib/constants.js";
import { VIRRAL_NAV, type NavItem } from "../lib/virralNav.ts";

const ICONS: Record<string, ReactNode> = {
  sparkles: <Sparkles />, message: <MessageSquareText />, pointer: <MousePointerClick />, download: <Download />,
  mail: <Mail />, phone: <Smartphone />, flow: <GitFork />, chart: <BarChart3 />,
};

const TOOL_COUNT = SKILLS.filter((s) => s.status !== "soon").length;

/** AI Social Media's dropdown, laid out like the other services': the 3 tool groups (lib/constants.js CATEGORIES) + all tools. */
/** The public tool catalog (pages/ToolsCatalogPage.tsx); the shared landing site has the same path. */
export const TOOLS_PATH = "/ai-social-media/tools";

const SOCIAL: { cat?: string; icon: ReactNode; title: string; text: string }[] = [
  { cat: "research", icon: <Search />, title: "Competitor research", text: "What competitors do well and which posts go viral." },
  { cat: "create", icon: <WandSparkles />, title: "Content creation", text: "Posts, images and video scripts in your own style." },
  { cat: "organize", icon: <CalendarCheck />, title: "Post & engage", text: "Schedule posts, reply to reviews and messages." },
  { icon: <LayoutGrid />, title: `All ${TOOL_COUNT} tools`, text: "Every tool in one list, with search." },
];

/** After a pick: drop the focus and close the open dropdown, even though the mouse is still over it (it opens again once the mouse leaves and comes back). */
const blur = () => {
  (document.activeElement as HTMLElement | null)?.blur?.();
  document.querySelectorAll<HTMLElement>(".vnav-item:hover").forEach((item) => {
    item.dataset.closed = "";
    item.addEventListener("mouseleave", () => delete item.dataset.closed, { once: true });
  });
};

/** Scroll the landing to one category's pinned scene (going home first when needed). */
function useGoCategory() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (id: string) => {
    blur();
    const go = () => {
      const el = document.querySelector<HTMLElement>(`.scene-cat[data-cat="${id}"]`);
      if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY, behavior: "smooth" });
    };
    if (pathname === "/") return go();
    navigate("/");
    // Wait for the landing to lay out (its pinned scenes size themselves after mount): same position twice in a row.
    let last = -1;
    let tries = 0;
    const wait = () => {
      const el = document.querySelector<HTMLElement>(`.scene-cat[data-cat="${id}"]`);
      const y = el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : -1;
      if (y > 0 && y === last) return go();
      last = y;
      if (++tries < 40) setTimeout(wait, 150);
    };
    setTimeout(wait, 150);
  };
}

function ItemLink({ item, className, children, onClick }: { item: { href: string; here?: boolean }; className?: string; children: ReactNode; onClick?: () => void }) {
  return item.here ? (
    <Link to={item.href} className={className} onClick={onClick}>{children}</Link>
  ) : (
    <a href={item.href} className={className} onClick={onClick}>{children}</a>
  );
}

function FeatureDrop({ item }: { item: NavItem }) {
  return (
    <div className="vnav-drop" role="menu" aria-label={item.label}>
      <div className="vnav-grid">
        {item.features!.map((f) => (
          <a key={f.title} href={f.href} className="vnav-feature" role="menuitem">
            <span className="vnav-icon" data-service={item.id} aria-hidden="true">{ICONS[f.icon]}</span>
            <span>
              <b>{f.title}</b>
              <small>{f.text}</small>
            </span>
          </a>
        ))}
      </div>
      {item.more && (
        <a className="vnav-more" href={item.more.href}>
          {item.more.label} <ArrowRight aria-hidden="true" />
        </a>
      )}
    </div>
  );
}

function SocialDrop() {
  const goCategory = useGoCategory();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  return (
    <div className="vnav-drop" role="menu" aria-label="AI Social Media">
      <div className="vnav-grid">
        {SOCIAL.map((f) => (
          <button key={f.title} type="button" className="vnav-feature" role="menuitem" onClick={() => (f.cat ? goCategory(f.cat) : (blur(), navigate(TOOLS_PATH)))}>
            <span className="vnav-icon" data-service="social" aria-hidden="true">{f.icon}</span>
            <span>
              <b>{f.title}</b>
              <small>{f.text}</small>
            </span>
          </button>
        ))}
      </div>
      <Link className="vnav-more" to="/" onClick={() => { blur(); if (pathname === "/") window.scrollTo({ top: 0, behavior: "smooth" }); }}>
        Explore AI Social Media <ArrowRight aria-hidden="true" />
      </Link>
    </div>
  );
}

/**
 * The Virral landing navbar's links: Home · AI Website · AI Social Media · AI Email & SMS · Pricing · Contact.
 * Hovering (or focusing) a service opens its dropdown. Pure CSS open/close, see `.vnav` in styles.css.
 */
export function VirralLinks() {
  return (
    <nav className="topnav vnav" aria-label="Virral">
      {VIRRAL_NAV.map((item) => {
        const hasDrop = item.id === "social" || !!item.features;
        return (
          <div key={item.id} className={hasDrop ? "vnav-item has-drop" : "vnav-item"}>
            <ItemLink item={item} className={item.here ? "vnav-link active" : "vnav-link"}>
              {item.label}
              {hasDrop && <ChevronDown className="vnav-caret" aria-hidden="true" />}
            </ItemLink>
            {item.id === "social" ? <SocialDrop /> : item.features ? <FeatureDrop item={item} /> : null}
          </div>
        );
      })}
    </nav>
  );
}

/** Phones and narrow windows: the same links in the burger panel, services with their sub-items. */
export function VirralMobileMenu({ onClose, actions }: { onClose: () => void; actions: ReactNode }) {
  const goCategory = useGoCategory();
  const navigate = useNavigate();
  return (
    <div className="vnav-mobile" id="virral-menu">
      {VIRRAL_NAV.map((item) => (
        <div key={item.id} className="vnav-m-item">
          <ItemLink item={item} className={item.here ? "vnav-m-link active" : "vnav-m-link"} onClick={onClose}>{item.label}</ItemLink>
          {item.features && (
            <div className="vnav-m-sub">
              {item.features.map((f) => <a key={f.title} href={f.href}>{f.title}</a>)}
            </div>
          )}
          {item.id === "social" && (
            <div className="vnav-m-sub">
              {SOCIAL.map((f) => (
                <button key={f.title} type="button" onClick={() => { onClose(); if (f.cat) goCategory(f.cat); else navigate(TOOLS_PATH); }}>{f.title}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      <div className="vnav-m-actions">{actions}</div>
    </div>
  );
}
