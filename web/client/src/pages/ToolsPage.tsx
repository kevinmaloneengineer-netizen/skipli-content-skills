import { useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { Search, Telescope, Workflow, X } from "lucide-react";
import PageHeader from "../components/PageHeader.tsx";
import { fold } from "../components/CommandPalette.tsx";
import { ToolCard, ToolVideoModal, type CardTool } from "../components/ToolCard.tsx";
import { useJobs } from "../context/JobsContext.tsx";
import { ACTIVE, GOALS, skillById } from "../lib/constants.js";
import { translate } from "../lib/i18n.js";
import { GUIDE } from "../lib/skillGuide.js";
import { CONTENT } from "../lib/routes.js";
import { TOPICS } from "../lib/toolCatalog.js";

/** Every tool once, in goal order, with its goal and topic. */
const TOOLS = GOALS.flatMap((g) =>
  g.skills.flatMap((id) => {
    const skill = skillById(id);
    const topic = TOPICS.find((t) => t.tools.includes(id));
    return skill ? [{ skill, goal: g.id, topic: topic?.id ?? "", topicTitle: topic?.title ?? g.title }] : [];
  }),
);

/** What a search looks through: the Vietnamese source and the English shown on screen. */
const HAYSTACK = new Map(
  TOOLS.map(({ skill, topicTitle }) => {
    const parts = [skill.title, skill.short, skill.pitch, topicTitle, ...(GUIDE[skill.id as keyof typeof GUIDE]?.perks ?? [])];
    return [skill.id, fold(parts.flatMap((p) => [p, translate(p) ?? ""]).join(" "))];
  }),
);

/**
 * /aisocialmedia/tools: every tool as a card grid with filters on the left (same layout as the
 * Virral landing's tool catalog). ?goal= picks the group (the sidebar's Research / Create links), ?q= searches.
 */
export default function ToolsPage() {
  const [params, setParams] = useSearchParams();
  const { jobs } = useJobs();
  const [topics, setTopics] = useState<string[]>([]);
  const [playing, setPlaying] = useState<CardTool | null>(null);
  const goal = GOALS.some((g) => g.id === params.get("goal")) ? (params.get("goal") as string) : "";
  const q = params.get("q") ?? "";
  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    setParams(p, { replace: true });
  };

  const needle = fold(q.trim());
  const searched = TOOLS.filter((t) => !needle || HAYSTACK.get(t.skill.id)?.includes(needle));
  const inGoal = searched.filter((t) => !goal || t.goal === goal);
  const shown = inGoal.filter((t) => !topics.length || topics.includes(t.topic));
  const toggle = (id: string) => setTopics((on) => (on.includes(id) ? on.filter((x) => x !== id) : [...on, id]));
  const clear = () => {
    setTopics([]);
    set({ goal: "", q: "" });
  };
  const running = (type: string) => jobs.filter((j) => j.type === type && ACTIVE.has(j.status)).length;

  return (
    <div className="tc tc-app">
      <PageHeader
        crumbs={[{ to: CONTENT, label: "Content" }, { label: "Tools" }]}
        title="Tools"
        description="Pick what you want to do. Each tool opens on its own page and its results are saved in History."
        actions={
          <>
            <Link className="btn" to={`${CONTENT}/competitors`}><Telescope size={16} aria-hidden="true" />Competitors</Link>
            <Link className="btn" to={`${CONTENT}/recipes`}><Workflow size={16} aria-hidden="true" />Combination formula</Link>
          </>
        }
      />

      <div className="tc-body">
        <aside className="tc-side">
          <label className="tc-search">
            <Search aria-hidden="true" />
            <input type="search" value={q} onChange={(e) => set({ q: e.target.value })} placeholder="Find a tool" aria-label="Find a tool" />
            {q && (
              <button type="button" onClick={() => set({ q: "" })} aria-label="Clear search">
                <X aria-hidden="true" />
              </button>
            )}
          </label>

          <h2>{`${shown.length} ${shown.length === 1 ? "result" : "results"}`}</h2>

          <h3>Category</h3>
          <div className="tc-cats">
            {[{ id: "", title: "All" }, ...GOALS].map((g) => (
              <button key={g.id || "all"} type="button" className={goal === g.id ? "tc-cat on" : "tc-cat"} aria-pressed={goal === g.id} onClick={() => set({ goal: g.id })}>
                <span>{g.title}</span>
                <em>{g.id ? searched.filter((t) => t.goal === g.id).length : searched.length}</em>
              </button>
            ))}
          </div>

          <h3>Topic</h3>
          <div className="tc-topics">
            {TOPICS.map((t) => {
              const n = inGoal.filter((x) => x.topic === t.id).length;
              if (!n && !topics.includes(t.id)) return null;
              return (
                <label key={t.id} className="tc-topic">
                  <input type="checkbox" checked={topics.includes(t.id)} onChange={() => toggle(t.id)} />
                  <span>{t.title}</span>
                  <em>{n}</em>
                </label>
              );
            })}
          </div>
        </aside>

        {shown.length ? (
          <ul className="tc-grid">
            {shown.map(({ skill, topicTitle }) => {
              const live = skill.type ? running(skill.type) : 0;
              const badge = skill.status === "soon" ? "Coming soon" : live ? `${live} running` : undefined;
              return (
                <li key={skill.id}>
                  <ToolCard tool={{ skill, topic: topicTitle, badge }} onPlay={setPlaying} />
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="tc-empty">
            <p>{q ? `No tools match “${q}”.` : "No tools match."}</p>
            <button type="button" className="btn small ghost" onClick={clear}>Clear filters</button>
          </div>
        )}
      </div>
      <ToolVideoModal tool={playing} onClose={() => setPlaying(null)} />
    </div>
  );
}
