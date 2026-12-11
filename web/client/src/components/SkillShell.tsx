import { Link } from "react-router-dom";
import { goalOf, SKILLS } from "../lib/constants.js";
import { CONTENT } from "../lib/routes.js";
import { ToolArt } from "../lib/toolIcons.tsx";
import PageHeader from "./PageHeader.tsx";
import { GUIDE } from "../lib/skillGuide.js";
import { tutorialFor } from "../lib/tutorials.ts";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Zap } from "lucide-react";
import { api } from "../lib/api.ts";
import { CHIP } from "./ui.ts";

// Skills with a canned result (server/mock.mjs); image and video results are media files.
const SAMPLE_TYPES = new Set(["fb-reels", "threads", "write", "clone", "tiktok", "compare", "maps", "fanpage", "plan", "livestream", "campaign", "menu", "review", "inbox", "hashtag", "yelp", "instagram", "gbp-post", "zalo-message", "promo-plan", "delivery-menu", "us-occasions", "nextdoor-post", "shop-about"]);

/** Virral pages show breadcrumbs in PageHeader; the old "← back" link is gone (kept as a no-op for old callers). */
export function BackLink(_props: { to?: string; children?: ReactNode }) {
  return null;
}

const Clock = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
const Check = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

/** The tool's YouTube tutorial (privacy-enhanced player: no YouTube cookies until it is played). */
function Tutorial({ id, title }: { id: string; title: string }) {
  const video = tutorialFor(id);
  if (!video) return null;
  return (
    <section className="aside-card tutorial-card">
      <h2>Video hướng dẫn</h2>
      <div className="tutorial-frame">
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${video}?rel=0`}
          title={`Video hướng dẫn: ${title}`}
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
    </section>
  );
}

// What each tool costs (server/billing.mjs CREDIT_COST), fetched once per page load.
let costs;
const loadCosts = () => (costs ??= api("/billing").then((d) => (d.metered ? d.costs : null), () => null));

/** "Mỗi lần chạy: 2 credit" — hidden for accounts that are not metered (admin, staff). */
function CreditCost({ type }: { type?: any; }) {
  const [table, setTable] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    loadCosts().then((t: any) => alive && setTable(t));
    return () => {
      alive = false;
    };
  }, []);
  if (!table || !type || type === "combo") return null;
  return (
    <section className="aside-card flex items-center gap-2 text-[13.5px] text-ink-muted [&_b]:font-semibold [&_b]:text-ink [&_svg]:text-brand-600">
      <Zap size={16} aria-hidden="true" />
      <span>Mỗi lần chạy: <b>{table[type] ?? 1} credit</b></span>
    </section>
  );
}

/**
 * Page frame for one tool (§3): a Virral page header (breadcrumbs, title, one line, meta chips), then
 * the form beside a 320px panel: what you get (with the steps), the sample, the video guide and the credit cost.
 * Pages without a guide (library, coming soon) get the header and a single column.
 */
export default function SkillShell({ id, actions, children, wide = false }: { id: string; actions?: ReactNode; children?: ReactNode; wide?: boolean }) {
  const skill = SKILLS.find((s) => s.id === id);
  if (!skill) throw new Error(`Unknown tool ${id}`);
  const guide = skill.status === "soon" ? null : GUIDE[id as keyof typeof GUIDE];
  const goal = goalOf(id);
  const sample = guide && SAMPLE_TYPES.has(skill.type ?? "");
  const crumbs: { to?: string; label: string }[] = [{ to: CONTENT, label: "Content" }];
  if (goal || id === "combos") crumbs.push({ to: goal ? `${CONTENT}/tools?goal=${goal.id}` : `${CONTENT}/tools`, label: "Công cụ" });
  crumbs.push({ label: skill.title });
  const meta = guide && (
    <>
      {skill.eta && <span className={CHIP}><Clock />{skill.eta}</span>}
      {guide.perks.map((p) => <span key={p} className={CHIP}><Check />{p}</span>)}
    </>
  );

  return (
    <div className={guide ? "skill-page" : "skill-page single"} data-tone={skill.tone}>
      <PageHeader crumbs={crumbs} title={skill.title} description={skill.pitch} meta={meta} icon={<ToolArt id={id} size="lg" />} actions={actions} />

      {guide ? (
        <div className={wide ? "skill-layout wide" : "skill-layout"}>
          <div className="skill-main">{children}</div>
          <aside className="skill-aside">
            <section className="aside-card">
              <h2>Bạn sẽ nhận được</h2>
              <ul className="aside-list">
                {guide.output.map((o) => (
                  <li key={o}><Check />{o}</li>
                ))}
              </ul>
              {guide.steps?.length > 0 && (
                <ol className="mx-0 mt-3.5 mb-0 grid gap-2 border-t border-line pt-3 pr-0 pb-0 pl-8 text-[13.5px] [&_b]:block [&_b]:font-semibold [&_li]:pl-0.5 [&_span]:text-ink-muted">
                  {guide.steps.map(([title, text]) => (
                    <li key={title}><b>{title}</b><span>{text}</span></li>
                  ))}
                </ol>
              )}
              {sample && <Link className="sample-link" to={`${CONTENT}/samples/${skill.type}`}>Xem kết quả mẫu →</Link>}
            </section>
            <Tutorial id={id} title={skill.title} />
            <CreditCost type={skill.type} />
          </aside>
        </div>
      ) : (
        <>
          {tutorialFor(id) && (
            <div className="tutorial-solo">
              <Tutorial id={id} title={skill.title} />
            </div>
          )}
          {children}
        </>
      )}
    </div>
  );
}

/** Small print under a form: what to expect, what the tool will not do. */
export function Notes({ items }: { items?: any; }) {
  return (
    <div className="notes-box">
      <span className="notes-title">Lưu ý</span>
      <ul className="notes-list">
        {items.map((t: any) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}
