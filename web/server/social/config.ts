/**
 * What the host server (Skipli Social Media, server/app.mjs) hands to the Social code at start-up.
 *
 * - db: the app's Firestore (already connected). Social's collections get their own prefix
 *   (`<FIRESTORE_PREFIX>social_`), so they sit next to Content's without clashing.
 *   null (STORE=memory, tests, no Firebase): one JSON file per restaurant under dataDir/social.
 * - dataDir: where uploads and the file store live (DATA_DIR, web/.data by default).
 */
import type { Firestore } from 'firebase-admin/firestore'

interface SocialConfig {
  db: Firestore | null
  prefix: string
  dataDir: string
}

let config: SocialConfig | null = null

export function configureSocial(c: SocialConfig) {
  config = c
}

function get(): SocialConfig {
  if (!config) throw new Error('Skipli Social is not configured (configureSocial was not called)')
  return config
}

export const hasFirestore = () => !!get().db
export const firestore = (): Firestore => {
  const db = get().db
  if (!db) throw new Error('No Firestore on this server')
  return db
}
/** A Social collection's name in the shared Firestore. */
export const col = (name: string) => `${get().prefix}${name}`
export const dataDir = () => get().dataDir
