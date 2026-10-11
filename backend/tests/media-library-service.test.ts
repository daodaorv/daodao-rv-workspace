import { describe, expect, it } from 'vitest'
import { assertAssetDeletable, buildMediaLibraryAssetVisibilityScope, normalizeOssListPrefix, syncAssetToOss } from '../src/services/media-library-service.js'

describe('media library references', () => {
  it('scopes an unfiltered non-platform media library list to public OSS objects', () => {
    expect(buildMediaLibraryAssetVisibilityScope({ canViewPrivate: false, pathPrefix: 'tenant-a' })).toEqual({
      objectKey: { startsWith: 'tenant-a/public/' }
    })
    expect(buildMediaLibraryAssetVisibilityScope({ canViewPrivate: true, pathPrefix: 'tenant-a' })).toEqual({})
  })

  it('blocks deletion while an asset is referenced', async () => {
    const db = { fileAssetReference: { findFirst: async () => ({ ownerType: 'tour', ownerId: 'tour-1', field: 'images' }) } }
    await expect(assertAssetDeletable(db as never, 'asset-1')).rejects.toThrow('不能删除')
  })

  it('does not re-upload an already synced OSS asset', async () => {
    const asset = { id: 'asset-1', mirrorStatus: 'synced', storageProvider: 'oss' }
    const db = { systemConfig: { findUnique: async () => null }, fileAsset: { findUnique: async () => asset, update: async () => { throw new Error('不应重复上传') } } }
    await expect(syncAssetToOss(db as never, asset.id)).resolves.toEqual(asset)
  })

  it('checks the namespace before returning an already synced asset', async () => {
    const db = {
      systemConfig: { findUnique: async () => null },
      fileAsset: {
        findUnique: async () => ({ id: 'private-asset', mirrorStatus: 'synced', storageProvider: 'oss', objectKey: 'private/users/account-1/identity/id.png', kind: 'identity-document' }),
        update: async () => { throw new Error('不应同步私有媒体') }
      }
    }
    await expect(syncAssetToOss(db as never, 'private-asset')).rejects.toThrow('私有媒体禁止同步')
  })

  it('does not turn private or unknown legacy assets into public OSS URLs', async () => {
    const db = {
      systemConfig: { findUnique: async () => null },
      fileAsset: {
        findUnique: async () => ({ id: 'asset-1', mirrorStatus: 'pending', storageProvider: 'local', objectKey: 'private/finance/b1/evidence/proof.png', kind: 'supplier-settlement-b1', path: 'missing', filename: 'proof.png', relativePath: null }),
        update: async () => { throw new Error('不应同步私有媒体') }
      }
    }
    await expect(syncAssetToOss(db as never, 'asset-1')).rejects.toThrow('私有媒体禁止同步')

    const mallDb = {
      systemConfig: { findUnique: async () => null },
      fileAsset: {
        findUnique: async () => ({ id: 'asset-2', mirrorStatus: 'pending', storageProvider: 'local', objectKey: null, kind: 'mall-transfer-order-1', path: 'missing', filename: 'proof.png', relativePath: null }),
        update: async () => { throw new Error('不应同步商城付款凭证') }
      }
    }
    await expect(syncAssetToOss(mallDb as never, 'asset-2')).rejects.toThrow('可见性未知')
  })

  it('only accepts an explicitly scoped business prefix for OSS enumeration', () => {
    expect(normalizeOssListPrefix('', false)).toBe('public/')
    expect(normalizeOssListPrefix('public/campsites/c1/', false)).toBe('public/campsites/c1/')
    expect(() => normalizeOssListPrefix('private/users/u1/identity/', false)).toThrow('无权枚举私有媒体')
    expect(() => normalizeOssListPrefix('private/users/u1/identity/', true)).not.toThrow()
    expect(() => normalizeOssListPrefix('public/finance/b1/evidence/', false)).toThrow('无权枚举该业务域媒体')
    expect(() => normalizeOssListPrefix('../', true)).toThrow('媒体前缀无效')
    expect(() => normalizeOssListPrefix('users/u1/', true)).toThrow('媒体前缀无效')
  })

  it('protects finance JSON and scalar credential references from deletion', async () => {
    const db = {
      fileAssetReference: { findFirst: async () => null },
      supplierSettlementRecovery: { findFirst: async () => ({ id: 'recovery-1' }) },
      supplierSettlement: { findMany: async () => [] },
      settlementBatch: { findMany: async () => [] },
      transferProof: { findMany: async () => [] },
      commissionSettlementBatch: { findMany: async () => [] },
      cooperationBillRequest: { findMany: async () => [] },
      cooperationSupplierProduct: { findMany: async () => [] },
      vehicleAcceptancePaper: { findMany: async () => [] },
      orderIncidentResolutionLedger: { findMany: async () => [] },
      orderIncidentExpenseReview: { findMany: async () => [] },
      orderIncidentVendorSettlementLedger: { findMany: async () => [] },
      vehicleSaleApplication: { findMany: async () => [] },
      salesTransactionFinancialEvent: { findMany: async () => [] }
    }
    await expect(assertAssetDeletable(db as never, 'asset-1')).rejects.toThrow('财务凭证引用')

    const jsonDb = {
      ...db,
      supplierSettlementRecovery: { findFirst: async () => null },
      supplierSettlement: { findMany: async () => [{ id: 'settlement-1', proofAssetIds: ['asset-1'], paymentProofAssetIds: [] }] }
    }
    await expect(assertAssetDeletable(jsonDb as never, 'asset-1')).rejects.toThrow('供应商结算')
  })
})
