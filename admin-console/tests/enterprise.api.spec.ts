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

describe('enterprise booking api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-enterprise'
      })
    )
  })

  it('requests enterprise booking list with normalized query params', async () => {
    const { fetchEnterpriseBookingRequests } = await import('@/api/enterprise')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        requests: [],
        summary: {
          total: 0,
          pendingCount: 0,
          reviewingCount: 0,
          approvedCount: 0,
          convertedCount: 0,
          blockedReadinessCount: 0,
          budgetAmount: 0
        },
        pagination: { current: 1, pageSize: 20, total: 0, pages: 0 }
      })
    )

    await fetchEnterpriseBookingRequests({
      status: ' pending ',
      businessScenario: ' team_building ',
      settlementStatus: ' blocked ',
      keyword: ' 叨叨企业 ',
      page: 2,
      pageSize: '20' as any
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/enterprise-bookings?status=pending&businessScenario=team_building&settlementStatus=blocked&keyword=%E5%8F%A8%E5%8F%A8%E4%BC%81%E4%B8%9A&page=2&pageSize=20'
    )
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-enterprise')
  })

  it('creates and updates enterprise booking requests with sanitized payloads', async () => {
    const {
      createEnterpriseBookingRequest,
      updateEnterpriseBookingRequest
    } = await import('@/api/enterprise')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ requestNo: 'EB202605300001' }))
      .mockResolvedValueOnce(createSuccessPayload({ requestNo: 'EB202605300001', status: 'approved' }))

    await createEnterpriseBookingRequest({
      accountId: ' account_001 ',
      companyName: ' 叨叨企业 ',
      contactName: ' 王经理 ',
      contactPhone: ' 13800000000 ',
      contactEmail: ' corp@example.com ',
      businessScenario: 'team_building',
      vehicleCount: '4' as any,
      attendeeCount: 30,
      startTime: ' 2026-08-01T09:00:00.000Z ',
      endTime: ' 2026-08-03T18:00:00.000Z ',
      budgetAmount: '68000' as any,
      contractRequired: true,
      invoiceRequired: true,
      creditRequired: false,
      settlementMethod: 'offline_bank_transfer',
      riskNotes: ' 需要线下核验 '
    })

    await updateEnterpriseBookingRequest({
      id: ' EB202605300001 ',
      status: 'approved',
      contractStatus: 'ready',
      invoiceStatus: 'pending',
      creditStatus: 'not_required',
      settlementStatus: 'blocked',
      riskNotes: ' 付款主体待确认 ',
      reviewRemark: ' 已通过商务评估 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3201/api/admin/v1/enterprise-bookings')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      accountId: 'account_001',
      companyName: '叨叨企业',
      contactName: '王经理',
      contactPhone: '13800000000',
      contactEmail: 'corp@example.com',
      businessScenario: 'team_building',
      vehicleCount: 4,
      attendeeCount: 30,
      startTime: '2026-08-01T09:00:00.000Z',
      endTime: '2026-08-03T18:00:00.000Z',
      budgetAmount: 68000,
      contractRequired: true,
      invoiceRequired: true,
      creditRequired: false,
      settlementMethod: 'offline_bank_transfer',
      riskNotes: '需要线下核验'
    })

    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3201/api/admin/v1/enterprise-bookings/EB202605300001'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))).toEqual({
      status: 'approved',
      contractStatus: 'ready',
      invoiceStatus: 'pending',
      creditStatus: 'not_required',
      settlementStatus: 'blocked',
      riskNotes: '付款主体待确认',
      reviewRemark: '已通过商务评估'
    })
  })
})
