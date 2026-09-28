import { describe, expect, it } from 'vitest'
import { assertAssetDeletable, syncAssetToOss } from '../src/services/media-library-service.js'

describe('media library references', () => {
  it('blocks deletion while an asset is referenced', async () => {
    const db = { fileAssetReference: { findFirst: async () => ({ ownerType: 'tour', ownerId: 'tour-1', field: 'images' }) } }
    await expect(assertAssetDeletable(db as never, 'asset-1')).rejects.toThrow('不能删除')
  })

  it('does not re-upload an already synced OSS asset', async () => {
    const asset = { id: 'asset-1', mirrorStatus: 'synced', storageProvider: 'oss' }
    const db = { fileAsset: { findUnique: async () => asset, update: async () => { throw new Error('不应重复上传') } } }
    await expect(syncAssetToOss(db as never, asset.id)).resolves.toEqual(asset)
  })
})
