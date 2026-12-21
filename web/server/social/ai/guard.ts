/**
 * Who may use the AI routes, and how much: signed-in people only, HOURLY_LIMIT calls per
 * restaurant per hour, counted in Firestore (<prefix>social_aiUsage/{restaurant}_{hour}), or in
 * memory without Firestore.
 */
import { col, firestore, hasFirestore } from '../config'
import { readSession } from '../session'

export const HOURLY_LIMIT = 120
const MAX_TEXT = 4000

const memory = new Map<string, number>()

export class AiGuardError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

/** Throws AiGuardError when the caller isn't signed in or the restaurant is over its hourly limit. */
export async function guardAi(request: Request): Promise<void> {
  const session = readSession(request)
  if (!session) throw new AiGuardError('Please sign in to use Skipli AI.', 401)
  const key = `${session.r.replace(/[^\w-]/g, '_')}_${new Date().toISOString().slice(0, 13).replace(/\D/g, '')}`
  if ((await count(key)) > HOURLY_LIMIT) throw new AiGuardError('You’ve used Skipli AI a lot this hour. Please try again a bit later.', 429)
}

async function count(key: string): Promise<number> {
  if (!hasFirestore()) {
    const n = (memory.get(key) ?? 0) + 1
    memory.set(key, n)
    if (memory.size > 5000) memory.clear()
    return n
  }
  const { FieldValue } = await import('firebase-admin/firestore')
  const ref = firestore().collection(col('aiUsage')).doc(key)
  await ref.set({ count: FieldValue.increment(1), at: Date.now() }, { merge: true })
  return ((await ref.get()).data()?.count as number | undefined) ?? 1
}

/** Cuts every free-text field the browser sends, so one request can't carry a novel. */
export function clampBody(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return value.length > MAX_TEXT ? value.slice(0, MAX_TEXT) : value
  if (depth > 8 || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.slice(0, 40).map((v) => clampBody(v, depth + 1))
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, clampBody(v, depth + 1)]))
}
