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

describe('store api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-store'
      })
    )
  })

  it('normalizes store cityId query before request', async () => {
    const { fetchStores } = await import('@/api/store')

    fetchMock.mockResolvedValue(createSuccessPayload([]))

    await fetchStores(' city/1 ')
    await fetchStores('   ')
    await fetchStores()
    await fetchStores(123 as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/v1/stores?cityId=city%2F1')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/v1/stores')
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/v1/stores')
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/v1/stores')

    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('authorization')).toBe('Bearer token-store')
  })

  it('requests admin stores with sanitized query params', async () => {
    const { fetchAdminStores } = await import('@/api/store')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        stores: [],
        pagination: { current: 2, pageSize: 10, total: 0, pages: 0 }
      })
    )

    await fetchAdminStores({
      cityId: ' all ',
      keyword: ' 西湖 ',
      page: '2',
      pageSize: 10,
      ignored: 'keep-out'
    } as any)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/stores?keyword=%E8%A5%BF%E6%B9%96&page=2&pageSize=10'
    )
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer token-store')
  })

  it('requests admin store detail and profile updates with encoded paths', async () => {
    const { fetchAdminStoreDetail, updateAdminStoreProfile } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store/1', phone: '0571-88990000' }))

    await fetchAdminStoreDetail(' store/1 ')
    await updateAdminStoreProfile({
      storeId: ' store/1 ',
      phone: ' 0571-88990000 ',
      businessHours: ' 08:30-19:30 ',
      openingDate: '   ',
      description: ' Updated profile ',
      facilities: [' 停车场 ', '', 1 as any],
      services: [' 取还车 ', ' 托管核验 ']
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/store%2F1')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/store%2F1')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        phone: '0571-88990000',
        businessHours: '08:30-19:30',
        openingDate: null,
        description: 'Updated profile',
        facilities: ['停车场'],
        services: ['取还车', '托管核验']
      })
    )
  })

  it('creates admin cities and stores with sanitized scope payloads', async () => {
    const { createAdminCity, createAdminStore } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'city-1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store-1' }))

    await createAdminCity({
      id: ' city-1 ',
      name: ' Test City '
    })
    await createAdminStore({
      id: ' store-1 ',
      cityId: ' city-1 ',
      name: ' Test Store ',
      address: ' Test Road ',
      phone: ' 0571-00000000 ',
      latitude: 30.2,
      longitude: 120.1,
      businessHours: ' 09:00-18:00 ',
      openingDate: ' ',
      description: ' New store ',
      images: [' https://example.com/store.jpg ', '', 1 as any],
      facilities: [' parking ', ''],
      services: [' pickup ', ' return '],
      serviceArea: {
        radiusKm: 35,
        coverageCities: [' 330100 ', '', 123 as any],
        description: ' Urban area '
      },
      reason: ' initial setup '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/cities')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ id: 'city-1', name: 'Test City' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        id: 'store-1',
        cityId: 'city-1',
        name: 'Test Store',
        address: 'Test Road',
        phone: '0571-00000000',
        latitude: 30.2,
        longitude: 120.1,
        businessHours: '09:00-18:00',
        openingDate: null,
        description: 'New store',
        images: ['https://example.com/store.jpg'],
        facilities: ['parking'],
        services: ['pickup', 'return'],
        serviceArea: {
          radiusKm: 35,
          coverageCities: ['330100'],
          description: 'Urban area'
        },
        reason: 'initial setup'
      })
    )
  })

  it('updates admin store coordinates, service area and status with sanitized payloads', async () => {
    const { updateAdminStoreProfile, updateAdminStoreStatus } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store-1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store-1', status: 'disabled' }))

    await updateAdminStoreProfile({
      storeId: ' store-1 ',
      latitude: 30.2345,
      longitude: 120.3456,
      serviceArea: {
        radiusKm: -1,
        coverageCities: [' 330100 ', ''],
        description: ' Expanded '
      },
      reason: ' scope update '
    } as any)
    await updateAdminStoreStatus({
      storeId: ' store-1 ',
      status: ' disabled ',
      reason: ' renovation '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/store-1')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        latitude: 30.2345,
        longitude: 120.3456,
        serviceArea: {
          radiusKm: 0,
          coverageCities: ['330100'],
          description: 'Expanded'
        },
        reason: 'scope update'
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/store-1/status')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ status: 'disabled', reason: 'renovation' }))
  })

  it('updates admin store operating configuration with sanitized payloads', async () => {
    const { updateAdminStoreConfiguration } = await import('@/api/store')

    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'store/1' }))

    await updateAdminStoreConfiguration({
      storeId: ' store/1 ',
      serviceCapabilities: [
        {
          code: ' pickup ',
          name: ' 取车交付 ',
          enabled: true,
          description: ' 支持到店取车 '
        },
        {
          code: '   ',
          name: ' 空能力 ',
          enabled: true
        }
      ],
      serviceFeeRules: [
        {
          code: ' basic_service ',
          name: ' 基础服务费 ',
          amount: 88,
          unit: ' per_order ',
          enabled: true,
          description: ' 取还车交付 '
        },
        {
          code: ' bad_fee ',
          name: ' 负数费用 ',
          amount: -1,
          unit: ' per_order ',
          enabled: true
        }
      ],
      crossStoreReturnRules: {
        enabled: true,
        pricingMode: ' fixed ',
        baseFee: 180,
        perKmFee: -3,
        freeDistanceKm: 20,
        cityWhitelist: [' 330100 ', '', 123 as any],
        description: ' 城市内异店还车 '
      },
      notificationReceivers: [
        {
          name: ' 门店店长 ',
          phone: ' 0571-88990000 ',
          role: ' store_manager ',
          channels: [' sms ', '', 1 as any]
        }
      ],
      defaultAssignees: [
        {
          taskType: ' return ',
          assigneeId: ' mobile-admin-seed ',
          assigneeName: ' 现场执行员 ',
          assigneePhone: ' 13700000000 '
        }
      ]
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/store%2F1/configuration')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        serviceCapabilities: [
          {
            code: 'pickup',
            name: '取车交付',
            enabled: true,
            description: '支持到店取车'
          }
        ],
        serviceFeeRules: [
          {
            code: 'basic_service',
            name: '基础服务费',
            amount: 88,
            unit: 'per_order',
            enabled: true,
            description: '取还车交付'
          }
        ],
        crossStoreReturnRules: {
          enabled: true,
          pricingMode: 'fixed',
          baseFee: 180,
          perKmFee: 0,
          freeDistanceKm: 20,
          cityWhitelist: ['330100'],
          description: '城市内异店还车'
        },
        notificationReceivers: [
          {
            name: '门店店长',
            phone: '0571-88990000',
            role: 'store_manager',
            channels: ['sms']
          }
        ],
        defaultAssignees: [
          {
            taskType: 'return',
            assigneeId: 'mobile-admin-seed',
            assigneeName: '现场执行员',
            assigneePhone: '13700000000'
          }
        ]
      })
    )
  })

  it('rejects malformed admin store params before request', async () => {
    const {
      fetchAdminStoreDetail,
      updateAdminStoreProfile,
      updateAdminStoreConfiguration,
      createAdminCity,
      createAdminStore,
      updateAdminStoreStatus
    } = await import('@/api/store')

    await expect(Promise.resolve().then(() => fetchAdminStoreDetail('  '))).rejects.toThrow('storeId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminStoreProfile({
          storeId: '',
          phone: '0571-88990000'
        } as any)
      )
    ).rejects.toThrow('storeId is required')
    await expect(
      Promise.resolve().then(() =>
        updateAdminStoreConfiguration({
          storeId: '',
          serviceCapabilities: []
        } as any)
      )
    ).rejects.toThrow('storeId is required')
    await expect(Promise.resolve().then(() => createAdminCity({ id: '', name: 'Test' } as any))).rejects.toThrow('city id is required')
    await expect(Promise.resolve().then(() => createAdminStore({ cityId: 'city-1', name: 'No id' } as any))).rejects.toThrow('store id is required')
    await expect(Promise.resolve().then(() => updateAdminStoreStatus({ storeId: 'store-1', status: 'archived' } as any))).rejects.toThrow('status is invalid')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
