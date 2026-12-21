/**
 * Real Facebook Pages: connect a Page and publish to it.
 *
 *   GET /api/social/auth/facebook/start     → Facebook Login (opened in a popup, signed-in owners/managers)
 *   GET /api/social/auth/facebook/callback  → keeps a Page token per Page on the server, lists the Pages
 *                                      for the app window and closes the popup.
 *
 * Keys (server only): FB_APP_ID and FB_APP_SECRET, the same Meta app as the Content tools (META_APP_ID /
 * META_APP_SECRET work too). Add <this site>/api/social/auth/facebook/callback to the
 * app's "Valid OAuth Redirect URIs". While the app is in Development mode only people with a role
 * in the app can connect, which is enough for our own Pages.
 *
 * Page tokens never reach the browser: they are kept encrypted (AES-256-GCM, key from the app
 * secret) in platformTokens/{restaurant}__facebook_{pageId}.
 */
import type { FacebookPageCandidate, FacebookConnectResult } from '@social/api/connect'
export type { FacebookPageCandidate, FacebookConnectResult }
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { PlatformOptions, PostMedia } from '@social/api/types'
import { canManageWorkspace } from '@social/domain/permissions'
import { deleteDoc, getDoc, setDoc } from '../data/privateDocs'
import { absoluteMediaUrl } from '../data/media'
import { withRestaurant } from '../data/restaurants'
import { readSession } from '../session'

const SCOPES = ['pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'read_insights']
const STATE_COOKIE = 'skipli_fb_state'
const TOKENS = 'platformTokens'
const env = (...keys: string[]) => keys.map((k) => process.env[k]?.trim()).find(Boolean)
const appId = () => env('META_APP_ID', 'FB_APP_ID')
const appSecret = () => env('META_APP_SECRET', 'FB_APP_SECRET')
const graph = () => `https://graph.facebook.com/${env('META_GRAPH_VERSION', 'FB_GRAPH_VERSION') ?? 'v24.0'}`


// ── Token storage ─────────────────────────────────────────────────────────
const key = () => createHash('sha256').update(`skipli-social-fb-token:${appSecret() ?? ''}`).digest()
function seal(text: string) {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([c.update(text, 'utf8'), c.final()])
  return [iv, c.getAuthTag(), body].map((b) => b.toString('base64url')).join('.')
}
function open(sealed: string) {
  const [iv, tag, body] = sealed.split('.').map((s) => Buffer.from(s, 'base64url'))
  const d = createDecipheriv('aes-256-gcm', key(), iv)
  d.setAuthTag(tag)
  return Buffer.concat([d.update(body), d.final()]).toString('utf8')
}
const tokenKey = (restaurantId: string, pageId: string) => `${restaurantId}__facebook_${pageId}`

/** Keeps a Page token (encrypted) for this restaurant. */
export async function saveFacebookPageToken(restaurantId: string, pageId: string, name: string, token: string, by: string) {
  await setDoc(TOKENS, tokenKey(restaurantId, pageId), { pageId, name, token: seal(token), savedAt: new Date().toISOString(), by })
}

export async function forgetFacebookPage(restaurantId: string, externalId: string) {
  const pageId = externalId.replace(/^facebook:/, '')
  if (pageId) await deleteDoc(TOKENS, tokenKey(restaurantId, pageId))
}

// ── Sign-in ───────────────────────────────────────────────────────────────
export async function handleFacebookAuth(action: string, request: Request): Promise<Response> {
  if (request.method !== 'GET') return new Response('Use GET.', { status: 405 })
  if (!appId() || !appSecret()) return finish({ type: 'skipli:facebook', ok: false, error: 'Facebook isn’t set up on this server yet (META_APP_ID, META_APP_SECRET).' })
  const session = readSession(request)
  if (!session) return finish({ type: 'skipli:facebook', ok: false, error: 'Sign in to Skipli first, then connect Facebook.' })

  const url = new URL(request.url)
  const redirectUri = env('META_REDIRECT_URI') ?? `${url.origin}/api/social/auth/facebook/callback`
  const secure = url.protocol === 'https:' ? '; Secure' : ''

  if (action === 'start') {
    const state = crypto.randomUUID()
    const auth = new URL(`https://www.facebook.com/${env('META_GRAPH_VERSION', 'FB_GRAPH_VERSION') ?? 'v24.0'}/dialog/oauth`)
    auth.search = new URLSearchParams({ client_id: appId()!, redirect_uri: redirectUri, state, scope: SCOPES.join(','), response_type: 'code' }).toString()
    return new Response(null, {
      status: 302,
      headers: { location: auth.toString(), 'set-cookie': `${STATE_COOKIE}=${state}; Path=/api/social/auth/facebook; HttpOnly; SameSite=Lax; Max-Age=600${secure}` },
    })
  }

  if (action === 'callback') {
    const clear = `${STATE_COOKIE}=; Path=/api/social/auth/facebook; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
    const fail = (error: string) => finish({ type: 'skipli:facebook', ok: false, error }, clear)
    if (url.searchParams.get('error')) return fail('Facebook sign-in was cancelled.')
    const state = url.searchParams.get('state')
    const cookieState = request.headers.get('cookie')?.match(new RegExp(`${STATE_COOKIE}=([\\w-]+)`))?.[1]
    if (!state || state !== cookieState) return fail('Sign-in expired. Please try again.')
    const code = url.searchParams.get('code')
    if (!code) return fail('Facebook didn’t return a sign-in code.')

    try {
      const short = await get<{ access_token: string }>('oauth/access_token', { client_id: appId()!, client_secret: appSecret()!, redirect_uri: redirectUri, code })
      // A long-lived user token gives Page tokens that don't expire.
      const long = await get<{ access_token: string }>('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: appId()!, client_secret: appSecret()!, fb_exchange_token: short.access_token })
      const res = await get<{ data: { id: string; name: string; access_token?: string; tasks?: string[]; followers_count?: number; fan_count?: number; picture?: { data?: { url?: string } } }[] }>('me/accounts', {
        fields: 'id,name,access_token,tasks,followers_count,fan_count,picture{url}',
        limit: '100',
        access_token: long.access_token,
      })
      const usable = res.data.filter((p) => p.access_token && (!p.tasks || p.tasks.includes('CREATE_CONTENT')))
      if (!usable.length) return fail('No Facebook Pages you can post to were found. Make sure you picked your Page and allowed posting.')

      const pages: FacebookPageCandidate[] = usable.map((p) => ({
        id: `facebook:${p.id}`,
        name: p.name,
        handle: p.id,
        avatarUrl: p.picture?.data?.url ?? null,
        followers: p.followers_count ?? p.fan_count ?? 0,
      }))
      await withRestaurant(session.r, async (core) => {
        core.actAs(session.u)
        const me = (await core.session.get()).user
        if (!canManageWorkspace(me)) throw new Error('forbidden')
        await core.rememberCandidates(pages.map((p) => ({ ...p, platform: 'facebook' as const, live: true })), true)
      })
      for (const p of usable) await saveFacebookPageToken(session.r, p.id, p.name, p.access_token!, session.u)
      console.log(`[facebook] ${session.r}: ${usable.length} Page(s) ready to connect`)
      return finish({ type: 'skipli:facebook', ok: true, pages }, clear)
    } catch (e) {
      if (e instanceof Error && e.message === 'forbidden') return fail('Only owners and managers can connect channels.')
      console.error('[facebook] callback failed:', e instanceof Error ? e.message : e)
      return fail('Couldn’t finish connecting Facebook. Please try again.')
    }
  }
  return new Response('Not found', { status: 404 })
}

/**
 * Facebook Pages the account connected before Channels was the one place to connect (the old "Kết nối
 * Facebook" on the Content account page): their tokens are kept here and the Pages show as connected channels.
 */
export async function adoptFacebookPages(restaurantId: string, by: string, pages: { id: string; name: string; picture: string | null; token: string }[]) {
  if (!pages.length) return 0
  for (const p of pages) await saveFacebookPageToken(restaurantId, p.id, p.name, p.token, by)
  const ids = pages.map((p) => `facebook:${p.id}`)
  await withRestaurant(restaurantId, async (core) => {
    core.actAs(by)
    await core.rememberCandidates(
      pages.map((p) => ({ id: `facebook:${p.id}`, name: p.name, handle: p.id, avatarUrl: p.picture, followers: 0, platform: 'facebook' as const, live: true })),
      true,
    )
    await core.accounts.connect('facebook', ids)
  })
  return pages.length
}

// ── Publishing ────────────────────────────────────────────────────────────
/** The saved Page token, or null when the Page isn't connected on the server (or the app secret changed). */
export async function facebookPageToken(restaurantId: string, externalId: string): Promise<string | null> {
  const pageId = externalId.replace(/^facebook:/, '')
  const saved = pageId ? await getDoc<{ token: string }>(TOKENS, tokenKey(restaurantId, pageId)) : null
  if (!saved) return null
  try {
    return open(saved.token)
  } catch {
    return null
  }
}

export type DeliveryResult = { ok: true; externalUrl?: string; publishedAt: string } | { ok: false; error: string }

/** Posts one caption (+ photos) to a connected Page now. */
export async function publishToFacebook(restaurantId: string, externalId: string, caption: string, media: PostMedia[], options: PlatformOptions): Promise<DeliveryResult> {
  const pageId = externalId.replace(/^facebook:/, '')
  const saved = pageId ? await getDoc<{ token: string }>(TOKENS, tokenKey(restaurantId, pageId)) : null
  if (!saved) return { ok: false, error: 'This Facebook Page isn’t connected on the server. Reconnect it in Channels, then retry.' }
  let token: string
  try {
    token = open(saved.token)
  } catch {
    return { ok: false, error: 'The Facebook connection can’t be read any more (the app secret changed). Reconnect the Page in Channels, then retry.' }
  }
  if (options.facebook?.format && options.facebook.format !== 'post') return { ok: false, error: 'Reels and stories can’t be posted to Facebook from Skipli yet. Change the format to Post, then retry.' }
  if (media.some((m) => m.type === 'video')) return { ok: false, error: 'Videos can’t be posted to Facebook from Skipli yet. Use photos, then retry.' }
  const photos = media.filter((m) => m.type === 'image').map((m) => ({ ...m, url: absoluteMediaUrl(m.url) }))
  if (photos.some((m) => !m.url.startsWith('https://'))) return { ok: false, error: 'A photo isn’t stored online, so Facebook can’t fetch it. Upload it again, then retry.' }

  try {
    let id: string
    if (photos.length === 1) {
      const out = await post<{ id: string; post_id?: string }>(`${pageId}/photos`, { url: photos[0].url, caption, published: 'true', access_token: token })
      id = out.post_id ?? out.id
    } else if (photos.length > 1) {
      const ids: string[] = []
      for (const p of photos.slice(0, 10)) ids.push((await post<{ id: string }>(`${pageId}/photos`, { url: p.url, published: 'false', access_token: token })).id)
      const form: Record<string, string> = { message: caption, access_token: token }
      ids.forEach((mid, i) => (form[`attached_media[${i}]`] = JSON.stringify({ media_fbid: mid })))
      id = (await post<{ id: string }>(`${pageId}/feed`, form)).id
    } else {
      id = (await post<{ id: string }>(`${pageId}/feed`, { message: caption, access_token: token })).id
    }
    return { ok: true, externalUrl: `https://www.facebook.com/${id}`, publishedAt: new Date().toISOString() }
  } catch (e) {
    return { ok: false, error: e instanceof GraphError ? e.explain() : 'Facebook didn’t answer. Retry in a minute.' }
  }
}

class GraphError extends Error {
  readonly code: number | undefined
  constructor(code: number | undefined, message: string) {
    super(message)
    this.code = code
  }
  /** What a Graph API error means for the person posting. */
  explain() {
    const c = this.code ?? 0
    if (c === 190 || c === 102) return 'The Facebook connection expired or was removed. Reconnect the Page in Channels, then retry.'
    if (c === 10 || c === 200 || (c > 200 && c < 300)) return 'Facebook didn’t allow posting to this Page. Reconnect it and allow posting, or check you’re still a Page admin.'
    if (c === 368) return 'Facebook is temporarily blocking posts from this Page. Try again later.'
    if (c === 4 || c === 17 || c === 32 || c === 613) return 'Too many posts in a short time; Facebook asked us to wait. Retry in a few minutes.'
    if (c === 324 || c === 100) return `Facebook couldn’t use this post: ${this.message}`
    return `Facebook said: ${this.message}`
  }
}

async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${graph()}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15_000) })
  return read<T>(res)
}
async function post<T>(path: string, form: Record<string, string>): Promise<T> {
  const res = await fetch(`${graph()}/${path}`, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(30_000) })
  return read<T>(res)
}
async function read<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string } }
  if (!res.ok || data.error) throw new GraphError(data.error?.code, data.error?.message ?? `HTTP ${res.status}`)
  return data as T
}

/** Small page shown in the popup: hands the result to the app window and closes. */
function finish(result: FacebookConnectResult, setCookie?: string): Response {
  const data = JSON.stringify(result).replace(/</g, '\\u003c')
  const html = `<!doctype html><meta charset="utf-8"><title>Skipli</title>
<body style="font:14px system-ui;color:#57534e;display:grid;place-items:center;height:100vh;margin:0">
<p>${result.ok ? 'Facebook connected. You can close this window.' : 'Something went wrong. You can close this window.'}</p>
<script>
  const data = ${data};
  if (window.opener) { window.opener.postMessage(data, location.origin); window.close(); }
</script>`
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...(setCookie ? { 'set-cookie': setCookie } : {}) } })
}
