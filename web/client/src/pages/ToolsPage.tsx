import type { Skill } from "../lib/constants.js";
import { useSearchParams, Link } from "react-router-dom";
import { Search, Telescope, Workflow } from "lucide-react";
import PageHeader from "../components/PageHeader.tsx";
import { fold } from "../components/CommandPalette.tsx";
import { useJobs } from "../context/JobsContext.tsx";
import { ACTIVE, GOALS, skillById } from "../lib/constants.js";
import { GUIDE } from "../lib/skillGuide.js";
import { CONTENT } from "../lib/routes.js";
import { ToolArt } from "../lib/toolIcons.tsx";

/** /content/tools (§3.2): every Content tool in one searchable list, grouped by goal; ?goal= picks a tab, ?q= searches. */
export default function ToolsPage() {
  const [params, setParams] = useSearchParams();
  const { jobs } = useJobs();
  const goal = GOALS.some((g) => g.id === params.get("goal")) ? params.get("goal") : "";
  const q = params.get("q") ?? "";
  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    setParams(p, { replace: true });
  };
  const needle = fold(q.trim());
  const match = (s: { title: any; short: any; pitch: any; id: string | number; }) => !needle || fold(`${s.title} ${s.short} ${s.pitch} ${(GUIDE[s.id as keyof typeof GUIDE]?.perks ?? []).join(" ")}`).includes(needle);
  // A search looks through every goal; a tab without a search shows one goal.
  const groups = GOALS.filter((g) => needle || !goal || g.id === goal)
    .map((g) => ({ ...g, tools: g.skills.map(skillById).filter((s) => s !== undefined).filter(match) }))
    .filter((g) => g.tools.length);
  const live = (s: Skill) => jobs.filter((j) => j.type === s.type && ACTIVE.has(j.status)).length;

  return (
    <div className="vx-stack">
      <PageHeader
        crumbs={[{ to: CONTENT, label: "Content" }, { label: "Công cụ" }]}
        title="Công cụ"
        description="Chọn việc bạn muốn làm. Mỗi công cụ mở thành một trang riêng, kết quả lưu ở Lịch sử."
        actions={
          <>
            <Link className="btn" to={`${CONTENT}/competitors`}><Telescope size={16} aria-hidden="true" />Đối thủ</Link>
            <Link className="btn" to={`${CONTENT}/recipes`}><Workflow size={16} aria-hidden="true" />Công thức kết hợp</Link>
          </>
        }
      />
      <div className="vx-toolbar">
        <nav className="vx-tabs" aria-label="Nhóm công cụ">
          <button type="button" className={!goal ? "vx-tab on" : "vx-tab"} onClick={() => set({ goal: "" })}>Tất cả</button>
          {GOALS.map((g) => (
            <button key={g.id} type="button" className={goal === g.id ? "vx-tab on" : "vx-tab"} onClick={() => set({ goal: g.id })}>
              {g.title} <small>{g.skills.length}</small>
            </button>
          ))}
        </nav>
        <label className="vx-search-field">
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => set({ q: e.target.value })} placeholder="Tìm công cụ: video, review, hashtag…" aria-label="Tìm công cụ" autoFocus />
        </label>
      </div>
      {groups.length === 0 && <p className="vx-muted">Không có công cụ nào khớp “{q}”.</p>}
      {groups.map((g) => (
        <section key={g.id} className="vx-section">
          <header className="vx-section-head">
            <h2>{g.title}</h2>
            <small>{g.desc}</small>
          </header>
          <ul className="vx-card vx-list">
            {g.tools.map((s) => (
              <li key={s.id} className="vx-row vx-tool-row">
                <ToolArt id={s.id} />
                <Link className="vx-row-main" to={s.path}>
                  <b>{s.title}{s.status === "soon" && <em className="vx-tag">Sắp có</em>}{live(s) > 0 && <em className="vx-tag is-live">{live(s)} đang chạy</em>}</b>
                  <small>{s.pitch}</small>
                </Link>
                <span className="vx-perks">
                  {(GUIDE[s.id as keyof typeof GUIDE]?.perks ?? []).slice(0, 2).map((p) => <span key={p} className="vx-chip">{p}</span>)}
                </span>
                <Link className="btn small" to={s.path}>Mở</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
