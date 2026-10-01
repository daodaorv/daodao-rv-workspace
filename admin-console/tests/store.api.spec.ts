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

  it('preserves the same operational configuration in create and edit requests', async () => {
    const { createAdminStore, updateAdminStoreConfiguration } = await import('@/api/store')
    fetchMock.mockResolvedValue(createSuccessPayload({ id: 'store-new' }))
    const configuration = {
      mallViewingCapacity: 2,
      serviceCapabilities: [{ code: 'pickup', name: '取车交付', enabled: false, description: '' }],
      notificationReceivers: [{ accountId: 'pc', name: '店长', phone: '13900000000', role: 'pc_admin', channels: ['in_app'] }],
      defaultAssignees: [{ taskType: 'pickup', assigneeId: 'mobile', assigneeName: '执行员', assigneePhone: '13700000000' }]
    }
    await createAdminStore({ cityId: 'city', name: '门店', address: '地址', phone: '123', latitude: 30, longitude: 120,
      businessHours: '09:00-18:00', ...configuration })
    await updateAdminStoreConfiguration({ storeId: 'store-new', ...configuration })
    const createBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))
    const editBody = JSON.parse(String(fetchMock.mock.calls[1]?.[1]?.body))
    expect(createBody).toMatchObject(configuration)
    expect(editBody).toEqual(configuration)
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
      storeType: ' partner ',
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
        storeType: 'partner',
        phone: '0571-88990000',
        businessHours: '08:30-19:30',
        openingDate: null,
        description: 'Updated profile',
        facilities: ['停车场'],
        services: ['取还车', '托管核验']
      })
    )
  })

  it('creates admin cities and stores with sanitized generated-id payloads', async () => {
    const { createAdminCity, createAdminStore } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'city-1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store-1' }))

    await createAdminCity({
      id: '   ',
      name: ' Test City '
    })
    await createAdminStore({
      id: '   ',
      cityId: ' city-1 ',
      storeType: ' agency ',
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
        description: ' Urban area '
      },
      reason: ' initial setup '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/cities')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ name: 'Test City' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        cityId: 'city-1',
        storeType: 'agency',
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
          description: 'Urban area'
        },
        reason: 'initial setup'
      })
    )
  })

  it('keeps optional explicit city and store ids sanitized for legacy callers', async () => {
    const { createAdminCity, createAdminStore } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'city-legacy' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store-legacy' }))

    await createAdminCity({
      id: ' city-legacy ',
      name: ' Legacy City '
    })
    await createAdminStore({
      id: ' store-legacy ',
      cityId: ' city-legacy ',
      storeType: ' partner ',
      name: ' Legacy Store ',
      address: ' Legacy Road ',
      phone: ' 0571-00000001 ',
      latitude: 30.3,
      longitude: 120.2,
      businessHours: ' 09:00-18:00 '
    })

    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ name: 'Legacy City', id: 'city-legacy' }))
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        cityId: 'city-legacy',
        storeType: 'partner',
        name: 'Legacy Store',
        address: 'Legacy Road',
        phone: '0571-00000001',
        latitude: 30.3,
        longitude: 120.2,
        businessHours: '09:00-18:00',
        openingDate: null,
        description: null,
        images: [],
        facilities: [],
        services: [],
        id: 'store-legacy'
      })
    )
  })

  it('geocodes store addresses through the backend map proxy', async () => {
    const { geocodeAddress } = await import('@/api/store')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        status: 0,
        message: 'query ok',
        result: {
          location: {
            lat: 30.28291,
            lng: 120.12876
          }
        }
      })
    )

    await geocodeAddress({
      address: ' 浙江省杭州市西湖区文三路 123 号 ',
      cityName: ' 杭州 '
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/v1/location/geocode?address=%E6%B5%99%E6%B1%9F%E7%9C%81%E6%9D%AD%E5%B7%9E%E5%B8%82%E8%A5%BF%E6%B9%96%E5%8C%BA%E6%96%87%E4%B8%89%E8%B7%AF+123+%E5%8F%B7&city=%E6%9D%AD%E5%B7%9E'
    )
  })

  it('updates and deletes admin cities with sanitized params', async () => {
    const { updateAdminCity, deleteAdminCity } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'city/1', name: 'Renamed City', storeCount: 0 }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'city/1', deleted: true }))

    await updateAdminCity({
      id: ' city/1 ',
      name: ' Renamed City '
    })
    await deleteAdminCity(' city/1 ')

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/cities/city%2F1')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(JSON.stringify({ name: 'Renamed City' }))
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/cities/city%2F1')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('DELETE')
  })

  it('updates admin store coordinates, service area and status with sanitized payloads', async () => {
    const { updateAdminStoreProfile, updateAdminStoreStatus } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store-1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store-1', status: 'disabled' }))

    await updateAdminStoreProfile({
      storeId: ' store-1 ',
      storeType: ' agency ',
      latitude: 30.2345,
      longitude: 120.3456,
      serviceArea: {
        radiusKm: -1,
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
        storeType: 'agency',
        latitude: 30.2345,
        longitude: 120.3456,
        serviceArea: {
          radiusKm: 0,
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
    const { fetchAdminStoreConfigurationOptions, updateAdminStoreConfiguration } = await import('@/api/store')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          storeFee: {
            enabled: true,
            serviceFeeRules: [],
            crossStoreReturnRules: {
              enabled: true,
              pricingMode: 'fixed',
              baseFee: 180,
              perKmFee: 0,
              freeDistanceKm: 20,
              description: '全国统一'
            },
            description: '全国统一门店费用'
          },
          notificationAccounts: [],
          assignees: [],
          channelOptions: [],
          taskTypeOptions: []
        })
      )
      .mockResolvedValueOnce(createSuccessPayload({ id: 'store/1' }))

    await fetchAdminStoreConfigurationOptions()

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
      notificationReceivers: [
        {
          accountId: ' account-pc-1 ',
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

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/configuration-options')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/stores/store%2F1/configuration')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        serviceCapabilities: [
          {
            code: 'pickup',
            name: '取车交付',
            enabled: true,
            description: '支持到店取车'
          }
        ],
        notificationReceivers: [
          {
            accountId: 'account-pc-1',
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
      updateAdminCity,
      deleteAdminCity,
      createAdminStore,
      updateAdminStoreStatus,
      geocodeAddress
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
    await expect(Promise.resolve().then(() => createAdminCity({ name: '' } as any))).rejects.toThrow('city name is required')
    await expect(Promise.resolve().then(() => updateAdminCity({ id: '', name: 'Test' } as any))).rejects.toThrow('city id is required')
    await expect(Promise.resolve().then(() => updateAdminCity({ id: 'city-1', name: '' } as any))).rejects.toThrow('city name is required')
    await expect(Promise.resolve().then(() => deleteAdminCity('  '))).rejects.toThrow('city id is required')
    await expect(Promise.resolve().then(() => createAdminStore({ name: 'No city' } as any))).rejects.toThrow('city id is required')
    await expect(Promise.resolve().then(() => createAdminStore({ cityId: 'city-1', name: 'No coords' } as any))).rejects.toThrow('address is required')
    await expect(Promise.resolve().then(() => geocodeAddress({ address: '' } as any))).rejects.toThrow('address is required')
    await expect(Promise.resolve().then(() => updateAdminStoreStatus({ storeId: 'store-1', status: 'archived' } as any))).rejects.toThrow('status is invalid')

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
