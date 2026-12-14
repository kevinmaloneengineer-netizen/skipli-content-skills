// Handoff of a finished "Tin tức hôm nay" run to Skipli Social (shared contract, version 1):
// Social opens `${SOCIAL}/posts/import?from=content&run=<id>&token=<token>` and reads, without cookies,
// GET /api/content/runs/<id>/social-batch?token=<token>. The token is "<expiry, unix seconds>.<HMAC>" of
// the run id with a server key, valid 48 hours.

import { createHmac, timingSafeEqual } from "node:crypto";

export const BATCH_HOURS = 48;

const mac = (key, runId, exp) => createHmac("sha256", key).update(`social-batch:${runId}:${exp}`).digest("base64url");

/** A token for this run, valid BATCH_HOURS from now. */
export function signBatch(key, runId, now = Date.now()) {
  const exp = Math.floor(now / 1000) + BATCH_HOURS * 3600;
  return { token: `${exp}.${mac(key, runId, exp)}`, expiresAt: new Date(exp * 1000).toISOString() };
}

/** True when the token was made for this run with this key and has not expired. */
export function checkBatch(key, runId, token, now = Date.now()) {
  const m = String(token ?? "").match(/^(\d{9,11})\.([\w-]{43})$/);
  if (!m) return false;
  const exp = Number(m[1]);
  if (exp * 1000 < now || exp * 1000 > now + (BATCH_HOURS + 1) * 3600_000) return false;
  const want = Buffer.from(mac(key, runId, exp));
  const got = Buffer.from(m[2]);
  return want.length === got.length && timingSafeEqual(want, got);
}

/** The batch Social imports: the posts the owner kept, with absolute image URLs under `base`. */
export function batchOf(job, base) {
  const news = job.news ?? { posts: [] };
  return {
    version: 1,
    runId: job.id,
    kind: "news",
    title: news.title ?? job.title,
    posts: news.posts
      .filter((p) => !p.removed)
      .map((p) => ({
        id: p.id,
        title: p.title,
        caption: p.caption,
        image: p.image?.file ? { url: `${base}/api/public/news-images/${p.image.file}`, width: p.image.width, height: p.image.height, alt: p.image.alt, credit: p.image.credit } : null,
        sources: (p.sources ?? []).map((s) => ({ name: s.name, url: s.url })),
      })),
  };
}
