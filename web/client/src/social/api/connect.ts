import type { ConnectCandidate, Platform } from './types'

/**
 * What a platform's sign-in popup on the server hands back to the app window
 * (server/social/platforms/popup.ts → api/live/liveConnect.ts).
 * The server already remembered the candidates (marked live, tokens kept there), so the app
 * only has to let the person pick which ones to connect.
 */
export interface ConnectResult {
  type: 'skipli:connect'
  platform: Platform
  ok: boolean
  error?: string
  candidates?: Omit<ConnectCandidate, 'connected'>[]
  /** The platform account the person signed in with, e.g. an email or @handle. */
  signedInAs?: string
  /** Something to tell them, e.g. the platform still has to approve access. */
  notice?: string
}
