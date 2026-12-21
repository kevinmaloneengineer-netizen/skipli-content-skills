import type { SocialApi } from './client'
import { MockSocialApi } from './mock/mockApi'
import { createHttpApi } from './http/httpApi'
import { LiveAi } from './live/liveAi'
import { enableLiveFacebookSignIn } from './live/liveFacebook'
import { enableLiveGoogleSignIn } from './live/liveGoogle'

/**
 * The one place that decides where data comes from (VITE_API_MODE):
 * - http (default): this app's server (server/social), per account, in Firestore.
 * - mock: offline demo, data in this browser's localStorage (VITE_API_MODE=mock).
 * Screens never know which one they talk to.
 */
export const API_MODE: 'mock' | 'http' = import.meta.env.VITE_API_MODE === 'mock' ? 'mock' : 'http'

function createApi(): SocialApi {
  // Google Business: "live" opens the real Google sign-in (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET on the server).
  const googleLive = import.meta.env.VITE_GOOGLE_MODE === 'live'

  if (API_MODE === 'http') {
    const http = createHttpApi()
    http.ai = new LiveAi(http).ai
    // Facebook Pages are real: the server keeps each Page's token and publishes to it (FB_APP_ID / FB_APP_SECRET).
    enableLiveFacebookSignIn(http)
    if (googleLive) enableLiveGoogleSignIn(http, http.rememberCandidates)
    return http
  }

  const mock = new MockSocialApi()
  // Handy while demoing: window.skipliSocial.reset() restores the sample restaurant.
  ;(window as unknown as { skipliSocial: unknown }).skipliSocial = {
    reset: () => {
      mock.reset()
      location.reload()
    },
  }
  // AI: "live" calls the real models through /api/social/ai/*; "mock" keeps the offline demo answers.
  if (import.meta.env.VITE_AI_MODE === 'live') mock.ai = new LiveAi(mock).ai
  if (googleLive) enableLiveGoogleSignIn(mock, (list) => mock.rememberCandidates(list))
  return mock
}

export const api: SocialApi = createApi()
export { ApiError } from './client'
export type { SocialApi } from './client'

/**
 * Copies a photo made by the Content tools into Social's own storage (server mode), so it still
 * loads when Facebook fetches it days later. Returns null if it couldn't be copied; the demo
 * (mock mode) keeps the original link.
 */
export async function copyContentImage(url: string, name: string): Promise<string | null> {
  if (API_MODE !== 'http') return url
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}api/social/media/import`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, name }) })
    if (!res.ok) return null
    const data = (await res.json()) as { url?: string }
    return typeof data.url === 'string' ? data.url : null
  } catch {
    return null
  }
}
