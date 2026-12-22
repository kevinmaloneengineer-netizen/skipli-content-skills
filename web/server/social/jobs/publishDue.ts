/**
 * Publishes scheduled posts whose time has come, for every restaurant, even when nobody
 * has the app open. (Requests also do this for their own restaurant as they come in.)
 * The host server runs it every few minutes (./host.mjs).
 */
import { withRestaurant } from '../data/restaurants'
import { getStore } from '../data/store'
import { deliverSoon } from '../publish/deliver'

export interface PublishDueReport {
  restaurants: number
  /** Restaurants where at least one post went out (or moved on). */
  changed: number
  failed: string[]
  ms: number
}

export async function publishDueEverywhere(): Promise<PublishDueReport> {
  const started = Date.now()
  const ids = await (await getStore()).listRestaurants()
  let changed = 0
  const failed: string[] = []
  // One at a time: a handful of restaurants per run, and it keeps Firestore traffic flat.
  for (const id of ids) {
    try {
      const { moved, pending } = await withRestaurant(id, async (core) => ({ moved: await core.publishDue(), pending: core.pendingDeliveries().length }))
      if (moved) changed++
      // Sends left over (e.g. the server restarted mid-way) are picked up again.
      if (pending) void deliverSoon(id)
    } catch (e) {
      failed.push(id)
      console.error(`[publish-due] ${id}:`, e instanceof Error ? e.message : e)
    }
  }
  const report = { restaurants: ids.length, changed, failed, ms: Date.now() - started }
  if (changed || failed.length) console.log(`[publish-due] ${JSON.stringify(report)}`)
  return report
}
