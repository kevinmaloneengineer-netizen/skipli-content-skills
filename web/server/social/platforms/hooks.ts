/**
 * What Meta calls when someone removes Skipli or asks for their data to be deleted (required
 * before the apps go live). Public routes, no Skipli sign-in: each request is checked with the
 * app secret (signed_request).
 *
 *   POST /api/social/hooks/facebook/deauthorize     ← Facebook Login "Deauthorize callback URL"
 *   POST /api/social/hooks/facebook/delete          ← "Data deletion request URL"
 *   POST /api/social/hooks/threads/deauthorize      ← Threads "Uninstall callback URL"
 *   POST /api/social/hooks/threads/delete           ← Threads "Delete callback URL"
 *   GET  /api/social/hooks/<platform>/deletion?code=…  status page Meta shows the person
 *
 * Removed: the saved sign-ins are deleted and the channels show as needing to be reconnected.
 * Deleted: the channels are removed too, with the comments read from them.
 * The sign-in callbacks remember which restaurants and channels each Meta person connected
 * (rememberMetaPerson), since Meta only sends that person's id.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto'
import { withRestaurant } from '../data/restaurants'
import { getDoc, setDoc } from '../data/privateDocs'
import { forgetAccount } from './access'
import { env } from './tokens'

type HookPlatform = 'facebook' | 'threads'
type Person = { links: { r: string; accounts: string[]; at: string }[] }

const PEOPLE = 'metaPeople'
const DELETIONS = 'dataDeletions'

const secretOf = (platform: HookPlatform) => (platform === 'facebook' ? env('META_APP_SECRET', 'FB_APP_SECRET') : env('THREADS_APP_SECRET'))

/** Remembers that this Meta person (Facebook or Threads user id) connected these channels to this restaurant. */
export async function rememberMetaPerson(platform: HookPlatform, userId: string, restaurantId: string, accounts: string[]) {
  const key = `${platform}_${userId}`
  const saved = (await getDoc<Person>(PEOPLE, key)) ?? { links: [] }
  const others = saved.links.filter((l) => l.r !== restaurantId)
  const mine = saved.links.find((l) => l.r === restaurantId)
  const merged = [...new Set([...(mine?.accounts ?? []), ...accounts])]
  await setDoc<Person>(PEOPLE, key, { links: [...others, { r: restaurantId, accounts: merged, at: new Date().toISOString() }] })
}

/** The person's id from a signed_request, if Meta really signed it with this app's secret. */
export function readSignedRequest(signed: string, secret: string): { user_id: string } | null {
  const [sig, payload] = signed.split('.')
  if (!sig || !payload) return null
  const expected = createHmac('sha256', secret).update(payload).digest()
  const given = Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return data?.algorithm?.toUpperCase() === 'HMAC-SHA256' && data.user_id ? { user_id: String(data.user_id) } : null
  } catch {
    return null
  }
}

const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function handleHook(platform: string, action: string, request: Request): Promise<Response> {
  if (platform !== 'facebook' && platform !== 'threads') return json(404, { error: 'Not found' })
  const url = new URL(request.url)

  if (action === 'deletion' && request.method === 'GET') {
    const code = url.searchParams.get('code') ?? ''
    const done = /^[\w-]{8,64}$/.test(code) ? await getDoc<{ at: string; channels: number }>(DELETIONS, code) : null
    const text = done
      ? `Your data deletion request ${code} was completed on ${new Date(done.at).toUTCString()}. Skipli deleted the saved sign-in and the connected channels (${done.channels}).`
      : 'We couldn’t find this deletion request. If you asked recently, check the code and try again.'
    return new Response(`<!doctype html><meta charset="utf-8"><title>Skipli · Data deletion</title><body style="font:15px system-ui;max-width:560px;margin:15vh auto;padding:0 20px;color:#292524"><h1 style="font-size:20px">Data deletion</h1><p>${text}</p>`, {
      status: done ? 200 : 404,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    })
  }

  if (request.method !== 'POST' || (action !== 'deauthorize' && action !== 'delete')) return json(404, { error: 'Not found' })
  const secret = secretOf(platform)
  if (!secret) return json(503, { error: 'Not set up' })
  const form = new URLSearchParams(await request.text())
  const signed = readSignedRequest(form.get('signed_request') ?? '', secret)
  if (!signed) return json(400, { error: 'Invalid signed_request' })

  const key = `${platform}_${signed.user_id}`
  const person = await getDoc<Person>(PEOPLE, key)
  const mode = action === 'delete' ? 'deleted' : 'removed'
  let channels = 0
  for (const link of person?.links ?? []) {
    try {
      // The saved sign-ins go first: nothing can post with them any more.
      for (const externalId of link.accounts) {
        const p = externalId.split(':')[0] as 'facebook' | 'instagram' | 'threads'
        await forgetAccount(link.r, { platform: p, externalId }).catch(() => undefined)
      }
      channels += await withRestaurant(link.r, (core) => core.forgetLiveAccounts(link.accounts, mode))
    } catch (e) {
      console.error(`[hooks] ${platform} ${action} ${link.r}:`, e instanceof Error ? e.message : e)
    }
  }
  console.log(`[hooks] ${platform} ${action}: ${channels} channel(s) in ${person?.links.length ?? 0} restaurant(s)`)
  if (action === 'deauthorize') return json(200, { ok: true })

  await setDoc(PEOPLE, key, { links: [] })
  const code = randomUUID()
  await setDoc(DELETIONS, code, { at: new Date().toISOString(), channels, platform })
  const base = env('PUBLIC_URL')?.replace(/\/$/, '') ?? url.origin
  return json(200, { url: `${base}/api/social/hooks/${platform}/deletion?code=${code}`, confirmation_code: code })
}
