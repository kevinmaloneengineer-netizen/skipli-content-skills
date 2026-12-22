/**
 * Sends posts to real platforms after the app logic has marked them "publishing" (deliverSoon,
 * started by ../data/restaurants.ts when a request creates new sends, and by the publish job).
 *
 * Every sending attempt has its own id. Before calling the platform we create a claim
 * (deliveries/{restaurant}__{sendId}); only the creator posts, so a retried request or a
 * second server never posts the same thing twice. Whoever comes later reads the claim's
 * result and records it.
 */
import type { MockSocialApi } from '@social/api/mock/mockApi'
import { createDoc, getDoc, setDoc } from '../data/privateDocs'
import { publishToGoogle } from '../google/publish'
import { publishToFacebook, type DeliveryResult } from '../meta/facebook'
import { publishToInstagram } from '../meta/instagram'
import { publishToThreads } from '../threads/threads'
import { publishToTikTok } from '../tiktok/tiktok'

import { withRestaurant } from '../data/restaurants'

const CLAIMS = 'deliveries'
/** A claim still "sending" after this long is treated as lost (the server stopped mid-way). Videos can take minutes. */
const STALE_MS = 10 * 60_000

type Claim = { state: 'sending'; at: string } | { state: 'done'; at: string; result: DeliveryResult }
type Delivery = ReturnType<MockSocialApi['pendingDeliveries']>[number]

const running = new Map<string, Promise<void>>()
const again = new Set<string>()

/**
 * Sends a restaurant's pending posts to the platforms, in the background (one run per restaurant
 * in this process; asked again while running, it goes round once more). The platform is called
 * outside the restaurant's lock, so the app stays usable while a video is processed.
 */
export function deliverSoon(restaurantId: string): Promise<void> {
  const busy = running.get(restaurantId)
  if (busy) {
    again.add(restaurantId)
    return busy
  }
  const run = (async () => {
    do {
      again.delete(restaurantId)
      await deliverAll(restaurantId)
    } while (again.has(restaurantId))
  })()
    .catch((e) => console.error(`[publish] ${restaurantId}:`, e instanceof Error ? e.message : e))
    .finally(() => running.delete(restaurantId))
  running.set(restaurantId, run)
  return run
}

async function deliverAll(restaurantId: string) {
  const due = await withRestaurant(restaurantId, (core) => core.pendingDeliveries())
  // Each channel on its own: a slow video on TikTok doesn't hold up the Facebook post.
  await Promise.all(due.map((d) => deliverOne(restaurantId, d)))
}

async function deliverOne(restaurantId: string, d: Delivery) {
  const key = `${restaurantId}__${d.sendId}`
  const record = (result: DeliveryResult) => withRestaurant(restaurantId, (core) => core.recordDelivery(d.postId, d.accountId, result, d.sendId))
  try {
    if (await createDoc<Claim>(CLAIMS, key, { state: 'sending', at: new Date().toISOString() })) {
      const result = await send(restaurantId, d).catch((e): DeliveryResult => {
        console.error(`[publish] ${restaurantId} ${d.postId}:`, e instanceof Error ? e.message : e)
        return { ok: false, error: 'Something went wrong while posting. Check the channel before you retry, so it isn’t posted twice.' }
      })
      await setDoc<Claim>(CLAIMS, key, { state: 'done', at: new Date().toISOString(), result })
      await record(result)
      console.log(`[publish] ${restaurantId} ${d.platform} ${d.postId}: ${result.ok ? 'published' : `failed: ${result.error}`}`)
      return
    }
    const claim = await getDoc<Claim>(CLAIMS, key)
    if (claim?.state === 'done') await record(claim.result)
    else if (!claim || Date.now() - Date.parse(claim.at) > STALE_MS)
      await record({ ok: false, error: 'We couldn’t confirm this post went out. Check the channel before you retry, so it isn’t posted twice.' })
    // else: another process is sending it right now; it records the result.
  } catch (e) {
    console.error(`[publish] ${restaurantId} ${d.postId}:`, e instanceof Error ? e.message : e)
  }
}

function send(restaurantId: string, d: Delivery): Promise<DeliveryResult> {
  const args = [restaurantId, d.externalId, d.caption, d.media, d.options] as const
  switch (d.platform) {
    case 'facebook':
      return publishToFacebook(...args)
    case 'instagram':
      return publishToInstagram(...args)
    case 'threads':
      return publishToThreads(...args)
    case 'tiktok':
      return publishToTikTok(...args)
    case 'google':
      return publishToGoogle(...args)
  }
  return Promise.resolve({ ok: false, error: 'Publishing to this channel from Skipli isn’t available yet.' })
}
