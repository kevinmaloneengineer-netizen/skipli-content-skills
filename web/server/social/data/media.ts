/**
 * Uploaded photos and videos.
 *
 * - FIREBASE_STORAGE_BUCKET set: Cloud Storage, with a download-token URL (public, unguessable).
 * - Otherwise: this server's data folder (DATA_DIR/social/media/<restaurant>/<random>-<name>), served at
 *   /media/social/… (server/social/host.mjs). The saved URL is that path; publishing turns it into a full
 *   https address with PUBLIC_URL, so Facebook can fetch the photo (absoluteMediaUrl).
 */
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ApiError } from '@social/api/client'
import { dataDir } from '../config'

export const UPLOAD_LIMIT = 25 * 1024 * 1024
/** Where the files of this server's own media folder are served. */
export const MEDIA_PATH = '/media/social'

const TYPES = /^(image\/(jpeg|png|webp|gif|heic|heif)|video\/(mp4|quicktime|webm))$/
const safeName = (name: string) => name.replace(/[^\w.-]+/g, '_').slice(-80) || 'file'
const safeId = (id: string) => id.replace(/[^\w-]/g, '_')

export async function storeMediaFile(restaurantId: string, dataUrl: string, name: string): Promise<string> {
  const m = dataUrl.match(/^data:([\w/+.-]+);base64,(.+)$/s)
  if (!m) throw new ApiError('This file could not be read.', 'invalid')
  const [, contentType, b64] = m
  // Only photos and videos: anything else (HTML, SVG with scripts, files) is refused.
  if (!TYPES.test(contentType)) throw new ApiError('Only photos (JPG, PNG, WebP, GIF, HEIC) and videos (MP4, MOV, WebM) can be uploaded.', 'invalid')
  const bytes = Buffer.from(b64, 'base64')
  if (bytes.length > UPLOAD_LIMIT) throw new ApiError('That file is too big to upload. Try a smaller photo or a shorter video.', 'too_large')
  const file = `${randomUUID()}-${safeName(name)}`

  const bucketName = process.env.FIREBASE_STORAGE_BUCKET?.trim()
  if (bucketName) {
    const [{ getStorage }, { getApps }] = await Promise.all([import('firebase-admin/storage'), import('firebase-admin/app')])
    const path = `social/${safeId(restaurantId)}/media/${file}`
    const token = randomUUID()
    await getStorage(getApps()[0])
      .bucket(bucketName)
      .file(path)
      .save(bytes, { contentType, resumable: false, metadata: { cacheControl: 'public, max-age=31536000', metadata: { firebaseStorageDownloadTokens: token } } })
    return `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(path)}?alt=media&token=${token}`
  }

  const dir = join(dataDir(), 'social', 'media', safeId(restaurantId))
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, file), bytes)
  return `${MEDIA_PATH}/${safeId(restaurantId)}/${file}`
}

/** The file on disk for /media/social/<restaurant>/<file>, or null for anything else. */
export function mediaFilePath(restaurant: string, file: string): string | null {
  if (!/^[\w-]{1,80}$/.test(restaurant) || !/^[0-9a-f-]{36}-[\w.-]{1,80}$/.test(file)) return null
  return join(dataDir(), 'social', 'media', restaurant, file)
}

/** A full https address for a saved media URL (platforms fetch photos themselves). */
export function absoluteMediaUrl(url: string): string {
  if (!url.startsWith(`${MEDIA_PATH}/`)) return url
  const base = process.env.PUBLIC_URL?.trim().replace(/\/$/, '')
  return base ? `${base}${url}` : url
}
