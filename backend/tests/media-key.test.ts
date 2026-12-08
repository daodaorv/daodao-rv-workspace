import { describe, expect, it } from 'vitest'
import { buildMediaObjectKey, matchesMediaObjectKey } from '../src/lib/media-key.js'

describe('media object key', () => {
  it('builds a stable public key from domain, entity id and purpose', () => {
    expect(buildMediaObjectKey({ domain: 'campsites', entityId: 'cmp_123', purpose: 'gallery', visibility: 'public' }, 'front photo.jpg'))
      .toBe('public/campsites/cmp_123/gallery/front-photo.jpg')
  })

  it('archives model images and videos together and treats titles as one safe segment', () => {
    const descriptor = { domain: 'vehicle-models', entityId: 'model-1', visibility: 'public', archiveFolderName: '家庭版/两卧..' } as const
    expect(buildMediaObjectKey({ ...descriptor, purpose: 'gallery' }, '主图.jpg')).toBe('public/vehicle-models/model-1/家庭版-两卧-/主图.jpg')
    expect(buildMediaObjectKey({ ...descriptor, purpose: 'video' }, '介绍.mp4')).toBe('public/vehicle-models/model-1/家庭版-两卧-/介绍.mp4')
    expect(buildMediaObjectKey({ ...descriptor, purpose: 'gallery', draftSessionId: 'draft-1' }, '主图.jpg')).toBe('public/draft/draft-1/gallery/主图.jpg')
  })

  it('builds a private key and normalizes a filename without using a title', () => {
    expect(buildMediaObjectKey({ domain: 'users', entityId: 'acc_123', purpose: 'identity', visibility: 'private' }, '身份证/正面.png'))
      .toBe('private/users/acc_123/identity/正面.png')
  })

  it('places draft uploads under the upload session before an entity exists', () => {
    expect(buildMediaObjectKey({ domain: 'campsites', entityId: 'ignored', draftSessionId: 'sess_123', purpose: 'gallery', visibility: 'public' }, 'front.jpg'))
      .toBe('public/draft/sess_123/gallery/front.jpg')
  })

  it('rejects path traversal and empty identifiers', () => {
    expect(() => buildMediaObjectKey({ domain: 'tours', entityId: '../tour', purpose: 'gallery', visibility: 'public' }, 'a.jpg')).toThrow('媒体目录标识无效')
    expect(() => buildMediaObjectKey({ domain: 'tours', entityId: 'tour_123', purpose: 'gallery', visibility: 'public' }, '../a.jpg')).toThrow('文件名无效')
  })

  it('matches an exact descriptor with only the configured namespace prefix', () => {
    const descriptor = { domain: 'vehicles', entityId: 'v1', purpose: 'attachment', visibility: 'private' } as const
    expect(matchesMediaObjectKey('dev/private/vehicles/v1/attachment/proof.jpg', descriptor, 'dev')).toBe(true)
    for (const key of ['other/private/vehicles/v1/attachment/proof.jpg', 'dev/private/vehicles/v2/attachment/proof.jpg', 'dev/private/vehicles/v1/evidence/proof.jpg', 'dev/private/vehicles/v1/attachment/nested/proof.jpg', 'dev/private/vehicles/v1/attachment/..', '/dev/private/vehicles/v1/attachment/proof.jpg']) {
      expect(matchesMediaObjectKey(key, descriptor, 'dev')).toBe(false)
    }
  })

  it('rejects a descriptor purpose that is not allowed for its domain', () => {
    expect(() => buildMediaObjectKey({ domain: 'finance', entityId: 'batch-1', purpose: 'cover', visibility: 'private' }, 'proof.jpg')).toThrow('媒体用途与业务域不匹配')
  })
})
