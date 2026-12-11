import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Lightbulb, Plus, RotateCcw, Send, Star } from "lucide-react";
import PageHeader from "../components/PageHeader.tsx";
import { StatusBadge } from "../components/JobBits.tsx";
import { useJobs } from "../context/JobsContext.tsx";
import { useToast } from "../context/ToastContext.tsx";
import { api } from "../lib/api.ts";
import { ACTIVE, CONTENT_TOOLS, skillById, skillByType } from "../lib/constants.js";
import { ago } from "../lib/format.ts";
import { CONTENT, rivalPath, runPath, toolPath, turnIntoPost } from "../lib/routes.js";
import { ToolArt, ToolIcon } from "../lib/toolIcons.tsx";
import type { Job } from "../lib/types.ts";

// A new restaurant's first four: research a rival, write, read reviews, make a video.
const STARTERS = ["reels", "write", "maps", "video"];

function Section({ title, action, children }: { title?: any; action?: any; children?: ReactNode; }) {
  return (
    <section className="vx-section">
      <header className="vx-section-head">
        <h2>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Continue: the last five runs, open or retry. */
function Continue({ jobs, loaded }: { jobs: Job[]; loaded: boolean }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { track } = useJobs();
  async function retry(job: Job) {
    try {
      const { job: fresh } = await api(`/jobs/${job.id}/retry`, { method: "POST" });
      track(fresh);
      navigate(runPath(fresh.id));
    } catch (e: any) {
      toast(e.message, { kind: "error" });
    }
  }
  return (
    <Section title="Tiếp tục" action={<Link className="vx-link" to={`${CONTENT}/history`}>Lịch sử <ArrowRight size={14} /></Link>}>
      {!loaded ? <div className="vx-card"><Skeleton rows={4} /></div> : !jobs.length ? (
        <div className="vx-card vx-empty-small">
          <p>Chưa có lần chạy nào.</p>
          <Link className="btn small" to={`${CONTENT}/tools`}>Mở công cụ</Link>
        </div>
      ) : (
      <ul className="vx-card vx-list">
        {jobs.slice(0, 5).map((j) => {
          const skill = skillByType(j.type);
          return (
            <li key={j.id} className="vx-row">
              <span className="vx-row-icon"><ToolIcon id={skill?.id} size={16} /></span>
              <Link className="vx-row-main" to={runPath(j.id)}>
                <b>{j.title}</b>
                <small>{skill?.title ?? j.type} · {ago(j.createdAt)}</small>
              </Link>
              <StatusBadge status={j.status} />
              {j.status === "failed" ? (
                <button type="button" className="btn small" onClick={() => retry(j)}><RotateCcw size={14} aria-hidden="true" />Chạy lại</button>
              ) : ACTIVE.has(j.status) ? null : (
                <Link className="btn small" to={runPath(j.id)}>Mở</Link>
              )}
            </li>
          );
        })}
      </ul>
      )}
    </Section>
  );
}

/** Ideas: findings pulled from recent research runs, each one click from a Social draft. */
function Ideas({ ideas }: { ideas?: any; }) {
  if (ideas && !ideas.length) return null;
  if (!ideas) return <Section title="Ý tưởng từ nghiên cứu của bạn"><div className="vx-card"><Skeleton rows={2} /></div></Section>;
  return (
    <Section title="Ý tưởng từ nghiên cứu của bạn">
      <ul className="vx-ideas">
        {ideas.map((x: any) => (
          <li key={`${x.runId}-${x.idea}`} className="vx-card vx-idea">
            <Lightbulb size={16} className="vx-idea-icon" aria-hidden="true" />
            <div className="vx-idea-body">
              <p>{x.text}</p>
              <small>
                Nguồn: <Link to={runPath(x.runId)}>{x.source}</Link> · {ago(x.at)}
              </small>
            </div>
            <a className="btn small primary" href={turnIntoPost(x.runId, x.idea)}><Send size={14} aria-hidden="true" />Biến thành bài đăng</a>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Quick start: the owner's four most used tools (a new account gets the starters), then all tools. */
function QuickStart({ jobs }: { jobs: Job[] }) {
  const tools = useMemo(() => {
    const count = new Map();
    for (const j of jobs) {
      const s = skillByType(j.type);
      if (s && CONTENT_TOOLS.includes(s)) count.set(s, (count.get(s) ?? 0) + 1);
    }
    const used = [...count.entries()].sort((a, b) => b[1] - a[1]).map(([s]) => s);
    const fill = STARTERS.map(skillById).filter((s) => s && !used.includes(s));
    return [...used, ...fill].slice(0, 4);
  }, [jobs]);
  return (
    <Section title="Bắt đầu nhanh">
      <div className="vx-card">
        <ul className="vx-list">
          {tools.map((s) => (
            <li key={s.id} className="vx-row is-tight">
              <ToolArt id={s.id} size="sm" />
              <Link className="vx-row-main" to={s.path}><b>{s.title}</b></Link>
            </li>
          ))}
        </ul>
        <Link className="vx-card-foot" to={`${CONTENT}/tools`}>Tất cả {CONTENT_TOOLS.length} công cụ <ArrowRight size={14} aria-hidden="true" /></Link>
      </div>
    </Section>
  );
}

/** Competitors: the followed ones first, with their stars and last change; "+ Thêm đối thủ" opens the research tools. */
function Competitors({ list }: { list?: any; }) {
  const top = [...(list ?? [])].sort((a, b) => Number(!!b.watch) - Number(!!a.watch)).slice(0, 5);
  return (
    <Section title="Đối thủ" action={list?.length > 0 && <Link className="vx-link" to={`${CONTENT}/competitors`}>Tất cả <ArrowRight size={14} /></Link>}>
      <div className="vx-card">
        {!list ? (
          <Skeleton rows={3} />
        ) : (
          <ul className="vx-list">
            {top.map((c) => {
              const rated = (c.watch?.history ?? []).filter((h: any) => h.rating != null);
              const last = rated.at(-1);
              const prev = rated.at(-2);
              const change = last && prev ? Math.round((last.rating - prev.rating) * 10) / 10 : 0;
              return (
                <li key={c.key} className="vx-row is-tight">
                  <Link className="vx-row-main" to={rivalPath(c.key)}>
                    <b>{c.name}</b>
                  </Link>
                  {last ? (
                    <span className="vx-rating">
                      <Star size={13} aria-hidden="true" />{last.rating.toFixed(1)}
                      <i className={change > 0 ? "up" : change < 0 ? "down" : undefined}>{change > 0 ? `↑${change.toFixed(1)}` : change < 0 ? `↓${Math.abs(change).toFixed(1)}` : "—"}</i>
                    </span>
                  ) : (
                    <small className="vx-muted">{ago(c.lastAt)}</small>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        <Link className="vx-card-foot" to={`${CONTENT}/tools?goal=research`}><Plus size={14} aria-hidden="true" />Thêm đối thủ</Link>
      </div>
    </Section>
  );
}

/** Grey bars while a box loads (§2: skeletons, not spinners). */
function Skeleton({ rows = 3 }: { rows?: any; }) {
  return (
    <div className="vx-skeleton" aria-label="Đang tải">
      {Array.from({ length: rows }, (_, i) => <span key={i} />)}
    </div>
  );
}

/** Content home (§3.1): left (2/3) what to pick up and what to post; right (1/3) where to start and how rivals are doing. */
export default function ContentHome() {
  const { jobs, loaded } = useJobs();
  const [ideas, setIdeas] = useState<any>(null);
  const [rivals, setRivals] = useState<any>(null);
  useEffect(() => {
    api("/content/ideas").then((d) => setIdeas(d.ideas), () => setIdeas([]));
    api("/competitors").then((d) => setRivals(d.competitors), () => setRivals([]));
  }, []);
  const fresh = loaded && jobs.length === 0 && rivals && rivals.length === 0;
  const header = (
    <PageHeader
      title="Content"
      description="Nghiên cứu đối thủ và biến những gì hiệu quả thành bài đăng."
      actions={
        <>
          <Link className="btn" to={`${CONTENT}/tools`}>Xem công cụ</Link>
          <Link className="btn primary" to={`${CONTENT}/tools?goal=research`}><Plus size={16} aria-hidden="true" />Nghiên cứu mới</Link>
        </>
      }
    />
  );

  // A brand-new restaurant: one empty state, the first competitor and three tools to try.
  if (fresh) {
    return (
      <div className="vx-stack">
        {header}
        <section className="vx-card vx-empty">
          <h2>Thêm đối thủ đầu tiên</h2>
          <p>Dán link fanpage, kênh Reels hoặc Google Maps của một quán đối thủ. Kết quả và ý tưởng đăng bài sẽ hiện ở đây.</p>
          <Link className="btn primary" to={toolPath("maps")}><Plus size={16} aria-hidden="true" />Thêm đối thủ đầu tiên</Link>
          <ul className="vx-list vx-empty-tools">
            {STARTERS.filter((id) => id !== "maps").map(skillById).filter((s) => s !== undefined).slice(0, 3).map((s) => (
              <li key={s.id} className="vx-row is-tight">
                <span className="vx-row-icon"><ToolIcon id={s.id} size={16} /></span>
                <Link className="vx-row-main" to={s.path}><b>{s.title}</b><small>{s.short}</small></Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    );
  }

  return (
    <div className="vx-stack">
      {header}
      <div className="vx-home">
        <div className="vx-home-main">
          <Continue jobs={jobs} loaded={loaded} />
          <Ideas ideas={ideas} />
        </div>
        <div className="vx-home-side">
          <QuickStart jobs={jobs} />
          <Competitors list={rivals} />
        </div>
      </div>
    </div>
  );
}
