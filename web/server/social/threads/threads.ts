/**
 * Threads (Threads API): connect a profile, publish to it, read a post's numbers.
 *
 *   GET /api/social/auth/threads/start     → Threads sign-in (popup, owners/managers)
 *   GET /api/social/auth/threads/callback  → keeps a long-lived token (60 days, refreshed before it
 *                                            runs out), remembers the profile, closes the popup.
 *
 * Keys (server only): THREADS_APP_ID, THREADS_APP_SECRET (the "Threads" use case of a Meta app).
 * Add <this site>/api/social/auth/threads/callback to its redirect callback URLs.
 * Needs: threads_basic, threads_content_publish, threads_manage_insights, threads_read_replies, threads_manage_replies.
 */
import type { PlatformOptions, PostMedia, PostMetrics } from '@social/api/types'
import { canManageWorkspace } from '@social/domain/permissions'
import { absoluteMediaUrl } from '../data/media'
import { withRestaurant } from '../data/restaurants'
import type { DeliveryResult } from '../meta/facebook'
import { checkState, failPopup, finishPopup, redirect, startState } from '../platforms/popup'
import { env, freshToken, ReconnectError, saveToken, type StoredToken } from '../platforms/tokens'
import { readSession } from '../session'

const API = 'https://graph.threads.net/v1.0'
const SCOPES = ['threads_basic', 'threads_content_publish', 'threads_manage_insights', 'threads_read_replies', 'threads_manage_replies']
const STATE_COOKIE = 'skipli_th_state'
const appId = () => env('THREADS_APP_ID')
const appSecret = () => env('THREADS_APP_SECRET')

export class ThreadsError extends Error {
  readonly code: number | undefined
  readonly status: number
  constructor(status: number, code: number | undefined, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
  get reconnect() {
    return this.status === 401 || this.code === 190
  }
}

async function call<T>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) })
  const data = (await res.json().catch(() => ({}))) as { error?: { code?: number; message?: string } }
  if (!res.ok || data.error) throw new ThreadsError(res.status, data.error?.code, data.error?.message ?? `HTTP ${res.status}`)
  return data as T
}
const getThreads = <T>(path: string, params: Record<string, string>) => call<T>(`${API}/${path}?${new URLSearchParams(params)}`)
const postThreads = <T>(path: string, form: Record<string, string>) => call<T>(`${API}/${path}`, { method: 'POST', body: new URLSearchParams(form) })

/** A long-lived token lasts 60 days; one at least a day old can be refreshed for another 60. */
async function refresh(t: StoredToken): Promise<StoredToken> {
  const out = await call<{ access_token: string; expires_in: number }>(`https://graph.threads.net/refresh_access_token?${new URLSearchParams({ grant_type: 'th_refresh_token', access_token: t.access })}`)
  return { access: out.access_token, expiresAt: Date.now() + out.expires_in * 1000 }
}

/** Refresh a week before the 60 days run out (refreshing needs the old token still valid). */
export const threadsToken = (restaurantId: string, userId: string) =>
  freshToken(restaurantId, 'threads', userId, refresh, Date.now() + 7 * 86_400_000 - 5 * 60_000)

// ── Sign-in ───────────────────────────────────────────────────────────────
export async function handleThreadsAuth(action: string, request: Request): Promise<Response> {
  if (request.method !== 'GET') return new Response('Use GET.', { status: 405 })
  if (!appId() || !appSecret()) return failPopup('threads', 'Threads isn’t set up on this server yet (THREADS_APP_ID, THREADS_APP_SECRET).')
  const session = readSession(request)
  if (!session) return failPopup('threads', 'Sign in to Skipli first, then connect Threads.')
  const url = new URL(request.url)
  const redirectUri = env('THREADS_REDIRECT_URI') ?? `${url.origin}/api/social/auth/threads/callback`

  if (action === 'start') {
    const { state, setCookie } = startState(request, STATE_COOKIE, '/api/social/auth/threads')
    const auth = new URL('https://threads.net/oauth/authorize')
    auth.search = new URLSearchParams({ client_id: appId()!, redirect_uri: redirectUri, scope: SCOPES.join(','), response_type: 'code', state }).toString()
    return redirect(auth.toString(), setCookie)
  }

  if (action === 'callback') {
    const { clear } = startState(request, STATE_COOKIE, '/api/social/auth/threads')
    const fail = (error: string) => failPopup('threads', error, clear)
    if (url.searchParams.get('error')) return fail('Threads sign-in was cancelled.')
    if (!checkState(request, STATE_COOKIE).ok) return fail('Sign-in expired. Please try again.')
    const code = url.searchParams.get('code')
    if (!code) return fail('Threads didn’t return a sign-in code.')
    try {
      const short = await call<{ access_token: string; user_id: string | number }>('https://graph.threads.net/oauth/access_token', {
        method: 'POST',
        body: new URLSearchParams({ client_id: appId()!, client_secret: appSecret()!, grant_type: 'authorization_code', redirect_uri: redirectUri, code }),
      })
      const long = await call<{ access_token: string; expires_in: number }>(
        `https://graph.threads.net/access_token?${new URLSearchParams({ grant_type: 'th_exchange_token', client_secret: appSecret()!, access_token: short.access_token })}`,
      )
      const me = await getThreads<{ id: string; username?: string; name?: string; threads_profile_picture_url?: string }>('me', { fields: 'id,username,name,threads_profile_picture_url', access_token: long.access_token })
      const followers = await getThreads<{ data: { total_value?: { value: number } }[] }>(`${me.id}/threads_insights`, { metric: 'followers_count', access_token: long.access_token })
        .then((r) => r.data[0]?.total_value?.value ?? 0)
        .catch(() => 0)
      const candidate = { id: `threads:${me.id}`, platform: 'threads' as const, name: me.name || me.username || 'Threads profile', handle: me.username ?? me.id, avatarUrl: me.threads_profile_picture_url ?? null, followers, live: true }
      await withRestaurant(session.r, async (core) => {
        core.actAs(session.u)
        if (!canManageWorkspace((await core.session.get()).user)) throw new Error('forbidden')
        await core.rememberCandidates([candidate], true)
      })
      await saveToken(session.r, 'threads', me.id, candidate.handle, { access: long.access_token, expiresAt: Date.now() + long.expires_in * 1000 }, session.u)
      await (await import('../platforms/hooks')).rememberMetaPerson('threads', me.id, session.r, [candidate.id]).catch((e) => console.warn(`[threads] couldn’t remember who connected: ${e instanceof Error ? e.message : e}`))
      console.log(`[threads] ${session.r}: @${candidate.handle} ready to connect`)
      return finishPopup({ type: 'skipli:connect', platform: 'threads', ok: true, candidates: [candidate], signedInAs: `@${candidate.handle}` }, clear)
    } catch (e) {
      if (e instanceof Error && e.message === 'forbidden') return fail('Only owners and managers can connect channels.')
      console.error('[threads] callback failed:', e instanceof Error ? e.message : e)
      return fail('Couldn’t finish connecting Threads. Please try again.')
    }
  }
  return new Response('Not found', { status: 404 })
}

// ── Publishing ────────────────────────────────────────────────────────────
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const REPLY_CONTROL = { everyone: 'everyone', followers: 'accounts_you_follow', mentioned: 'mentioned_only' } as const

async function ready(id: string, token: string, timeoutMs: number) {
  const until = Date.now() + timeoutMs
  for (let delay = 1500; ; delay = Math.min(delay * 1.5, 8000)) {
    const { status, error_message } = await getThreads<{ status?: string; error_message?: string }>(id, { fields: 'status,error_message', access_token: token })
    if (!status || status === 'FINISHED' || status === 'PUBLISHED') return
    if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`Threads couldn’t use this photo or video${error_message ? ` (${error_message})` : ''}.`)
    if (Date.now() + delay > until) throw new Error('Threads is still processing the video. Retry in a few minutes.')
    await wait(delay)
  }
}

export async function publishToThreads(restaurantId: string, externalId: string, caption: string, media: PostMedia[], options: PlatformOptions, { videoTimeoutMs = 90_000 } = {}): Promise<DeliveryResult> {
  const userId = externalId.replace(/^threads:/, '')
  let token: string
  try {
    token = await threadsToken(restaurantId, userId)
  } catch {
    return { ok: false, reconnect: true, error: 'The Threads connection expired or was removed. Reconnect it in Channels, then retry.' }
  }
  const files = media.map((m) => ({ ...m, url: absoluteMediaUrl(m.url) }))
  if (files.some((m) => !m.url.startsWith('https://'))) return { ok: false, error: 'A photo or video isn’t stored online, so Threads can’t fetch it. Upload it again, then retry.' }
  const text = caption.slice(0, 500)
  const replyControl = REPLY_CONTROL[options.threads?.replyControl ?? 'everyone']
  const item = (m: (typeof files)[number]): Record<string, string> => (m.type === 'video' ? { media_type: 'VIDEO', video_url: m.url } : { media_type: 'IMAGE', image_url: m.url })
  const make = (form: Record<string, string>) => postThreads<{ id: string }>(`${userId}/threads`, { ...form, access_token: token }).then((r) => r.id)
  try {
    let container: string
    if (!files.length) container = await make({ media_type: 'TEXT', text, reply_control: replyControl })
    else if (files.length === 1) container = await make({ ...item(files[0]), text, reply_control: replyControl })
    else {
      const children: string[] = []
      for (const m of files.slice(0, 20)) children.push(await make({ ...item(m), is_carousel_item: 'true' }))
      for (const c of children) await ready(c, token, videoTimeoutMs)
      container = await make({ media_type: 'CAROUSEL', children: children.join(','), text, reply_control: replyControl })
    }
    await ready(container, token, files.some((m) => m.type === 'video') ? videoTimeoutMs : 30_000)
    const { id } = await postThreads<{ id: string }>(`${userId}/threads_publish`, { creation_id: container, access_token: token })
    const { permalink } = await getThreads<{ permalink?: string }>(id, { fields: 'permalink', access_token: token }).catch(() => ({ permalink: undefined }))
    return { ok: true, externalUrl: permalink, externalPostId: id, publishedAt: new Date().toISOString() }
  } catch (e) {
    if (e instanceof ThreadsError) {
      if (e.reconnect) return { ok: false, reconnect: true, error: 'The Threads connection expired or was removed. Reconnect it in Channels, then retry.' }
      if (e.code === 4 || e.code === 17 || e.code === 613) return { ok: false, error: 'Threads allows 250 posts a day per profile; it asked us to wait. Retry later.' }
      return { ok: false, error: `Threads said: ${e.message}` }
    }
    return { ok: false, error: e instanceof Error && e.message.startsWith('Threads') ? e.message : 'Threads didn’t answer. Retry in a minute.' }
  }
}

/** A post's numbers (views, likes, replies, reposts + quotes + shares); null when not connected. */
export async function threadsPostMetrics(restaurantId: string, externalAccountId: string, mediaId: string): Promise<PostMetrics | null> {
  let token: string
  try {
    token = await threadsToken(restaurantId, externalAccountId.replace(/^threads:/, ''))
  } catch (e) {
    if (e instanceof ReconnectError) throw new ThreadsError(401, 190, e.message)
    throw e
  }
  const res = await getThreads<{ data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(`${mediaId}/insights`, { metric: 'views,likes,replies,reposts,quotes,shares', access_token: token })
  const n = (name: string) => {
    const m = res.data.find((x) => x.name === name)
    return m?.total_value?.value ?? m?.values?.[0]?.value ?? 0
  }
  return { impressions: n('views'), reach: n('views'), likes: n('likes'), comments: n('replies'), shares: n('reposts') + n('quotes') + n('shares'), saves: 0, clicks: 0 }
}

// ── Replies (Inbox) ───────────────────────────────────────────────────────
type ThreadsReply = { id: string; text?: string; username?: string; timestamp: string; replied_to?: { id: string } }

/** People's replies to a post (not the profile's own), with the profile's answer when there is one. Throws ThreadsError. */
export async function threadsComments(restaurantId: string, externalAccountId: string, ownHandle: string, mediaId: string) {
  let token: string
  try {
    token = await threadsToken(restaurantId, externalAccountId.replace(/^threads:/, ''))
  } catch (e) {
    throw new ThreadsError(401, 190, e instanceof Error ? e.message : String(e))
  }
  // The whole conversation, flattened: top-level replies answer the post, ours answer them.
  const res = await getThreads<{ data: ThreadsReply[] }>(`${mediaId}/conversation`, { fields: 'id,text,username,timestamp,replied_to{id}', reverse: 'false', access_token: token })
  const own = ownHandle.replace(/^@/, '')
  return res.data
    .filter((c) => c.replied_to?.id === mediaId && c.username !== own)
    .map((c) => {
      const mine = res.data.filter((r) => r.replied_to?.id === c.id && r.username === own).sort((a, b) => a.timestamp.localeCompare(b.timestamp)).at(-1)
      return {
        externalId: c.id,
        author: c.username ?? 'Threads user',
        text: c.text ?? '',
        at: new Date(c.timestamp).toISOString(),
        reply: mine ? { text: mine.text ?? '', at: new Date(mine.timestamp).toISOString() } : null,
      }
    })
}

/** Answers a reply: a text thread posted as a reply to it. Throws ThreadsError. */
export async function replyOnThreads(restaurantId: string, externalAccountId: string, replyId: string, text: string) {
  const userId = externalAccountId.replace(/^threads:/, '')
  let token: string
  try {
    token = await threadsToken(restaurantId, userId)
  } catch (e) {
    throw new ThreadsError(401, 190, e instanceof Error ? e.message : String(e))
  }
  const { id } = await postThreads<{ id: string }>(`${userId}/threads`, { media_type: 'TEXT', text: text.slice(0, 500), reply_to_id: replyId, access_token: token })
  await ready(id, token, 30_000)
  await postThreads(`${userId}/threads_publish`, { creation_id: id, access_token: token })
}
