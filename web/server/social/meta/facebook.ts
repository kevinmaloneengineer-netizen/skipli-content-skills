/**
 * Real Facebook Pages (and the Instagram professional accounts linked to them): connect and publish.
 *
 *   GET /api/social/auth/facebook/start[?for=instagram]  → Facebook Login (opened in a popup, owners/managers)
 *   GET /api/social/auth/facebook/callback  → keeps a Page token per Page (and per linked Instagram account)
 *                                      on the server, lists them for the app window and closes the popup.
 *
 * Keys (server only): FB_APP_ID and FB_APP_SECRET, the same Meta app as the Content tools (META_APP_ID /
 * META_APP_SECRET work too). Add <this site>/api/social/auth/facebook/callback to the
 * app's "Valid OAuth Redirect URIs". While the app is in Development mode only people with a role
 * in the app can connect, which is enough for our own Pages.
 *
 * Page tokens never reach the browser: they are kept encrypted (AES-256-GCM, key from the app
 * secret) in platformTokens/{restaurant}__facebook_{pageId} (and __instagram_{igUserId}, the same
 * Page token: Instagram's API works through the Page).
 */
import type { ConnectCandidate } from '@social/api/types'
import { checkState, failPopup, finishPopup, redirect, startState } from '../platforms/popup'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { PlatformOptions, PostMedia } from '@social/api/types'
import { canManageWorkspace } from '@social/domain/permissions'
import { deleteDoc, getDoc, setDoc } from '../data/privateDocs'
import { absoluteMediaUrl } from '../data/media'
import { withRestaurant } from '../data/restaurants'
import { readSession } from '../session'

const SCOPES = [
  'pages_show_list', 'pages_read_engagement', 'pages_manage_posts', 'read_insights',
  // Comments in the Inbox: read them and reply as the Page.
  'pages_read_user_content', 'pages_manage_engagement',
  // Instagram professional accounts linked to the Pages.
  'instagram_basic', 'instagram_content_publish', 'instagram_manage_insights', 'instagram_manage_comments',
]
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
const igKey = (restaurantId: string, igId: string) => `${restaurantId}__instagram_${igId}`

/** Keeps a Page token (encrypted) for this restaurant. */
export async function saveFacebookPageToken(restaurantId: string, pageId: string, name: string, token: string, by: string) {
  await setDoc(TOKENS, tokenKey(restaurantId, pageId), { pageId, name, token: seal(token), savedAt: new Date().toISOString(), by })
}

export async function forgetFacebookPage(restaurantId: string, externalId: string) {
  const pageId = externalId.replace(/^facebook:/, '')
  if (pageId) await deleteDoc(TOKENS, tokenKey(restaurantId, pageId))
}

/** Keeps the Page token an Instagram account is reached through. */
export async function saveInstagramToken(restaurantId: string, igId: string, name: string, pageToken: string, by: string) {
  await setDoc(TOKENS, igKey(restaurantId, igId), { igId, name, token: seal(pageToken), savedAt: new Date().toISOString(), by })
}

export async function forgetInstagram(restaurantId: string, externalId: string) {
  const igId = externalId.replace(/^instagram:/, '')
  if (igId) await deleteDoc(TOKENS, igKey(restaurantId, igId))
}

/** The token for a connected Instagram account, or null when it isn't connected on the server. */
export async function instagramToken(restaurantId: string, externalId: string): Promise<string | null> {
  const igId = externalId.replace(/^instagram:/, '')
  const saved = igId ? await getDoc<{ token: string }>(TOKENS, igKey(restaurantId, igId)) : null
  if (!saved) return null
  try {
    return open(saved.token)
  } catch {
    return null
  }
}

// ── Sign-in ───────────────────────────────────────────────────────────────
type GraphPage = {
  id: string
  name: string
  access_token?: string
  tasks?: string[]
  followers_count?: number
  fan_count?: number
  picture?: { data?: { url?: string } }
  instagram_business_account?: { id: string; username?: string; name?: string; profile_picture_url?: string; followers_count?: number }
}

export async function handleFacebookAuth(action: string, request: Request): Promise<Response> {
  if (request.method !== 'GET') return new Response('Use GET.', { status: 405 })
  const url = new URL(request.url)
  // Instagram connects through Facebook Login too; the popup says which one the person asked for.
  const wanted = url.searchParams.get('for') === 'instagram' ? 'instagram' : 'facebook'
  if (!appId() || !appSecret()) return failPopup(wanted, 'Facebook isn’t set up on this server yet (META_APP_ID, META_APP_SECRET).')
  const session = readSession(request)
  if (!session) return failPopup(wanted, 'Sign in to Skipli first, then connect your channel.')
  const redirectUri = env('META_REDIRECT_URI') ?? `${url.origin}/api/social/auth/facebook/callback`

  if (action === 'start') {
    const { state, setCookie } = startState(request, STATE_COOKIE, '/api/social/auth/facebook', wanted)
    const auth = new URL(`https://www.facebook.com/${env('META_GRAPH_VERSION', 'FB_GRAPH_VERSION') ?? 'v24.0'}/dialog/oauth`)
    // Apps on "Facebook Login for Business" ask for a configuration (made in the app dashboard) instead of a scope list.
    const configId = env('META_LOGIN_CONFIG_ID')
    auth.search = new URLSearchParams({ client_id: appId()!, redirect_uri: redirectUri, state, ...(configId ? { config_id: configId, override_default_response_type: 'true' } : { scope: SCOPES.join(',') }), response_type: 'code' }).toString()
    return redirect(auth.toString(), setCookie)
  }

  if (action === 'callback') {
    const { clear } = startState(request, STATE_COOKIE, '/api/social/auth/facebook')
    const checked = checkState(request, STATE_COOKIE)
    const platform = checked.extra === 'instagram' ? 'instagram' : 'facebook'
    const fail = (error: string) => failPopup(platform, error, clear)
    if (url.searchParams.get('error')) return fail('Facebook sign-in was cancelled.')
    if (!checked.ok) return fail('Sign-in expired. Please try again.')
    const code = url.searchParams.get('code')
    if (!code) return fail('Facebook didn’t return a sign-in code.')

    try {
      const short = await get<{ access_token: string }>('oauth/access_token', { client_id: appId()!, client_secret: appSecret()!, redirect_uri: redirectUri, code })
      // A long-lived user token gives Page tokens that don't expire.
      const long = await get<{ access_token: string }>('oauth/access_token', { grant_type: 'fb_exchange_token', client_id: appId()!, client_secret: appSecret()!, fb_exchange_token: short.access_token })
      const res = await get<{ data: GraphPage[] }>('me/accounts', {
        fields: 'id,name,access_token,tasks,followers_count,fan_count,picture{url},instagram_business_account{id,username,name,profile_picture_url,followers_count}',
        limit: '100',
        access_token: long.access_token,
      })
      const usable = res.data.filter((p) => p.access_token && (!p.tasks || p.tasks.includes('CREATE_CONTENT')))
      if (!usable.length) return fail('No Facebook Pages you can post to were found. Make sure you picked your Page and allowed posting.')

      const pages: Omit<ConnectCandidate, 'connected'>[] = usable.map((p) => ({
        id: `facebook:${p.id}`,
        platform: 'facebook',
        name: p.name,
        handle: p.id,
        avatarUrl: p.picture?.data?.url ?? null,
        followers: p.followers_count ?? p.fan_count ?? 0,
        live: true,
      }))
      const linked = usable.filter((p) => p.instagram_business_account?.id)
      const instagram: Omit<ConnectCandidate, 'connected'>[] = linked.map((p) => {
        const ig = p.instagram_business_account!
        return { id: `instagram:${ig.id}`, platform: 'instagram', name: ig.name || ig.username || p.name, handle: ig.username || ig.id, avatarUrl: ig.profile_picture_url ?? null, followers: ig.followers_count ?? 0, live: true }
      })
      await withRestaurant(session.r, async (core) => {
        core.actAs(session.u)
        const me = (await core.session.get()).user
        if (!canManageWorkspace(me)) throw new Error('forbidden')
        await core.rememberCandidates([...pages, ...instagram], true)
      })
      for (const p of usable) await saveFacebookPageToken(session.r, p.id, p.name, p.access_token!, session.u)
      for (const p of linked) await saveInstagramToken(session.r, p.instagram_business_account!.id, p.instagram_business_account!.username ?? p.name, p.access_token!, session.u)
      // Meta's removal / data deletion requests name only this person: remember what they connected.
      await get<{ id: string }>('me', { fields: 'id', access_token: long.access_token })
        .then(async (me) => (await import('../platforms/hooks')).rememberMetaPerson('facebook', me.id, session.r, [...pages, ...instagram].map((c) => c.id)))
        .catch((e) => console.warn(`[facebook] couldn’t remember who connected: ${e instanceof Error ? e.message : e}`))
      console.log(`[facebook] ${session.r}: ${usable.length} Page(s), ${linked.length} Instagram account(s) ready to connect`)
      if (platform === 'instagram' && !instagram.length)
        return fail('None of your Facebook Pages has an Instagram professional account linked. Link one in Instagram (Settings → Account type and tools → Switch to professional, then connect it to your Page) and try again.')
      return finishPopup({ type: 'skipli:connect', platform, ok: true, candidates: platform === 'instagram' ? instagram : pages }, clear)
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

/** `reconnect`: the sign-in no longer works, so the account is marked as needing to be reconnected. */
export type DeliveryResult = { ok: true; externalUrl?: string; externalPostId?: string; publishedAt: string } | { ok: false; error: string; reconnect?: boolean }

/** Posts one caption (+ photos) to a connected Page now. */
export async function publishToFacebook(restaurantId: string, externalId: string, caption: string, media: PostMedia[], options: PlatformOptions): Promise<DeliveryResult> {
  const pageId = externalId.replace(/^facebook:/, '')
  const saved = pageId ? await getDoc<{ token: string }>(TOKENS, tokenKey(restaurantId, pageId)) : null
  if (!saved) return { ok: false, reconnect: true, error: 'This Facebook Page isn’t connected on the server. Reconnect it in Channels, then retry.' }
  let token: string
  try {
    token = open(saved.token)
  } catch {
    return { ok: false, reconnect: true, error: 'The Facebook connection can’t be read any more (the app secret changed). Reconnect the Page in Channels, then retry.' }
  }
  const format = options.facebook?.format ?? 'post'
  if (format !== 'post') return publishReelOrStory(pageId, token, format, caption, media)
  const videos = media.filter((m) => m.type === 'video').map((m) => ({ ...m, url: absoluteMediaUrl(m.url) }))
  if (videos.length && media.length > 1) return { ok: false, error: 'Facebook takes one video on its own, or photos. Remove the extra files, then retry.' }
  const photos = media.filter((m) => m.type === 'image').map((m) => ({ ...m, url: absoluteMediaUrl(m.url) }))
  if ([...photos, ...videos].some((m) => !m.url.startsWith('https://'))) return { ok: false, error: 'A photo or video isn’t stored online, so Facebook can’t fetch it. Upload it again, then retry.' }

  try {
    let id: string
    if (videos.length) {
      // Facebook fetches the video from its URL and posts it with the caption.
      const out = await post<{ id: string }>(`${pageId}/videos`, { file_url: videos[0].url, description: caption, published: 'true', access_token: token })
      return { ok: true, externalUrl: `https://www.facebook.com/${pageId}/videos/${out.id}`, externalPostId: `${pageId}_${out.id}`, publishedAt: new Date().toISOString() }
    } else if (photos.length === 1) {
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
    return { ok: true, externalUrl: `https://www.facebook.com/${id}`, externalPostId: id, publishedAt: new Date().toISOString() }
  } catch (e) {
    return { ok: false, error: e instanceof GraphError ? e.explain() : 'Facebook didn’t answer. Retry in a minute.', reconnect: e instanceof GraphError && (e.code === 190 || e.code === 102) }
  }
}

/**
 * A Reel (one video) or a story (one photo or video). Videos go through Facebook's hosted upload:
 * start → Facebook fetches the file from its URL → finish. Stories have no caption and last 24 hours.
 */
async function publishReelOrStory(pageId: string, token: string, format: 'reel' | 'story', caption: string, media: PostMedia[]): Promise<DeliveryResult> {
  const files = media.map((m) => ({ ...m, url: absoluteMediaUrl(m.url) }))
  if (files.length !== 1) return { ok: false, error: format === 'reel' ? 'A Reel is one video on its own. Keep just the video, then retry.' : 'A story is one photo or video. Keep just one, then retry.' }
  const file = files[0]
  if (format === 'reel' && file.type !== 'video') return { ok: false, error: 'A Reel needs a video. Add one or change the format to Post, then retry.' }
  if (!file.url.startsWith('https://')) return { ok: false, error: 'This photo or video isn’t stored online, so Facebook can’t fetch it. Upload it again, then retry.' }
  const at = new Date().toISOString()
  try {
    if (file.type === 'image') {
      const photo = await post<{ id: string }>(`${pageId}/photos`, { url: file.url, published: 'false', access_token: token })
      await post(`${pageId}/photo_stories`, { photo_id: photo.id, access_token: token })
      return { ok: true, externalUrl: `https://www.facebook.com/stories/${pageId}`, publishedAt: at }
    }
    const edge = format === 'reel' ? 'video_reels' : 'video_stories'
    const { video_id } = await post<{ video_id: string }>(`${pageId}/${edge}`, { upload_phase: 'start', access_token: token })
    const up = await fetch(`https://rupload.facebook.com/video-upload/${env('META_GRAPH_VERSION', 'FB_GRAPH_VERSION') ?? 'v24.0'}/${video_id}`, {
      method: 'POST',
      headers: { authorization: `OAuth ${token}`, file_url: file.url },
      signal: AbortSignal.timeout(120_000),
    })
    const upData = (await up.json().catch(() => ({}))) as { success?: boolean; error?: { code?: number; message?: string }; debug_info?: { message?: string } }
    if (!up.ok || upData.error || upData.success === false) throw new GraphError(upData.error?.code, upData.error?.message ?? upData.debug_info?.message ?? `HTTP ${up.status}`)
    if (format === 'reel') {
      await post(`${pageId}/video_reels`, { upload_phase: 'finish', video_id, video_state: 'PUBLISHED', description: caption, access_token: token })
      return { ok: true, externalUrl: `https://www.facebook.com/reel/${video_id}`, externalPostId: `${pageId}_${video_id}`, publishedAt: at }
    }
    await post(`${pageId}/video_stories`, { upload_phase: 'finish', video_id, access_token: token })
    return { ok: true, externalUrl: `https://www.facebook.com/stories/${pageId}`, publishedAt: at }
  } catch (e) {
    return { ok: false, error: e instanceof GraphError ? e.explain() : 'Facebook didn’t answer. Retry in a minute.', reconnect: e instanceof GraphError && (e.code === 190 || e.code === 102) }
  }
}

// ── Comments (Inbox) ──────────────────────────────────────────────────────
type FbComment = { id: string; from?: { id: string; name?: string }; message?: string; created_time: string; comments?: { data: { id: string; from?: { id: string }; message?: string; created_time: string }[] } }

/** The latest comments on a post (50, not the Page's own), with the Page's reply when there is one. Null when not connected. */
export async function facebookComments(restaurantId: string, externalAccountId: string, postId: string) {
  const pageId = externalAccountId.replace(/^facebook:/, '')
  const token = await facebookPageToken(restaurantId, externalAccountId)
  if (!token) return null
  const res = await get<{ data: FbComment[] }>(`${postId}/comments`, { fields: 'id,from{id,name},message,created_time,comments{id,from{id},message,created_time}', order: 'reverse_chronological', limit: '50', access_token: token })
  return res.data
    .filter((c) => c.from?.id !== pageId)
    .map((c) => {
      const mine = c.comments?.data.filter((r) => r.from?.id === pageId).sort((a, b) => a.created_time.localeCompare(b.created_time)).at(-1)
      return {
        externalId: c.id,
        // Facebook hides who commented unless the app is approved for it.
        author: c.from?.name ?? 'Facebook user',
        text: c.message ?? '',
        at: new Date(c.created_time).toISOString(),
        reply: mine ? { text: mine.message ?? '', at: new Date(mine.created_time).toISOString() } : null,
      }
    })
}

export async function replyOnFacebook(restaurantId: string, externalAccountId: string, commentId: string, text: string) {
  const token = await facebookPageToken(restaurantId, externalAccountId)
  if (!token) throw new GraphError(190, 'not connected')
  await post(`${commentId}/comments`, { message: text, access_token: token })
}

// ── Post numbers ──────────────────────────────────────────────────────────
type PostNumbers = { impressions: number; reach: number; likes: number; comments: number; shares: number; saves: number; clicks: number }

/** The first of these post insights metric names Facebook still answers (it renames them now and then); 0 when none does. */
async function postMetric(postId: string, names: string[], token: string): Promise<number> {
  for (const metric of names) {
    try {
      const out = await get<{ data: { values?: { value: number | Record<string, number> }[] }[] }>(`${postId}/insights`, { metric, access_token: token })
      const v = out.data[0]?.values?.[0]?.value
      if (v === undefined) continue
      return typeof v === 'number' ? v : Object.values(v).reduce((s, x) => s + x, 0)
    } catch (e) {
      if (e instanceof GraphError && (e.code === 190 || e.code === 102)) throw e
    }
  }
  return 0
}

/**
 * Reactions, comments, shares (any Page token), plus views, reach and clicks (needs read_insights).
 * Null when the Page isn't connected on the server; throws PostNumbersError when Facebook refuses.
 */
export async function facebookPostMetrics(restaurantId: string, externalAccountId: string, postId: string): Promise<PostNumbers | null> {
  const token = await facebookPageToken(restaurantId, externalAccountId)
  if (!token) return null
  try {
    const [counts, impressions, reach, clicks] = await Promise.all([
      get<{ shares?: { count?: number }; reactions?: { summary?: { total_count?: number } }; comments?: { summary?: { total_count?: number } } }>(postId, {
        fields: 'shares,reactions.summary(total_count).limit(0),comments.summary(total_count).limit(0)',
        access_token: token,
      }),
      postMetric(postId, ['post_media_view', 'post_impressions'], token),
      postMetric(postId, ['post_total_media_view_unique', 'post_impressions_unique'], token),
      postMetric(postId, ['post_clicks'], token),
    ])
    return {
      impressions,
      reach,
      likes: counts.reactions?.summary?.total_count ?? 0,
      comments: counts.comments?.summary?.total_count ?? 0,
      shares: counts.shares?.count ?? 0,
      saves: 0, // Facebook doesn't share saves
      clicks,
    }
  } catch (e) {
    throw new PostNumbersError(e instanceof GraphError ? e.code : undefined, e instanceof Error ? e.message : String(e))
  }
}

/** Facebook refused a post's numbers. `gone` = the post was deleted on Facebook; `reconnect` = the token no longer works. */
export class PostNumbersError extends Error {
  readonly gone: boolean
  readonly reconnect: boolean
  constructor(code: number | undefined, message: string) {
    super(message)
    this.gone = code === 100 && /does not exist|Unsupported get request/i.test(message)
    this.reconnect = code === 190 || code === 102
  }
}

export class GraphError extends Error {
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

export async function get<T>(path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${graph()}/${path}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(15_000) })
  return read<T>(res)
}
export async function post<T>(path: string, form: Record<string, string>): Promise<T> {
  const res = await fetch(`${graph()}/${path}`, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(30_000) })
  return read<T>(res)
}
async function read<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string } }
  if (!res.ok || data.error) throw new GraphError(data.error?.code, data.error?.message ?? `HTTP ${res.status}`)
  return data as T
}
