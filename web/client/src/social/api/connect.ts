/**
 * What the server's Facebook and Google sign-in popups hand back to the app window
 * (server/social/meta/facebook.ts, server/social/google/oauth.ts → api/live/liveFacebook.ts, liveGoogle.ts).
 */
export interface FacebookPageCandidate {
  id: string // "facebook:<pageId>"
  name: string
  handle: string
  avatarUrl: string | null
  followers: number
}
export interface FacebookConnectResult {
  type: 'skipli:facebook'
  ok: boolean
  error?: string
  pages?: FacebookPageCandidate[]
}

export interface GoogleLocation {
  /** "locations/123" */
  id: string
  title: string
  address: string
}
export interface GoogleConnectResult {
  type: 'skipli:google'
  ok: boolean
  error?: string
  profile?: { email: string; name: string; picture: string | null }
  /** ok: locations listed. pending: Google hasn't approved Business Profile API access for this project yet. */
  apiStatus?: 'ok' | 'pending' | 'error'
  locations?: GoogleLocation[]
}
