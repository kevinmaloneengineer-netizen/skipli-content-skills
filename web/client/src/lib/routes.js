// Where things live inside Virral. Content owns /aisocialmedia/*; Social and Website are separate apps on
// the same domain (getvirral.com/social, /website). VITE_SOCIAL_URL / VITE_WEBSITE_URL point elsewhere
// while the apps are deployed apart.
export const CONTENT = "/aisocialmedia";
// The server imports constants.js too: import.meta.env only exists in the Vite bundle.
const ENV = import.meta.env ?? {};
export const SOCIAL = (ENV.VITE_SOCIAL_URL || "/social").replace(/\/$/, "");
export const WEBSITE = (ENV.VITE_WEBSITE_URL || "/website").replace(/\/$/, "");
/** Apps with a real address in this build. The "/social" and "/website" fallbacks only work once the apps share a domain. */
export const APP_URLS = { social: ENV.VITE_SOCIAL_URL ? SOCIAL : null, website: ENV.VITE_WEBSITE_URL ? WEBSITE : null };

/** A tool's page: /content/tools/<slug> (the slug is the tool's old root path, e.g. "maps"). */
export const toolPath = (slug) => `${CONTENT}/tools/${slug}`;
/** A run's result page (was /jobs/:id). */
/** One competitor's page (its scans and weekly checks). */
export const rivalPath = (key) => `${CONTENT}/competitors/${encodeURIComponent(key)}`;
export const runPath = (id) => `${CONTENT}/runs/${id}`;

/** Social's composer, pre-filled from a Content run (VIRRAL spec §5). `idea` picks one finding of a report. */
// Content's server builds the link (title and caption in the query, see server/virral.mjs handoffUrl) and redirects.
export const turnIntoPost = (runId, idea) => `/api/content/runs/${encodeURIComponent(runId)}/to-social${idea != null ? `?idea=${idea}` : ""}`;

/** Jobs that moved to Social (spec §2.1). Social's pages now live in this app under /aisocialmedia, so these stay inside it. */
export const MOVED_TO_SOCIAL = { schedule: `${CONTENT}/calendar`, inbox: `${CONTENT}/inbox`, review: `${CONTENT}/inbox` };

/** Links that leave this app (Social, Website) must be plain <a href>, not router links. */
export const isExternal = (to) => !to.startsWith(CONTENT) && (to.startsWith(SOCIAL) || to.startsWith(WEBSITE) || /^https?:/.test(to));

// Finished runs the owner has opened (the History badge counts the others). Kept on this device only.
const OPENED_KEY = "virral:content-opened";
export function openedRuns() {
  try {
    return new Set(JSON.parse(localStorage.getItem(OPENED_KEY) ?? "[]"));
  } catch {
    return new Set();
  }
}
export function markRunOpened(id) {
  try {
    const ids = [id, ...[...openedRuns()].filter((x) => x !== id)].slice(0, 300);
    localStorage.setItem(OPENED_KEY, JSON.stringify(ids));
  } catch {
    /* storage blocked */
  }
}
