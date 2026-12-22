/**
 * "Continue with Google" for Google Business Profile channels.
 *
 *   GET /api/social/auth/google/start     → Google's sign-in (popup, owners/managers)
 *   GET /api/social/auth/google/callback  → swaps the code for tokens (offline: a refresh token is kept,
 *                                    encrypted, per location), lists the Business Profile locations,
 *                                    remembers them for the app window and closes the popup.
 *
 * Keys: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (server only). The redirect URI is
 * <this site>/api/social/auth/google/callback and must be listed on the OAuth client.
 * Listing locations and posting need Google's approval of Business Profile API access.
 */

import { canManageWorkspace } from '@social/domain/permissions'
import { withRestaurant } from '../data/restaurants'
import { checkState, failPopup, finishPopup, redirect, startState } from '../platforms/popup'
import { env as envOf, freshToken, saveToken, type StoredToken } from '../platforms/tokens'
import { readSession } from '../session'

export interface GoogleLocation {
  /** "accounts/1/locations/2": what posting needs. */
  id: string
  title: string
  address: string
}

const SCOPES = ['openid', 'email', 'profile', 'https://www.googleapis.com/auth/business.manage']
const STATE_COOKIE = 'skipli_g_state'
const env = (k: string) => envOf(k)

type TokenReply = { access_token: string; expires_in: number; refresh_token?: string }

/** Google access tokens last an hour; the refresh token gets a new one. */
async function refresh(t: StoredToken): Promise<StoredToken> {
  if (!t.refresh) throw new Error('no refresh token')
  const out: TokenReply = await postForm('https://oauth2.googleapis.com/token', {
    client_id: env('GOOGLE_CLIENT_ID')!,
    client_secret: env('GOOGLE_CLIENT_SECRET')!,
    grant_type: 'refresh_token',
    refresh_token: t.refresh,
  })
  return { access: out.access_token, expiresAt: Date.now() + out.expires_in * 1000, refresh: out.refresh_token ?? t.refresh }
}

/** An access token for a connected location ("accounts/…/locations/…"). Throws ReconnectError. */
export const googleToken = (restaurantId: string, locationName: string) => freshToken(restaurantId, 'google', locationName, refresh)

export async function handleGoogleAuth(action: string, request: Request): Promise<Response> {
  if (request.method !== 'GET') return new Response('Use GET.', { status: 405 })
  const clientId = env('GOOGLE_CLIENT_ID')
  const clientSecret = env('GOOGLE_CLIENT_SECRET')
  if (!clientId || !clientSecret) return failPopup('google', 'Google sign-in is not set up: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to the server’s settings and restart it.')
  const session = readSession(request)
  if (!session) return failPopup('google', 'Sign in to Skipli first, then connect Google.')

  const url = new URL(request.url)
  const redirectUri = env('GOOGLE_REDIRECT_URI') ?? `${url.origin}/api/social/auth/google/callback`

  if (action === 'start') {
    const { state, setCookie } = startState(request, STATE_COOKIE, '/api/social/auth/google')
    const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth')
    auth.search = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      state,
      // offline + consent: Google gives a refresh token, so scheduled posts go out later.
      access_type: 'offline',
      prompt: 'consent select_account',
      include_granted_scopes: 'true',
    }).toString()
    return redirect(auth.toString(), setCookie)
  }

  if (action === 'callback') {
    const { clear } = startState(request, STATE_COOKIE, '/api/social/auth/google')
    const fail = (error: string) => failPopup('google', error, clear)
    const denied = url.searchParams.get('error')
    if (denied) return fail(denied === 'access_denied' ? 'Sign-in was cancelled.' : `Google said: ${denied}`)
    if (!checkState(request, STATE_COOKIE).ok) return fail('Sign-in expired. Please try again.')
    const code = url.searchParams.get('code')
    if (!code) return fail('Google did not return a sign-in code.')

    try {
      const token: TokenReply = await postForm('https://oauth2.googleapis.com/token', {
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      })
      const me = await getJson('https://openidconnect.googleapis.com/v1/userinfo', token.access_token)
      const profile = { email: me.email ?? '', name: me.name ?? me.email ?? 'Google account', picture: me.picture ?? null }
      const { apiStatus, locations } = await listLocations(token.access_token)
      console.log(`[google] ${session.r}: signed in ${profile.email}: Business Profile API ${apiStatus}, ${locations.length} location(s)`)
      if (apiStatus === 'pending') return fail('Google is still reviewing Skipli’s access to Business Profile. Try again once Google approves it.')
      if (apiStatus === 'error') return fail('Couldn’t load your Business Profile locations. Please try again.')
      if (!locations.length) return fail(`No Business Profile locations were found for ${profile.email}. Sign in with the Google account that manages your restaurant’s profile.`)
      if (!token.refresh_token) return fail('Google didn’t allow offline access. Try again and allow everything Skipli asks for.')
      const candidates = locations.map((l) => ({ id: `google:${l.id}`, platform: 'google' as const, name: l.title, handle: l.address || l.id, avatarUrl: profile.picture, followers: 0, live: true }))
      await withRestaurant(session.r, async (core) => {
        core.actAs(session.u)
        if (!canManageWorkspace((await core.session.get()).user)) throw new Error('forbidden')
        await core.rememberCandidates(candidates, true)
      })
      const stored: StoredToken = { access: token.access_token, expiresAt: Date.now() + token.expires_in * 1000, refresh: token.refresh_token }
      for (const l of locations) await saveToken(session.r, 'google', l.id, l.title, stored, session.u)
      return finishPopup({ type: 'skipli:connect', platform: 'google', ok: true, candidates, signedInAs: profile.email }, clear)
    } catch (e) {
      if (e instanceof Error && e.message === 'forbidden') return fail('Only owners and managers can connect channels.')
      console.error('[google] callback failed:', e instanceof Error ? e.message : e)
      return fail('Could not finish signing in with Google. Please try again.')
    }
  }

  return new Response('Not found', { status: 404 })
}

async function listLocations(accessToken: string): Promise<{ apiStatus: 'ok' | 'pending' | 'error'; locations: GoogleLocation[] }> {
  try {
    const accounts: { name: string }[] = (await getJson('https://mybusinessaccountmanagement.googleapis.com/v1/accounts', accessToken)).accounts ?? []
    const locations: GoogleLocation[] = []
    for (const a of accounts.slice(0, 10)) {
      const res = await getJson(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name,title,storefrontAddress&pageSize=100`, accessToken)
      for (const l of res.locations ?? []) {
        const addr = l.storefrontAddress
        locations.push({ id: `${a.name}/${l.name}`, title: l.title ?? 'Untitled location', address: addr ? [...(addr.addressLines ?? []), addr.locality].filter(Boolean).join(', ') : '' })
      }
    }
    return { apiStatus: 'ok', locations }
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 0
    console.warn(`[google] Business Profile API: ${e instanceof Error ? e.message : e}`)
    // 403 (API not enabled / not approved) and 429 (quota 0 = not approved yet) both mean "waiting on Google".
    return { apiStatus: status === 403 || status === 429 ? 'pending' : 'error', locations: [] }
  }
}

export class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function getJson(url: string, accessToken: string) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10_000) })
  const text = await res.text()
  if (!res.ok) throw new HttpError(res.status, `${res.status} ${url.split('?')[0]}: ${text.slice(0, 300)}`)
  return JSON.parse(text)
}

export async function postForm(url: string, form: Record<string, string>) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form), signal: AbortSignal.timeout(10_000) })
  const text = await res.text()
  if (!res.ok) throw new HttpError(res.status, `${res.status} token: ${text.slice(0, 300)}`)
  return JSON.parse(text)
}
