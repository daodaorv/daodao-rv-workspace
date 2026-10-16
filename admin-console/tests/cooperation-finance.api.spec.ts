import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as finance from '@/api/cooperation-finance'
import * as workOrders from '@/api/service-work-orders'

const mocks = vi.hoisted(() => ({ request: vi.fn(), requestText: vi.fn() }))
vi.mock('@/api/http', () => mocks)

describe('合作财务与现场工单 API 契约', () => {
  beforeEach(() => vi.clearAllMocks())

  it('编码列表筛选和结算主体，省略未设置的主体', async () => {
    await finance.listCooperationBills(2, '房车&门店')
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/finance/cooperation/bills?page=2&keyword=%E6%88%BF%E8%BD%A6%26%E9%97%A8%E5%BA%97')
    await finance.listUnbilledCooperation()
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/finance/cooperation/unbilled?page=1&keyword=')
    await finance.getCooperationStatement('2026-10-01', '2026-10-31')
    expect(mocks.request.mock.lastCall?.[0]).not.toContain('partnerId')
    await finance.getCooperationStatement('2026-10-01', '2026-10-31', 'partner/a')
    expect(mocks.request.mock.lastCall?.[0]).toContain('partnerId=partner%2Fa')
  })

  it('开账保留服务版本和明确的对账确认，不把金额分转成元', async () => {
    await finance.issueCooperationBill({ id: 'service-1', version: 7 } as finance.UnbilledService)
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/finance/cooperation/bills', {
      method: 'POST', body: JSON.stringify({ serviceId: 'service-1', expectedVersion: 7, checkedReconciliation: true })
    })
    await finance.getCooperationBill('bill/a')
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/finance/cooperation/bills/bill%2Fa')
  })

  it.each(['receipt', 'waiver', 'refund', 'receipt_reversal', 'waiver_reversal'] as const)('申请和审核区分原始收款与调整 %s', async kind => {
    const application = {
      kind, requestId: 'request-1', expectedVersion: 3, amountCents: 12345, reason: '财务核对', assetIds: ['proof-1'],
      receiptReference: 'BANK-1', receivedAt: '2026-10-01', sourceRequestId: 'source-1'
    } as finance.BillApplication
    const segment = ['receipt', 'waiver'].includes(kind) ? 'requests' : 'adjustments'
    await finance.submitBillApplication('bill/a', application)
    expect(mocks.request).toHaveBeenLastCalledWith(`/admin/v1/finance/cooperation/bills/bill%2Fa/${segment}`, {
      method: 'POST', body: JSON.stringify(application)
    })
    const review = { expectedVersion: 4, approved: false, note: '凭证需补充', checkedEvidence: true as const }
    await finance.reviewBillApplication('bill/a', 'request/a', review, kind)
    expect(mocks.request).toHaveBeenLastCalledWith(`/admin/v1/finance/cooperation/bills/bill%2Fa/${segment}/request%2Fa/review`, {
      method: 'POST', body: JSON.stringify(review)
    })
  })

  it('争议与凭证使用受保护接口和 FormData，调整凭证使用独立入口', async () => {
    const dispute = { expectedVersion: 5, disputed: true, reason: '金额需核对' }
    await finance.setBillDispute('bill/a', dispute)
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/finance/cooperation/bills/bill%2Fa/dispute', { method: 'POST', body: JSON.stringify(dispute) })
    const file = new File(['proof'], '凭证.pdf', { type: 'application/pdf' })
    for (const adjustment of [false, true]) {
      await finance.uploadBillProof('bill/a', file, adjustment)
      const [path, init] = mocks.request.mock.lastCall!
      expect(path).toBe(`/admin/v1/finance/cooperation/bills/bill%2Fa/${adjustment ? 'adjustments/' : ''}proofs`)
      expect(init.body).toBeInstanceOf(FormData)
      expect(init.body.get('file')).toBe(file)
    }
    const blob = new Blob(['proof'])
    mocks.requestText.mockResolvedValue({ blob: async () => blob })
    expect(await finance.readBillProof('bill/a', 'proof/a')).toBe(blob)
    expect(mocks.requestText).toHaveBeenLastCalledWith('/admin/v1/finance/cooperation/bills/bill%2Fa/proofs/proof%2Fa')
  })

  it('工单筛选编码且空条件省略，现场动作保留原因', async () => {
    await workOrders.listServiceWorkOrders()
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/service-work-orders?page=1&pageSize=20')
    await workOrders.listServiceWorkOrders(2, 'accepted', 'after/sale', 'repair&check')
    expect(mocks.request.mock.lastCall?.[0]).toBe('/admin/v1/service-work-orders?page=2&pageSize=20&status=accepted&sourceType=after%2Fsale&serviceCode=repair%26check')
    const body = { serviceCode: 'repair', vehicleId: 'vehicle-1', publishedAmountCents: 12345 }
    await workOrders.createServiceWorkOrder(body)
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/service-work-orders', { method: 'POST', body: JSON.stringify(body) })
    for (const [action, invoke] of [['return', workOrders.returnServiceWorkOrder], ['approve', workOrders.approveServiceWorkOrder], ['cancel', workOrders.cancelServiceWorkOrder]] as const) {
      await invoke('work/a', '现场核对意见')
      expect(mocks.request).toHaveBeenLastCalledWith(`/admin/v1/service-work-orders/work%2Fa/${action}`, { method: 'POST', body: JSON.stringify({ note: '现场核对意见' }) })
    }
    await workOrders.getServiceWorkOrderTimeline('work/a')
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/service-work-orders/work%2Fa/timeline')
  })

  it('整备套餐维护使用独立固定价接口并以分提交', async () => {
    const body = { serviceCode: 'cleaning', name: '标准回场整备', fixedAmountCents: 6000, items: [{ code: 'clean', name: '车内清洁', required: true }] }
    await workOrders.createServicePackage(body)
    expect(mocks.request).toHaveBeenLastCalledWith('/admin/v1/service-packages', { method: 'POST', body: JSON.stringify(body) })
  })
})
