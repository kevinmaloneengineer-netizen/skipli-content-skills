/**
 * Inside the Virral dashboard the business and the signed-in person come from the dashboard,
 * not from Social's demo restaurant. SocialRoot sets these; the mock API shows them in place of
 * the seed's "Bluebird Noodle House" and its owner "Maya Chen".
 */
export const host: { businessName?: string; ownerName?: string } = {}

/** The seed's owner account (the one the demo signs in as). */
export const SEED_OWNER_ID = 'u_maya'

export function setHost(next: { businessName?: string; ownerName?: string }) {
  host.businessName = next.businessName
  host.ownerName = next.ownerName
}
