import { afterEach, expect, it, vi } from 'vitest'
import { getCommissionSettlementBatch, listCommissionSettlementBatches, type CommissionPendingRecovery } from '@/api/commission'

const request = vi.hoisted(() => vi.fn())
vi.mock('@/api/http', () => ({ request, requestText: vi.fn() }))
afterEach(() => { request.mockReset() })

it('沿用平台批次筛选、分页和详情，原样传递分值及业务退款号', async () => {
  const recovery: CommissionPendingRecovery = {
    id: 'a', allocationId: 'b', orderId: 'o', orderNo: null, partyId: 'p/1', partyRole: 'store',
    refundId: 'r', refundNo: 'RF001', settlementBatchId: 's/1', createdAt: '2026-12-23T00:00:00Z', amountCents: 12
  }
  const list = { items: [{ id: 's/1', pendingRecoveryCents: 12 }], total: 2, page: 2, pageSize: 1, pendingRecoveryTotalCents: 37 }
  const detail = { id: 's/1', pendingRecoveryCents: 12, pendingRecoveries: [recovery] }
  request.mockResolvedValueOnce(list).mockResolvedValueOnce(detail)
  await expect(listCommissionSettlementBatches({ partyId: 'p/1', partyRole: 'store', status: 'paid', from: '2026-12-01', to: '2026-12-23', page: '2', pageSize: '1' })).resolves.toEqual(list)
  expect(request).toHaveBeenNthCalledWith(1, '/admin/v1/commission/settlement-batches?partyId=p%2F1&partyRole=store&status=paid&from=2026-12-01&to=2026-12-23&page=2&pageSize=1')
  await expect(getCommissionSettlementBatch('s/1')).resolves.toEqual(detail)
  expect(request).toHaveBeenNthCalledWith(2, '/admin/v1/commission/settlement-batches/s%2F1')
  request.mockRejectedValueOnce(new Error('分润管理尚未完成上线验收'))
  await expect(listCommissionSettlementBatches()).rejects.toThrow('分润管理尚未完成上线验收')
})
