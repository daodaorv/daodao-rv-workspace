import { describe, expect, it } from 'vitest'
import { normalizeTransferProof } from '@/modules/orders/order-list-page-logic'

describe('normalizeTransferProof', () => {
  it('保留私有转账凭证 assetIds 供鉴权预览', () => {
    expect(normalizeTransferProof({
      id: 'proof-1', orderNo: 'DD-1', imageUrls: [], assetIds: ['asset-1', 'asset-2'], createdAt: '2026-10-07T00:00:00.000Z'
    })).toMatchObject({ assetIds: ['asset-1', 'asset-2'], imageUrls: [] })
  })
})
