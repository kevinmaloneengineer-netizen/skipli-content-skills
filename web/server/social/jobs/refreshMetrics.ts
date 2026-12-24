/**
 * Reads the real numbers (views, reach, reactions, comments, shares, clicks) of posts that went out
 * to connected channels (Facebook, Instagram, Threads, TikTok), for every restaurant, so Insights and
 * the post page show them. Google Business posts have no per-post numbers.
 * Each post is read at most once an hour, for 30 days after it went out.
 * The host server runs it with the publisher (./host.mjs).
 *
 * The platforms are called outside the restaurant's lock (it can be slow); only the results are saved.
 */
import { withRestaurant } from '../data/restaurants'
import { getStore } from '../data/store'
import type { Platform, PostMetrics } from '@social/api/types'
import { facebookPostMetrics, GraphError, PostNumbersError } from '../meta/facebook'
import { instagramPostMetrics } from '../meta/instagram'
import { ReconnectError } from '../platforms/tokens'
import { threadsPostMetrics, ThreadsError } from '../threads/threads'
import { tiktokPostMetrics, TikTokError } from '../tiktok/tiktok'

export interface RefreshMetricsReport {
  restaurants: number
  /** Posts whose numbers were saved. */
  updated: number
  failed: string[]
  ms: number
}

type Reader = (restaurantId: string, platform: Platform, externalAccountId: string, externalPostId: string) => Promise<PostMetrics | null>

/** Each platform's reader; errors come out as PostNumbersError (gone / reconnect) or as they are. */
export const readPostMetrics: Reader = async (r, platform, account, postId) => {
  try {
    if (platform === 'facebook') return await facebookPostMetrics(r, account, postId)
    if (platform === 'instagram') return await instagramPostMetrics(r, account, postId)
    if (platform === 'threads') return await threadsPostMetrics(r, account, postId)
    if (platform === 'tiktok') return await tiktokPostMetrics(r, account, postId)
    return null
  } catch (e) {
    if (e instanceof PostNumbersError) throw e
    if (e instanceof GraphError) throw new PostNumbersError(e.code, e.message)
    if (e instanceof ReconnectError || ((e instanceof ThreadsError || e instanceof TikTokError) && e.reconnect)) throw new PostNumbersError(190, e.message)
    throw e
  }
}

export async function refreshMetricsEverywhere({ read = readPostMetrics, now = Date.now() }: { read?: Reader; now?: number } = {}): Promise<RefreshMetricsReport> {
  const started = Date.now()
  const ids = await (await getStore()).listRestaurants()
  let updated = 0
  const failed: string[] = []
  for (const id of ids) {
    try {
      updated += await refreshRestaurant(id, { read, now })
    } catch (e) {
      failed.push(id)
      console.error(`[post-metrics] ${id}:`, e instanceof Error ? e.message : e)
    }
  }
  const report = { restaurants: ids.length, updated, failed, ms: Date.now() - started }
  if (updated || failed.length) console.log(`[post-metrics] ${JSON.stringify(report)}`)
  return report
}

export async function refreshRestaurant(restaurantId: string, { read = readPostMetrics, now = Date.now() }: { read?: Reader; now?: number } = {}): Promise<number> {
  const due = (await withRestaurant(restaurantId, (core) => core.liveMetricsDue({ now }))).filter((d) => d.platform !== 'google')
  if (!due.length) return 0
  const at = new Date(now).toISOString()
  const results: { postId: string; accountId: string; metrics: Awaited<ReturnType<Reader>> | 'gone' }[] = []
  const expired = new Set<string>()
  for (const d of due) {
    if (expired.has(d.accountId)) continue
    try {
      const metrics = await read(restaurantId, d.platform, d.externalAccountId, d.externalPostId)
      if (metrics) results.push({ postId: d.postId, accountId: d.accountId, metrics })
    } catch (e) {
      if (e instanceof PostNumbersError && e.reconnect) expired.add(d.accountId) // the account must be reconnected; try again next run
      else if (e instanceof PostNumbersError && e.gone) results.push({ postId: d.postId, accountId: d.accountId, metrics: 'gone' })
      else console.error(`[post-metrics] ${restaurantId} ${d.postId}:`, e instanceof Error ? e.message : e)
    }
  }
  if (!results.length && !expired.size) return 0
  return withRestaurant(restaurantId, (core) => {
    let n = 0
    // The platform refused the sign-in: the account shows as needing to be reconnected.
    for (const id of expired) core.markAccountExpired(id)
    for (const r of results) {
      // A post deleted on the platform keeps its last numbers; it just isn't read again.
      if (r.metrics === 'gone') core.markMetricsFinal(r.postId, r.accountId)
      else if (r.metrics && core.recordMetrics(r.postId, r.accountId, r.metrics, at)) n++
    }
    return n
  })
}
