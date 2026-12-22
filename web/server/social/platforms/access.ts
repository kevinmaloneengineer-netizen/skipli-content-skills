/**
 * One place that knows how each platform's saved sign-in is read and forgotten, for the code
 * that isn't platform-specific (account insights, disconnecting).
 */
import type { SocialAccount } from '@social/api/types'
import { googleToken } from '../google/oauth'
import { facebookPageToken, forgetFacebookPage, forgetInstagram, instagramToken } from '../meta/facebook'
import { threadsToken } from '../threads/threads'
import { tiktokToken } from '../tiktok/tiktok'
import { bareId, forgetToken, ReconnectError } from './tokens'

/** The account's token on its platform; null when it isn't connected on the server. Throws ReconnectError when it expired. */
export async function accessTokenFor(restaurantId: string, acc: Pick<SocialAccount, 'platform' | 'externalId'>): Promise<string | null> {
  if (!acc.externalId) return null
  const id = bareId(acc.platform, acc.externalId)
  try {
    switch (acc.platform) {
      case 'facebook':
        return await facebookPageToken(restaurantId, acc.externalId)
      case 'instagram':
        return await instagramToken(restaurantId, acc.externalId)
      case 'threads':
        return await threadsToken(restaurantId, id)
      case 'tiktok':
        return await tiktokToken(restaurantId, id)
      case 'google':
        return await googleToken(restaurantId, id)
    }
  } catch (e) {
    if (e instanceof ReconnectError && e.message === 'not connected on the server') return null
    throw e
  }
  return null
}

/** Deletes the saved sign-in of a disconnected account. */
export async function forgetAccount(restaurantId: string, acc: Pick<SocialAccount, 'platform' | 'externalId'>) {
  if (!acc.externalId) return
  if (acc.platform === 'facebook') return forgetFacebookPage(restaurantId, acc.externalId)
  if (acc.platform === 'instagram') return forgetInstagram(restaurantId, acc.externalId)
  return forgetToken(restaurantId, acc.platform, bareId(acc.platform, acc.externalId))
}
