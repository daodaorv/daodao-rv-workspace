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

describe('hosting api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-hosting'
      })
    )
  })

  it('requests purchase applications list with auth header and query params', async () => {
    const { fetchHostingPurchaseApplications } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        applications: [],
        pagination: {
          current: 2,
          pageSize: 10,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchHostingPurchaseApplications({
      status: 'pending',
      page: 2,
      pageSize: 10
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/purchase-applications?status=pending&page=2&pageSize=10'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-hosting')
    expect(headers.get('content-type')).toBeNull()
  })

  it('normalizes hosting application list query params before request', async () => {
    const {
      fetchHostingOwnerCarApplications,
      fetchHostingPurchaseApplications,
      fetchHostingSelfUseRequests
    } = await import('@/api/hosting')

    fetchMock.mockResolvedValue(
      createSuccessPayload({
        applications: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchHostingPurchaseApplications({
      status: ' pending ',
      page: ' 2 ',
      pageSize: '20',
      ignored: 'keep-out'
    } as any)
    await fetchHostingOwnerCarApplications({
      status: ' all ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)
    await fetchHostingSelfUseRequests({
      status: ' approved ',
      page: ' 3 ',
      pageSize: 10
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/purchase-applications?status=pending&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/owner-car-applications'
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/self-use-requests?status=approved&page=3&pageSize=10'
    )
  })

  it('returns purchase applications list with review traceability fields', async () => {
    const { fetchHostingPurchaseApplications } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        applications: [
          {
            id: 'purchase-approved-1',
            applicationNo: 'HPA202604240001',
            source: 'new_car_apply',
            modelId: 'hosting_model_v90',
            modelName: 'V90',
            contactName: 'purchase applicant',
            contactPhone: '13800000000',
            status: 'approved',
            reviewRemark: 'purchase review approved',
            reviewedAt: '2026-04-24T10:00:00.000Z',
            createdAt: '2026-04-24T09:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      })
    )

    const payload = await fetchHostingPurchaseApplications({
      status: 'approved',
      page: 1,
      pageSize: 20
    })

    expect(payload.applications[0]?.applicationNo).toBe('HPA202604240001')
    expect(payload.applications[0]?.status).toBe('approved')
    expect(payload.applications[0]?.reviewRemark).toBe('purchase review approved')
    expect(payload.applications[0]?.reviewedAt).toBe('2026-04-24T10:00:00.000Z')
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/purchase-applications?status=approved&page=1&pageSize=20'
    )
  })

  it('requests hosting operations binding and income ledger endpoints with normalized params', async () => {
    const {
      fetchHostingIncomeLedger,
      fetchHostingVehicleBindings
    } = await import('@/api/hosting')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          bindings: [],
          pagination: {
            current: 1,
            pageSize: 20,
            total: 0,
            pages: 0
          }
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          summary: {
            totalIncome: 0,
            todayPending: 0,
            monthEstimate: 0
          },
          incomeRecords: [],
          withdrawRecords: [],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 0,
            pages: 0
          }
        })
      )

    await fetchHostingVehicleBindings({
      status: ' active ',
      keyword: ' HOST2 ',
      page: '1',
      pageSize: 20,
      ignored: 'keep-out'
    } as any)
    await fetchHostingIncomeLedger({
      accountId: ' account/1 ',
      vehicleId: ' vehicle_002 ',
      startDate: ' 2026-05-01 ',
      endDate: ' 2026-05-31 ',
      page: 2,
      pageSize: '10'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/vehicle-bindings?status=active&keyword=HOST2&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/income-ledger?accountId=account%2F1&vehicleId=vehicle_002&startDate=2026-05-01&endDate=2026-05-31&page=2&pageSize=10'
    )
  })

  it('creates and updates hosting vehicle bindings with clean json body', async () => {
    const {
      createHostingVehicleBinding,
      updateHostingVehicleBinding
    } = await import('@/api/hosting')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'binding-1',
          accountId: 'account-1',
          vehicleId: 'vehicle_002',
          status: 'active'
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'binding/1',
          status: 'paused',
          contractStatus: 'paused'
        })
      )

    await createHostingVehicleBinding({
      accountId: ' account-1 ',
      vehicleId: ' vehicle_002 ',
      status: ' active ',
      sourceType: ' owner_car ',
      plateNumber: ' 沪A-HOST2 ',
      location: ' 上海虹桥门店 ',
      insuranceStatus: ' valid ',
      nextMaintenanceAt: ' 2026-07-01T00:00:00.000Z ',
      contractNo: ' HC-2026-OPS-001 ',
      contractStatus: ' active ',
      contractFileUrl: ' https://example.com/contract.pdf ',
      signatureAssetUrl: ' https://example.com/signature.png ',
      revenueSharePercent: '70',
      reason: ' create binding '
    } as any)
    await updateHostingVehicleBinding({
      id: ' binding/1 ',
      status: ' paused ',
      contractStatus: ' paused ',
      revenueSharePercent: '65',
      reason: ' pause binding '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/vehicle-bindings'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        accountId: 'account-1',
        vehicleId: 'vehicle_002',
        status: 'active',
        sourceType: 'owner_car',
        plateNumber: '沪A-HOST2',
        location: '上海虹桥门店',
        insuranceStatus: 'valid',
        nextMaintenanceAt: '2026-07-01T00:00:00.000Z',
        contractNo: 'HC-2026-OPS-001',
        contractStatus: 'active',
        contractFileUrl: 'https://example.com/contract.pdf',
        signatureAssetUrl: 'https://example.com/signature.png',
        revenueSharePercent: 70,
        reason: 'create binding'
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/vehicle-bindings/binding%2F1'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        status: 'paused',
        contractStatus: 'paused',
        revenueSharePercent: 65,
        reason: 'pause binding'
      })
    )
  })

  it('reviews a purchase application with json body', async () => {
    const { reviewHostingPurchaseApplication } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'application-1',
        applicationNo: 'HPA202604190001',
        action: 'reject',
        status: 'rejected',
        reviewRemark: '资料不完整',
        reviewedAt: '2026-04-19T09:00:00.000Z'
      })
    )

    const payload = await reviewHostingPurchaseApplication({
      id: 'application-1',
      action: 'reject',
      remark: '资料不完整'
    })

    expect(payload.status).toBe('rejected')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/purchase-applications/application-1/review'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(init?.body).toBe(
      JSON.stringify({
        action: 'reject',
        remark: '资料不完整'
      })
    )
  })

  it('requests owner-car applications list with auth header and query params', async () => {
    const { fetchHostingOwnerCarApplications } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        applications: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchHostingOwnerCarApplications({
      status: 'pending',
      page: 1,
      pageSize: 20
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=20'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-hosting')
    expect(headers.get('content-type')).toBeNull()
  })

  it('returns owner-car applications list with fulfillment traceability fields', async () => {
    const { fetchHostingOwnerCarApplications } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        applications: [
          {
            id: 'owner-car-verified-1',
            applicationNo: 'OCA202604240001',
            ownerName: 'owner car applicant',
            phone: '13800000000',
            cityId: '330100',
            cityName: '杭州',
            storeId: 'store_hz_001',
            storeName: '杭州西湖门店',
            status: 'verified',
            reviewRemark: '资料齐全',
            createdAt: '2026-04-24T09:00:00.000Z',
            reviewedAt: '2026-04-24T10:00:00.000Z',
            fulfillmentTaskId: 'task-hosting-verify-1',
            fulfillmentTaskNo: 'TK20260424AB12CD',
            fulfillmentTaskStatus: 'completed'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      })
    )

    const payload = await fetchHostingOwnerCarApplications({
      status: 'verified',
      page: 1,
      pageSize: 20
    })

    expect(payload.applications[0]?.applicationNo).toBe('OCA202604240001')
    expect(payload.applications[0]?.fulfillmentTaskId).toBe('task-hosting-verify-1')
    expect(payload.applications[0]?.fulfillmentTaskNo).toBe('TK20260424AB12CD')
    expect(payload.applications[0]?.fulfillmentTaskStatus).toBe('completed')
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/owner-car-applications?status=verified&page=1&pageSize=20'
    )
  })

  it('reviews an owner-car application with json body', async () => {
    const { reviewHostingOwnerCarApplication } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'owner-car-application-1',
        applicationNo: 'OCA202604190001',
        action: 'approve',
        status: 'verify_pending',
        reviewRemark: '资料齐全',
        reviewedAt: '2026-04-19T09:00:00.000Z',
        fulfillmentTaskId: 'task-hosting-verify-1',
        fulfillmentTaskNo: 'TK202604230001',
        fulfillmentTaskStatus: 'pending'
      })
    )

    const payload = await reviewHostingOwnerCarApplication({
      id: 'owner-car-application-1',
      action: 'approve',
      remark: '资料齐全'
    })

    expect(payload.status).toBe('verify_pending')
    expect(payload.fulfillmentTaskId).toBe('task-hosting-verify-1')
    expect(payload.fulfillmentTaskNo).toBe('TK202604230001')
    expect(payload.fulfillmentTaskStatus).toBe('pending')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/owner-car-applications/owner-car-application-1/review'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(init?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: '资料齐全'
      })
    )
  })

  it('reviews an owner-car rejection with json body', async () => {
    const { reviewHostingOwnerCarApplication } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'owner-car-application-2',
        applicationNo: 'OCA202604190002',
        action: 'reject',
        status: 'rejected',
        reviewRemark: '证件照片不清晰',
        reviewedAt: '2026-04-19T10:00:00.000Z'
      })
    )

    const payload = await reviewHostingOwnerCarApplication({
      id: 'owner-car-application-2',
      action: 'reject',
      remark: '证件照片不清晰'
    })

    expect(payload.status).toBe('rejected')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/owner-car-applications/owner-car-application-2/review'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('content-type')).toBe('application/json')
    expect(init?.body).toBe(
      JSON.stringify({
        action: 'reject',
        remark: '证件照片不清晰'
      })
    )
  })

  it('requests self-use applications list with auth header and query params', async () => {
    const { fetchHostingSelfUseRequests } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        applications: [
          {
            id: 'self-use-1',
            applicationNo: 'HSU202604220001',
            vehicleId: 'vehicle-1',
            vehicleName: 'RV Explorer',
            plateNumber: '沪A12345',
            pickupStoreId: 'store-1',
            pickupStoreName: 'Shanghai Store',
            returnStoreId: 'store-2',
            returnStoreName: 'Hangzhou Store',
            pickupTime: '2026-04-25T02:00:00.000Z',
            returnTime: '2026-04-28T10:00:00.000Z',
            differentLocation: true,
            serviceFee: 300,
            insuranceFee: 120,
            crossCityFee: 80,
            totalFee: 500,
            status: 'pending',
            reviewRemark: null,
            reviewedAt: null,
            orderId: null,
            orderNo: null,
            fulfillmentTaskId: null,
            fulfillmentTaskNo: null,
            createdAt: '2026-04-22T09:00:00.000Z',
            applicant: {
              id: 'user-1',
              nickname: 'Owner',
              phone: '13800000000'
            }
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      })
    )

    const payload = await fetchHostingSelfUseRequests({
      status: 'pending',
      page: 1,
      pageSize: 20
    })

    expect(payload.applications[0]?.applicationNo).toBe('HSU202604220001')
    expect(payload.applications[0]?.differentLocation).toBe(true)
    expect(payload.applications[0]?.fulfillmentTaskNo).toBeNull()
    expect(payload.pagination.total).toBe(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=20'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-hosting')
    expect(headers.get('content-type')).toBeNull()
  })

  it('reviews a self-use request with json body and returns order linkage', async () => {
    const { reviewHostingSelfUseRequest } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'self-use-1',
        applicationNo: 'HSU202604220001',
        action: 'approve',
        status: 'approved',
        reviewRemark: 'approved for owner use',
        reviewedAt: '2026-04-22T11:00:00.000Z',
        orderId: 'order-1',
        orderNo: 'ORD202604220001',
        fulfillmentTaskId: 'task-1',
        fulfillmentTaskNo: 'FUL202604220001'
      })
    )

    const payload = await reviewHostingSelfUseRequest({
      id: 'self-use-1',
      action: 'approve',
      remark: 'approved for owner use'
    })

    expect(payload.status).toBe('approved')
    expect(payload.orderNo).toBe('ORD202604220001')
    expect(payload.fulfillmentTaskId).toBe('task-1')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/self-use-requests/self-use-1/review'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(init?.method).toBe('POST')
    expect(headers.get('authorization')).toBe('Bearer token-hosting')
    expect(headers.get('content-type')).toBe('application/json')
    expect(init?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: 'approved for owner use'
      })
    )
  })

  it('reviews a self-use request rejection with nullable order linkage', async () => {
    const { reviewHostingSelfUseRequest } = await import('@/api/hosting')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        id: 'self-use-2',
        applicationNo: 'HSU202604220002',
        action: 'reject',
        status: 'rejected',
        reviewRemark: 'time window unavailable',
        reviewedAt: '2026-04-22T12:00:00.000Z',
        orderId: null,
        orderNo: null,
        fulfillmentTaskId: null,
        fulfillmentTaskNo: null
      })
    )

    const payload = await reviewHostingSelfUseRequest({
      id: 'self-use-2',
      action: 'reject',
      remark: 'time window unavailable'
    })

    expect(payload.status).toBe('rejected')
    expect(payload.orderId).toBeNull()
    expect(payload.orderNo).toBeNull()
    expect(payload.fulfillmentTaskId).toBeNull()
    expect(payload.fulfillmentTaskNo).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/self-use-requests/self-use-2/review'
    )

    const init = fetchMock.mock.calls[0]?.[1]
    const headers = new Headers(init?.headers)
    expect(init?.method).toBe('POST')
    expect(headers.get('authorization')).toBe('Bearer token-hosting')
    expect(headers.get('content-type')).toBe('application/json')
    expect(init?.body).toBe(
      JSON.stringify({
        action: 'reject',
        remark: 'time window unavailable'
      })
    )
  })

  it('normalizes hosting review path and body params before request', async () => {
    const {
      reviewHostingOwnerCarApplication,
      reviewHostingPurchaseApplication,
      reviewHostingSelfUseRequest
    } = await import('@/api/hosting')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'purchase/1',
          applicationNo: 'HPA202604290001',
          action: 'approve',
          status: 'approved'
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'owner-car/1',
          applicationNo: 'OCA202604290001',
          action: 'reject',
          status: 'rejected'
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'self-use/1',
          applicationNo: 'HSU202604290001',
          action: 'approve',
          status: 'approved'
        })
      )

    await reviewHostingPurchaseApplication({
      id: ' purchase/1 ',
      action: ' approve ' as any,
      remark: ' 已通过 '
    })
    await reviewHostingOwnerCarApplication({
      id: ' owner-car/1 ',
      action: ' reject ' as any,
      remark: '   '
    })
    await reviewHostingSelfUseRequest({
      id: ' self-use/1 ',
      action: ' approve ' as any,
      remark: ' 同意自用 '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/purchase-applications/purchase%2F1/review'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: '已通过'
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/owner-car-applications/owner-car%2F1/review'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'reject'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/hosting/self-use-requests/self-use%2F1/review'
    )
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        action: 'approve',
        remark: '同意自用'
      })
    )
  })

  it('rejects malformed hosting review params before request', async () => {
    const {
      reviewHostingOwnerCarApplication,
      reviewHostingPurchaseApplication,
      reviewHostingSelfUseRequest
    } = await import('@/api/hosting')
    const samples = ['   ', '', null, undefined, 123]
    const reviewers = [
      reviewHostingPurchaseApplication,
      reviewHostingOwnerCarApplication,
      reviewHostingSelfUseRequest
    ]

    for (const reviewer of reviewers) {
      for (const sample of samples) {
        await expect(
          Promise.resolve().then(() =>
            reviewer({
              id: sample,
              action: 'approve'
            } as any)
          )
        ).rejects.toThrow('id is required')
        await expect(
          Promise.resolve().then(() =>
            reviewer({
              id: 'application-1',
              action: sample
            } as any)
          )
        ).rejects.toThrow('action is required')
      }

      await expect(
        Promise.resolve().then(() =>
          reviewer({
            id: 'application-1',
            action: ' pause '
          } as any)
        )
      ).rejects.toThrow('action must be approve or reject')
    }

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
