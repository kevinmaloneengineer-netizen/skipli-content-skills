// Facebook Pages connected with the old "Kết nối Facebook" on the Content account page. Pages are now
// connected only in Skipli Social Media → Channels (server/social/meta/facebook.ts); this reads the Pages
// an account connected here before, so they move there on the owner's next visit (server/social/host.mjs).
//
// Their tokens were kept on the account encrypted (AES-256-GCM, key derived from FB_APP_SECRET).

import { createDecipheriv, createHash } from "node:crypto";

export function createFacebookConnect({ env = process.env } = {}) {
  const appSecret = env.FB_APP_SECRET ?? "";
  const enabled = !!(env.FB_APP_ID && appSecret);
  const key = createHash("sha256").update(`skipli-fb-token:${appSecret}`).digest();
  const open = (sealed) => {
    const [iv, tag, ct] = String(sealed).split(".").map((s) => Buffer.from(s, "base64url"));
    const d = createDecipheriv("aes-256-gcm", key, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString("utf8");
  };

  return {
    enabled,
    /** The account's old Pages with readable tokens. A Page whose token can't be read (app secret changed) is left out. */
    pageTokens(user) {
      if (!appSecret) return [];
      return (user?.fbPages ?? []).flatMap((p) => {
        try {
          return [{ id: String(p.id), name: String(p.name ?? ""), picture: p.picture ?? null, token: open(p.token) }];
        } catch {
          return [];
        }
      });
    },
  };
}
