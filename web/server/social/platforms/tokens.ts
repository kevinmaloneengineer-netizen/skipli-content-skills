/**
 * Sign-in tokens for Threads, TikTok and Google Business, one per connected account, kept
 * encrypted (AES-256-GCM) in platformTokens/{restaurant}__{platform}_{id}. They never reach
 * the browser. (Facebook and Instagram keep their Page tokens in ../meta/facebook.ts.)
 *
 * The key comes from the platform's own client secret, so a changed secret means connecting
 * again, the same as Facebook. `freshToken` refreshes an access token that is about to expire.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Platform } from '@social/api/types'
import { deleteDoc, getDoc, setDoc } from '../data/privateDocs'

const TOKENS = 'platformTokens'

export interface StoredToken {
  access: string
  /** ms since epoch; missing = doesn't expire (or unknown). */
  expiresAt?: number
  refresh?: string
  refreshExpiresAt?: number
}

type Sealed = { platform: Platform; id: string; name: string; sealed: string; savedAt: string; by: string }

export const env = (...keys: string[]) => keys.map((k) => process.env[k]?.trim()).find(Boolean)

/** The secret each platform's tokens are sealed with (its OAuth client secret). */
const SECRET: Partial<Record<Platform, () => string | undefined>> = {
  threads: () => env('THREADS_APP_SECRET'),
  tiktok: () => env('TIKTOK_CLIENT_SECRET'),
  google: () => env('GOOGLE_CLIENT_SECRET'),
}

const keyOf = (platform: Platform) => {
  const secret = SECRET[platform]?.()
  if (!secret) throw new Error(`${platform} isn't set up on this server`)
  return createHash('sha256').update(`skipli-social-${platform}-token:${secret}`).digest()
}
/** Firestore ids can't hold "/" (Google's "accounts/1/locations/2"). */
const docKey = (restaurantId: string, platform: Platform, id: string) => `${restaurantId}__${platform}_${id.replace(/\//g, '~')}`
/** "threads:123" → "123"; "google:accounts/1/locations/2" → "accounts/1/locations/2". */
export const bareId = (platform: Platform, externalId: string) => externalId.replace(new RegExp(`^${platform}:`), '')

function seal(platform: Platform, t: StoredToken) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', keyOf(platform), iv)
  const body = Buffer.concat([c.update(JSON.stringify(t), 'utf8'), c.final()])
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')
}
function open(platform: Platform, sealed: string): StoredToken {
  const [iv, tag, body] = sealed.split('.').map((s) => Buffer.from(s, 'base64url'))
  const d = createDecipheriv('aes-256-gcm', keyOf(platform), iv)
  d.setAuthTag(tag)
  return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString('utf8'))
}

export async function saveToken(restaurantId: string, platform: Platform, id: string, name: string, token: StoredToken, by: string) {
  await setDoc<Sealed>(TOKENS, docKey(restaurantId, platform, id), { platform, id, name, sealed: seal(platform, token), savedAt: new Date().toISOString(), by })
}

/** The saved token, or null when not connected on the server (or the secret changed). */
export async function loadToken(restaurantId: string, platform: Platform, id: string): Promise<StoredToken | null> {
  const saved = await getDoc<Sealed>(TOKENS, docKey(restaurantId, platform, id))
  if (!saved) return null
  try {
    return open(platform, saved.sealed)
  } catch {
    return null
  }
}

export async function forgetToken(restaurantId: string, platform: Platform, id: string) {
  await deleteDoc(TOKENS, docKey(restaurantId, platform, id))
}

/** The account must be connected again (token gone, expired for good, or refused). */
export class ReconnectError extends Error {}

/**
 * An access token good for at least 5 more minutes. `refresh` swaps the stored token for a
 * new one (each platform has its own call); the result is saved for next time.
 */
export async function freshToken(
  restaurantId: string,
  platform: Platform,
  id: string,
  refresh: (t: StoredToken) => Promise<StoredToken>,
  now = Date.now(),
): Promise<string> {
  const saved = await loadToken(restaurantId, platform, id)
  if (!saved) throw new ReconnectError('not connected on the server')
  if (!saved.expiresAt || saved.expiresAt - now > 5 * 60_000) return saved.access
  if (saved.refreshExpiresAt && saved.refreshExpiresAt < now) throw new ReconnectError('the sign-in expired')
  let next: StoredToken
  try {
    next = await refresh(saved)
  } catch (e) {
    throw new ReconnectError(e instanceof Error ? e.message : String(e))
  }
  const doc = await getDoc<Sealed>(TOKENS, docKey(restaurantId, platform, id))
  await saveToken(restaurantId, platform, id, doc?.name ?? '', next, doc?.by ?? 'system')
  return next.access
}
