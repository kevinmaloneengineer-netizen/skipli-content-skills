import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { createApp } from "../server/app.mjs";
import { memoryAdapter } from "../server/store/memory.mjs";
import { articleText, captionOf, creditOf, groupStories, outletName, parseRss, rankGroups, reputable, shortHeadline } from "../server/news.mjs";
import { batchOf, checkBatch, signBatch } from "../server/socialBatch.mjs";
import { buildJob } from "../server/prompts.mjs";

const config = {
  port: 0, host: "127.0.0.1", store: "memory", appPassword: "",
  goclaw: { url: "http://127.0.0.1:1", token: "", userId: "system", mock: true, mockDelayMs: 30 },
  agents: { scout: "content-scout", writer: "content-writer" },
  jobs: { concurrency: 1, timeoutMs: 60_000 },
};

test("news: RSS items, Google News titles lose the ' - Outlet' tail and keep the outlet", () => {
  const xml = `<rss><channel>
    <item><title>Quake hits northern Japan - Reuters</title><link>https://news.google.com/rss/articles/abc</link><pubDate>Mon, 14 Dec 2026 08:00:00 GMT</pubDate><source url="https://www.reuters.com">Reuters</source></item>
    <item><title><![CDATA[EU leaders meet &amp; talk]]></title><link>https://www.bbc.com/news/world-1</link><description>&lt;p&gt;Leaders met.&lt;/p&gt;</description></item>
  </channel></rss>`;
  const items = parseRss(xml, "BBC");
  assert.equal(items[0].title, "Quake hits northern Japan");
  assert.equal(items[0].outlet, "Reuters");
  assert.equal(items[0].google, true);
  assert.equal(items[1].title, "EU leaders meet & talk");
  assert.equal(items[1].outlet, "BBC");
  assert.equal(items[1].summary, "Leaders met.");
  assert.equal(outletName("https://apnews.com/article/x"), "AP");
});

test("news: the same story across outlets is one group, ranked by how many outlets cover it", () => {
  const items = [
    { title: "Strong earthquake shakes northern Japan", outlet: "BBC", published: 3 },
    { title: "Pope visits Lebanon", outlet: "AP", published: 5 },
    { title: "Earthquake of magnitude 6.8 shakes northern Japan, no tsunami", outlet: "Reuters", published: 2 },
    { title: "Northern Japan earthquake: what we know", outlet: "The Guardian", published: 1 },
  ];
  const groups = rankGroups(groupStories(items));
  assert.equal(groups.length, 2);
  assert.deepEqual(groups[0].outlets.sort(), ["BBC", "Reuters", "The Guardian"]);
});

test("news: article text keeps paragraphs, drops scripts, menus and short lines", () => {
  const html = `<html><nav><p>Home World Business Sport and much more navigation text that is long enough</p></nav><article>
    <p>Short.</p><script>var x = "<p>not this</p>"</script>
    <p>The earthquake struck at 2:15 a.m. local time, the Japan Meteorological Agency said in a statement.</p>
    <p>No tsunami warning was issued, and there were no immediate reports of serious damage.</p></article></html>`;
  const text = articleText(html);
  assert.match(text, /Japan Meteorological Agency/);
  assert.match(text, /No tsunami warning/);
  assert.doesNotMatch(text, /navigation|not this|Short\./);
});

test("news: caption = hook + facts, as-of line when developing, Source, photo credit, 3 to 5 hashtags", () => {
  const caption = captionOf(
    { hook: "A strong earthquake shook northern Japan.", emoji: "🌏", facts: ["No tsunami warning was issued."], developing: true, hashtags: ["Japan", "#earthquake", "#breaking news", "#x", "#y"] },
    { sources: ["Reuters", "BBC"], credit: "Photo: A. Person / CC BY 2.0 via Wikimedia Commons", now: Date.parse("2026-12-14T15:00:00Z") },
  );
  const lines = caption.split("\n");
  assert.equal(lines[0], "A strong earthquake shook northern Japan. 🌏");
  assert.equal(lines[1], "No tsunami warning was issued.");
  assert.match(lines[2], /As of Dec 14/);
  assert.ok(lines.includes("Source: Reuters, BBC"));
  assert.ok(lines.includes("Photo: A. Person / CC BY 2.0 via Wikimedia Commons"));
  assert.equal(creditOf({ source: "Wikimedia Commons", author: "A", license: "CC0" }), "Photo: A / CC0 via Wikimedia Commons (File photo)");
  const tags = lines.at(-1).split(" ");
  assert.deepEqual(tags.slice(0, 2), ["#worldnews", "#news"]);
  assert.ok(tags.length >= 3 && tags.length <= 5);
  assert.ok(tags.includes("#breakingnews"));
  assert.equal(shortHeadline("x ".repeat(60)).length <= 71, true);
  assert.equal(creditOf({ source: "Pexels", author: "Jo", illustrative: true }), "Photo: Jo / Pexels (Illustrative)");
});

test("news: only reputable outlets (or the owner's own sources) are read and cited; a fact repeating the hook is dropped", () => {
  assert.ok(reputable("https://www.yahoo.com/news/world/articles/x.html"));
  assert.ok(reputable("https://uk.news.yahoo.com/x"));
  assert.ok(reputable("https://www.cbc.ca/news/world/x"));
  assert.ok(!reputable("https://www.ntd.com/x.html"));
  assert.ok(!reputable("https://www.tbsnews.net/x"));
  assert.ok(reputable("https://www.tbsnews.net/x", ["tbsnews.net"]));
  const caption = captionOf({ hook: "A quake in Gansu killed at least 39 people.", facts: ["At least 39 people were killed in Gansu quake.", "Rescue teams were sent."] }, { sources: ["AP", "BBC"] });
  assert.deepEqual(caption.split("\n").slice(0, 2), ["A quake in Gansu killed at least 39 people.", "Rescue teams were sent."]);
});

test("news: job input, 1 to 5 posts, sources checked, a pasted link means one post", () => {
  const a = buildJob("news", { count: 3, sources: "reuters.com/world\nhttps://www.bbc.com/news/world/" });
  assert.deepEqual(a.input, { count: 3, sources: ["reuters.com/world", "www.bbc.com/news/world"], url: "" });
  assert.throws(() => buildJob("news", { count: 6 }), /1 đến 5/);
  assert.throws(() => buildJob("news", { sources: "not a site" }), /không hợp lệ/);
  const b = buildJob("news", { count: 4, url: "https://www.bbc.com/news/articles/x" });
  assert.equal(b.input.count, 1);
  assert.equal(b.input.url, "https://www.bbc.com/news/articles/x");
});

test("social batch token: right run and key only, expires after 48 hours", () => {
  const key = Buffer.from("k".repeat(32));
  const id = "11111111-2222-3333-4444-555555555555";
  const now = Date.parse("2026-12-14T00:00:00Z");
  const { token, expiresAt } = signBatch(key, id, now);
  assert.equal(expiresAt, "2026-12-16T00:00:00.000Z");
  assert.ok(checkBatch(key, id, token, now + 47 * 3600_000));
  assert.ok(!checkBatch(key, id, token, now + 49 * 3600_000));
  assert.ok(!checkBatch(key, id.replace("1", "9"), token, now));
  assert.ok(!checkBatch(Buffer.from("x".repeat(32)), id, token, now));
  assert.ok(!checkBatch(key, id, "", now));
  const batch = batchOf({ id, title: "t", news: { title: "Today's news · Dec 14", posts: [{ id: "p1", title: "A", caption: "c", image: { file: `${id}-n1.png`, width: 1080, height: 1350, alt: "a", credit: "Photo: x" }, sources: [{ name: "AP", url: "https://apnews.com" }] }, { id: "p2", title: "B", caption: "d", image: null, sources: [], removed: true }] } }, "https://content.example");
  assert.deepEqual(batch, { version: 1, runId: id, kind: "news", title: "Today's news · Dec 14", posts: [{ id: "p1", title: "A", caption: "c", image: { url: `https://content.example/api/public/news-images/${id}-n1.png`, width: 1080, height: 1350, alt: "a", credit: "Photo: x" }, sources: [{ name: "AP", url: "https://apnews.com" }] }] });
});

test("news run (demo mode) → signed batch for Social: CORS, 401 / 404 / 409, removed posts left out, public images", async () => {
  const { app } = await createApp(config, memoryAdapter());
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body) => {
    const res = await fetch(base + p, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  };
  try {
    const job = (await call("POST", "/api/jobs", { type: "news", input: { count: 3 } })).body.job;
    assert.equal((await call("GET", `/api/content/runs/${job.id}/social-token`)).status, 409); // not finished yet
    let done;
    for (let i = 0; i < 200; i++) {
      done = (await call("GET", `/api/jobs/${job.id}`)).body.job;
      if (!["queued", "running"].includes(done.status)) break;
      await sleep(100);
    }
    assert.equal(done.status, "done", done.error);
    assert.equal(done.news.posts.length, 3);

    const { token } = (await call("GET", `/api/content/runs/${job.id}/social-token`)).body;
    const ok = await call("GET", `/api/content/runs/${job.id}/social-batch?token=${token}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("access-control-allow-origin"), "*");
    assert.equal(ok.body.version, 1);
    assert.equal(ok.body.kind, "news");
    assert.equal(ok.body.runId, job.id);
    assert.equal(ok.body.posts.length, 3);
    const post = ok.body.posts[0];
    assert.deepEqual(Object.keys(post).sort(), ["caption", "id", "image", "sources", "title"]);
    assert.match(post.caption, /Source: /);
    assert.equal(post.image.width, 1080);
    assert.equal(post.image.height, 1350);

    // The image is public (Facebook fetches it later), a PNG of 1080x1350.
    const img = await fetch(post.image.url.replace(/^https?:\/\/[^/]+/, base));
    assert.equal(img.status, 200);
    const png = Buffer.from(await img.arrayBuffer());
    assert.equal(png.readUInt32BE(16), 1080);
    assert.equal(png.readUInt32BE(20), 1350);

    const bad = await call("GET", `/api/content/runs/${job.id}/social-batch?token=123.${"a".repeat(43)}`);
    assert.equal(bad.status, 401);
    assert.equal(bad.headers.get("access-control-allow-origin"), "*");
    assert.ok(bad.body.error);
    const other = "00000000-0000-4000-8000-000000000000";
    assert.equal((await call("GET", `/api/content/runs/${other}/social-batch?token=${token}`)).status, 401); // a token is for one run only
    const pre = await fetch(`${base}/api/content/runs/${job.id}/social-batch`, { method: "OPTIONS" });
    assert.equal(pre.status, 204);

    // Removing a post leaves it out of the batch; putting it back brings it back.
    assert.equal((await call("PUT", `/api/jobs/${job.id}/news/p2`, { removed: true })).status, 200);
    assert.deepEqual((await call("GET", `/api/content/runs/${job.id}/social-batch?token=${token}`)).body.posts.map((p) => p.id), ["p1", "p3"]);
    await call("PUT", `/api/jobs/${job.id}/news/p2`, { removed: false });
    assert.equal((await call("GET", `/api/content/runs/${job.id}/social-batch?token=${token}`)).body.posts.length, 3);
    assert.equal((await call("PUT", `/api/jobs/${job.id}/news/p9`, { removed: true })).status, 404);
  } finally {
    server.close();
  }
});
