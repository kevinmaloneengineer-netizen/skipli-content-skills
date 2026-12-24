import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { createApp } from "../server/app.mjs";
import { memoryAdapter } from "../server/store/memory.mjs";

// A 1x1 PNG.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

async function boot() {
  const dataDir = mkdtempSync(path.join(tmpdir(), "skipli-social-test-"));
  const app = await createApp({
    port: 0, host: "127.0.0.1", store: "memory", appPassword: "", accounts: true, signup: true,
    goclaw: { url: "http://127.0.0.1:1", token: "", userId: "system", mock: true, mockDelayMs: 10 },
    agents: { scout: "content-scout", writer: "content-writer" },
    jobs: { concurrency: 1, timeoutMs: 60_000 },
    video: { dataDir, timeoutMs: 60_000, mock: true },
  }, memoryAdapter());
  const server = app.app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const root = `http://127.0.0.1:${server.address().port}`;
  const req = async (method, p, body, cookie) => {
    const r = await fetch(root + p, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const type = r.headers.get("content-type") ?? "";
    return { status: r.status, type, body: type.includes("json") ? await r.json() : null, cookie: r.headers.get("set-cookie")?.split(";")[0] };
  };
  req.root = root;
  return { req, store: app.store, social: app.social, close: () => server.close() };
}

const rpc = (req, cookie, method, ...args) => req("POST", "/api/social/rpc", { method, args }, cookie);

test("Social pages: each account gets its own empty restaurant on the server, uploads are public files", async () => {
  const { req, close } = await boot();
  try {
    assert.equal((await rpc(req, "", "posts.list")).status, 401, "signed out: no Social data");

    const admin = (await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" })).cookie;
    const owner = (await req("POST", "/api/signup", { email: "pho@shop.com", password: "password-1", name: "Lan" })).cookie;
    assert.ok(admin && owner);

    // First visit: the page's first calls arrive together and share one new restaurant.
    const first = await Promise.all(["session.get", "posts.list", "accounts.list", "settings.get", "notifications.list"].map((m) => rpc(req, owner, m)));
    assert.deepEqual(first.map((r) => r.status), [200, 200, 200, 200, 200]);

    // An empty restaurant with the account holder as owner, starter caption templates kept.
    const session = await rpc(req, owner, "session.get");
    assert.equal(session.status, 200);
    assert.equal(session.body.user.role, "owner");
    assert.equal(session.body.user.name, "Lan");
    assert.deepEqual((await rpc(req, owner, "posts.list")).body, []);
    assert.deepEqual((await rpc(req, owner, "accounts.list")).body, []);
    assert.ok((await rpc(req, owner, "templates.list")).body.length > 0);

    // A draft is kept on the server, and only this account sees it.
    const draft = await rpc(req, owner, "posts.create", { caption: "Phở Friday 🍜", media: [], targets: [], options: {}, scheduledAt: null, recurrence: null, campaignId: null }, "draft");
    assert.equal(draft.status, 200, JSON.stringify(draft.body));
    assert.equal((await rpc(req, owner, "posts.list")).body.length, 1);
    assert.equal((await rpc(req, admin, "posts.list")).body.length, 0);

    // Not every method is open, and bad input is refused.
    assert.equal((await rpc(req, owner, "session.switchUser", "u_maya")).status, 400);
    assert.equal((await rpc(req, owner, "access.create", {})).status, 400);

    // An upload is stored on this server and served without a login (Facebook fetches it to post).
    const up = await req("POST", "/api/social/media/upload", { name: "dish.png", type: "image", width: 1, height: 1, sizeBytes: 70, dataUrl: PNG, folderId: null }, owner);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    assert.match(up.body.url, /^\/media\/social\/acct_[\w-]+\/[0-9a-f-]{36}-dish\.png$/);
    const file = await req("GET", up.body.url);
    assert.equal(file.status, 200);
    assert.equal(file.type, "image/png");
    assert.equal((await req("GET", "/media/social/acct_x/..%2f..%2fsession-secret")).status, 404, "no way out of the media folder");
    assert.equal((await req("POST", "/api/social/media/upload", { name: "x.html", type: "image", dataUrl: "data:text/html;base64,PGgxPg==" }, owner)).status, 400);

    // Copying a photo: only this app's own pictures.
    assert.equal((await req("POST", "/api/social/media/import", { url: "https://example.com/a.png", name: "a.png" }, owner)).status, 400);
  } finally {
    close();
  }
});

test("Team: the owner invites by email, the member joins with their own password and works in the owner's restaurant", async () => {
  const { req, store, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "owner@shop.com", password: "password-1", name: "Owner" })).cookie;
    const stranger = (await req("POST", "/api/signup", { email: "other@shop.com", password: "password-1", name: "Other" })).cookie;
    await rpc(req, owner, "posts.create", { caption: "Owner's draft", media: [], targets: [], options: {}, scheduledAt: null, recurrence: null, campaignId: null }, "draft");

    // No mail on this server: the invite comes back as a link for the owner to send.
    assert.equal((await req("POST", "/api/social/team/invite", { email: "bad", role: "staff" }, owner)).status, 400);
    assert.equal((await req("POST", "/api/social/team/invite", { email: "other@shop.com", role: "staff" }, owner)).status, 409, "an email with an account can't be invited");
    const inv = await req("POST", "/api/social/team/invite", { email: "Cook@Shop.com", role: "staff" }, owner);
    assert.equal(inv.status, 200, JSON.stringify(inv.body));
    const token = new URL(inv.body.link).searchParams.get("invite");
    assert.ok(token);
    let team = (await req("GET", "/api/social/team", null, owner)).body;
    assert.deepEqual(team.invites.map((i) => [i.email, i.role]), [["cook@shop.com", "staff"]]);
    assert.equal(team.invites[0].tokenHash, undefined, "the token's hash stays on the server");

    // The link: who invited, then name + password make the account, signed in.
    assert.equal((await req("GET", "/api/invite?token=nope")).status, 404);
    const info = await req("GET", `/api/invite?token=${encodeURIComponent(token)}`);
    assert.equal(info.status, 200);
    assert.equal(info.body.email, "cook@shop.com");
    const joined = await req("POST", "/api/invite/accept", { token, name: "Cook", password: "cook-pass-1" });
    assert.equal(joined.status, 201, JSON.stringify(joined.body));
    assert.deepEqual(joined.body.user.team, { role: "staff" });
    const cook = joined.cookie;
    assert.equal((await req("POST", "/api/invite/accept", { token, name: "Again", password: "cook-pass-1" })).status, 404, "an invite works once");

    // Same restaurant, own name, staff role; staff can't manage the team.
    const me = (await rpc(req, cook, "session.get")).body;
    assert.equal(me.user.role, "staff");
    assert.equal(me.user.name, "Cook");
    assert.deepEqual((await rpc(req, cook, "posts.list")).body.map((p) => p.caption), ["Owner's draft"]);
    assert.equal((await rpc(req, stranger, "posts.list")).body.length, 0);
    assert.equal((await req("GET", "/api/social/team", null, cook)).status, 403);
    team = (await req("GET", "/api/social/team", null, owner)).body;
    assert.deepEqual(team.members.map((m) => [m.name, m.role, m.email]), [["Owner", "owner", "owner@shop.com"], ["Cook", "staff", "cook@shop.com"]]);
    assert.deepEqual(team.invites, []);

    // The member spends the owner's credits and can't top up; their own account has none.
    const ownerUser = store.userByEmail("owner@shop.com");
    const cookUser = store.userByEmail("cook@shop.com");
    assert.equal(cookUser.credits, 0);
    const billing = (await req("GET", "/api/billing", null, cook)).body;
    assert.equal(billing.credits, ownerUser.credits);
    assert.equal(billing.shared, true);
    assert.equal((await req("POST", "/api/billing/checkout", { pack: 0 }, cook)).status, 403);

    // Paid Social AI: out of credits is refused before any AI call (the owner's balance counts).
    await store.updateUser(ownerUser.id, { credits: 0 });
    const out = await req("POST", "/api/social/ai/captions", { request: { prompt: "pho" }, context: {} }, cook);
    assert.equal(out.status, 402);
    assert.equal(out.body.code, "credits");
    assert.match(out.body.error, /chủ quán/);
    // Free: chat is not checked against credits (no AI key in tests: 503, nothing charged).
    await store.updateUser(ownerUser.id, { credits: 5 });
    const plan = await req("POST", "/api/social/ai/plan", { request: { brief: "week" }, context: {} }, owner);
    assert.notEqual(plan.status, 200);
    assert.equal(store.getUser(ownerUser.id).credits, 5, "no answer, no charge");

    // Role change and removal: off the team, signed out, the posts stay.
    const id = team.members[1].id;
    assert.equal((await req("POST", `/api/social/team/members/${id}/role`, { role: "manager" }, owner)).status, 200);
    assert.equal((await rpc(req, cook, "session.get")).body.user.role, "manager");
    assert.equal((await req("POST", `/api/social/team/members/${id}/remove`, {}, owner)).status, 200);
    assert.equal((await rpc(req, cook, "posts.list")).status, 401, "signed out everywhere");
    const after = store.userByEmail("cook@shop.com");
    assert.equal(after.workspaceOf, null);
    assert.equal(after.credits, 0, "no free credits after leaving");
    assert.deepEqual((await req("GET", "/api/social/team", null, owner)).body.members.map((m) => m.role), ["owner"]);
  } finally {
    close();
  }
});

test("Channels: Facebook Pages connected with the old Content button move to Social on the owner's next visit", async () => {
  const saved = { id: process.env.FB_APP_ID, secret: process.env.FB_APP_SECRET };
  process.env.FB_APP_ID = "123";
  process.env.FB_APP_SECRET = "test-secret";
  const { req, store, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "fb@shop.com", password: "password-1", name: "FB" })).cookie;
    // A Page sealed the way server/fbConnect.mjs kept it.
    const key = createHash("sha256").update("skipli-fb-token:test-secret").digest();
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([c.update("PAGE-TOKEN", "utf8"), c.final()]);
    const sealed = [iv, c.getAuthTag(), ct].map((b) => b.toString("base64url")).join(".");
    const user = store.userByEmail("fb@shop.com");
    await store.updateUser(user.id, { fbPages: [{ id: "555", name: "The Noodle House", picture: null, token: sealed }] });

    const accounts = (await rpc(req, owner, "accounts.list")).body;
    assert.deepEqual(accounts.map((a) => [a.platform, a.name, a.status, a.live]), [["facebook", "The Noodle House", "connected", true]]);
    assert.ok(store.getUser(user.id).fbMovedToSocial);
    // Once: disconnecting it in Channels doesn't bring it back.
    assert.equal((await rpc(req, owner, "accounts.list")).body.length, 1);
    // The old Content connect routes are gone.
    assert.equal((await req("GET", "/api/facebook/connect", null, owner)).status, 404);
  } finally {
    close();
    process.env.FB_APP_ID = saved.id;
    process.env.FB_APP_SECRET = saved.secret;
    if (saved.id === undefined) delete process.env.FB_APP_ID;
    if (saved.secret === undefined) delete process.env.FB_APP_SECRET;
  }
});

test("Insights: posts on a connected Facebook Page get their real numbers, read at most once an hour", async () => {
  const saved = { id: process.env.FB_APP_ID, secret: process.env.FB_APP_SECRET };
  process.env.FB_APP_ID = "123";
  process.env.FB_APP_SECRET = "test-secret";
  const realFetch = globalThis.fetch;
  const graphCalls = [];
  // Facebook, faked: one post goes out as 555_777, then its numbers come back (the newest view metric name is refused).
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname !== "graph.facebook.com") return realFetch(url, init);
    graphCalls.push(`${init?.method ?? "GET"} ${u.pathname.replace(/^\/v[\d.]+/, "")}${u.searchParams.get("metric") ? `?${u.searchParams.get("metric")}` : ""}`);
    const reply = (status, data) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
    if (init?.method === "POST" && u.pathname.endsWith("/555/feed")) return reply(200, { id: "555_777" });
    if (u.pathname.endsWith("/555_777")) return reply(200, { shares: { count: 3 }, reactions: { summary: { total_count: 42 } }, comments: { summary: { total_count: 5 } } });
    const metric = u.searchParams.get("metric");
    if (u.pathname.endsWith("/555_777/insights")) {
      const values = { post_impressions: 900, post_total_media_view_unique: 640, post_clicks: 12 };
      if (!(metric in values)) return reply(400, { error: { code: 100, message: "(#100) The value must be a valid insights metric" } });
      return reply(200, { data: [{ name: metric, values: [{ value: values[metric] }] }] });
    }
    return reply(404, { error: { code: 100, message: "Unsupported get request" } });
  };
  const { req, store, social, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "fb@shop.com", password: "password-1", name: "FB" })).cookie;
    const key = createHash("sha256").update("skipli-fb-token:test-secret").digest();
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([c.update("PAGE-TOKEN", "utf8"), c.final()]);
    const sealed = [iv, c.getAuthTag(), ct].map((b) => b.toString("base64url")).join(".");
    const user = store.userByEmail("fb@shop.com");
    await store.updateUser(user.id, { fbPages: [{ id: "555", name: "The Noodle House", picture: null, token: sealed }] });
    const [page] = (await rpc(req, owner, "accounts.list")).body;

    const created = await rpc(req, owner, "posts.create", { caption: "Pho night is back on Friday!", media: [], targets: [{ accountId: page.id, caption: null }], options: {}, scheduledAt: null, recurrence: null, campaignId: null }, "publish");
    assert.equal(created.status, 200, JSON.stringify(created.body));
    let post = (await rpc(req, owner, "posts.get", created.body.id)).body;
    assert.equal(post.status, "published");
    assert.equal(post.targets[0].externalPostId, "555_777");
    assert.equal(post.targets[0].metrics, undefined);

    const report = await social.refreshMetrics();
    assert.equal(report.updated, 1);
    post = (await rpc(req, owner, "posts.get", post.id)).body;
    assert.deepEqual(post.targets[0].metrics, { impressions: 900, reach: 640, likes: 42, comments: 5, shares: 3, saves: 0, clicks: 12 });
    assert.ok(post.targets[0].metricsAt);

    // Read again only after an hour.
    graphCalls.length = 0;
    assert.equal((await social.refreshMetrics()).updated, 0);
    assert.equal(graphCalls.length, 0);
    assert.equal((await social.refreshMetrics({ now: Date.now() + 61 * 60_000 })).updated, 1);
    // Not after 30 days.
    assert.equal((await social.refreshMetrics({ now: Date.now() + 31 * 86_400_000 })).updated, 0);
  } finally {
    globalThis.fetch = realFetch;
    close();
    process.env.FB_APP_ID = saved.id;
    process.env.FB_APP_SECRET = saved.secret;
    if (saved.id === undefined) delete process.env.FB_APP_ID;
    if (saved.secret === undefined) delete process.env.FB_APP_SECRET;
  }
});

/** Sets env vars for one test; returns a function that puts the old values back. */
function withEnv(vars) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
}

/** Goes through a platform's sign-in popup on the server: start (state cookie) → callback. Returns what the popup hands the app. */
async function signInPopup(root, owner, startPath, callbackPath) {
  const start = await fetch(root + startPath, { headers: { cookie: owner }, redirect: "manual" });
  assert.equal(start.status, 302, `start ${startPath}`);
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const stateCookie = start.headers.get("set-cookie").split(";")[0];
  const done = await fetch(`${root}${callbackPath}?code=the-code&state=${encodeURIComponent(state)}`, { headers: { cookie: `${owner}; ${stateCookie}` } });
  const html = await done.text();
  return JSON.parse(html.match(/const data = (\{.*\});/)[1]);
}

const jsonReply = (status, data) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

test("Instagram: connect through Facebook Login, post a photo with a first comment, answer comments from the Inbox, read the numbers", async () => {
  const restore = withEnv({ FB_APP_ID: "123", FB_APP_SECRET: "test-secret", PUBLIC_URL: "https://cdn.example" });
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname !== "graph.facebook.com") return realFetch(url, init);
    const p = u.pathname.replace(/^\/v[\d.]+\//, "");
    const form = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {};
    calls.push({ method: init?.method ?? "GET", path: p, form, query: Object.fromEntries(u.searchParams) });
    if (p === "oauth/access_token") return jsonReply(200, { access_token: "USER-TOKEN" });
    if (p === "me/accounts") return jsonReply(200, { data: [{ id: "555", name: "The Noodle House", access_token: "PAGE-TOKEN", tasks: ["CREATE_CONTENT"], instagram_business_account: { id: "9001", username: "noodlehouse", name: "The Noodle House", followers_count: 1200 } }] });
    if (p === "9001/media") return jsonReply(200, { id: "C1" });
    if (p === "C1") return jsonReply(200, { status_code: "FINISHED" });
    if (p === "9001/media_publish") return jsonReply(200, { id: "M1" });
    if (p === "M1/comments" && init?.method === "POST") return jsonReply(200, { id: "FIRST" });
    if (p === "M1/comments") return jsonReply(200, { data: [
      { id: "IC1", username: "foodie", text: "Looks great!", timestamp: "2026-12-20T10:00:00+0000" },
      { id: "IC2", username: "noodlehouse", text: "Book a table at the link in bio", timestamp: "2026-12-20T09:00:00+0000" },
    ] });
    if (p === "IC1/replies") return jsonReply(200, { id: "R1" });
    if (p === "M1" && u.searchParams.get("fields") === "permalink") return jsonReply(200, { permalink: "https://www.instagram.com/p/abc/" });
    if (p === "M1") return jsonReply(200, { like_count: 30, comments_count: 1 });
    if (p === "M1/insights") {
      const values = { views: 500, reach: 400, saved: 7, shares: 2 };
      const m = u.searchParams.get("metric");
      return m in values ? jsonReply(200, { data: [{ name: m, total_value: { value: values[m] } }] }) : jsonReply(400, { error: { code: 100, message: "bad metric" } });
    }
    return jsonReply(404, { error: { code: 100, message: "Unsupported get request" } });
  };
  const { req, social, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "ig@shop.com", password: "password-1", name: "IG" })).cookie;
    const status = await req("GET", "/api/social/auth/status", null, owner);
    assert.deepEqual(status.body, { facebook: true, instagram: true, threads: false, tiktok: false, google: false });

    const popup = await signInPopup(req.root, owner, "/api/social/auth/facebook/start?for=instagram", "/api/social/auth/facebook/callback");
    assert.equal(popup.ok, true, popup.error);
    assert.equal(popup.platform, "instagram");
    assert.deepEqual(popup.candidates.map((c) => [c.id, c.handle, c.followers, c.live]), [["instagram:9001", "noodlehouse", 1200, true]]);
    const connected = await rpc(req, owner, "accounts.connect", "instagram", ["instagram:9001"]);
    assert.equal(connected.status, 200, JSON.stringify(connected.body));
    const [ig] = (await rpc(req, owner, "accounts.list")).body;
    assert.deepEqual([ig.platform, ig.live, ig.externalId], ["instagram", true, "instagram:9001"]);

    const up = await req("POST", "/api/social/media/upload", { name: "pho.png", type: "image", width: 1, height: 1, sizeBytes: 70, dataUrl: PNG, folderId: null }, owner);
    const created = await rpc(req, owner, "posts.create", {
      caption: "Pho night is back on Friday!",
      media: [{ assetId: up.body.id, url: up.body.url, type: "image", name: "pho.png" }],
      targets: [{ accountId: ig.id, caption: null }],
      options: { instagram: { format: "feed", firstComment: "Book a table at the link in bio" } },
      scheduledAt: null, recurrence: null, campaignId: null,
    }, "publish");
    assert.equal(created.status, 200, JSON.stringify(created.body));
    const post = (await rpc(req, owner, "posts.get", created.body.id)).body;
    assert.equal(post.status, "published", JSON.stringify(post.targets));
    assert.equal(post.targets[0].externalPostId, "M1");
    assert.equal(post.targets[0].externalUrl, "https://www.instagram.com/p/abc/");
    const container = calls.find((c) => c.path === "9001/media");
    assert.equal(container.form.image_url, `https://cdn.example${up.body.url}`, "Instagram fetches the photo from the public URL");
    assert.equal(container.form.caption, "Pho night is back on Friday!");
    assert.equal(calls.find((c) => c.path === "M1/comments" && c.method === "POST").form.message, "Book a table at the link in bio");

    // The Inbox shows people's comments (not the account's own), and a reply goes to Instagram first.
    const inbox = (await rpc(req, owner, "comments.inbox")).body;
    const live = inbox.filter((c) => c.externalId);
    assert.deepEqual(live.map((c) => [c.author, c.text, c.postId]), [["foodie", "Looks great!", post.id]]);
    const replied = await rpc(req, owner, "comments.reply", live[0].id, "Thank you! See you Friday");
    assert.equal(replied.status, 200, JSON.stringify(replied.body));
    assert.equal(replied.body.reply.text, "Thank you! See you Friday");
    assert.equal(calls.find((c) => c.path === "IC1/replies").form.message, "Thank you! See you Friday");
    // Read again later: still one comment, the reply kept.
    const again = (await rpc(req, owner, "comments.list", post.id)).body.filter((c) => c.externalId);
    assert.equal(again.length, 1);
    assert.ok(again[0].reply);

    assert.equal((await social.refreshMetrics()).updated, 1);
    const withNumbers = (await rpc(req, owner, "posts.get", post.id)).body;
    assert.deepEqual(withNumbers.targets[0].metrics, { impressions: 500, reach: 400, likes: 30, comments: 1, shares: 2, saves: 7, clicks: 0 });
  } finally {
    globalThis.fetch = realFetch;
    close();
    restore();
  }
});

test("Threads, TikTok and Google Business: each platform's own sign-in, then posts go out for real", async () => {
  const restore = withEnv({
    THREADS_APP_ID: "th-id", THREADS_APP_SECRET: "th-secret",
    TIKTOK_CLIENT_KEY: "tt-key", TIKTOK_CLIENT_SECRET: "tt-secret",
    GOOGLE_CLIENT_ID: "g-id", GOOGLE_CLIENT_SECRET: "g-secret",
    PUBLIC_URL: "https://cdn.example",
  });
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    const hosts = ["graph.threads.net", "open.tiktokapis.com", "oauth2.googleapis.com", "openidconnect.googleapis.com", "mybusinessaccountmanagement.googleapis.com", "mybusinessbusinessinformation.googleapis.com", "mybusiness.googleapis.com"];
    if (!hosts.includes(u.hostname)) return realFetch(url, init);
    const raw = init?.body ? String(init.body) : "";
    const body = raw.startsWith("{") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
    const auth = new Headers(init?.headers).get("authorization");
    calls.push({ host: u.hostname, method: init?.method ?? "GET", path: u.pathname, query: Object.fromEntries(u.searchParams), body, auth });
    const p = `${u.hostname}${u.pathname}`;
    const ok = (data) => jsonReply(200, data);
    // Threads
    if (p === "graph.threads.net/oauth/access_token") return ok({ access_token: "TH-SHORT", user_id: 77 });
    if (p === "graph.threads.net/access_token") return ok({ access_token: "TH-LONG", expires_in: 60 * 86400 });
    if (p === "graph.threads.net/v1.0/me") return ok({ id: "77", username: "noodlehouse", name: "The Noodle House" });
    if (p === "graph.threads.net/v1.0/77/threads_insights") return ok({ data: [{ name: "followers_count", total_value: { value: 310 } }] });
    if (p === "graph.threads.net/v1.0/77/threads") return ok({ id: "TC1" });
    if (p === "graph.threads.net/v1.0/TC1") return ok({ status: "FINISHED" });
    if (p === "graph.threads.net/v1.0/77/threads_publish") return ok({ id: "TP1" });
    if (p === "graph.threads.net/v1.0/TP1") return ok({ permalink: "https://www.threads.net/@noodlehouse/post/x" });
    // TikTok
    if (p === "open.tiktokapis.com/v2/oauth/token/") return ok({ access_token: "TT", expires_in: 86400, refresh_token: "TR", refresh_expires_in: 31536000, open_id: "oid1" });
    if (p === "open.tiktokapis.com/v2/user/info/") return ok({ data: { user: { open_id: "oid1", display_name: "The Noodle House", username: "noodlehouse", follower_count: 900 } }, error: { code: "ok" } });
    if (p === "open.tiktokapis.com/v2/post/publish/creator_info/query/") return ok({ data: { privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } });
    if (p === "open.tiktokapis.com/v2/post/publish/video/init/") return ok({ data: { publish_id: "pub1" }, error: { code: "ok" } });
    if (p === "open.tiktokapis.com/v2/post/publish/status/fetch/") return ok({ data: { status: "PUBLISH_COMPLETE", publicaly_available_post_id: [123456] }, error: { code: "ok" } });
    // Google: the access token is almost out, so the first post refreshes it.
    if (p === "oauth2.googleapis.com/token") return body.grant_type === "refresh_token" ? ok({ access_token: "G-FRESH", expires_in: 3600 }) : ok({ access_token: "G-OLD", expires_in: 60, refresh_token: "G-REFRESH" });
    if (p === "openidconnect.googleapis.com/v1/userinfo") return ok({ email: "owner@noodle.example", name: "Noodle" });
    if (p === "mybusinessaccountmanagement.googleapis.com/v1/accounts") return ok({ accounts: [{ name: "accounts/1" }] });
    if (p === "mybusinessbusinessinformation.googleapis.com/v1/accounts/1/locations") return ok({ locations: [{ name: "locations/2", title: "The Noodle House", storefrontAddress: { addressLines: ["12 Main St"], locality: "Springfield" } }] });
    if (p === "mybusiness.googleapis.com/v4/accounts/1/locations/2/localPosts") return ok({ name: "accounts/1/locations/2/localPosts/9", searchUrl: "https://local.google.com/place?id=9" });
    return jsonReply(404, { error: { message: `unexpected ${p}` } });
  };
  const { req, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "all@shop.com", password: "password-1", name: "All" })).cookie;
    const status = (await req("GET", "/api/social/auth/status", null, owner)).body;
    assert.deepEqual([status.threads, status.tiktok, status.google], [true, true, true]);

    const th = await signInPopup(req.root, owner, "/api/social/auth/threads/start", "/api/social/auth/threads/callback");
    assert.deepEqual([th.ok, th.signedInAs, th.candidates[0].id, th.candidates[0].followers], [true, "@noodlehouse", "threads:77", 310], th.error);
    const tt = await signInPopup(req.root, owner, "/api/social/auth/tiktok/start", "/api/social/auth/tiktok/callback");
    assert.deepEqual([tt.ok, tt.candidates[0].id, tt.candidates[0].followers], [true, "tiktok:oid1", 900], tt.error);
    const g = await signInPopup(req.root, owner, "/api/social/auth/google/start", "/api/social/auth/google/callback");
    assert.deepEqual([g.ok, g.signedInAs, g.candidates[0].id, g.candidates[0].handle], [true, "owner@noodle.example", "google:accounts/1/locations/2", "12 Main St, Springfield"], g.error);
    // A forged callback (no matching state cookie) is refused.
    const forged = await fetch(`${req.root}/api/social/auth/threads/callback?code=x&state=nope`, { headers: { cookie: owner } });
    assert.match(await forged.text(), /Sign-in expired/);

    for (const [platform, id] of [["threads", "threads:77"], ["tiktok", "tiktok:oid1"], ["google", "google:accounts/1/locations/2"]])
      assert.equal((await rpc(req, owner, "accounts.connect", platform, [id])).status, 200);
    const accounts = (await rpc(req, owner, "accounts.list")).body;
    const acc = Object.fromEntries(accounts.map((a) => [a.platform, a]));
    assert.ok(accounts.every((a) => a.live));

    const up = await req("POST", "/api/social/media/upload", { name: "pho.png", type: "image", width: 1, height: 1, sizeBytes: 70, dataUrl: PNG, folderId: null }, owner);
    const photo = { assetId: up.body.id, url: up.body.url, type: "image", name: "pho.png" };
    const video = { assetId: null, url: up.body.url.replace(/pho\.png$/, "clip.mp4"), type: "video", name: "clip.mp4" };
    const publish = async (accountId, media, options) => {
      const r = await rpc(req, owner, "posts.create", { caption: "Pho night is back on Friday!", media, targets: [{ accountId, caption: null }], options, scheduledAt: null, recurrence: null, campaignId: null }, "publish");
      assert.equal(r.status, 200, JSON.stringify(r.body));
      return (await rpc(req, owner, "posts.get", r.body.id)).body.targets[0];
    };

    const threadsPost = await publish(acc.threads.id, [], { threads: { replyControl: "followers" } });
    assert.deepEqual([threadsPost.status, threadsPost.externalPostId, threadsPost.externalUrl], ["published", "TP1", "https://www.threads.net/@noodlehouse/post/x"], threadsPost.error);
    const container = calls.find((c) => c.path === "/v1.0/77/threads");
    assert.deepEqual([container.body.media_type, container.body.reply_control, container.body.access_token], ["TEXT", "accounts_you_follow", "TH-LONG"]);

    // TikTok: until TikTok reviews the app only "Only me" works, and the person is told so.
    const refused = await publish(acc.tiktok.id, [video], { tiktok: { privacy: "public", allowComments: true, allowDuet: false, allowStitch: false } });
    assert.equal(refused.status, "failed");
    assert.match(refused.error, /only allows private posts/);
    const tiktokPost = await publish(acc.tiktok.id, [video], { tiktok: { privacy: "private", allowComments: false, allowDuet: false, allowStitch: false } });
    assert.deepEqual([tiktokPost.status, tiktokPost.externalPostId], ["published", "123456"], tiktokPost.error);
    const init = calls.find((c) => c.path === "/v2/post/publish/video/init/");
    assert.deepEqual([init.body.post_info.privacy_level, init.body.post_info.disable_comment, init.body.source_info.video_url, init.auth], ["SELF_ONLY", true, `https://cdn.example${video.url}`, "Bearer TT"]);

    const offer = { type: "offer", cta: "NONE", ctaUrl: "https://noodle.example/order", title: "Free spring rolls", startDate: "2026-12-24", endDate: "2026-12-31", couponCode: "ROLLS", terms: "Dine-in only" };
    const googlePost = await publish(acc.google.id, [photo], { google: offer });
    assert.deepEqual([googlePost.status, googlePost.externalUrl], ["published", "https://local.google.com/place?id=9"], googlePost.error);
    const local = calls.find((c) => c.path === "/v4/accounts/1/locations/2/localPosts");
    assert.equal(local.auth, "Bearer G-FRESH", "the almost-expired token was refreshed first");
    assert.deepEqual(local.body.event, { title: "Free spring rolls", schedule: { startDate: { year: 2026, month: 12, day: 24 }, endDate: { year: 2026, month: 12, day: 31 } } });
    assert.deepEqual([local.body.topicType, local.body.offer.couponCode, local.body.media[0].sourceUrl], ["OFFER", "ROLLS", `https://cdn.example${photo.url}`]);

    // Disconnecting forgets the saved sign-in: a post after reconnecting the account without signing in again fails clearly.
    assert.equal((await rpc(req, owner, "accounts.disconnect", acc.threads.id)).status, 200);
    assert.equal((await rpc(req, owner, "accounts.connect", "threads", ["threads:77"])).status, 200);
    const again = (await rpc(req, owner, "accounts.list")).body.find((a) => a.platform === "threads");
    const afterForget = await publish(again.id, [], {});
    assert.equal(afterForget.status, "failed");
    assert.match(afterForget.error, /Reconnect it in Channels/);
  } finally {
    globalThis.fetch = realFetch;
    close();
    restore();
  }
});

test("Publishing: a slow platform doesn't hold up the app; the post finishes in the background", async () => {
  const restore = withEnv({ FB_APP_ID: "123", FB_APP_SECRET: "test-secret", SOCIAL_INLINE_DELIVERY_MS: "200" });
  const realFetch = globalThis.fetch;
  let release;
  const slow = new Promise((r) => (release = r));
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname !== "graph.facebook.com") return realFetch(url, init);
    if (init?.method === "POST" && u.pathname.endsWith("/555/feed")) {
      await slow; // Facebook takes its time
      return jsonReply(200, { id: "555_888" });
    }
    return jsonReply(404, { error: { code: 100, message: "Unsupported get request" } });
  };
  const { req, store, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "slow@shop.com", password: "password-1", name: "Slow" })).cookie;
    const key = createHash("sha256").update("skipli-fb-token:test-secret").digest();
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([c.update("PAGE-TOKEN", "utf8"), c.final()]);
    const sealed = [iv, c.getAuthTag(), ct].map((b) => b.toString("base64url")).join(".");
    await store.updateUser(store.userByEmail("slow@shop.com").id, { fbPages: [{ id: "555", name: "The Noodle House", picture: null, token: sealed }] });
    const [page] = (await rpc(req, owner, "accounts.list")).body;

    const started = Date.now();
    const created = await rpc(req, owner, "posts.create", { caption: "Soup of the day", media: [], targets: [{ accountId: page.id, caption: null }], options: {}, scheduledAt: null, recurrence: null, campaignId: null }, "publish");
    assert.equal(created.status, 200, JSON.stringify(created.body));
    assert.ok(Date.now() - started < 3000, "the request answers while Facebook is still working");
    // The rest of the app still answers meanwhile.
    assert.equal((await rpc(req, owner, "posts.get", created.body.id)).body.status, "publishing");
    assert.equal((await rpc(req, owner, "posts.list")).status, 200);

    release();
    let post;
    for (let i = 0; i < 50; i++) {
      post = (await rpc(req, owner, "posts.get", created.body.id)).body;
      if (post.status !== "publishing") break;
      await new Promise((r) => setTimeout(r, 50));
    }
    assert.equal(post.status, "published");
    assert.equal(post.targets[0].externalPostId, "555_888");
  } finally {
    globalThis.fetch = realFetch;
    close();
    restore();
  }
});

test("Facebook: Reels and stories go out through Facebook's hosted upload; the composer rules match", async () => {
  const restore = withEnv({ FB_APP_ID: "123", FB_APP_SECRET: "test-secret", PUBLIC_URL: "https://cdn.example" });
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname !== "graph.facebook.com" && u.hostname !== "rupload.facebook.com") return realFetch(url, init);
    const p = u.pathname.replace(/^\/(video-upload\/)?v[\d.]+\//, "");
    const form = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {};
    calls.push({ host: u.hostname, path: p, form, headers: Object.fromEntries(new Headers(init?.headers)) });
    if (u.hostname === "rupload.facebook.com") return jsonReply(200, { success: true });
    if (p === "555/video_reels" && form.upload_phase === "start") return jsonReply(200, { video_id: "V1", upload_url: "https://rupload.facebook.com/video-upload/v24.0/V1" });
    if (p === "555/video_reels") return jsonReply(200, { success: true });
    if (p === "555/photos") return jsonReply(200, { id: "PH1" });
    if (p === "555/photo_stories") return jsonReply(200, { success: true, post_id: "555_S1" });
    return jsonReply(404, { error: { code: 100, message: "Unsupported" } });
  };
  const { req, store, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "reel@shop.com", password: "password-1", name: "Reel" })).cookie;
    const key = createHash("sha256").update("skipli-fb-token:test-secret").digest();
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([c.update("PAGE-TOKEN", "utf8"), c.final()]);
    const sealed = [iv, c.getAuthTag(), ct].map((b) => b.toString("base64url")).join(".");
    await store.updateUser(store.userByEmail("reel@shop.com").id, { fbPages: [{ id: "555", name: "The Noodle House", picture: null, token: sealed }] });
    const [page] = (await rpc(req, owner, "accounts.list")).body;
    const up = await req("POST", "/api/social/media/upload", { name: "pho.png", type: "image", width: 1, height: 1, sizeBytes: 70, dataUrl: PNG, folderId: null }, owner);
    const photo = { assetId: up.body.id, url: up.body.url, type: "image", name: "pho.png" };
    const video = { assetId: null, url: up.body.url.replace(/pho\.png$/, "clip.mp4"), type: "video", name: "clip.mp4" };
    const create = (media, format) => rpc(req, owner, "posts.create", { caption: "Hand-pulled noodles, start to finish", media, targets: [{ accountId: page.id, caption: null }], options: { facebook: { format } }, scheduledAt: null, recurrence: null, campaignId: null }, "publish");

    const reel = await create([video], "reel");
    assert.equal(reel.status, 200, JSON.stringify(reel.body));
    const reelTarget = (await rpc(req, owner, "posts.get", reel.body.id)).body.targets[0];
    assert.deepEqual([reelTarget.status, reelTarget.externalUrl], ["published", "https://www.facebook.com/reel/V1"], reelTarget.error);
    const upload = calls.find((x) => x.host === "rupload.facebook.com");
    assert.deepEqual([upload.path, upload.headers.authorization, upload.headers.file_url], ["V1", "OAuth PAGE-TOKEN", `https://cdn.example${video.url}`]);
    const finish = calls.find((x) => x.path === "555/video_reels" && x.form.upload_phase === "finish");
    assert.deepEqual([finish.form.video_state, finish.form.description], ["PUBLISHED", "Hand-pulled noodles, start to finish"]);

    const story = await create([photo], "story");
    const storyTarget = (await rpc(req, owner, "posts.get", story.body.id)).body.targets[0];
    assert.equal(storyTarget.status, "published", storyTarget.error);
    assert.equal(calls.find((x) => x.path === "555/photo_stories").form.photo_id, "PH1");
    assert.equal(calls.find((x) => x.path === "555/photos").form.published, "false");

    // The composer's rules: a Reel is one video, a story one file.
    assert.equal((await create([video, photo], "reel")).status, 400);
    assert.equal((await create([photo, photo], "story")).status, 400);
    assert.equal((await create([photo], "reel")).status, 400);
  } finally {
    globalThis.fetch = realFetch;
    close();
    restore();
  }
});

/** A signed_request the way Meta signs it. */
function signedRequest(secret, data) {
  const payload = Buffer.from(JSON.stringify({ algorithm: "HMAC-SHA256", issued_at: Math.floor(Date.now() / 1000), ...data })).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${sig}.${payload}`;
}

test("Channels: a dead sign-in marks the channel to reconnect; Meta's removal and data deletion requests are honoured", async () => {
  const restore = withEnv({ FB_APP_ID: "123", FB_APP_SECRET: "test-secret", PUBLIC_URL: "https://cdn.example" });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    if (u.hostname !== "graph.facebook.com") return realFetch(url, init);
    const p = u.pathname.replace(/^\/v[\d.]+\//, "");
    if (p === "oauth/access_token") return jsonReply(200, { access_token: "USER-TOKEN" });
    if (p === "me/accounts") return jsonReply(200, { data: [{ id: "555", name: "The Noodle House", access_token: "PAGE-TOKEN", tasks: ["CREATE_CONTENT"], instagram_business_account: { id: "9001", username: "noodlehouse" } }] });
    if (p === "me") return jsonReply(200, { id: "U42" });
    if (p === "555/feed") return jsonReply(400, { error: { code: 190, message: "Error validating access token: The user has not authorized application" } });
    return jsonReply(404, { error: { code: 100, message: "Unsupported" } });
  };
  const { req, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "gone@shop.com", password: "password-1", name: "Gone" })).cookie;
    const popup = await signInPopup(req.root, owner, "/api/social/auth/facebook/start", "/api/social/auth/facebook/callback");
    assert.equal(popup.ok, true, popup.error);
    await rpc(req, owner, "accounts.connect", "facebook", ["facebook:555"]);
    await rpc(req, owner, "accounts.connect", "instagram", ["instagram:9001"]);
    let accounts = (await rpc(req, owner, "accounts.list")).body;
    const page = accounts.find((a) => a.platform === "facebook");

    // Facebook refuses the token: the post fails and the Page shows as needing to be reconnected, with one notification.
    const created = await rpc(req, owner, "posts.create", { caption: "Open late tonight", media: [], targets: [{ accountId: page.id, caption: null }], options: {}, scheduledAt: null, recurrence: null, campaignId: null }, "publish");
    const target = (await rpc(req, owner, "posts.get", created.body.id)).body.targets[0];
    assert.equal(target.status, "failed");
    accounts = (await rpc(req, owner, "accounts.list")).body;
    assert.equal(accounts.find((a) => a.id === page.id).status, "expired");
    const notes = (await rpc(req, owner, "notifications.list")).body.filter((n) => n.type === "account_expired");
    assert.equal(notes.length, 1);
    // A real channel comes back only through Facebook's sign-in, not by flipping its status.
    const flip = await rpc(req, owner, "accounts.reconnect", page.id);
    assert.equal(flip.status, 400);
    assert.match(flip.body.error, /Sign in with Facebook again/);

    // Meta's callbacks: only requests signed with the app secret count.
    const post = (p, body) => fetch(req.root + p, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
    assert.equal((await post("/api/social/hooks/facebook/deauthorize", { signed_request: signedRequest("wrong-secret", { user_id: "U42" }) })).status, 400);
    assert.equal((await post("/api/social/hooks/facebook/deauthorize", { signed_request: signedRequest("test-secret", { user_id: "U42" }) })).status, 200);
    accounts = (await rpc(req, owner, "accounts.list")).body;
    assert.deepEqual(accounts.map((a) => a.status).sort(), ["expired", "expired"], "removing Skipli on Facebook marks both channels");

    const del = await post("/api/social/hooks/facebook/delete", { signed_request: signedRequest("test-secret", { user_id: "U42" }) });
    assert.equal(del.status, 200);
    const { url, confirmation_code } = await del.json();
    assert.match(url, new RegExp(`^https://cdn\\.example/api/social/hooks/facebook/deletion\\?code=${confirmation_code}$`));
    assert.deepEqual((await rpc(req, owner, "accounts.list")).body, [], "the channels are gone");
    const status = await fetch(req.root + new URL(url).pathname + new URL(url).search);
    assert.equal(status.status, 200);
    assert.match(await status.text(), new RegExp(confirmation_code));
  } finally {
    globalThis.fetch = realFetch;
    close();
    restore();
  }
});

test("Inbox: Threads replies and Google reviews come in, and answers go back to Threads and Google", async () => {
  const restore = withEnv({ THREADS_APP_ID: "th-id", THREADS_APP_SECRET: "th-secret", GOOGLE_CLIENT_ID: "g-id", GOOGLE_CLIENT_SECRET: "g-secret", PUBLIC_URL: "https://cdn.example" });
  const realFetch = globalThis.fetch;
  const calls = [];
  const ago = (min) => new Date(Date.now() - min * 60_000).toISOString();
  globalThis.fetch = async (url, init) => {
    const u = new URL(String(url));
    const hosts = ["graph.threads.net", "oauth2.googleapis.com", "openidconnect.googleapis.com", "mybusinessaccountmanagement.googleapis.com", "mybusinessbusinessinformation.googleapis.com", "mybusiness.googleapis.com"];
    if (!hosts.includes(u.hostname)) return realFetch(url, init);
    const raw = init?.body ? String(init.body) : "";
    const body = raw.startsWith("{") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
    calls.push({ method: init?.method ?? "GET", path: u.pathname, body });
    const p = `${u.hostname}${u.pathname}`;
    const ok = (data) => jsonReply(200, data);
    if (p === "graph.threads.net/oauth/access_token") return ok({ access_token: "TH-SHORT", user_id: 77 });
    if (p === "graph.threads.net/access_token") return ok({ access_token: "TH-LONG", expires_in: 60 * 86400 });
    if (p === "graph.threads.net/v1.0/me") return ok({ id: "77", username: "noodlehouse", name: "The Noodle House" });
    if (p === "graph.threads.net/v1.0/77/threads_insights") return ok({ data: [] });
    if (p === "graph.threads.net/v1.0/77/threads") return ok({ id: body.reply_to_id ? "TC9" : "TC1" });
    if (p === "graph.threads.net/v1.0/TC1" || p === "graph.threads.net/v1.0/TC9") return ok({ status: "FINISHED" });
    if (p === "graph.threads.net/v1.0/77/threads_publish") return ok({ id: body.creation_id === "TC9" ? "TP9" : "TP1" });
    if (p === "graph.threads.net/v1.0/TP1/conversation") return ok({ data: [
      { id: "R1", username: "foodie", text: "Yum, what's in the broth?", timestamp: ago(30), replied_to: { id: "TP1" } },
      { id: "R2", username: "noodlehouse", text: "Beef bones, 12 hours!", timestamp: ago(20), replied_to: { id: "R1" } },
      { id: "R3", username: "eater", text: "Open on Sunday?", timestamp: ago(10), replied_to: { id: "TP1" } },
    ] });
    if (p === "graph.threads.net/v1.0/TP1") return ok({ permalink: "https://www.threads.net/@noodlehouse/post/x" });
    if (p === "oauth2.googleapis.com/token") return ok({ access_token: "G", expires_in: 3600, refresh_token: "GR" });
    if (p === "openidconnect.googleapis.com/v1/userinfo") return ok({ email: "owner@noodle.example" });
    if (p === "mybusinessaccountmanagement.googleapis.com/v1/accounts") return ok({ accounts: [{ name: "accounts/1" }] });
    if (p === "mybusinessbusinessinformation.googleapis.com/v1/accounts/1/locations") return ok({ locations: [{ name: "locations/2", title: "The Noodle House" }] });
    if (p === "mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews") return ok({ reviews: [
      { name: "accounts/1/locations/2/reviews/rv1", reviewer: { displayName: "Sam" }, starRating: "TWO", comment: "Waited 40 minutes.", createTime: ago(120) },
      { name: "accounts/1/locations/2/reviews/rv2", reviewer: { isAnonymous: true }, starRating: "FIVE", comment: "Best pho in town", createTime: ago(600), reviewReply: { comment: "Thank you!", updateTime: ago(500) } },
    ] });
    if (p === "mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews/rv1/reply") return ok({ comment: body.comment });
    return jsonReply(404, { error: { message: `unexpected ${p}` } });
  };
  const { req, close } = await boot();
  try {
    await req("POST", "/api/setup", { email: "boss@example.com", password: "admin-pass-1" });
    const owner = (await req("POST", "/api/signup", { email: "inbox@shop.com", password: "password-1", name: "Inbox" })).cookie;
    assert.equal((await signInPopup(req.root, owner, "/api/social/auth/threads/start", "/api/social/auth/threads/callback")).ok, true);
    assert.equal((await signInPopup(req.root, owner, "/api/social/auth/google/start", "/api/social/auth/google/callback")).ok, true);
    await rpc(req, owner, "accounts.connect", "threads", ["threads:77"]);
    await rpc(req, owner, "accounts.connect", "google", ["google:accounts/1/locations/2"]);
    const threads = (await rpc(req, owner, "accounts.list")).body.find((a) => a.platform === "threads");
    const created = await rpc(req, owner, "posts.create", { caption: "Pho Friday", media: [], targets: [{ accountId: threads.id, caption: null }], options: {}, scheduledAt: null, recurrence: null, campaignId: null }, "publish");
    assert.equal((await rpc(req, owner, "posts.get", created.body.id)).body.status, "published");

    const inbox = (await rpc(req, owner, "comments.inbox")).body.filter((c) => c.externalId);
    const by = (author) => inbox.find((c) => c.author === author);
    assert.deepEqual([by("foodie").text, by("foodie").reply?.text, by("foodie").postId], ["Yum, what's in the broth?", "Beef bones, 12 hours!", created.body.id]);
    assert.equal(by("eater").reply, null);
    assert.equal(by("noodlehouse"), undefined, "the profile's own answers aren't in the Inbox");
    assert.deepEqual([by("Sam").kind, by("Sam").rating, by("Sam").postId], ["review", 2, null]);
    assert.deepEqual([by("A Google user").rating, by("A Google user").reply?.text], [5, "Thank you!"]);

    const toThreads = await rpc(req, owner, "comments.reply", by("eater").id, "Yes, 11am to 9pm!");
    assert.equal(toThreads.status, 200, JSON.stringify(toThreads.body));
    const reply = calls.find((c) => c.path === "/v1.0/77/threads" && c.body.reply_to_id);
    assert.deepEqual([reply.body.reply_to_id, reply.body.text], ["R3", "Yes, 11am to 9pm!"]);
    assert.ok(calls.some((c) => c.path === "/v1.0/77/threads_publish" && c.body.creation_id === "TC9"));

    const toGoogle = await rpc(req, owner, "comments.reply", by("Sam").id, "Sorry about the wait, Sam. Next bowl is on us.");
    assert.equal(toGoogle.status, 200, JSON.stringify(toGoogle.body));
    const put = calls.find((c) => c.method === "PUT");
    assert.deepEqual([put.path, put.body.comment], ["/v4/accounts/1/locations/2/reviews/rv1/reply", "Sorry about the wait, Sam. Next bowl is on us."]);
  } finally {
    globalThis.fetch = realFetch;
    close();
    restore();
  }
});
