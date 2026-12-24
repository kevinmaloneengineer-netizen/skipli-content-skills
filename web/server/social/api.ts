/**
 * The Social data API, under /api/social (the host signs people in, see ./session.ts):
 *
 *   POST /api/social/rpc            { method: 'posts.create', args: [...] }  → result
 *   POST /api/social/media/upload   { name, type, width, height, sizeBytes, dataUrl, folderId }
 *   POST /api/social/media/import   { url, name }  copies a photo made by this app's Content tools
 *
 * The same app logic as the browser demo (client/src/social/api/mock/mockApi.ts) runs here, per
 * restaurant, against Firestore. The browser never says who it is: the host's session does.
 */
import { ApiError } from '@social/api/client'
import type { MockSocialApi } from '@social/api/mock/mockApi'
import type { AccountInsights, MediaAsset, Platform } from '@social/api/types'
import { storeMediaFile, UPLOAD_LIMIT } from './data/media'
import { facebookComments, GraphError, replyOnFacebook } from './meta/facebook'
import { instagramComments, replyOnInstagram } from './meta/instagram'
import { googleReviews, replyToGoogleReview } from './google/reviews'
import { HttpError } from './google/oauth'
import { replyOnThreads, threadsComments, ThreadsError } from './threads/threads'
import { InsightsError, realAccountInsights } from './insights'
import { accessTokenFor, forgetAccount } from './platforms/access'
import { bareId, ReconnectError } from './platforms/tokens'
import { withRestaurant } from './data/restaurants'
import { readSession, type SessionData } from './session'

/** Everything the app may call. Not here on purpose: session.switchUser (demo only), access links (the host signs people in), ai.* (own routes), media.upload (below). */
const METHODS = new Set([
  'session.get', 'session.listUsers',
  'accounts.list', 'accounts.authorize', 'accounts.connect', 'accounts.reconnect', 'accounts.disconnect',
  'posts.list', 'posts.get', 'posts.create', 'posts.update', 'posts.remove', 'posts.duplicate', 'posts.approve', 'posts.requestChanges', 'posts.retry', 'posts.setPaused', 'posts.cancel', 'posts.reschedule',
  'campaigns.list', 'campaigns.create', 'campaigns.update', 'campaigns.remove',
  'media.list', 'media.update', 'media.remove', 'media.listFolders', 'media.saveFolder', 'media.removeFolder', 'media.listTags',
  'templates.list', 'templates.save', 'templates.setArchived', 'templates.remove', 'templates.listCategories', 'templates.saveCategory', 'templates.removeCategory',
  'comments.list', 'comments.inbox', 'comments.reply',
  'insights.account',
  'settings.get', 'settings.update',
  'notifications.list', 'notifications.markRead', 'notifications.markAllRead',
])

const json = (status: number, data: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data ?? null), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })

const fail = (e: unknown) => {
  if (e instanceof ApiError) {
    const status = e.code === 'unauthenticated' ? 401 : e.code === 'forbidden' ? 403 : e.code === 'not_found' ? 404 : e.code === 'locked' ? 429 : e.code === 'conflict' ? 409 : e.code === 'unavailable' ? 503 : 400
    return json(status, { error: e.message, code: e.code })
  }
  console.error('[api]', e)
  return json(500, { error: 'Something went wrong on our side. Please try again.', code: 'server' })
}

async function body(request: Request, limit = 1024 * 1024): Promise<any> {
  const text = await request.text()
  if (text.length > limit) throw new ApiError('That’s too big to send.', 'too_large')
  try {
    return JSON.parse(text || '{}')
  } catch {
    throw new ApiError('Invalid request.', 'invalid')
  }
}

/** Runs `fn` as the signed-in member of their restaurant. */
async function signedIn<T>(request: Request, fn: (core: MockSocialApi, s: SessionData) => Promise<T> | T): Promise<T> {
  const s = readSession(request)
  if (!s) throw new ApiError('Please sign in again.', 'unauthenticated')
  return withRestaurant(s.r, (core) => {
    core.actAs(s.u)
    return fn(core, s)
  })
}

const NAMES: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram', threads: 'Threads', tiktok: 'TikTok', google: 'Google' }

/**
 * A real connected account shows its own numbers from the platform (Facebook Page, Instagram,
 * Threads, TikTok, Google Business). Sample accounts, or when the platform refuses, show sample
 * numbers and say why.
 * Live numbers are kept 10 minutes (each read is several platform calls); sample numbers never.
 */
const LIVE_TTL_MS = 10 * 60_000
const liveCache = new Map<string, { at: number; value: AccountInsights & { source: 'live' } }>()

async function accountInsights(core: MockSocialApi, restaurantId: string, accountId: string, rangeDays: number) {
  const days = Math.min(90, Math.max(1, Math.round(rangeDays)))
  const key = `${restaurantId}|${accountId}|${days}`
  const hit = liveCache.get(key)
  if (hit && Date.now() - hit.at < LIVE_TTL_MS) return hit.value
  const sample = await core.insights.account(accountId, days)
  const acc = (await core.accounts.list()).find((a) => a.id === accountId)
  if (!acc?.live || !acc.externalId) return { ...sample, source: 'sample' as const }
  const name = NAMES[acc.platform]
  try {
    const token = await accessTokenFor(restaurantId, acc)
    if (!token) return { ...sample, source: 'sample' as const, liveError: `This ${name} account isn’t connected on the server. Reconnect it in Channels to see its real numbers.` }
    const { timezone } = (await core.session.get()).restaurant
    const real = await realAccountInsights(accountId, { platform: acc.platform, externalId: bareId(acc.platform, acc.externalId), accessToken: token }, days, timezone, sample.postsPublished)
    const value = { ...real, source: 'live' as const }
    if (liveCache.size > 500) liveCache.clear()
    liveCache.set(key, { at: Date.now(), value })
    return value
  } catch (e) {
    const expired = e instanceof ReconnectError || (e instanceof InsightsError && e.reconnect)
    if (expired) core.markAccountExpired(accountId)
    const why = expired ? `The ${name} connection expired. Reconnect it in Channels.` : `${name} didn’t share this account’s numbers. Reconnect it and allow insights.`
    if (!(e instanceof InsightsError) && !(e instanceof ReconnectError)) console.error('[insights]', e)
    return { ...sample, source: 'sample' as const, liveError: why }
  }
}

// ── Inbox: real comments (Facebook Pages, Instagram, Threads) and Google reviews ──
/** When comments were last read: per post (2 min) and for the whole Inbox (3 min). */
const commentsReadAt = new Map<string, number>()
const POST_COMMENTS_MS = 2 * 60_000
const INBOX_MS = 3 * 60_000

/** Reads the platform's comments for these posts (outside the restaurant's lock) and adds the new ones. */
async function pullComments(request: Request, key: string, everyMs: number, postId?: string) {
  const s = readSession(request)
  if (!s) return
  const k = `${s.r}|${key}`
  if (Date.now() - (commentsReadAt.get(k) ?? 0) < everyMs) return
  commentsReadAt.set(k, Date.now())
  if (commentsReadAt.size > 2000) commentsReadAt.clear()
  const { targets, places } = await withRestaurant(s.r, (core) => ({
    targets: core.liveCommentTargets(postId ? { postId, withinDays: 90, limit: 4 } : {}),
    // Google reviews aren't under a post: the whole Inbox reads them, a post's page doesn't.
    places: postId ? [] : core.liveReviewAccounts(),
  }))
  const expired = new Set<string>()
  /** No permission yet, or the post was deleted: the Inbox just shows what it has. A dead sign-in marks the account. */
  const failed = (accountId: string, what: string, e: unknown) => {
    const dead = (e instanceof GraphError && (e.code === 190 || e.code === 102)) || (e instanceof ThreadsError && e.reconnect) || e instanceof ReconnectError || (e instanceof HttpError && e.status === 401)
    if (dead) expired.add(accountId)
    else if (!(e instanceof GraphError) && !(e instanceof ThreadsError) && !(e instanceof HttpError)) console.error(`[inbox] ${s.r} ${what}:`, e instanceof Error ? e.message : e)
    return null
  }
  const found = await Promise.all([
    ...targets.map(async (t) => {
      try {
        const handle = t.handle.replace(/^@/, '')
        const list =
          t.platform === 'instagram'
            ? await instagramComments(s.r, t.externalAccountId, handle, t.externalPostId)
            : t.platform === 'threads'
              ? await threadsComments(s.r, t.externalAccountId, handle, t.externalPostId)
              : await facebookComments(s.r, t.externalAccountId, t.externalPostId)
        return list ? { postId: t.postId as string | null, accountId: t.accountId, list } : null
      } catch (e) {
        return failed(t.accountId, t.postId, e)
      }
    }),
    ...places.map(async (p) => {
      try {
        return { postId: null, accountId: p.accountId, list: await googleReviews(s.r, p.externalAccountId) }
      } catch (e) {
        return failed(p.accountId, 'reviews', e)
      }
    }),
  ])
  const got = found.filter((x) => x !== null)
  if (got.length || expired.size)
    await withRestaurant(s.r, (core) => {
      got.forEach(({ postId, accountId, list }) => core.mergeLiveComments(postId, accountId, list))
      expired.forEach((id) => core.markAccountExpired(id))
    })
}

/** A reply to a real comment goes to the platform first; only then is it saved here. */
async function replyToComment(request: Request, commentId: string, text: string) {
  const s = readSession(request)
  if (!s) throw new ApiError('Please sign in again.', 'unauthenticated')
  const info = await withRestaurant(s.r, (core) => core.liveCommentInfo(commentId))
  const message = text.trim()
  if (info && message && message.length <= 4000) {
    const name = NAMES[info.platform]
    try {
      if (info.platform === 'instagram') await replyOnInstagram(s.r, info.externalAccountId, info.externalCommentId, message)
      else if (info.platform === 'facebook') await replyOnFacebook(s.r, info.externalAccountId, info.externalCommentId, message)
      else if (info.platform === 'threads') await replyOnThreads(s.r, info.externalAccountId, info.externalCommentId, message)
      else if (info.platform === 'google') await replyToGoogleReview(s.r, info.externalAccountId, info.externalCommentId, message)
    } catch (e) {
      if ((e instanceof ThreadsError && e.reconnect) || e instanceof ReconnectError || (e instanceof HttpError && e.status === 401))
        throw new ApiError(`The ${name} connection expired. Reconnect it in Channels, then reply again.`, 'reconnect')
      if (e instanceof ThreadsError) throw new ApiError(`${name} said: ${e.message}`, 'platform')
      if (e instanceof HttpError && e.status === 403) throw new ApiError(`${name} hasn’t allowed Skipli to reply yet. Reconnect the account and allow it.`, 'forbidden')
      if (e instanceof GraphError && (e.code === 190 || e.code === 102)) throw new ApiError(`The ${name} connection expired. Reconnect it in Channels, then reply again.`, 'reconnect')
      if (e instanceof GraphError && (e.code === 10 || e.code === 200)) throw new ApiError(`${name} hasn’t allowed Skipli to reply to comments yet. Reconnect the account and allow it.`, 'forbidden')
      if (e instanceof GraphError) throw new ApiError(`${name} said: ${e.message}`, 'platform')
      throw new ApiError(`${name} didn’t answer. Try again in a minute.`, 'unavailable')
    }
  }
  return signedIn(request, (core) => core.comments.reply(commentId, text))
}

export async function handleApi(path: string, request: Request): Promise<Response> {
  try {
    if (path === 'rpc' && request.method === 'POST') {
      const { method, args = [] } = await body(request)
      if (typeof method !== 'string' || !METHODS.has(method) || !Array.isArray(args)) throw new ApiError('Unknown action.', 'invalid')
      // Comments on real posts are read from the platform first (outside the lock), at most every few minutes.
      if (method === 'comments.list' && typeof args[0] === 'string') await pullComments(request, `post:${args[0]}`, POST_COMMENTS_MS, args[0]).catch((e) => console.error('[inbox]', e))
      if (method === 'comments.inbox') await pullComments(request, 'inbox', INBOX_MS).catch((e) => console.error('[inbox]', e))
      if (method === 'comments.reply') return json(200, await replyToComment(request, String(args[0]), String(args[1] ?? '')))
      const result = await signedIn(request, async (core, s) => {
        // A real account also loses its saved sign-in when it is disconnected.
        if (method === 'accounts.disconnect') {
          const acc = (await core.accounts.list()).find((a) => a.id === args[0])
          await core.accounts.disconnect(String(args[0]))
          if (acc?.live && acc.externalId) await forgetAccount(s.r, acc)
          for (const k of liveCache.keys()) if (k.startsWith(`${s.r}|${args[0]}|`)) liveCache.delete(k)
          return
        }
        // A real account comes back only through its platform's sign-in (which saves a new token), not by flipping its status.
        if (method === 'accounts.reconnect') {
          const acc = (await core.accounts.list()).find((a) => a.id === args[0])
          if (acc?.live) throw new ApiError(`Sign in with ${NAMES[acc.platform]} again to reconnect ${acc.name}.`, 'invalid')
        }
        if (method === 'insights.account') return accountInsights(core, s.r, String(args[0]), Number(args[1]) || 30)
        const [ns, fn] = method.split('.')
        const target = (core as unknown as Record<string, Record<string, (...a: unknown[]) => unknown>>)[ns]
        return target[fn](...args)
      })
      return json(200, result)
    }

    if (path === 'media/upload' && request.method === 'POST') {
      const b = await body(request, UPLOAD_LIMIT * 1.4)
      const asset = await signedIn(request, async (core, s) => {
        if (typeof b.dataUrl !== 'string' || typeof b.name !== 'string' || (b.type !== 'image' && b.type !== 'video')) throw new ApiError('This file could not be read.', 'invalid')
        const url = await storeMediaFile(s.r, b.dataUrl, b.name)
        const file: Pick<MediaAsset, 'name' | 'url' | 'type' | 'width' | 'height' | 'sizeBytes'> = {
          name: b.name.slice(0, 200),
          url,
          type: b.type,
          width: Number(b.width) || 1080,
          height: Number(b.height) || 1080,
          sizeBytes: Number(b.sizeBytes) || 0,
        }
        return core.addMedia(file, typeof b.folderId === 'string' ? b.folderId : null)
      })
      return json(200, asset)
    }

    // A photo made by the Content tools (a news card, a generated image): copy it into Social's own
    // storage, so it still works when Facebook fetches it days later. Only from this app's own address.
    if (path === 'media/import' && request.method === 'POST') {
      const b = await body(request)
      const url = await signedIn(request, async (_core, s) => importContentImage(s.r, String(b.url ?? ''), String(b.name ?? 'image.png'), request, s.self))
      return json(200, { url })
    }

    return json(404, { error: 'Not found', code: 'not_found' })
  } catch (e) {
    return fail(e)
  }
}

const IMPORT_LIMIT = 10 * 1024 * 1024

async function importContentImage(restaurantId: string, url: string, name: string, request: Request, selfOrigin?: string): Promise<string> {
  const self = new URL(request.url)
  let target: URL
  try {
    target = new URL(url, self)
  } catch {
    throw new ApiError('This photo can’t be copied here.', 'invalid')
  }
  // This app's own address: as the browser sees it, or PUBLIC_URL (links the server writes use it).
  const own = new Set([self.host, ...(process.env.PUBLIC_URL ? [new URL(process.env.PUBLIC_URL).host] : [])])
  if (!own.has(target.host) || !/^\/(api\/public|media)\//.test(target.pathname)) throw new ApiError('Only photos made in Skipli can be copied here.', 'invalid')
  // Read from this server itself (never from the address the request names), with the signed-in
  // person's cookie, so their own result pictures load too.
  if (!selfOrigin) throw new ApiError('This photo can’t be copied here.', 'invalid')
  const res = await fetch(new URL(target.pathname + target.search, selfOrigin), { redirect: 'error', signal: AbortSignal.timeout(20_000), headers: { cookie: request.headers.get('cookie') ?? '' } })
  const type = res.headers.get('content-type')?.split(';')[0].trim() ?? ''
  if (!res.ok || !/^image\/(png|jpeg|webp)$/.test(type)) throw new ApiError('That link didn’t return a photo.', 'invalid')
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length > IMPORT_LIMIT) throw new ApiError('This photo is too big to copy.', 'too_large')
  return storeMediaFile(restaurantId, `data:${type};base64,${bytes.toString('base64')}`, name.slice(0, 120))
}
