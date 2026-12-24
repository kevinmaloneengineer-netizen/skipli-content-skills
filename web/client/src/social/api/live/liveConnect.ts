import type { ConnectResult } from '@social/api/connect'
import { ApiError, type SocialApi } from '@social/api/client'
import type { Platform } from '@social/api/types'

/**
 * Real sign-in for every channel (needs the server: VITE_API_MODE=http).
 * Each platform's popup runs on the server (/api/social/auth/<platform>/…), which keeps the
 * tokens and remembers the accounts it found; this window only lets the person pick which to
 * connect. Platforms the server has no keys for keep the sample sign-in, so demos still work.
 */
export function enableLiveSignIn(api: SocialApi) {
  const sampleAuthorize = api.accounts.authorize
  type Status = Partial<Record<Platform, boolean>>
  let ready: Promise<Status> | null = null
  const configured = (): Promise<Status> =>
    (ready ??= fetch(`${import.meta.env.BASE_URL}api/social/auth/status`, { credentials: 'same-origin' })
      .then((r): Promise<Status> | Status => (r.ok ? r.json() : {}))
      .catch((): Status => {
        ready = null
        return {}
      }))

  // Reconnecting a real account = signing in with its platform again, then picking it from what came back.
  const sampleReconnect = api.accounts.reconnect
  api.accounts.reconnect = async (accountId) => {
    const acc = (await api.accounts.list()).find((a) => a.id === accountId)
    if (!acc?.live || !acc.externalId || !(await configured())[acc.platform]) return sampleReconnect(accountId)
    const r = await signIn(acc.platform)
    if (!r.candidates?.some((c) => c.id === acc.externalId))
      throw new ApiError(`${acc.name} wasn’t among the accounts you allowed. Sign in again and pick it.`, 'not_found')
    const [again] = await api.accounts.connect(acc.platform, [acc.externalId])
    return again ?? acc
  }

  api.accounts.authorize = async (platform) => {
    if (!(await configured())[platform]) return sampleAuthorize(platform)
    const r = await signIn(platform)
    const accounts = await api.accounts.list()
    const candidates = (r.candidates ?? []).map((c) => ({ ...c, connected: accounts.some((a) => a.platform === c.platform && a.handle === c.handle) }))
    return { candidates, signedInAs: r.signedInAs, notice: r.notice }
  }
}

const NAMES: Record<Platform, string> = { facebook: 'Facebook', instagram: 'Instagram', threads: 'Threads', tiktok: 'TikTok', google: 'Google' }

function signIn(platform: Platform): Promise<ConnectResult> {
  const name = NAMES[platform]
  // Instagram professional accounts are reached through Facebook Login (the Page they're linked to).
  const path = platform === 'instagram' ? 'facebook/start?for=instagram' : `${platform}/start`
  const w = 560
  const h = 700
  const left = window.screenX + (window.outerWidth - w) / 2
  const top = window.screenY + (window.outerHeight - h) / 2
  const popup = window.open(`${import.meta.env.BASE_URL}api/social/auth/${path}`, `skipli-${platform}`, `width=${w},height=${h},left=${left},top=${top}`)
  if (!popup) return Promise.reject(new ApiError(`Your browser blocked the ${name} window. Allow pop-ups for this site and try again.`, 'popup_blocked'))
  return new Promise((resolve, reject) => {
    const done = () => {
      window.removeEventListener('message', onMessage)
      clearInterval(watch)
    }
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.data?.type !== 'skipli:connect' || e.data.platform !== platform) return
      done()
      const r = e.data as ConnectResult
      if (r.ok) resolve(r)
      else reject(new ApiError(r.error ?? `${name} sign-in failed.`, 'connect_failed'))
    }
    // The person closed the window without finishing.
    const watch = setInterval(() => {
      if (!popup.closed) return
      done()
      reject(new ApiError(`${name} sign-in was cancelled.`, 'cancelled'))
    }, 600)
    window.addEventListener('message', onMessage)
  })
}
