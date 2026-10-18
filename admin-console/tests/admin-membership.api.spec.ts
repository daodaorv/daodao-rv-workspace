import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 0,
      message: 'success',
      data
    })
  } as Response
}

describe('admin membership api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-membership' }))
  })

  it('requests membership packages, benefits and updates with sanitized payloads', async () => {
    const {
      fetchAdminMembershipBenefits,
      fetchAdminMembershipPackages,
      updateAdminMembershipBenefit,
      updateAdminMembershipPackage
    } = await import('@/api/membership')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ packages: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ benefits: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'package/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'benefit/1' }))

    await fetchAdminMembershipPackages({
      keyword: ' PLUS ',
      status: ' active '
    })
    await fetchAdminMembershipBenefits({
      keyword: ' 折扣 ',
      status: ' inactive ',
      type: ' DISCOUNT '
    })
    await updateAdminMembershipPackage(' package/1 ', {
      name: ' PLUS 年卡 ',
      price: '99' as any,
      originalPrice: 199,
      durationMonths: '12' as any,
      isRecommended: true,
      active: false,
      autoRenewEnabled: true,
      autoRenewDescription: ' 自动续费说明 ',
      sort: 0,
      benefitIds: [' benefit/1 ', ' ', 'benefit/2']
    })
    await updateAdminMembershipBenefit(' benefit/1 ', {
      name: ' 租车95折 ',
      description: ' 权益说明 ',
      icon: ' discount ',
      type: 'DISCOUNT',
      value: ' 95折 ',
      active: true,
      sort: 2
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/membership/packages?status=active&keyword=PLUS'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/membership/benefits?status=inactive&type=DISCOUNT&keyword=%E6%8A%98%E6%89%A3'
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/membership/packages/package%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        name: 'PLUS 年卡',
        price: 99,
        originalPrice: 199,
        durationMonths: 12,
        isRecommended: true,
        active: false,
        autoRenewEnabled: true,
        autoRenewDescription: '自动续费说明',
        sort: 0,
        benefitIds: ['benefit/1', 'benefit/2']
      })
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/membership/benefits/benefit%2F1')
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(
      JSON.stringify({
        name: '租车95折',
        description: '权益说明',
        icon: 'discount',
        type: 'DISCOUNT',
        value: '95折',
        active: true,
        sort: 2
      })
    )
    expect(new Headers(fetchMock.mock.calls[3]?.[1]?.headers).get('authorization')).toBe('Bearer token-membership')
  })

  it('omits empty membership filters before request', async () => {
    const { fetchAdminMembershipBenefits, fetchAdminMembershipPackages } = await import('@/api/membership')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ packages: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ benefits: [] }))

    await fetchAdminMembershipPackages({
      keyword: '   ',
      status: 'all'
    })
    await fetchAdminMembershipBenefits({
      keyword: '',
      status: 'all',
      type: 'all'
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/membership/packages')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/membership/benefits')
  })

  it('creates membership packages and benefits through admin endpoints', async () => {
    const { createAdminMembershipBenefit, createAdminMembershipPackage } = await import('@/api/membership')
    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'benefit_new' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'package_new' }))
    await createAdminMembershipBenefit({ name: '折扣', description: '说明', icon: 'discount', type: 'DISCOUNT' })
    await createAdminMembershipPackage({ name: '年卡', price: 99, originalPrice: 199, durationMonths: 12, autoRenewDescription: '支持续费', benefitIds: ['benefit_new'] })
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/membership/benefits')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/membership/packages')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
  })

  it('rejects malformed membership params before request', async () => {
    const { updateAdminMembershipBenefit, updateAdminMembershipPackage } = await import('@/api/membership')

    expect(() => updateAdminMembershipPackage('   ', { name: 'PLUS 年卡' })).toThrow('packageId is required')
    expect(() => updateAdminMembershipPackage('plus_yearly', {})).toThrow('membership package update payload is required')
    expect(() => updateAdminMembershipBenefit('   ', { name: '权益' })).toThrow('benefitId is required')
    expect(() => updateAdminMembershipBenefit('benefit_discount', {})).toThrow('membership benefit update payload is required')
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
