import type { VirralAppId } from '@social/virral/module'

const clean = (url: string | undefined) => url?.trim().replace(/\/$/, '') || undefined

/**
 * Where the other Skipli apps live until they share one domain. An app with no address stays "Soon" in the app switcher.
 * Set VITE_CONTENT_URL (e.g. https://content.example.com) and later VITE_WEBSITE_URL.
 */
// Skipli Content and Social are one app now: Content's API is on this same origin.
export const CONTENT_URL = typeof window === 'undefined' ? undefined : window.location.origin
export const APP_URLS: Partial<Record<VirralAppId, string>> = {
  content: CONTENT_URL,
  website: clean(import.meta.env?.VITE_WEBSITE_URL),
}
