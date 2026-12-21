/**
 * Sends posts to real platforms after the app logic has marked them "publishing".
 *
 * Every sending attempt has its own id. Before calling the platform we create a claim
 * (deliveries/{restaurant}__{sendId}); only the creator posts, so a retried request or a
 * second server never posts the same thing twice. Whoever comes later reads the claim's
 * result and records it.
 */
import type { MockSocialApi } from '@social/api/mock/mockApi'
import { createDoc, getDoc, setDoc } from '../data/privateDocs'
import { publishToFacebook, type DeliveryResult } from '../meta/facebook'

const CLAIMS = 'deliveries'
/** A claim still "sending" after this long is treated as lost (the server stopped mid-way). */
const STALE_MS = 3 * 60_000

type Claim = { state: 'sending'; at: string } | { state: 'done'; at: string; result: DeliveryResult }

export async function deliverPending(restaurantId: string, core: MockSocialApi): Promise<void> {
  for (const d of core.pendingDeliveries()) {
    const key = `${restaurantId}__${d.sendId}`
    try {
      if (await createDoc<Claim>(CLAIMS, key, { state: 'sending', at: new Date().toISOString() })) {
        const result = await send(restaurantId, d)
        await setDoc<Claim>(CLAIMS, key, { state: 'done', at: new Date().toISOString(), result })
        core.recordDelivery(d.postId, d.accountId, result)
        console.log(`[publish] ${restaurantId} ${d.platform} ${d.postId}: ${result.ok ? 'published' : `failed: ${result.error}`}`)
        continue
      }
      const claim = await getDoc<Claim>(CLAIMS, key)
      if (claim?.state === 'done') core.recordDelivery(d.postId, d.accountId, claim.result)
      else if (!claim || Date.now() - Date.parse(claim.at) > STALE_MS)
        core.recordDelivery(d.postId, d.accountId, { ok: false, error: 'We couldn’t confirm this post went out. Check the Page before you retry, so it isn’t posted twice.' })
      // else: another request is sending it right now; it records the result.
    } catch (e) {
      console.error(`[publish] ${restaurantId} ${d.postId}:`, e instanceof Error ? e.message : e)
    }
  }
}

function send(restaurantId: string, d: ReturnType<MockSocialApi['pendingDeliveries']>[number]): Promise<DeliveryResult> {
  if (d.platform === 'facebook') return publishToFacebook(restaurantId, d.externalId, d.caption, d.media, d.options)
  return Promise.resolve({ ok: false, error: 'Publishing to this channel from Skipli isn’t available yet.' })
}
