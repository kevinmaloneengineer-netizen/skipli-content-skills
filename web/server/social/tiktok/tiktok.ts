/**
 * TikTok (Login Kit + Content Posting API): connect an account, post videos and photo
 * carousels to it, read a video's numbers.
 *
 *   GET /api/social/auth/tiktok/start     → TikTok sign-in (popup, owners/managers)
 *   GET /api/social/auth/tiktok/callback  → keeps the tokens (access 24 h, refreshed with the
 *                                           365-day refresh token), remembers the account.
 *
 * Keys (server only): TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET. Add
 * <this site>/api/social/auth/tiktok/callback as a redirect URI. TikTok fetches the files from
 * their URLs, so the media domain (PUBLIC_URL / S3) must be verified in the TikTok developer portal.
 * Until TikTok audits the app, posts can only be private ("Only me").
 */
import type { PlatformOptions, PostMedia, PostMetrics } from '@social/api/types'
import { canManageWorkspace } from '@social/domain/permissions'
import { absoluteMediaUrl } from '../data/media'
import { withRestaurant } from '../data/restaurants'
import type { DeliveryResult } from '../meta/facebook'
import { checkState, failPopup, finishPopup, redirect, startState } from '../platforms/popup'
import { env, freshToken, ReconnectError, saveToken, type StoredToken } from '../platforms/tokens'
import { readSession } from '../session'

const API = 'https://open.tiktokapis.com/v2'
const SCOPES = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.publish', 'video.list']
const STATE_COOKIE = 'skipli_tt_state'
const clientKey = () => env('TIKTOK_CLIENT_KEY')
const clientSecret = () => env('TIKTOK_CLIENT_SECRET')

export class TikTokError extends Error {
  readonly code: string
  readonly status: number
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
  get reconnect() {
    return this.status === 401 || this.code === 'access_token_invalid' || this.code === 'scope_not_authorized'
  }
}

async function call<T>(path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const { token, ...rest } = init
  const res = await fetch(path.startsWith('http') ? path : `${API}${path}`, {
    ...rest,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(rest.body && typeof rest.body === 'string' ? { 'content-type': 'application/json; charset=UTF-8' } : {}), ...(rest.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  })
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } | string; error_description?: string }
  const err = typeof data.error === 'string' ? { code: data.error, message: data.error_description } : data.error
  if (!res.ok || (err?.code && err.code !== 'ok')) throw new TikTokError(res.status, err?.code ?? 'http', err?.message || `HTTP ${res.status}`)
  return data as T
}

type TokenReply = { access_token: string; expires_in: number; refresh_token: string; refresh_expires_in: number; open_id: string }
const tokenOf = (t: TokenReply): StoredToken => ({ access: t.access_token, expiresAt: Date.now() + t.expires_in * 1000, refresh: t.refresh_token, refreshExpiresAt: Date.now() + t.refresh_expires_in * 1000 })

async function refresh(t: StoredToken): Promise<StoredToken> {
  if (!t.refresh) throw new Error('no refresh token')
  const out = await call<TokenReply>('/oauth/token/', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: clientKey()!, client_secret: clientSecret()!, grant_type: 'refresh_token', refresh_token: t.refresh }),
  })
  return tokenOf(out)
}

export const tiktokToken = (restaurantId: string, openId: string) => freshToken(restaurantId, 'tiktok', openId, refresh)

// ── Sign-in ───────────────────────────────────────────────────────────────
export async function handleTikTokAuth(action: string, request: Request): Promise<Response> {
  if (request.method !== 'GET') return new Response('Use GET.', { status: 405 })
  if (!clientKey() || !clientSecret()) return failPopup('tiktok', 'TikTok isn’t set up on this server yet (TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET).')
  const session = readSession(request)
  if (!session) return failPopup('tiktok', 'Sign in to Skipli first, then connect TikTok.')
  const url = new URL(request.url)
  const redirectUri = env('TIKTOK_REDIRECT_URI') ?? `${url.origin}/api/social/auth/tiktok/callback`

  if (action === 'start') {
    const { state, setCookie } = startState(request, STATE_COOKIE, '/api/social/auth/tiktok')
    const auth = new URL('https://www.tiktok.com/v2/auth/authorize/')
    auth.search = new URLSearchParams({ client_key: clientKey()!, scope: SCOPES.join(','), response_type: 'code', redirect_uri: redirectUri, state }).toString()
    return redirect(auth.toString(), setCookie)
  }

  if (action === 'callback') {
    const { clear } = startState(request, STATE_COOKIE, '/api/social/auth/tiktok')
    const fail = (error: string) => failPopup('tiktok', error, clear)
    if (url.searchParams.get('error')) return fail('TikTok sign-in was cancelled.')
    if (!checkState(request, STATE_COOKIE).ok) return fail('Sign-in expired. Please try again.')
    const code = url.searchParams.get('code')
    if (!code) return fail('TikTok didn’t return a sign-in code.')
    try {
      const t = await call<TokenReply>('/oauth/token/', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_key: clientKey()!, client_secret: clientSecret()!, code, grant_type: 'authorization_code', redirect_uri: redirectUri }),
      })
      const { data } = await call<{ data: { user: { open_id: string; display_name?: string; username?: string; avatar_url?: string; follower_count?: number } } }>(
        '/user/info/?fields=open_id,display_name,username,avatar_url,follower_count',
        { token: t.access_token },
      )
      const u = data.user
      const candidate = { id: `tiktok:${t.open_id}`, platform: 'tiktok' as const, name: u.display_name || u.username || 'TikTok account', handle: u.username ?? t.open_id, avatarUrl: u.avatar_url ?? null, followers: u.follower_count ?? 0, live: true }
      await withRestaurant(session.r, async (core) => {
        core.actAs(session.u)
        if (!canManageWorkspace((await core.session.get()).user)) throw new Error('forbidden')
        await core.rememberCandidates([candidate], true)
      })
      await saveToken(session.r, 'tiktok', t.open_id, candidate.handle, tokenOf(t), session.u)
      console.log(`[tiktok] ${session.r}: @${candidate.handle} ready to connect`)
      return finishPopup({ type: 'skipli:connect', platform: 'tiktok', ok: true, candidates: [candidate], signedInAs: `@${candidate.handle}` }, clear)
    } catch (e) {
      if (e instanceof Error && e.message === 'forbidden') return fail('Only owners and managers can connect channels.')
      console.error('[tiktok] callback failed:', e instanceof Error ? e.message : e)
      return fail('Couldn’t finish connecting TikTok. Please try again.')
    }
  }
  return new Response('Not found', { status: 404 })
}

// ── Publishing ────────────────────────────────────────────────────────────
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const PRIVACY = { public: 'PUBLIC_TO_EVERYONE', followers: 'FOLLOWER_OF_CREATOR', private: 'SELF_ONLY' } as const

export async function publishToTikTok(restaurantId: string, externalId: string, caption: string, media: PostMedia[], options: PlatformOptions, { statusTimeoutMs = 60_000 } = {}): Promise<DeliveryResult> {
  const openId = externalId.replace(/^tiktok:/, '')
  let token: string
  try {
    token = await tiktokToken(restaurantId, openId)
  } catch {
    return { ok: false, reconnect: true, error: 'The TikTok connection expired or was removed. Reconnect it in Channels, then retry.' }
  }
  const files = media.map((m) => ({ ...m, url: absoluteMediaUrl(m.url) }))
  const video = files.find((m) => m.type === 'video')
  const photos = files.filter((m) => m.type === 'image')
  if (!video && !photos.length) return { ok: false, error: 'TikTok needs a video or photos. Add one, then retry.' }
  if (video && files.length > 1) return { ok: false, error: 'TikTok takes one video on its own, or photos. Remove the extra files, then retry.' }
  if (files.some((m) => !m.url.startsWith('https://'))) return { ok: false, error: 'A photo or video isn’t stored online, so TikTok can’t fetch it. Upload it again, then retry.' }
  const o = options.tiktok ?? { privacy: 'private', allowComments: true, allowDuet: true, allowStitch: true }

  try {
    // What this creator may do right now (privacy choices, posting limits).
    const { data: creator } = await call<{ data: { privacy_level_options?: string[] } }>('/post/publish/creator_info/query/', { method: 'POST', token, body: '{}' })
    const privacy = PRIVACY[o.privacy]
    if (creator.privacy_level_options && !creator.privacy_level_options.includes(privacy))
      return { ok: false, error: o.privacy === 'private' ? 'TikTok refused private posts for this account. Check its settings, then retry.' : 'TikTok only allows private posts from Skipli until TikTok reviews the app. Set privacy to Only me, then retry.' }
    const postInfo = { title: caption.slice(0, video ? 2200 : 90), privacy_level: privacy, disable_comment: !o.allowComments }
    const { data } = video
      ? await call<{ data: { publish_id: string } }>('/post/publish/video/init/', {
          method: 'POST',
          token,
          body: JSON.stringify({ post_info: { ...postInfo, disable_duet: !o.allowDuet, disable_stitch: !o.allowStitch }, source_info: { source: 'PULL_FROM_URL', video_url: video.url } }),
        })
      : await call<{ data: { publish_id: string } }>('/post/publish/content/init/', {
          method: 'POST',
          token,
          body: JSON.stringify({
            post_info: { ...postInfo, description: caption.slice(0, 4000), auto_add_music: true },
            source_info: { source: 'PULL_FROM_URL', photo_cover_index: 0, photo_images: photos.slice(0, 35).map((p) => p.url) },
            post_mode: 'DIRECT_POST',
            media_type: 'PHOTO',
          }),
        })
    // TikTok downloads and posts in the background: wait a while for the result.
    const until = Date.now() + statusTimeoutMs
    for (let delay = 2000; ; delay = Math.min(delay * 1.5, 8000)) {
      const { data: s } = await call<{ data: { status: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] } }>('/post/publish/status/fetch/', {
        method: 'POST',
        token,
        body: JSON.stringify({ publish_id: data.publish_id }),
      })
      if (s.status === 'FAILED') return { ok: false, error: `TikTok couldn’t post it${s.fail_reason ? ` (${s.fail_reason.replace(/_/g, ' ')})` : ''}. Check the file, then retry.` }
      if (s.status === 'PUBLISH_COMPLETE') {
        const id = s.publicaly_available_post_id?.[0]
        return { ok: true, externalPostId: id ? String(id) : `publish:${data.publish_id}`, publishedAt: new Date().toISOString() }
      }
      // Still downloading/processing: TikTok finishes on its own; private posts never get a public id.
      if (Date.now() + delay > until) return { ok: true, externalPostId: `publish:${data.publish_id}`, publishedAt: new Date().toISOString() }
      await wait(delay)
    }
  } catch (e) {
    if (e instanceof TikTokError) {
      if (e.reconnect) return { ok: false, reconnect: true, error: 'The TikTok connection expired or was removed. Reconnect it in Channels, then retry.' }
      if (e.code === 'spam_risk_too_many_posts' || e.code === 'rate_limit_exceeded') return { ok: false, error: 'TikTok asked us to slow down: too many posts today. Retry later.' }
      if (e.code === 'url_ownership_unverified') return { ok: false, error: 'TikTok can’t fetch files from this site yet: its domain must be verified in the TikTok developer portal.' }
      return { ok: false, error: `TikTok said: ${e.message}` }
    }
    return { ok: false, error: 'TikTok didn’t answer. Retry in a minute.' }
  }
}

/** A public video's numbers; null when not connected or the post has no public video id. */
export async function tiktokPostMetrics(restaurantId: string, externalAccountId: string, videoId: string): Promise<PostMetrics | null> {
  if (!/^\d+$/.test(videoId)) return null
  let token: string
  try {
    token = await tiktokToken(restaurantId, externalAccountId.replace(/^tiktok:/, ''))
  } catch (e) {
    if (e instanceof ReconnectError) throw new TikTokError(401, 'access_token_invalid', e.message)
    throw e
  }
  const { data } = await call<{ data: { videos: { id: string; view_count?: number; like_count?: number; comment_count?: number; share_count?: number }[] } }>(
    '/video/query/?fields=id,view_count,like_count,comment_count,share_count',
    { method: 'POST', token, body: JSON.stringify({ filters: { video_ids: [videoId] } }) },
  )
  const v = data.videos[0]
  if (!v) return null
  return { impressions: v.view_count ?? 0, reach: v.view_count ?? 0, likes: v.like_count ?? 0, comments: v.comment_count ?? 0, shares: v.share_count ?? 0, saves: 0, clicks: 0 }
}
