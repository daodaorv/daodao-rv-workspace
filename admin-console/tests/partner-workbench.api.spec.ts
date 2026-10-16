import { afterEach, describe, expect, it, vi } from 'vitest'
import { listMyServiceInquiries, listMyVehicles, respondToMyServiceInquiry } from '../src/api/partner-workbench'

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear() })

describe('合作方本人询价 API', () => {
  it('车辆工作台只调用本人车辆列表接口', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 0, data: { items: [], total: 0 } })))
    vi.stubGlobal('fetch', fetch)
    await listMyVehicles()
    expect(fetch.mock.calls[0]![0]).toMatch(/\/v1\/cooperation\/my-vehicles$/)
    expect(fetch.mock.calls[0]![0]).not.toContain('partnerId')
  })

  it('使用本人接口分页筛选，全部状态不发送无效空值', async () => {
    const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ code: 0, data: { items: [], total: 0 } }))))
    vi.stubGlobal('fetch', fetch)
    await listMyServiceInquiries(2, 'awarded')
    expect(fetch.mock.calls[0]![0]).toMatch(/\/v1\/cooperation\/my-service-inquiries\?page=2&pageSize=20&status=awarded$/)
    await listMyServiceInquiries()
    expect(fetch.mock.calls[1]![0]).toMatch(/my-service-inquiries\?page=1&pageSize=20$/)
  })

  it('编码询价编号，仅发送本人报价字段并携带登录凭据', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 0, data: { id: 'r1' } })))
    vi.stubGlobal('fetch', fetch)
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'test-token' }))
    await respondToMyServiceInquiry('i/1', { priceCents: 12345, pricingUnit: 'per_group', note: '含税' })
    const [url, init] = fetch.mock.calls[0]!
    expect(url).toMatch(/\/v1\/cooperation\/my-service-inquiries\/i%2F1\/responses$/)
    expect(init.method).toBe('POST')
    expect(init.headers.get('authorization')).toBe('Bearer test-token')
    expect(JSON.parse(init.body)).toEqual({ priceCents: 12345, pricingUnit: 'per_group', note: '含税' })
  })

  it('冲突不能作为回复成功返回', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 409, message: '询价已截止' }), { status: 409 })))
    await expect(respondToMyServiceInquiry('i1', { priceCents: 0, pricingUnit: 'fixed', note: '' })).rejects.toThrow('询价已截止')
  })
})
