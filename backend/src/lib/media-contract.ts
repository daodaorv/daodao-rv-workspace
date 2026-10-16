export const MEDIA_DOMAINS = [
  'media-library', 'vehicle-models', 'vehicles', 'campsites', 'tours', 'community', 'ratings',
  'content-pages', 'help', 'rental-rules', 'stores', 'crowdfunding', 'special-offers',
  'mall', 'users', 'fulfillment', 'service-work-orders', 'vehicle-acceptance', 'static-parking',
  'finance', 'payments', 'aftersale', 'contracts', 'vehicle-documents', 'hosting', 'cooperation-procurement-orders'
] as const

export const MEDIA_PURPOSES = [
  'gallery', 'cover', 'detail', 'location', 'video', 'avatar', 'identity', 'driver-license',
  'business-license', 'evidence', 'paper', 'completion-evidence', 'transfer-proof', 'authorization',
  'settlement', 'invoice', 'archive', 'attachment', 'photo', 'check-in', 'custody', 'check-out', 'template', 'signed'
] as const

export const MEDIA_VISIBILITIES = ['public', 'private'] as const

export type MediaDomain = typeof MEDIA_DOMAINS[number]
export type MediaPurpose = typeof MEDIA_PURPOSES[number]
export type MediaVisibility = typeof MEDIA_VISIBILITIES[number]

const MEDIA_PURPOSE_POLICY: Record<MediaDomain, readonly MediaPurpose[]> = {
  'media-library': MEDIA_PURPOSES,
  'vehicle-models': ['cover', 'gallery', 'detail', 'video'],
  vehicles: ['cover', 'gallery', 'detail', 'video', 'evidence', 'attachment'],
  campsites: ['cover', 'gallery', 'detail', 'video'],
  tours: ['cover', 'gallery', 'detail', 'video'],
  community: ['gallery', 'video'],
  ratings: ['gallery', 'video'],
  'content-pages': ['cover', 'gallery', 'detail', 'video'],
  help: ['cover', 'gallery', 'detail', 'video'],
  'rental-rules': ['gallery', 'detail', 'video'],
  stores: ['cover', 'gallery', 'location'],
  crowdfunding: ['cover', 'gallery', 'detail', 'video'],
  'special-offers': ['cover', 'gallery', 'detail', 'video'],
  mall: ['cover', 'gallery', 'detail', 'video', 'authorization', 'transfer-proof', 'settlement', 'attachment'],
  users: ['avatar', 'identity', 'driver-license', 'business-license'],
  fulfillment: ['evidence', 'attachment', 'video'],
  'service-work-orders': ['evidence', 'attachment', 'video'],
  'vehicle-acceptance': ['photo', 'paper', 'evidence', 'attachment'],
  'static-parking': ['check-in', 'custody', 'check-out', 'evidence', 'video'],
  finance: ['evidence', 'settlement', 'invoice', 'transfer-proof', 'attachment'],
  payments: ['transfer-proof', 'evidence', 'attachment'],
  aftersale: ['evidence', 'attachment', 'video', 'invoice', 'settlement', 'transfer-proof'],
  contracts: ['template', 'signed', 'archive', 'evidence', 'attachment'],
  'vehicle-documents': ['identity', 'evidence', 'attachment'],
  hosting: ['driver-license', 'gallery'],
  'cooperation-procurement-orders': ['completion-evidence']
}

export function isMediaPurposeAllowed(domain: MediaDomain, purpose: MediaPurpose) {
  return MEDIA_PURPOSE_POLICY[domain].includes(purpose)
}

export interface MediaDescriptor {
  domain: MediaDomain
  entityId: string
  purpose: MediaPurpose
  visibility: MediaVisibility
  draftSessionId?: string
}
