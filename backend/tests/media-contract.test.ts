import { describe, expect, it } from 'vitest'
import { isMediaPurposeAllowed, MEDIA_DOMAINS, MEDIA_PURPOSES, MEDIA_VISIBILITIES, type MediaDescriptor } from '../src/lib/media-contract.js'

describe('media contract', () => {
  it('exposes the supported public and private domains and purposes', () => {
    expect(MEDIA_DOMAINS).toContain('campsites')
    expect(MEDIA_DOMAINS).toContain('tours')
    expect(MEDIA_DOMAINS).toContain('finance')
    expect(MEDIA_DOMAINS).toContain('stores')
    expect(MEDIA_PURPOSES).toContain('gallery')
    expect(MEDIA_PURPOSES).toContain('location')
    expect(MEDIA_PURPOSES).toContain('identity')
    expect(MEDIA_VISIBILITIES).toEqual(['public', 'private'])
  })

  it('describes an asset without using a mutable title as identity', () => {
    const descriptor: MediaDescriptor = {
      domain: 'campsites',
      entityId: 'cmp_123',
      purpose: 'gallery',
      visibility: 'public'
    }
    expect(descriptor).toEqual({ domain: 'campsites', entityId: 'cmp_123', purpose: 'gallery', visibility: 'public' })
  })

  it('limits purposes to the business domain', () => {
    expect(isMediaPurposeAllowed('stores', 'location')).toBe(true)
    expect(isMediaPurposeAllowed('stores', 'identity')).toBe(false)
    expect(isMediaPurposeAllowed('community', 'video')).toBe(true)
    expect(isMediaPurposeAllowed('community', 'transfer-proof')).toBe(false)
  })

  it('allows aftersale financial evidence purposes used by expense and settlement flows', () => {
    expect(isMediaPurposeAllowed('aftersale', 'invoice')).toBe(true)
    expect(isMediaPurposeAllowed('aftersale', 'settlement')).toBe(true)
    expect(isMediaPurposeAllowed('aftersale', 'transfer-proof')).toBe(true)
  })
})
