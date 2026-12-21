/**
 * Small server-only records that never reach the browser and are not part of a
 * restaurant's synced data: platform tokens and publishing claims.
 * The app's Firestore (prefixed collections), else JSON files in DATA_DIR/social.
 */
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { col, dataDir, firestore, hasFirestore } from '../config'

const useFirestore = hasFirestore
const safe = (s: string) => s.replace(/[^\w.-]/g, '_')
const fileOf = (collection: string, key: string) => join(dataDir(), 'social', collection, `${safe(key)}.json`)

async function ref(collection: string, key: string) {
  return firestore().collection(col(collection)).doc(safe(key))
}

export async function getDoc<T>(collection: string, key: string): Promise<T | null> {
  if (useFirestore()) return ((await (await ref(collection, key)).get()).data() as T | undefined) ?? null
  try {
    return JSON.parse(await readFile(fileOf(collection, key), 'utf8')) as T
  } catch {
    return null
  }
}

export async function setDoc<T extends object>(collection: string, key: string, value: T): Promise<void> {
  if (useFirestore()) return void (await (await ref(collection, key)).set(value))
  await mkdir(join(dataDir(), 'social', collection), { recursive: true })
  await writeFile(fileOf(collection, key), JSON.stringify(value))
}

/** Writes only if nothing is there yet. True = this caller created it (holds the claim). */
export async function createDoc<T extends object>(collection: string, key: string, value: T): Promise<boolean> {
  if (useFirestore()) {
    try {
      await (await ref(collection, key)).create(value)
      return true
    } catch (e) {
      if ((e as { code?: number }).code === 6) return false // ALREADY_EXISTS
      throw e
    }
  }
  await mkdir(join(dataDir(), 'social', collection), { recursive: true })
  try {
    await writeFile(fileOf(collection, key), JSON.stringify(value), { flag: 'wx' })
    return true
  } catch (e) {
    if ((e as { code?: string }).code === 'EEXIST') return false
    throw e
  }
}

export async function deleteDoc(collection: string, key: string): Promise<void> {
  if (useFirestore()) return void (await (await ref(collection, key)).delete())
  await rm(fileOf(collection, key), { force: true })
}
