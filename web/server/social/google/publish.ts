/**
 * Posts to a Google Business Profile location (My Business API v4 localPosts):
 * an update, an offer or an event, with an optional button and photo.
 */
import type { PlatformOptions, PostMedia } from '@social/api/types'
import { absoluteMediaUrl } from '../data/media'
import type { DeliveryResult } from '../meta/facebook'
import { ReconnectError } from '../platforms/tokens'
import { googleToken } from './oauth'

const API = 'https://mybusiness.googleapis.com/v4'

/** "2026-12-24" → { year, month, day } */
const dateOf = (s: string) => {
  const [year, month, day] = s.split('-').map(Number)
  return year && month && day ? { year, month, day } : null
}

export async function publishToGoogle(restaurantId: string, externalId: string, caption: string, media: PostMedia[], options: PlatformOptions): Promise<DeliveryResult> {
  const location = externalId.replace(/^google:/, '')
  if (!location.startsWith('accounts/')) return { ok: false, reconnect: true, error: 'This Google location was connected before posting was possible. Reconnect it in Channels, then retry.' }
  let token: string
  try {
    token = await googleToken(restaurantId, location)
  } catch (e) {
    return { ok: false, reconnect: e instanceof ReconnectError, error: e instanceof ReconnectError ? 'The Google connection expired or was removed. Reconnect it in Channels, then retry.' : 'Google didn’t answer. Retry in a minute.' }
  }
  const g = options.google ?? { type: 'update', cta: 'NONE', ctaUrl: '', title: '', startDate: '', endDate: '', couponCode: '', terms: '' }
  const photos = media.filter((m) => m.type === 'image').map((m) => absoluteMediaUrl(m.url))
  if (media.some((m) => m.type === 'video')) return { ok: false, error: 'Google Business posts take photos, not videos. Remove the video, then retry.' }
  if (photos.some((u) => !u.startsWith('https://'))) return { ok: false, error: 'A photo isn’t stored online, so Google can’t fetch it. Upload it again, then retry.' }

  const body: Record<string, unknown> = {
    languageCode: 'en',
    summary: caption.slice(0, 1500),
    topicType: g.type === 'offer' ? 'OFFER' : g.type === 'event' ? 'EVENT' : 'STANDARD',
    ...(photos[0] ? { media: [{ mediaFormat: 'PHOTO', sourceUrl: photos[0] }] } : {}),
  }
  if (g.cta && g.cta !== 'NONE' && g.type !== 'offer') body.callToAction = g.cta === 'CALL' ? { actionType: 'CALL' } : { actionType: g.cta, url: g.ctaUrl }
  if (g.type === 'offer' || g.type === 'event') {
    const start = dateOf(g.startDate)
    const end = dateOf(g.endDate || g.startDate)
    if (!g.title.trim() || !start || !end) return { ok: false, error: 'Offers and events need a title and dates. Add them, then retry.' }
    body.event = { title: g.title.slice(0, 58), schedule: { startDate: start, endDate: end } }
  }
  if (g.type === 'offer') body.offer = { ...(g.couponCode ? { couponCode: g.couponCode } : {}), ...(g.terms ? { termsConditions: g.terms } : {}), ...(g.ctaUrl ? { redeemOnlineUrl: g.ctaUrl } : {}) }

  try {
    const res = await fetch(`${API}/${location}/localPosts`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    })
    const data = (await res.json().catch(() => ({}))) as { name?: string; searchUrl?: string; error?: { message?: string; status?: string } }
    if (res.status === 401) return { ok: false, reconnect: true, error: 'The Google connection expired or was removed. Reconnect it in Channels, then retry.' }
    if (res.status === 403 || res.status === 429) return { ok: false, error: 'Google hasn’t approved Skipli’s access to Business Profile posts yet, or asked us to wait. Retry later.' }
    if (!res.ok || !data.name) return { ok: false, error: `Google said: ${data.error?.message ?? `HTTP ${res.status}`}` }
    return { ok: true, externalUrl: data.searchUrl, externalPostId: data.name, publishedAt: new Date().toISOString() }
  } catch {
    return { ok: false, error: 'Google didn’t answer. Retry in a minute.' }
  }
}
