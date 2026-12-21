import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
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
  return { req, store: app.store, close: () => server.close() };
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
