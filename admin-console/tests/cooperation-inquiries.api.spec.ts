import { afterEach, describe, expect, it, vi } from 'vitest'
import { createServiceInquiry, listServiceInquiries, selectInquiryResponse, cancelServiceInquiry, listProcurementOrders, acceptProcurementOrder } from '../src/api/cooperation-inquiries'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })
describe('供应商采购询价 PC 接口', () => {
  it('门店和关联单号过滤经过编码传至真实列表接口', async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ code: 0, data: { items: [], total: 0 } }), { status: 200 })))
    vi.stubGlobal('fetch', fetch)
    await listServiceInquiries(2, '', 'store/1', 'INQ & 1')
    await listProcurementOrders(3, '', 'store/1', 'PO & 1')
    expect(fetch.mock.calls[0]![0]).toContain('storeId=store%2F1&sourceNo=INQ%20%26%201')
    expect(fetch.mock.calls[1]![0]).toContain('storeId=store%2F1&sourceNo=PO%20%26%201')
  })
  it('传递定向供应商、截止时间与采购需求，不将整备套餐转换为报价', async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ code: 0, data: { id: 'i1' } }), { status: 200 })))
    vi.stubGlobal('fetch', fetch)
    const body = { businessType: 'service' as const, serviceType: 'repair' as const, serviceName: '维修询价', storeIds: ['s1'], partnerIds: ['p1'], requirement: { description: '空调检修' }, responseDueAt: '2026-12-01T10:00:00.000Z' }
    await createServiceInquiry(body)
    expect(fetch.mock.calls[0]![0]).toContain('/admin/v1/cooperation/service-inquiries')
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(body)
    await listServiceInquiries(2, 'awarded')
    expect(fetch.mock.calls[1]![0]).toContain('page=2&pageSize=20&status=awarded')
    await selectInquiryResponse('i/1', 'r1', '确认含税服务价')
    expect(fetch.mock.calls[2]![0]).toContain('/i%2F1/select')
    expect(JSON.parse(fetch.mock.calls[2]![1].body)).toEqual({ responseId: 'r1', reason: '确认含税服务价' })
    await cancelServiceInquiry('i/1', '采购需求取消')
    expect(fetch.mock.calls[3]![0]).toContain('/i%2F1/cancel')
  })
  it('冲突响应不能当作选定成功', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 409, message: '当前询价单不允许选定报价' }), { status: 409 })))
    await expect(selectInquiryResponse('i1', 'r1', '确认报价')).rejects.toThrow('当前询价单不允许选定报价')
  })
  it('查询采购履约单并提交平台验收意见', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { items: [] } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { id: 'po/1' } }), { status: 200 }))
    vi.stubGlobal('fetch', fetch)
    await listProcurementOrders(2, 'pending_acceptance')
    expect(fetch.mock.calls[0]![0]).toContain('/admin/v1/cooperation/procurement-orders?page=2&pageSize=20&status=pending_acceptance')
    await acceptProcurementOrder('po/1', '现场记录已核验')
    expect(fetch.mock.calls[1]![0]).toContain('/procurement-orders/po%2F1/accept')
    expect(JSON.parse(fetch.mock.calls[1]![1].body)).toEqual({ note: '现场记录已核验' })
  })
})
