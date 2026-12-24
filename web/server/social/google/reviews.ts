/**
 * Google reviews of a connected Business Profile location (My Business API v4): read them into
 * the Inbox and post the restaurant's reply. Needs Google's approval of Business Profile API access.
 */
import { ReconnectError } from '../platforms/tokens'
import { googleToken, HttpError } from './oauth'

const API = 'https://mybusiness.googleapis.com/v4'
const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }

type Review = {
  name: string
  reviewer?: { displayName?: string; isAnonymous?: boolean }
  starRating?: string
  comment?: string
  createTime: string
  reviewReply?: { comment?: string; updateTime?: string }
}

export interface LiveReview {
  externalId: string
  author: string
  text: string
  at: string
  rating: number
  reply: { text: string; at: string } | null
}

async function call<T>(url: string, token: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(20_000) })
  const text = await res.text()
  if (!res.ok) throw new HttpError(res.status, `${res.status} ${url.split('?')[0]}: ${text.slice(0, 200)}`)
  return (text ? JSON.parse(text) : {}) as T
}

/** The 50 newest reviews of a location ("google:accounts/1/locations/2"). Throws ReconnectError / HttpError. */
export async function googleReviews(restaurantId: string, externalAccountId: string): Promise<LiveReview[]> {
  const location = externalAccountId.replace(/^google:/, '')
  const token = await googleToken(restaurantId, location)
  const res = await call<{ reviews?: Review[] }>(`${API}/${location}/reviews?pageSize=50&orderBy=updateTime%20desc`, token)
  return (res.reviews ?? []).map((r) => ({
    externalId: r.name,
    author: r.reviewer?.isAnonymous ? 'A Google user' : (r.reviewer?.displayName ?? 'A Google user'),
    text: r.comment ?? '',
    at: new Date(r.createTime).toISOString(),
    rating: STARS[r.starRating ?? ''] ?? 0,
    reply: r.reviewReply?.comment ? { text: r.reviewReply.comment, at: new Date(r.reviewReply.updateTime ?? r.createTime).toISOString() } : null,
  }))
}

/** Posts (or replaces) the restaurant's public reply to a review. */
export async function replyToGoogleReview(restaurantId: string, externalAccountId: string, reviewName: string, text: string) {
  const token = await googleToken(restaurantId, externalAccountId.replace(/^google:/, ''))
  await call(`${API}/${reviewName}/reply`, token, { method: 'PUT', body: JSON.stringify({ comment: text.slice(0, 4096) }) })
}

export { ReconnectError }
