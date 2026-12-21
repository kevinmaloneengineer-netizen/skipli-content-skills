// The team of a restaurant (Settings → Team in Skipli Social Media). The owner, and managers for staff,
// invite people by email; the invited person opens the link, picks a password and gets an account of their
// own that works in the owner's restaurant:
//   user.workspaceOf = the owner's account id, user.teamRole = "manager" | "staff".
// A team member has no wallet: AI tools spend the owner's credits (server/billing.mjs payerOf) and only the
// owner tops up. Their account starts at 0 credits, so leaving the team never leaves them free credits.
// Invites live on the owner's account (teamInvites: only a hash of each link's token is kept).

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const INVITE_MS = 7 * 86_400_000;
const MAX_INVITES = 50;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const ROLES = ["manager", "staff"];
const hash = (s) => createHash("sha256").update(String(s)).digest("hex");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** The Social id of a team member's account ("u_owner" is the owner's, server/social/data/restaurants.ts). */
export const memberId = (user) => `m_${String(user.id).replace(/[^\w-]/g, "_")}`;
/** The same colour for a person everywhere. */
export const hueOf = (id) => [...String(id)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 6;

export class TeamError extends Error {
  constructor(status, message, code = "error") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * @param {{ store, mailer, accounts, social?: { syncMember(owner, user): Promise<void>, removeMember(owner, user): Promise<void> } | null }} opts
 */
export function createTeam({ store, mailer, accounts, social = null }) {
  /** The account whose restaurant this person works in (themselves for an owner). */
  const ownerOf = (user) => (user?.workspaceOf ? store.getUser(user.workspaceOf) ?? null : user);
  const roleOf = (user) => (user?.workspaceOf ? user.teamRole ?? "staff" : "owner");
  const members = (owner) => store.listUsers().filter((u) => u.workspaceOf === owner.id);
  const live = (owner) => (owner.teamInvites ?? []).filter((i) => Date.parse(i.expiresAt) > Date.now());
  const shown = ({ id, email, role, invitedBy, createdAt, expiresAt }) => ({ id, email, role, invitedBy, createdAt, expiresAt });

  /** Owners manage everyone; managers manage staff. */
  function manager(user) {
    const owner = ownerOf(user);
    if (!owner) throw new TeamError(401, "You’re no longer on this team.", "unauthenticated");
    const role = roleOf(user);
    if (role !== "owner" && role !== "manager") throw new TeamError(403, "Only owners and managers can manage the team.", "forbidden");
    return { owner, role };
  }
  function memberOf(owner, socialId) {
    const u = members(owner).find((m) => memberId(m) === socialId);
    if (!u) throw new TeamError(404, "This person is no longer on the team.", "not_found");
    return u;
  }

  function list(user) {
    const { owner } = manager(user);
    return {
      members: [
        { id: "u_owner", name: owner.name || owner.lead?.restaurant || "Owner", role: "owner", avatarHue: 0, email: owner.email ?? null },
        ...members(owner).map((u) => ({ id: memberId(u), name: u.name || u.email, role: u.teamRole ?? "staff", avatarHue: hueOf(memberId(u)), email: u.email ?? null })),
      ],
      invites: live(owner).map(shown),
      emailEnabled: !!mailer.enabled,
    };
  }

  async function invite(user, body, origin) {
    const { owner, role: myRole } = manager(user);
    const email = String(body?.email ?? "").trim().toLowerCase();
    const role = body?.role;
    if (!EMAIL.test(email)) throw new TeamError(400, "Enter a valid email address.", "invalid");
    if (!ROLES.includes(role)) throw new TeamError(400, "Pick a role.", "invalid");
    if (role === "manager" && myRole !== "owner") throw new TeamError(403, "Only the owner can add managers.", "forbidden");
    if (email === owner.email) throw new TeamError(409, "That’s the owner’s email.", "conflict");
    const taken = store.userByEmail(email);
    if (taken) {
      throw new TeamError(409, taken.workspaceOf === owner.id ? "This person is already on the team." : "This email already has an account. Ask them to use another email for your team.", "conflict");
    }
    const others = live(owner).filter((i) => i.email !== email);
    if (others.length >= MAX_INVITES) throw new TeamError(429, "Too many invites waiting. Cancel some first.", "limit");
    const token = `${owner.id}.${randomBytes(24).toString("base64url")}`;
    const now = Date.now();
    const rec = { id: `inv_${randomBytes(6).toString("hex")}`, email, role, invitedBy: user.name || user.email, by: user.id, tokenHash: hash(token), createdAt: new Date(now).toISOString(), expiresAt: new Date(now + INVITE_MS).toISOString() };
    await store.updateUser(owner.id, { teamInvites: [...others, rec] });
    const link = `${origin}/login?invite=${encodeURIComponent(token)}`;
    if (!mailer.enabled) return { invite: shown(rec), link };
    const restaurant = owner.lead?.restaurant || owner.name || "a restaurant";
    const who = user.name || user.email;
    const roleName = role === "manager" ? "manager" : "staff";
    try {
      await mailer.send({
        to: email,
        subject: `${who} invited you to ${restaurant} on Skipli Social Media`,
        text: `${who} invited you to join ${restaurant} on Skipli Social Media as ${roleName}.\n\nOpen this link to pick your password and join (it works for 7 days):\n${link}\n\nIf you weren't expecting this, you can ignore this email.`,
        html: `<p>${esc(who)} invited you to join <b>${esc(restaurant)}</b> on Skipli Social Media as ${roleName}.</p><p><a href="${esc(link)}">Join the team</a> (the link works for 7 days)</p><p style="color:#78716c">If you weren't expecting this, you can ignore this email.</p>`,
      });
    } catch (e) {
      console.error(`team: invite mail failed: ${e.message}`);
      return { invite: shown(rec), link }; // the owner sends the link themselves
    }
    return { invite: shown(rec), link: null };
  }

  async function cancelInvite(user, id) {
    const { owner, role } = manager(user);
    const rec = (owner.teamInvites ?? []).find((i) => i.id === id);
    if (!rec) return;
    if (rec.role === "manager" && role !== "owner") throw new TeamError(403, "Only the owner can cancel a manager’s invite.", "forbidden");
    await store.updateUser(owner.id, { teamInvites: (owner.teamInvites ?? []).filter((i) => i.id !== id) });
  }

  async function setRole(user, socialId, role) {
    const { owner, role: myRole } = manager(user);
    const m = memberOf(owner, socialId);
    if (!ROLES.includes(role)) throw new TeamError(400, "Pick a role.", "invalid");
    if (m.id === user.id) throw new TeamError(403, "You can’t change your own role.", "forbidden");
    if (myRole !== "owner" && (m.teamRole === "manager" || role === "manager")) throw new TeamError(403, "Only the owner can make or change managers.", "forbidden");
    const done = await store.updateUser(m.id, { teamRole: role });
    await social?.syncMember(owner, done);
  }

  async function remove(user, socialId) {
    const { owner, role: myRole } = manager(user);
    const m = memberOf(owner, socialId);
    if (m.id === user.id) throw new TeamError(403, "You can’t remove yourself.", "forbidden");
    if (myRole !== "owner" && m.teamRole === "manager") throw new TeamError(403, "Only the owner can remove a manager.", "forbidden");
    // Off the team and signed out everywhere. The account stays (0 credits), with nothing of the restaurant's.
    const done = await store.updateUser(m.id, { workspaceOf: null, teamRole: null, sv: (m.sv ?? 0) + 1 });
    await social?.removeMember(owner, done);
  }

  /** The invite a link names, still waiting (else a 404/410 the join page explains). */
  function find(token) {
    const [ownerId] = String(token ?? "").split(".");
    const owner = ownerId && store.getUser(ownerId);
    const want = Buffer.from(hash(token));
    const rec = owner && (owner.teamInvites ?? []).find((i) => timingSafeEqual(Buffer.from(i.tokenHash), want));
    if (!rec || owner.disabled) throw new TeamError(404, "Lời mời này không còn dùng được. Nhờ chủ quán gửi lời mời mới.", "not_found");
    if (Date.parse(rec.expiresAt) <= Date.now()) throw new TeamError(410, "Lời mời đã hết hạn (7 ngày). Nhờ chủ quán gửi lời mời mới.", "expired");
    return { owner, rec };
  }

  return {
    ownerOf,
    roleOf,
    list,
    invite,
    cancelInvite,
    setRole,
    remove,

    /** GET /api/invite?token=: what the join page shows before the password. */
    lookup(token) {
      const { owner, rec } = find(token);
      return { email: rec.email, role: rec.role, restaurant: owner.lead?.restaurant || owner.name || "", invitedBy: rec.invitedBy };
    },

    /** POST /api/invite/accept { token, name, password }: the account is made, on the owner's team, and signed in. */
    async accept(req, res) {
      const { owner, rec } = find(req.body?.token);
      if (store.userByEmail(rec.email)) throw new TeamError(409, "Email này đã có tài khoản. Đăng nhập bằng tài khoản đó, hoặc nhờ chủ quán mời email khác.", "conflict");
      const name = String(req.body?.name ?? "").trim().slice(0, 80);
      if (!name) throw new TeamError(400, "Nhập tên của bạn", "invalid");
      // The email is confirmed: the link was sent to it. 0 credits: AI tools use the owner's wallet.
      const user = await accounts.createMember({ email: rec.email, password: req.body?.password, name, credits: 0 });
      const done = await store.updateUser(user.id, { workspaceOf: owner.id, teamRole: rec.role, verifiedAt: new Date().toISOString(), lastLoginAt: new Date().toISOString() });
      const fresh = store.getUser(owner.id);
      await store.updateUser(owner.id, { teamInvites: (fresh.teamInvites ?? []).filter((i) => i.id !== rec.id) });
      await social?.syncMember(owner, done).catch((e) => console.warn(`team: social sync failed: ${e.message}`));
      accounts.startSession(req, res, done);
      return done;
    },
  };
}
