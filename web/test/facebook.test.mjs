import { test } from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { createFacebookConnect } from "../server/fbConnect.mjs";

// Pages are connected in Skipli Social Media → Channels; the old Content connect only hands its Pages over.
const seal = (secret, text) => {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(`skipli-fb-token:${secret}`).digest(), iv);
  const ct = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), ct].map((b) => b.toString("base64url")).join(".");
};

test("old Facebook Pages: tokens read back for the move to Channels; unreadable ones left out", () => {
  const fb = createFacebookConnect({ env: { FB_APP_ID: "1", FB_APP_SECRET: "s3cret" } });
  assert.equal(fb.enabled, true);
  const user = {
    fbPages: [
      { id: "111", name: "The Noodle House", picture: null, token: seal("s3cret", "TOKEN-1") },
      { id: "222", name: "Old app", picture: null, token: seal("another-secret", "TOKEN-2") },
      { id: "333", name: "Broken", token: "garbage" },
    ],
  };
  assert.deepEqual(fb.pageTokens(user), [{ id: "111", name: "The Noodle House", picture: null, token: "TOKEN-1" }]);
  assert.deepEqual(fb.pageTokens({}), []);
  assert.deepEqual(createFacebookConnect({ env: {} }).pageTokens(user), [], "no app secret: nothing to read");
});
