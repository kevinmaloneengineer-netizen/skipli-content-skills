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
import type { MediaAsset } from '@social/api/types'
import { storeMediaFile, UPLOAD_LIMIT } from './data/media'
import { facebookPageToken, forgetFacebookPage } from './meta/facebook'
import { InsightsError, realAccountInsights } from './insights'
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
  'rememberCandidates',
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

/**
 * A real Facebook Page shows the Page's own numbers (needs read_insights on the token).
 * Anything else, or when Facebook refuses, shows sample numbers and says why.
 */
async function accountInsights(core: MockSocialApi, restaurantId: string, accountId: string, rangeDays: number) {
  const days = Math.min(90, Math.max(1, Math.round(rangeDays)))
  const sample = await core.insights.account(accountId, days)
  const acc = (await core.accounts.list()).find((a) => a.id === accountId)
  if (!acc?.live || acc.platform !== 'facebook' || !acc.externalId) return { ...sample, source: 'sample' as const }
  const token = await facebookPageToken(restaurantId, acc.externalId)
  if (!token) return { ...sample, source: 'sample' as const, liveError: 'This Page isn’t connected on the server. Reconnect it in Channels to see its real numbers.' }
  try {
    const { timezone } = (await core.session.get()).restaurant
    const real = await realAccountInsights(accountId, { platform: 'facebook', externalId: acc.externalId.replace(/^facebook:/, ''), accessToken: token }, days, timezone, sample.postsPublished)
    return { ...real, source: 'live' as const }
  } catch (e) {
    const why = e instanceof InsightsError && e.reconnect ? 'The Facebook connection expired. Reconnect the Page in Channels.' : 'Facebook didn’t share this Page’s numbers. Reconnect the Page and allow insights.'
    if (!(e instanceof InsightsError)) console.error('[insights]', e)
    return { ...sample, source: 'sample' as const, liveError: why }
  }
}

export async function handleApi(path: string, request: Request): Promise<Response> {
  try {
    if (path === 'rpc' && request.method === 'POST') {
      const { method, args = [] } = await body(request)
      if (typeof method !== 'string' || !METHODS.has(method) || !Array.isArray(args)) throw new ApiError('Unknown action.', 'invalid')
      const result = await signedIn(request, async (core, s) => {
        if (method === 'rememberCandidates') return core.rememberCandidates(args[0])
        // A real Facebook Page also loses its saved token when it is disconnected.
        if (method === 'accounts.disconnect') {
          const acc = (await core.accounts.list()).find((a) => a.id === args[0])
          await core.accounts.disconnect(String(args[0]))
          if (acc?.live && acc.platform === 'facebook' && acc.externalId) await forgetFacebookPage(s.r, acc.externalId)
          return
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
