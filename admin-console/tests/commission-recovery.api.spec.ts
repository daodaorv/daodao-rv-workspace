import { afterEach, expect, it, vi } from 'vitest'
import { reviewCommissionSettlementBatch, payCommissionSettlementBatch, getCommissionSettlementBatch, listCommissionSettlementBatches, type CommissionPendingRecovery } from '@/api/commission'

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

it('复核及付款固定所见净额和审批时间，冲突不重试', async () => {
  const reviewedAt = '2026-12-23T12:30:00.123Z'
  const message = '结算单状态或金额已变化，请刷新后核对'
  request.mockRejectedValue(new Error(message))
  await expect(reviewCommissionSettlementBatch('s/1', 33)).rejects.toThrow(message)
  await expect(payCommissionSettlementBatch('s/1', 'TEST-1', ['p'], 33, reviewedAt)).rejects.toThrow(message)
  expect(request).toHaveBeenCalledTimes(2)
  expect(request.mock.calls.map(([url, init]) => [url, init.method, JSON.parse(init.body)])).toEqual([
    ['/admin/v1/commission/settlement-batches/s%2F1/review', 'POST', { expectedTotalCents: 33 }],
    ['/admin/v1/commission/settlement-batches/s%2F1/pay', 'POST', {
      paymentReference: 'TEST-1', paymentProofAssetIds: ['p'], expectedTotalCents: 33, expectedReviewedAt: reviewedAt
    }]
  ])
})
