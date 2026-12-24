// Skipli Social inside this server: its routes under /api/social, its uploaded files under /media/social,
// and the job that publishes scheduled posts. The Social code is TypeScript shared with the browser
// (client/src/social); Node runs it directly (./loader.mjs fills in its import paths).
//
// Who is calling comes from this app's own sign-in (req.user): every owner account has its own restaurant,
// made empty on the first visit, and the account holder is its owner. Team members (invited by email,
// server/team.mjs) work in their owner's restaurant under their own name and role.
import "./loader.mjs";
import { existsSync } from "node:fs";
import { hueOf, memberId } from "../team.mjs";

const PUBLISH_EVERY_MS = 5 * 60_000;
/** Real post numbers (Facebook) are read every 3rd publisher run; each post at most once an hour. */
const METRICS_EVERY_RUNS = 3;

/** The restaurant of an account (one per account). */
export const restaurantOf = (user) => `acct_${String(user.id).replace(/[^\w-]/g, "_")}`;

/**
 * @param {{ db: import("firebase-admin/firestore").Firestore | null, prefix: string, dataDir: string,
 *   store?: object, billing?: object | null, fb?: object | null }} opts
 *   db: the app's Firestore (null with STORE=memory: files under dataDir/social)
 *   store: the app's accounts (team members find their owner), billing: credits for the paid AI actions,
 *   fb: the Content Facebook connect, whose Pages move to Channels on the owner's next visit
 */
export async function createSocial({ db, prefix, dataDir, store = null, billing = null, fb = null }) {
  const { configureSocial } = await import("./config.ts");
  configureSocial({ db, prefix: `${prefix}social_`, dataDir });
  const [{ route }, { toRequest, sendResponse }, { attachSession }, { ensureRestaurant, withRestaurant, OWNER_ID }, { mediaFilePath }] = await Promise.all([
    import("./routes.ts"),
    import("./node.ts"),
    import("./session.ts"),
    import("./data/restaurants.ts"),
    import("./data/media.ts"),
  ]);

  const nameOf = (owner) => owner.lead?.restaurant || owner.restaurant || owner.name || "";
  /** Team members already in their restaurant's people list, by what they look like (this process). */
  const synced = new Map();

  /** A team member as a person in the owner's restaurant (name and role kept up to date). */
  async function syncMember(owner, user) {
    const r = restaurantOf(owner);
    const id = memberId(user);
    const key = `${user.name}|${user.teamRole}`;
    if (synced.get(`${r}/${id}`) === key) return;
    await ensureRestaurant(r, nameOf(owner), owner.name || "");
    await withRestaurant(r, (core) => core.syncMember({ id, name: user.name || user.email || "Team member", role: user.teamRole === "manager" ? "manager" : "staff", avatarHue: hueOf(id) }));
    synced.set(`${r}/${id}`, key);
  }
  async function removeMember(owner, user) {
    const r = restaurantOf(owner);
    const id = memberId(user);
    synced.delete(`${r}/${id}`);
    await withRestaurant(r, (core) => core.removeMember(id));
  }

  /** Pages connected with the old Content "Kết nối Facebook": once per account, they become channels here. */
  const moving = new Map();
  function adoptOldFacebook(user, r) {
    if (!fb || !store || !user.fbPages?.length || user.fbMovedToSocial) return Promise.resolve();
    let p = moving.get(user.id);
    if (!p) {
      p = (async () => {
        const { adoptFacebookPages } = await import("./meta/facebook.ts");
        const n = await adoptFacebookPages(r, OWNER_ID, fb.pageTokens(user));
        await store.updateUser(user.id, { fbMovedToSocial: new Date().toISOString() });
        if (n) console.log(`[social] ${r}: ${n} Facebook Page(s) moved to Channels`);
      })()
        .catch((e) => console.error(`[social] ${r}: moving Facebook Pages failed: ${e.message}`)) // tried again next visit
        .finally(() => moving.delete(user.id));
      moving.set(user.id, p);
    }
    return p;
  }

  /** check/charge for the paid AI actions (server/social/ai/http.ts); nothing when credits aren't on. */
  const creditsFor = (user) =>
    billing && {
      check: (kind) => billing.check(user, kind),
      charge: (kind) => billing.charge(store?.getUser(user.id) ?? user, kind),
    };

  /** Express handler for /api/social/*. Mount it before any body parser: the Social code reads the body itself. */
  async function api(req, res, next) {
    try {
      if (!req.user) return res.status(401).json({ error: "Please sign in again.", code: "unauthenticated" });
      const member = !!req.user.workspaceOf;
      const owner = member ? store?.getUser(req.user.workspaceOf) : req.user;
      if (!owner || owner.disabled) return res.status(401).json({ error: "You’re no longer on this team. Ask the owner to invite you again.", code: "unauthenticated" });
      const r = restaurantOf(owner);
      await ensureRestaurant(r, nameOf(owner), owner.name || "");
      if (member) await syncMember(owner, req.user);
      else await adoptOldFacebook(req.user, r);
      const request = await toRequest(req);
      attachSession(request, { r, u: member ? memberId(req.user) : OWNER_ID, self: `http://127.0.0.1:${req.socket.localPort}`, credits: creditsFor(req.user) || undefined });
      await sendResponse(await route(`/api${req.path}`, request), res);
    } catch (e) {
      next(e);
    }
  }

  /** /api/social/hooks/:platform/:action: removal and data deletion requests from Meta (public, signed by Meta). */
  async function hooks(req, res, next) {
    try {
      const { handleHook } = await import("./platforms/hooks.ts");
      await sendResponse(await handleHook(req.params.platform, req.params.action, await toRequest(req)), res);
    } catch (e) {
      next(e);
    }
  }

  /** GET /media/social/:restaurant/:file: an uploaded photo or video (public: platforms fetch them). */
  function media(req, res) {
    const file = mediaFilePath(req.params.restaurant, req.params.file);
    if (!file || !existsSync(file)) return res.status(404).send("Not found");
    res.set({ "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable" }).sendFile(file, { dotfiles: "allow" });
  }

  let timer = null;
  /** Reads the real numbers of posts on connected Facebook Pages (Insights, post page). */
  async function refreshMetrics(opts) {
    const { refreshMetricsEverywhere } = await import("./jobs/refreshMetrics.ts");
    return refreshMetricsEverywhere(opts);
  }

  /**
   * Publishes due posts for every restaurant every few minutes, and now and then reads the numbers
   * of posts already out (one server process: see store/index.mjs).
   */
  function startPublisher() {
    if (timer) return;
    let runs = 0;
    const run = async () => {
      try {
        const { publishDueEverywhere } = await import("./jobs/publishDue.ts");
        await publishDueEverywhere();
      } catch (e) {
        console.error("[publish-due] failed:", e);
      }
      if (runs++ % METRICS_EVERY_RUNS === 0) await refreshMetrics().catch((e) => console.error("[post-metrics] failed:", e));
    };
    timer = setInterval(run, PUBLISH_EVERY_MS);
    timer.unref();
    setTimeout(run, 30_000).unref();
  }

  return { api, media, hooks, startPublisher, refreshMetrics, syncMember, removeMember };
}
