import { test } from "node:test";
import assert from "node:assert/strict";
import { draftOf, ideasOfJob, recentIdeas } from "../server/virral.mjs";

const written = { id: "w1", type: "write", title: "Phở tối thứ 6", status: "done", createdAt: "2026-12-09T10:00:00Z", result: "Lời mở\n## Phương án 1: Ngắn\n**Phở** nóng tối nay #pho #hanoi\n---\nghi chú\n## Phương án 2: Dài\nBài thứ hai" };
const research = { id: "r1", type: "fb-reels", title: "Quét reel", status: "done", createdAt: "2026-12-10T10:00:00Z", result: "## Pattern chung\n- Quay cận cảnh món trong 3 giây đầu để giữ người xem\n- ngắn\n## Bài học cho bạn\n1. Đăng lúc 7 giờ tối khi khách đang tìm chỗ ăn" };

test("draft: the chosen post section, plain text, its hashtags and the source run", () => {
  const d = draftOf(written, 0);
  assert.equal(d.caption, "Phở nóng tối nay #pho #hanoi");
  assert.deepEqual(d.hashtags, ["#pho", "#hanoi"]);
  assert.deepEqual(d.mediaIds, []);
  assert.deepEqual(d.source, { app: "content", runId: "w1", title: "Phở tối thứ 6" });
  assert.equal(draftOf(written, 1).caption, "Bài thứ hai");
  assert.equal(draftOf(written, null).caption, draftOf(written, 0).caption);
});

test("draft of a research run: the n-th idea, never the 'Bài học' heading as a post", () => {
  assert.equal(draftOf(research, 1).caption, "Đăng lúc 7 giờ tối khi khách đang tìm chỗ ăn");
});

test("ideas: bullets under idea headings, short lines skipped, newest runs first", () => {
  assert.equal(ideasOfJob(research).length, 2);
  const ideas = recentIdeas([written, research, { ...research, id: "r0", status: "failed" }]);
  assert.deepEqual(ideas.map((x) => [x.runId, x.idea]), [["r1", 0], ["r1", 1]]);
});

test("handoffUrl puts the idea title and a capped caption in Social's composer URL", async () => {
  const { handoffUrl } = await import("../server/virral.mjs");
  const job = { id: "r1", type: "write", title: "Viết content", result: "## Phương án 1: Lẩu bò\nLẩu bò nóng hổi & ngon #lau #bo\n\n## Phương án 2: Gỏi\n" + "x".repeat(2000) };
  const u = new URL(handoffUrl("https://getvirral.com/social/", job, 0));
  assert.equal(u.pathname, "/social/posts/new");
  assert.equal(u.searchParams.get("from"), "content");
  assert.equal(u.searchParams.get("run"), "r1");
  assert.equal(u.searchParams.get("idea"), "0");
  assert.equal(u.searchParams.get("title"), "Phương án 1: Lẩu bò");
  assert.equal(u.searchParams.get("caption"), "Lẩu bò nóng hổi & ngon #lau #bo");
  assert.ok(!u.search.includes("+"), "spaces as %20");
  const long = new URL(handoffUrl("/social", job, 1), "https://x");
  assert.equal(long.searchParams.get("caption").length, 1500);
  assert.equal(new URL(handoffUrl("/social", job, null), "https://x").searchParams.has("idea"), false);
});
