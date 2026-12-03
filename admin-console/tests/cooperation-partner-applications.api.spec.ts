import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getPartnerApplication, getPartnerApplicationOptions, listPartnerApplications, loginPartner, partnerApplicationInput,
  submitPartnerApplication, type PartnerApplicationForm,
} from '@/api/partner-service-applications'

const form: PartnerApplicationForm = {
  externalOrderNo: '合作单-17', storeId: 'store-1', vehicleCase: 'in_library', vehicleId: 'vehicle-1',
  licensePlate: '浙B12345', disposition: 'return_to_partner', startDate: '2026-12-03',
  endDate: '2026-12-04', contactName: '李明', contactPhone: '13800000000', services: ['handover', 'parking'],
}

const base = '/v1/cooperation/partner-applications'

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('合作商自助申请契约', () => {
  it('库内提交仅关联库内车辆和已确认字段', () => {
    expect(partnerApplicationInput(form, 'request-1')).toEqual({
      requestId: 'request-1', externalOrderNo: '合作单-17', storeId: 'store-1', vehicleId: 'vehicle-1',
      expectedStartAt: '2026-12-03T00:00:00+08:00', expectedEndAt: '2026-12-04T00:00:00+08:00',
      contactName: '李明', contactPhone: '13800000000', services: ['handover', 'parking'],
    })
  })

  it('库外必填车牌和处置且不附带库内车辆', () => {
    const outside = { ...form, vehicleCase: 'outside_library' as const }
    expect(() => partnerApplicationInput({ ...outside, disposition: '' }, 'request-1')).toThrow('选择处置方式')
    expect(() => partnerApplicationInput({ ...outside, licensePlate: '' }, 'request-1')).toThrow('执行车辆牌照')
    expect(partnerApplicationInput(outside, 'request-1')).toMatchObject({ licensePlate: '浙B12345', disposition: 'return_to_partner' })
    const intake = partnerApplicationInput({ ...outside, disposition: 'intake_to_store' }, 'request-1')
    expect(intake).toHaveProperty('disposition', 'intake_to_store')
    expect(intake).not.toHaveProperty('vehicleId')
    expect(intake).not.toHaveProperty('orderId')
  })

  it('校验租客与租赁起止日期', () => {
    expect(() => partnerApplicationInput({ ...form, contactName: '' }, 'request-1')).toThrow('租客姓名')
    expect(() => partnerApplicationInput({ ...form, endDate: '2026-12-02' }, 'request-1')).toThrow('租赁起止日期')
    expect(() => partnerApplicationInput({ ...form, services: [] }, 'request-1')).toThrow('服务项目')
  })

  it('用独立合作商令牌执行列表筛选、选车、详情和提交', async () => {
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'staff-access' }))
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => new Response(JSON.stringify({
      code: 0,
      data: url.endsWith('/partner-portal/login') ? { accessToken: 'partner-access' } : { items: [], total: 0, stores: [], vehicles: [] },
    })))
    vi.stubGlobal('fetch', fetch)

    const { token } = await loginPartner('13800000000', 'example')
    await listPartnerApplications(token, { page: '2', storeId: 'store-1', status: 'in_progress', service: 'parking', keyword: '合作单&1' })
    await getPartnerApplicationOptions(token, { storeId: 'store-1', keyword: '浙B' })
    await getPartnerApplication(token, 'service/1')
    const input = partnerApplicationInput(form, 'request-1')
    await submitPartnerApplication(token, input)

    expect(fetch.mock.calls[0][0]).toContain('/v1/cooperation/partner-portal/login')
    expect(new Headers(fetch.mock.calls[0][1]?.headers).has('authorization')).toBe(false)
    for (const [url, init] of fetch.mock.calls.slice(1)) {
      expect(url).toContain(base)
      expect(new Headers(init?.headers).get('authorization')).toBe('Bearer partner-access')
    }
    expect(new URL(fetch.mock.calls[3][0]).searchParams.get('keyword')).toBe('合作单&1')
    expect(fetch.mock.calls[4][0]).toContain(base + '/options?storeId=store-1&keyword=')
    expect(fetch.mock.calls[5][0]).toContain(base + '/service%2F1')
    expect(fetch.mock.calls[6][1]?.body).toBe(JSON.stringify(input))
    expect(JSON.parse(localStorage.getItem('daodao-admin-auth')!).token).toBe('staff-access')
  })
})
