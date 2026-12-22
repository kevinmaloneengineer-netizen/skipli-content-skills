/**
 * Runs the app logic against one restaurant's data.
 *
 * Each process keeps the restaurants it has seen in memory. Before every request it
 * reads the stored revision (one cheap read) and reloads only if someone else saved.
 * Saves are checked against that revision; if another process saved first, the
 * request runs again on fresh data. Safe with several processes (Vercel, Heroku dynos,
 * a laptop) on one database.
 */
import { ApiError } from '@social/api/client'
import { MockSocialApi } from '@social/api/mock/mockApi'
import { createSeed, DB_VERSION, type Db } from '@social/api/mock/seed'
import { ConflictError, getStore } from './store'

const cache = new Map<string, { db: Db; rev: number }>()
const queues = new Map<string, Promise<unknown>>()

/** One request at a time per restaurant in this process, so two saves never cross. */
function serial<T>(restaurantId: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(restaurantId) ?? Promise.resolve()
  const next = prev.catch(() => undefined).then(fn)
  queues.set(restaurantId, next)
  return next.finally(() => {
    if (queues.get(restaurantId) === next) queues.delete(restaurantId)
  })
}

async function current(restaurantId: string) {
  const store = await getStore()
  const rev = await store.revision(restaurantId)
  if (rev === null) throw new ApiError('This restaurant no longer exists.', 'unauthenticated')
  const hit = cache.get(restaurantId)
  if (hit && hit.rev === rev) return hit
  const loaded = await store.load(restaurantId)
  if (!loaded) throw new ApiError('This restaurant no longer exists.', 'unauthenticated')
  if (loaded.db.version !== DB_VERSION) throw new ApiError('This restaurant’s data needs an update. Ask Skipli support.', 'error')
  loaded.db.accessLinks ??= []
  cache.set(restaurantId, loaded)
  return loaded
}

/**
 * Calls `fn` with the app logic bound to this restaurant and saves whatever it changed.
 * `fn` may run twice (if another process saved at the same moment), so it must only
 * change things through `core`.
 */
export async function withRestaurant<T>(restaurantId: string, fn: (core: MockSocialApi) => Promise<T> | T): Promise<T> {
  let newSends = false
  const result = await serial(restaurantId, async () => {
    const store = await getStore()
    for (let attempt = 0; ; attempt++) {
      const hit = await current(restaurantId)
      const before = structuredClone(hit.db)
      let latest: Db | null = null
      const core = new MockSocialApi({ load: () => structuredClone(before), save: (db) => void (latest = db) }, false)
      core.enableLiveDelivery()

      let result: T | undefined
      let error: unknown = null
      try {
        result = await fn(core)
      } catch (e) {
        error = e // still save: the publishing queue may have changed things first
      }
      // New sends to real channels go out after the save, outside this lock (../publish/deliver.ts).
      const known = sendingIds(before)
      if (core.pendingDeliveries().some((d) => !known.has(d.sendId))) newSends = true

      if (latest) {
        const after: Db = latest
        try {
          const rev = await store.save(restaurantId, before, after, hit.rev)
          cache.set(restaurantId, { db: structuredClone(after), rev })
        } catch (e) {
          cache.delete(restaurantId)
          if (e instanceof ConflictError && attempt < 5) {
            // Back off a little (random, growing) so two busy processes stop colliding.
            await new Promise((r) => setTimeout(r, (40 + Math.random() * 120) * (attempt + 1)))
            continue
          }
          console.error(`[data] save failed for ${restaurantId}:`, e instanceof Error ? e.message : e)
          throw new ApiError(e instanceof ConflictError ? 'Someone else just changed this. Please try again.' : 'Couldn’t save your changes. Please try again.', 'save_failed')
        }
      }
      if (error) throw error
      return result as T
    }
  })
  if (newSends) {
    // Posting can take a while (videos are processed first): it runs in the background, and the
    // request waits a few seconds so quick posts are already "published" when the page reloads.
    const { deliverSoon } = await import('../publish/deliver')
    await Promise.race([deliverSoon(restaurantId), new Promise((r) => setTimeout(r, Number(process.env.SOCIAL_INLINE_DELIVERY_MS) || INLINE_DELIVERY_WAIT_MS))])
  }
  return result
}

/** How long a request waits for its posts to go out before answering (they keep going after). */
const INLINE_DELIVERY_WAIT_MS = 8_000

/** The send attempts already under way in this data. */
function sendingIds(db: Db) {
  const ids = new Set<string>()
  for (const p of db.posts) for (const t of p.targets) if (t.sending) ids.add(t.sending)
  return ids
}

/** Creates a restaurant from data (bootstrap). Fails if it already exists. */
export async function createRestaurant(db: Db) {
  const store = await getStore()
  await store.save(db.restaurant.id, null, db, 0)
}

/** The owner's user id in an account's restaurant. */
export const OWNER_ID = 'u_owner'

/**
 * A new account's restaurant: no posts, channels or media, the account holder as owner, and the
 * sample's settings, starter caption templates and dynamic placeholders, without its demo hashtags,
 * signature, Wi-Fi placeholder and reviewers.
 */
export function emptyRestaurant(id: string, name: string, ownerName: string): Db {
  const seed = createSeed()
  return {
    ...seed,
    currentUserId: OWNER_ID,
    restaurant: { id, name: name || 'My restaurant', timezone: seed.restaurant.timezone, website: '', orderUrl: '', phone: '', address: '' },
    users: [{ id: OWNER_ID, name: ownerName || 'Owner', role: 'owner', avatarHue: 0 }],
    accessLinks: [],
    connectCandidates: [],
    accounts: [],
    posts: [],
    campaigns: [],
    media: [],
    folders: [],
    // The starter caption templates are generic (only dynamic placeholders): kept.
    templates: seed.templates,
    categories: seed.categories,
    comments: [],
    notifications: [],
    settings: {
      ...seed.settings,
      defaults: { ...seed.settings.defaults, hashtags: '', signature: '', useHashtags: false, useSignature: false, requireApproval: false },
      placeholders: seed.settings.placeholders.filter((p) => p.type === 'dynamic'),
      reviewerIds: [],
    },
  }
}

const known = new Set<string>()
const making = new Map<string, Promise<void>>()

/**
 * Makes the account's restaurant on its first visit. Safe to call on every request: the page's
 * first calls arrive together, so they share one creation.
 */
export function ensureRestaurant(id: string, name: string, ownerName: string): Promise<void> {
  if (known.has(id)) return Promise.resolve()
  let p = making.get(id)
  if (!p) {
    p = (async () => {
      const store = await getStore()
      if ((await store.revision(id)) === null) {
        try {
          await store.save(id, null, emptyRestaurant(id, name, ownerName), 0)
        } catch (e) {
          if (!(e instanceof ConflictError)) throw e // ConflictError: another server made it just now
        }
      }
      known.add(id)
    })().finally(() => making.delete(id))
    making.set(id, p)
  }
  return p
}
