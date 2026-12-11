// Content inside Virral (VIRRAL-DASHBOARD-SPEC §3.4, §5): a run handed to Skipli Social as a post draft,
// and the "Ideas" on Content home pulled from recent research runs. Pure functions over stored jobs.

const plain = (md) =>
  String(md ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__([^_\s][^_]*?)__/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1 ($2)")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** "## …" sections of a report: { title, body } (text before the first heading is dropped). */
function sections(md) {
  return String(md ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/^(?=## )/m)
    .map((part) => part.match(/^## ([^\n]*)\n([\s\S]*)$/))
    .filter(Boolean)
    .map(([, title, body]) => ({ title: title.trim(), body: body.split(/^---\s*$/m)[0].trim() }));
}

// Written results whose "## …" sections are each one post (write: "Phương án", menu: "Món", clone: "Bài"…).
const POST_SECTIONS = /^(Phương án|Option|Variant|Món|Dish|Bài|Post|Tin|Message|Dịp|Occasion|Bộ|Set)\b/i;

const hashtagsOf = (text) => [...new Set(String(text).match(/(?<![\w/])#[\p{L}\p{N}_]{2,40}/gu) ?? [])].slice(0, 15);

/**
 * The post draft Social opens at /social/posts/new?from=content&run=<id>[&idea=n] (§5):
 * idea n is the n-th post section of a written result, or the n-th idea of a research report.
 */
export function draftOf(job, idea) {
  const n = Number.isInteger(idea) && idea >= 0 ? idea : null;
  const all = sections(job.result);
  const posts = all.filter((s) => POST_SECTIONS.test(s.title));
  let caption;
  if (n != null) caption = RESEARCH_TYPES.has(job.type) ? ideasOfJob(job)[n]?.text : posts[n]?.body;
  if (!caption) caption = (RESEARCH_TYPES.has(job.type) ? ideasOfJob(job)[0]?.text : posts[0]?.body) ?? job.result ?? "";
  caption = plain(caption).replace(/^>\s*(Gốc|Source):.*\n?/im, "").trim();
  const hashtags = hashtagsOf(caption);
  return {
    caption,
    mediaIds: [], // Content files are not in the shared Library yet: Social attaches media itself
    hashtags,
    ...(job.input?.suggestedAt ? { suggestedAt: job.input.suggestedAt } : {}),
    source: { app: "content", runId: job.id, title: job.title },
  };
}

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * "Turn into post" handoff: Social's composer URL with the draft in the query string, because Social cannot
 * read Content's draft endpoint from the browser (another origin, Content's own sign-in). Caption as in
 * draftOf (its hashtags are already inside it), at most 1,500 characters; title at most 120.
 */
export function handoffUrl(social, job, idea) {
  const n = Number.isInteger(idea) && idea >= 0 ? idea : null;
  const draft = draftOf(job, n);
  const research = RESEARCH_TYPES.has(job.type);
  const title = cut(String((research ? job.title : sections(job.result).filter((s) => POST_SECTIONS.test(s.title))[n ?? 0]?.title) || job.title || "").trim(), 120);
  const q = new URLSearchParams({ from: "content", run: job.id });
  if (n != null) q.set("idea", String(n));
  q.set("title", title);
  q.set("caption", cut(draft.caption, 1500));
  return `${String(social).replace(/\/$/, "")}/posts/new?${q.toString().replace(/\+/g, "%20")}`;
}

// Research report sections that hold findings for the owner's own restaurant (Vietnamese and English reports).
const IDEA_HEADINGS = [
  /cơ hội cho quán/i, /ý tưởng.*cho bạn/i, /bài học cho bạn/i, /việc nên làm/i, /khoảng trống/i, /nên học và nên tránh/i, /pattern chung/i,
  /ideas? for you/i, /opportunit/i, /lessons? for you/i, /this week/i, /gaps? you/i, /learn and avoid/i, /common pattern/i,
];
export const RESEARCH_TYPES = new Set(["fb-reels", "watch", "threads", "tiktok", "instagram", "fanpage", "compare", "nearby", "trends", "maps", "yelp", "review-compare"]);

/** One research run's ideas: the bullet points under its idea headings, as plain text. */
export function ideasOfJob(job) {
  const out = [];
  for (const s of sections(job.result)) {
    if (!IDEA_HEADINGS.some((re) => re.test(s.title))) continue;
    for (const line of s.body.split("\n")) {
      const m = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+)/);
      const text = m && plain(m[1]).replace(/\s+/g, " ").trim();
      if (text && text.length >= 20) out.push({ text: text.length > 220 ? `${text.slice(0, 217).trimEnd()}…` : text });
    }
  }
  return out;
}

/** Content home "Ideas": up to `max` findings from the newest finished research runs, at most two per run. */
export function recentIdeas(jobs, max = 5) {
  const out = [];
  const done = jobs.filter((j) => j.status === "done" && RESEARCH_TYPES.has(j.type)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const job of done.slice(0, 12)) {
    ideasOfJob(job).slice(0, 2).forEach((x, i) => out.push({ runId: job.id, idea: i, text: x.text, source: job.title, at: job.finishedAt ?? job.createdAt }));
    if (out.length >= max) break;
  }
  return out.slice(0, max);
}
