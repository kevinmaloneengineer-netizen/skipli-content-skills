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
import { CARD, CHIP, LIST, MUTED, SEARCH_FIELD, SECTION, SECTION_HEAD, STACK, TABS, TOOLBAR, row, rowMain, tab, tag } from "../components/ui.ts";
import { cx } from "../lib/cx.ts";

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
    <div className={STACK}>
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
      <div className={TOOLBAR}>
        <nav className={TABS} data-tabs="" aria-label="Nhóm công cụ">
          <button type="button" className={tab(!goal)} onClick={() => set({ goal: "" })}>Tất cả</button>
          {GOALS.map((g) => (
            <button key={g.id} type="button" className={tab(goal === g.id)} onClick={() => set({ goal: g.id })}>
              {g.title} <small>{g.skills.length}</small>
            </button>
          ))}
        </nav>
        <label className={SEARCH_FIELD}>
          <Search size={16} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => set({ q: e.target.value })} placeholder="Tìm công cụ: video, review, hashtag…" aria-label="Tìm công cụ" autoFocus />
        </label>
      </div>
      {groups.length === 0 && <p className={MUTED}>Không có công cụ nào khớp “{q}”.</p>}
      {groups.map((g) => (
        <section key={g.id} className={SECTION}>
          <header className={SECTION_HEAD}>
            <h2>{g.title}</h2>
            <small>{g.desc}</small>
          </header>
          <ul className={cx(CARD, LIST)}>
            {g.tools.map((s) => (
              <li key={s.id} className={row("tool")}>
                <ToolArt id={s.id} />
                <Link className={rowMain("tool")} to={s.path}>
                  <b>{s.title}{s.status === "soon" && <em className={tag()}>Sắp có</em>}{live(s) > 0 && <em className={tag(true)}>{live(s)} đang chạy</em>}</b>
                  <small>{s.pitch}</small>
                </Link>
                <span className="flex shrink-0 gap-1.5 narrow:hidden">
                  {(GUIDE[s.id as keyof typeof GUIDE]?.perks ?? []).slice(0, 2).map((p) => <span key={p} className={CHIP}>{p}</span>)}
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
