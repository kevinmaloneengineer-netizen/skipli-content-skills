/**
 * Firestore layout
 *
 *   restaurants/{restaurantId}                    { version, restaurant, settings, rev }
 *   restaurants/{restaurantId}/{collection}/{id}  one document per user, post, media file, …
 *   accessLinks/{linkId}                          { ...link, restaurantId }  (top level: a link is
 *                                                  looked up by its code before anyone is signed in)
 *   pinAttempts/{code}                            wrong-PIN counter (server/data/pinGuard.ts)
 *
 * `rev` goes up on every save; saves run in a transaction that checks it.
 * The Firestore is the host app's; every top-level name gets the Social prefix (col()).
 */
import type { DocumentData, DocumentReference } from 'firebase-admin/firestore'
import type { AccessLink } from '@social/api/types'
import type { Db } from '@social/api/mock/seed'
import { col, firestore } from '../config'
import { COLLECTIONS, ConflictError, diffItems, headOf, type RestaurantStore } from './store'

/** What batches and transactions have in common. */
type Writer = { set(ref: DocumentReference, data: DocumentData): unknown; delete(ref: DocumentReference): unknown }

/** Most writes one transaction may hold (Firestore allows 500; one is the revision). */
const TX_LIMIT = 480

export function createFirestoreStore(): RestaurantStore {
  const fs = firestore()

  return {
    kind: 'firestore',

    async revision(id) {
      const head = await fs.collection(col('restaurants')).doc(id).get()
      return head.exists ? ((head.get('rev') as number | undefined) ?? 0) : null
    },

    async load(id) {
      const ref = fs.collection(col('restaurants')).doc(id)
      const [head, links, ...cols] = await Promise.all([
        ref.get(),
        fs.collection(col('accessLinks')).where('restaurantId', '==', id).get(),
        ...COLLECTIONS.map((c) => ref.collection(c).get()),
      ])
      if (!head.exists) return null
      const { rev = 0, ...fields } = head.data() as Pick<Db, 'version' | 'restaurant' | 'settings'> & { rev?: number }
      const out = { ...fields, currentUserId: '' } as Db
      COLLECTIONS.forEach((c, i) => ((out as unknown as Record<string, unknown[]>)[c] = cols[i].docs.map((d) => d.data())))
      out.accessLinks = links.docs.map((d) => {
        const { restaurantId: _r, ...link } = d.data()
        return link as AccessLink
      })
      return { db: out, rev }
    },

    async save(id, before, after, rev) {
      const ref = fs.collection(col('restaurants')).doc(id)
      const writes: ((w: Writer) => void)[] = []
      for (const c of COLLECTIONS) {
        const { upserts, deletes } = diffItems(before?.[c] as { id: string }[] | undefined, after[c] as { id: string }[] | undefined)
        for (const x of upserts) writes.push((w) => void w.set(ref.collection(c).doc(x.id), x))
        for (const d of deletes) writes.push((w) => void w.delete(ref.collection(c).doc(d)))
      }
      const links = diffItems(before?.accessLinks, after.accessLinks)
      for (const x of links.upserts) writes.push((w) => void w.set(fs.collection(col('accessLinks')).doc(x.id), { ...x, restaurantId: id }))
      for (const d of links.deletes) writes.push((w) => void w.delete(fs.collection(col('accessLinks')).doc(d)))

      // A new restaurant (bootstrap) can be big: plain batches, then the head doc last.
      if (!before) {
        if ((await ref.get()).exists) throw new ConflictError()
        for (let i = 0; i < writes.length; i += TX_LIMIT) {
          const batch = fs.batch()
          writes.slice(i, i + TX_LIMIT).forEach((w) => w(batch as unknown as Writer))
          await batch.commit()
        }
        await ref.set({ ...headOf(after), rev: 1 })
        return 1
      }
      if (writes.length > TX_LIMIT) throw new Error(`Too many changes in one save (${writes.length})`)
      return fs.runTransaction(async (tx) => {
        const head = await tx.get(ref)
        const current = (head.get('rev') as number | undefined) ?? 0
        if (!head.exists || current !== rev) throw new ConflictError()
        writes.forEach((w) => w(tx as unknown as Writer))
        tx.set(ref, { ...headOf(after), rev: current + 1 })
        return current + 1
      })
    },

    async listRestaurants() {
      // select() with no fields: ids only, no document data.
      const snap = await fs.collection(col('restaurants')).select().get()
      return snap.docs.map((d) => d.id)
    },

    async findLink(code) {
      const snap = await fs.collection(col('accessLinks')).where('code', '==', code).limit(1).get()
      return snap.empty ? null : { restaurantId: snap.docs[0].get('restaurantId') as string }
    },
  }
}
