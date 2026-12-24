/**
 * Instagram professional accounts (Instagram Graph API, through the linked Facebook Page's token):
 * publish, read a post's numbers, read and answer comments.
 *
 * Publishing is two steps: make a media container from public photo/video URLs, wait until
 * Instagram has fetched it, then publish the container. Instagram needs at least one photo or
 * video; carousels take 2 to 10.
 *
 * Needs (App Review): instagram_basic, instagram_content_publish, instagram_manage_insights,
 * instagram_manage_comments, and the Page permissions.
 */
import type { PlatformOptions, PostMedia, PostMetrics } from '@social/api/types'
import { absoluteMediaUrl } from '../data/media'
import { get, GraphError, instagramToken, post, type DeliveryResult } from './facebook'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Waits until Instagram has fetched a container's photo/video (videos take a while). */
async function ready(containerId: string, token: string, timeoutMs: number) {
  const until = Date.now() + timeoutMs
  for (let delay = 1500; ; delay = Math.min(delay * 1.5, 8000)) {
    const { status_code } = await get<{ status_code?: string }>(containerId, { fields: 'status_code', access_token: token })
    if (!status_code || status_code === 'FINISHED' || status_code === 'PUBLISHED') return
    if (status_code === 'ERROR' || status_code === 'EXPIRED') throw new IgError('Instagram couldn’t use this photo or video. Check its size and format (JPEG photos; MP4 videos up to 15 minutes), then retry.')
    if (Date.now() + delay > until) throw new IgError('Instagram is still processing the video. Retry in a few minutes.')
    await wait(delay)
  }
}

class IgError extends Error {}

export async function publishToInstagram(
  restaurantId: string,
  externalId: string,
  caption: string,
  media: PostMedia[],
  options: PlatformOptions,
  { videoTimeoutMs = 90_000 } = {},
): Promise<DeliveryResult> {
  const igId = externalId.replace(/^instagram:/, '')
  const token = await instagramToken(restaurantId, externalId)
  if (!token) return { ok: false, reconnect: true, error: 'This Instagram account isn’t connected on the server. Reconnect it in Channels, then retry.' }
  const files = media.map((m) => ({ ...m, url: absoluteMediaUrl(m.url) }))
  if (!files.length) return { ok: false, error: 'Instagram needs a photo or video. Add one, then retry.' }
  if (files.some((m) => !m.url.startsWith('https://'))) return { ok: false, error: 'A photo or video isn’t stored online, so Instagram can’t fetch it. Upload it again, then retry.' }
  const format = options.instagram?.format ?? 'feed'

  try {
    const make = (form: Record<string, string>) => post<{ id: string }>(`${igId}/media`, { ...form, access_token: token }).then((r) => r.id)
    const item = (m: (typeof files)[number], extra: Record<string, string> = {}) =>
      m.type === 'video' ? { media_type: extra.media_type ?? 'VIDEO', video_url: m.url, ...extra } : { image_url: m.url, ...extra }
    let container: string
    if (format === 'story') {
      container = await make(item(files[0], { media_type: 'STORIES' }))
    } else if (format === 'reel' || (files.length === 1 && files[0].type === 'video')) {
      const video = files.find((m) => m.type === 'video')
      if (!video) return { ok: false, error: 'A Reel needs a video. Add one or change the format to Feed, then retry.' }
      container = await make({ media_type: 'REELS', video_url: video.url, caption })
    } else if (files.length === 1) {
      container = await make({ image_url: files[0].url, caption })
    } else {
      const children: string[] = []
      for (const m of files.slice(0, 10)) {
        const id = await make(item(m, { is_carousel_item: 'true' }))
        if (m.type === 'video') await ready(id, token, videoTimeoutMs)
        children.push(id)
      }
      container = await make({ media_type: 'CAROUSEL', children: children.join(','), caption })
    }
    await ready(container, token, files.some((m) => m.type === 'video') ? videoTimeoutMs : 30_000)
    const { id } = await post<{ id: string }>(`${igId}/media_publish`, { creation_id: container, access_token: token })
    const first = options.instagram?.firstComment?.trim()
    if (first && format !== 'story') await post(`${id}/comments`, { message: first.slice(0, 2200), access_token: token }).catch((e) => console.warn(`[instagram] first comment: ${e instanceof Error ? e.message : e}`))
    const { permalink } = await get<{ permalink?: string }>(id, { fields: 'permalink', access_token: token }).catch(() => ({ permalink: undefined }))
    return { ok: true, externalUrl: permalink, externalPostId: id, publishedAt: new Date().toISOString() }
  } catch (e) {
    if (e instanceof IgError) return { ok: false, error: e.message }
    if (e instanceof GraphError) {
      const c = e.code ?? 0
      if (c === 190 || c === 102) return { ok: false, reconnect: true, error: 'The Instagram connection expired or was removed. Reconnect it in Channels, then retry.' }
      if (c === 10 || c === 200 || (c > 200 && c < 300)) return { ok: false, error: 'Instagram didn’t allow posting to this account. Reconnect it and allow posting.' }
      if (c === 4 || c === 17 || c === 32 || c === 613 || c === 9) return { ok: false, error: 'Instagram allows 50 posts a day per account; it asked us to wait. Retry later.' }
      return { ok: false, error: `Instagram said: ${e.message}` }
    }
    return { ok: false, error: 'Instagram didn’t answer. Retry in a minute.' }
  }
}

/** The first of these media insights names Instagram still answers; 0 when none does. */
async function metric(mediaId: string, names: string[], token: string): Promise<number> {
  for (const name of names) {
    try {
      const out = await get<{ data: { values?: { value: number }[]; total_value?: { value: number } }[] }>(`${mediaId}/insights`, { metric: name, access_token: token })
      const v = out.data[0]?.total_value?.value ?? out.data[0]?.values?.[0]?.value
      if (typeof v === 'number') return v
    } catch (e) {
      if (e instanceof GraphError && (e.code === 190 || e.code === 102)) throw e
    }
  }
  return 0
}

/** A post's numbers; null when the account isn't connected on the server. Throws GraphError. */
export async function instagramPostMetrics(restaurantId: string, externalAccountId: string, mediaId: string): Promise<PostMetrics | null> {
  const token = await instagramToken(restaurantId, externalAccountId)
  if (!token) return null
  const [counts, views, reach, saved, shares] = await Promise.all([
    get<{ like_count?: number; comments_count?: number }>(mediaId, { fields: 'like_count,comments_count', access_token: token }),
    metric(mediaId, ['views', 'impressions', 'plays'], token),
    metric(mediaId, ['reach'], token),
    metric(mediaId, ['saved'], token),
    metric(mediaId, ['shares'], token),
  ])
  return { impressions: views, reach, likes: counts.like_count ?? 0, comments: counts.comments_count ?? 0, shares, saves: saved, clicks: 0 }
}

export interface LiveComment {
  externalId: string
  author: string
  text: string
  at: string
  /** Our own answer to it, if the account already replied. */
  reply: { text: string; at: string } | null
}

type IgComment = { id: string; username?: string; text?: string; timestamp: string; replies?: { data: { id: string; username?: string; text?: string; timestamp: string }[] } }

/** The latest comments on a post (50), with the account's own reply when there is one. */
export async function instagramComments(restaurantId: string, externalAccountId: string, ownHandle: string, mediaId: string): Promise<LiveComment[] | null> {
  const token = await instagramToken(restaurantId, externalAccountId)
  if (!token) return null
  const res = await get<{ data: IgComment[] }>(`${mediaId}/comments`, { fields: 'id,username,text,timestamp,replies{id,username,text,timestamp}', limit: '50', access_token: token })
  return res.data
    .filter((c) => c.username !== ownHandle)
    .map((c) => {
      const mine = c.replies?.data.filter((r) => r.username === ownHandle).sort((a, b) => a.timestamp.localeCompare(b.timestamp)).at(-1)
      return { externalId: c.id, author: c.username ?? 'Instagram user', text: c.text ?? '', at: new Date(c.timestamp).toISOString(), reply: mine ? { text: mine.text ?? '', at: new Date(mine.timestamp).toISOString() } : null }
    })
}

export async function replyOnInstagram(restaurantId: string, externalAccountId: string, commentId: string, text: string) {
  const token = await instagramToken(restaurantId, externalAccountId)
  if (!token) throw new GraphError(190, 'not connected')
  await post(`${commentId}/replies`, { message: text, access_token: token })
}
