/**
 * Who is calling: the host server signs people in (Skipli Social Media accounts) and tells the
 * Social routes who it is, per request (server/social/host.mjs). Each owner account has its own
 * restaurant; team members invited by email work in their owner's.
 */
export interface SessionData {
  /** restaurant id */
  r: string
  /** user id inside the restaurant */
  u: string
  /** This server's own address (http://127.0.0.1:<port>), for reading its own files. */
  self?: string
  /**
   * The account's credits (server/billing.mjs): check before an AI call that costs credits, charge once it
   * answered. Missing in tests and the demo: nothing is metered.
   */
  credits?: {
    /** Throws { status: 402, message } when the balance is too low. */
    check(kind: CreditKind): void
    charge(kind: CreditKind): Promise<number | null>
  }
}

/** Social AI actions that cost credits (prices in server/billing.mjs CREDIT_COST). */
export type CreditKind = 'social-captions' | 'social-plan'

const sessions = new WeakMap<Request, SessionData>()

/** Called by the host adapter for each request it passes on. */
export function attachSession(request: Request, data: SessionData) {
  sessions.set(request, data)
}

export function readSession(request: Request): SessionData | null {
  return sessions.get(request) ?? null
}
