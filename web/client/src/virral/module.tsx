// Skipli Content as a Virral module (VIRRAL-DASHBOARD-SPEC §6). The shell reads this one object to build
// the sidebar, the "+ Create" menu, cross-app search, the Virral home grid and the assistant's tools.
import { useEffect, useState } from "react";

import { Link } from "react-router-dom";
import { Clock, Home, Lightbulb, Loader, PenLine, Sparkles, Telescope, Video } from "lucide-react";
import { api } from "../lib/api.ts";
import type { VirralModule } from "./shared/module.ts";
import { ACTIVE, CONTENT_TOOLS, STATUS, skillByType } from "../lib/constants.js";
import { CONTENT, openedRuns, runPath, toolPath, turnIntoPost } from "../lib/routes.js";
import { CARD } from "../components/ui.ts";
import { cx } from "../lib/cx.ts";

/** A home widget card: titled list. */
const WIDGET = "p-4 [&_h2]:mx-0 [&_h2]:mt-0 [&_h2]:mb-2.5 [&_h2]:flex [&_h2]:items-center [&_h2]:gap-2 [&_h2]:[font:600_15px_var(--font-sans)] [&_ul]:m-0 [&_ul]:grid [&_ul]:list-none [&_ul]:gap-2.5 [&_ul]:p-0 [&_li]:flex [&_li]:items-center [&_li]:justify-between [&_li]:gap-2.5 [&_li]:text-[14px] [&_li_p]:m-0";

const jobs = (limit: number) => api(`/jobs?limit=${limit}`).then((d) => d.jobs ?? [], () => []);
const recentIdeas = () => api("/content/ideas").then((d) => d.ideas ?? [], () => []);

/** Overview widget (md): "Ideas from your research", each one click from a Social draft. */
function IdeasWidget() {
  const [ideas, setIdeas] = useState<any>(null);
  useEffect(() => {
    recentIdeas().then(setIdeas);
  }, []);
  if (!ideas?.length) return null;
  return (
    <section className={cx(CARD, WIDGET)}>
      <h2><Lightbulb size={16} aria-hidden="true" />Ý tưởng từ nghiên cứu của bạn</h2>
      <ul>
        {ideas.slice(0, 3).map((x: any) => (
          <li key={`${x.runId}-${x.idea}`}>
            <p>{x.text}</p>
            <a className="btn small primary" href={turnIntoPost(x.runId, x.idea)}>Biến thành bài đăng</a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Overview widget (sm): "Running now", the Content runs still working. */
function RunningWidget() {
  const [list, setList] = useState<any>(null);
  useEffect(() => {
    jobs(50).then((all) => setList(all.filter((j: any) => ACTIVE.has(j.status))));
  }, []);
  if (!list?.length) return null;
  return (
    <section className={cx(CARD, WIDGET)}>
      <h2><Loader size={16} aria-hidden="true" />Đang chạy</h2>
      <ul>
        {list.slice(0, 4).map((j: any) => (
          <li key={j.id}><Link to={runPath(j.id)}>{j.title}</Link><small>{STATUS[j.status as keyof typeof STATUS]}</small></li>
        ))}
      </ul>
    </section>
  );
}

const contentModule: VirralModule = {
  id: "content",
  name: "Content",
  icon: PenLine,
  basePath: CONTENT,
  nav: [
    { label: "Trang chủ", to: CONTENT, icon: Home },
    { label: "Nghiên cứu", to: `${CONTENT}/tools?goal=research`, icon: Telescope },
    { label: "Tạo nội dung", to: `${CONTENT}/tools?goal=create`, icon: Sparkles },
    {
      label: "Lịch sử",
      to: `${CONTENT}/history`,
      icon: Clock,
      // runs that are ready and not yet opened
      badge: async () => {
        const opened = openedRuns();
        return (await jobs(50)).filter((j: any) => j.status === "done" && !opened.has(j.id)).length;
      },
    },
  ],
  create: [
    { label: "Nghiên cứu đối thủ", to: `${CONTENT}/tools?goal=research`, icon: Telescope },
    { label: "Nội dung AI", to: toolPath("write"), icon: PenLine },
    { label: "Video AI", to: toolPath("video"), icon: Video },
  ],
  overviewWidgets: [
    { id: "content-ideas", size: "md", Component: IdeasWidget },
    { id: "content-running", size: "sm", Component: RunningWidget },
  ],
  /** Cross-app search: tools by name, then the owner's runs. */
  async search(q: any) {
    const needle = String(q ?? "").trim().toLowerCase();
    if (!needle) return [];
    const tools = CONTENT_TOOLS.filter((s) => `${s.title} ${s.short} ${s.pitch}`.toLowerCase().includes(needle))
      .slice(0, 5)
      .map((s) => ({ title: s.title, subtitle: s.short, to: s.path }));
    const runs = (await jobs(200))
      .filter((j: any) => j.title?.toLowerCase().includes(needle))
      .slice(0, 5)
      .map((j: any) => ({ title: j.title, subtitle: skillByType(j.type)?.title, to: runPath(j.id) }));
    return [...tools, ...runs];
  },
  /** Finished runs, newest first, for the shell's bell. */
  notifications: async () =>
    (await jobs(20))
      .filter((j: any) => j.status === "done" || j.status === "failed")
      .map((j: any) => ({ id: `content:${j.id}`, app: "content" as const, title: j.title, status: j.status === "done" ? ("success" as const) : ("danger" as const), at: j.finishedAt ?? j.createdAt, to: runPath(j.id) })),
  /** What the one shell assistant can do in Content. The server checks credits on every run. */
  assistantTools: [
    {
      name: "run_content_tool",
      description: "Start a Skipli Content tool (competitor scan, review analysis, writing, video…) and return the run id.",
      parameters: { type: "object", properties: { type: { type: "string", enum: CONTENT_TOOLS.map((s) => s.type).filter(Boolean) }, input: { type: "object" } }, required: ["type", "input"] },
      run: (args) => {
        const { type, input } = args as { type: string; input: Record<string, unknown> };
        return api("/jobs", { method: "POST", body: { type, input } }).then(({ job }) => ({ runId: job.id, to: runPath(job.id) }));
      },
    },
    {
      name: "list_recent_findings",
      description: "Ideas found in the restaurant's recent competitor research, each with the run it came from.",
      parameters: { type: "object", properties: {} },
      run: () => recentIdeas(),
    },
    {
      name: "draft_post_from_run",
      description: "A Social post draft (caption, hashtags, source) from a finished Content run.",
      parameters: { type: "object", properties: { runId: { type: "string" }, idea: { type: "number" } }, required: ["runId"] },
      run: (args) => {
        const { runId, idea } = args as { runId: string; idea?: number };
        return api(`/content/runs/${encodeURIComponent(runId)}/draft${idea != null ? `?idea=${idea}` : ""}`);
      },
    },
  ],
};

export default contentModule;
