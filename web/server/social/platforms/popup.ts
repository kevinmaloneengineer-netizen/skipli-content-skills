/**
 * The small page a platform's sign-in popup ends on: hands the result to the app window
 * (client/src/social/api/live/liveConnect.ts) and closes. Also the state cookie every
 * sign-in uses against forged callbacks.
 */
import type { ConnectResult } from '@social/api/connect'
import type { Platform } from '@social/api/types'
import { PLATFORM_RULES } from '@social/domain/platforms'

export type { ConnectResult }

export function finishPopup(result: ConnectResult, setCookie?: string): Response {
  const data = JSON.stringify(result).replace(/</g, '\\u003c')
  const label = PLATFORM_RULES[result.platform]?.label ?? 'The channel'
  const html = `<!doctype html><meta charset="utf-8"><title>Skipli</title>
<body style="font:14px system-ui;color:#57534e;display:grid;place-items:center;height:100vh;margin:0">
<p>${result.ok ? `${label} connected. You can close this window.` : 'Something went wrong. You can close this window.'}</p>
<script>
  const data = ${data};
  if (window.opener) { window.opener.postMessage(data, location.origin); window.close(); }
</script>`
  return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...(setCookie ? { 'set-cookie': setCookie } : {}) } })
}

export const failPopup = (platform: Platform, error: string, setCookie?: string) => finishPopup({ type: 'skipli:connect', platform, ok: false, error }, setCookie)

/** A random state for the sign-in, kept in a short cookie on the callback path. */
export function startState(request: Request, cookie: string, path: string, extra = '') {
  const state = `${crypto.randomUUID()}${extra ? `~${extra}` : ''}`
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return { state, setCookie: `${cookie}=${state}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=600${secure}`, clear: `${cookie}=; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=0${secure}` }
}

/** The state the platform sent back, if it matches the cookie; its `extra` part too. */
export function checkState(request: Request, cookie: string): { ok: boolean; extra: string } {
  const url = new URL(request.url)
  const state = url.searchParams.get('state')
  const saved = request.headers.get('cookie')?.match(new RegExp(`${cookie}=([\\w~-]+)`))?.[1]
  if (!state || state !== saved) return { ok: false, extra: '' }
  return { ok: true, extra: state.split('~')[1] ?? '' }
}

export const redirect = (location: string, setCookie: string) => new Response(null, { status: 302, headers: { location, 'set-cookie': setCookie } })
