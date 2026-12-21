import type { FacebookConnectResult } from '@social/api/connect'
import { ApiError, type SocialApi } from '@social/api/client'

/**
 * Real "Continue with Facebook" for Facebook Pages (needs the server: VITE_API_MODE=http).
 * The server keeps each Page's token and remembers the Pages, so connect() can add them;
 * posts to those Pages are then published for real by the server.
 */
export function enableLiveFacebookSignIn(api: SocialApi) {
  const sampleAuthorize = api.accounts.authorize
  api.accounts.authorize = async (platform) => {
    if (platform !== 'facebook') return sampleAuthorize(platform)
    const r = await signInWithFacebook()
    const accounts = await api.accounts.list()
    const candidates = (r.pages ?? []).map((p) => ({ ...p, platform: 'facebook' as const, connected: accounts.some((a) => a.platform === 'facebook' && a.handle === p.handle) }))
    return { candidates }
  }
}

function signInWithFacebook(): Promise<FacebookConnectResult> {
  const w = 560
  const h = 680
  const left = window.screenX + (window.outerWidth - w) / 2
  const top = window.screenY + (window.outerHeight - h) / 2
  const popup = window.open(`${import.meta.env.BASE_URL}api/social/auth/facebook/start`, 'skipli-facebook', `width=${w},height=${h},left=${left},top=${top}`)
  if (!popup) return Promise.reject(new ApiError('Your browser blocked the Facebook window. Allow pop-ups for this site and try again.', 'popup_blocked'))
  return new Promise((resolve, reject) => {
    const done = () => {
      window.removeEventListener('message', onMessage)
      clearInterval(watch)
    }
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== 'skipli:facebook') return
      done()
      const r = e.data as FacebookConnectResult
      if (r.ok) resolve(r)
      else reject(new ApiError(r.error ?? 'Facebook sign-in failed.', 'facebook_auth'))
    }
    const watch = setInterval(() => {
      if (!popup.closed) return
      done()
      reject(new ApiError('Facebook sign-in was cancelled.', 'cancelled'))
    }, 600)
    window.addEventListener('message', onMessage)
  })
}
