import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ code: 0, message: 'success', data })
  } as Response
}

describe('admin vehicles api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-vehicles' }))
  })

  it('requests the admin vehicle ledger with sanitized query params', async () => {
    const { fetchAdminVehicles } = await import('@/api/vehicles')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        vehicles: [],
        pagination: { current: 1, pageSize: 20, total: 0, pages: 0 }
      })
    )

    await fetchAdminVehicles({
      keyword: ' rv ',
      cityId: ' 330100 ',
      storeId: ' store_hz_001 ',
      status: ' all ',
      page: 1,
      pageSize: '20'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles?keyword=rv&cityId=330100&storeId=store_hz_001&page=1&pageSize=20'
    )
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('authorization')).toBe('Bearer token-vehicles')
  })

  it('requests vehicle detail and status updates', async () => {
    const { fetchAdminVehicleDetail, updateAdminVehicleStatus } = await import('@/api/vehicles')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1', status: 'maintenance' }))

    await fetchAdminVehicleDetail(' vehicle/1 ')
    await updateAdminVehicleStatus({
      vehicleId: ' vehicle/1 ',
      status: ' maintenance ' as any,
      reason: ' inspection '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1/status'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(JSON.stringify({ status: 'maintenance', reason: 'inspection' }))
  })

  it('requests the admin vehicle inventory calendar with sanitized query params', async () => {
    const { fetchAdminVehicleInventoryCalendar } = await import('@/api/vehicles')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({
        startDate: '2026-09-10',
        endDate: '2026-09-12',
        summary: {
          vehicleCount: 0,
          dayCount: 3,
          totalVehicleDays: 0,
          availableDays: 0,
          occupiedDays: 0,
          maintenanceDays: 0,
          lockedDays: 0,
          offlineDays: 0,
          utilizationRate: 0,
          utilizationBreakdown: [],
          storeBreakdown: [],
          storeRiskAlerts: [],
          vehicleUtilization: []
        },
        days: [],
        vehicles: []
      })
    )

    await fetchAdminVehicleInventoryCalendar({
      startDate: ' 2026-09-10 ',
      endDate: ' 2026-09-12 ',
      cityId: ' all ',
      storeId: ' store_hz_001 '
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles/inventory-calendar?startDate=2026-09-10&endDate=2026-09-12&storeId=store_hz_001'
    )
  })

  it('requests profile, manual lock and operation record mutations', async () => {
    const {
      createAdminVehicleLock,
      createAdminVehicleOperationRecord,
      releaseAdminVehicleLock,
      updateAdminVehicleProfile
    } = await import('@/api/vehicles')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1', licensePlate: '浙A-RV901' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'lock/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'lock/1', released: true }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'record/1' }))

    await updateAdminVehicleProfile({
      vehicleId: ' vehicle/1 ',
      storeId: ' store_hz_002 ',
      sourceType: ' partner ',
      licensePlate: ' 浙A-RV901 ',
      vin: ' LDDRV202605050001 ',
      dailyPrice: 680,
      insuranceExpireAt: ' 2026-12-31T00:00:00.000Z ',
      telematicsProvider: ' iot_vendor ',
      telematicsDeviceId: ' IMEI-860000000000001 ',
      telematicsBindingStatus: ' bound ',
      telematicsActivatedAt: ' 2026-05-30T09:00:00.000Z ',
      emptyValue: '   ',
      reason: ' profile update '
    } as any)
    await createAdminVehicleLock({
      vehicleId: ' vehicle/1 ',
      lockType: ' manual_unavailable ',
      startDate: ' 2026-08-10T00:00:00.000Z ',
      endDate: ' 2026-08-12T23:59:59.000Z ',
      reason: ' inspection '
    } as any)
    await releaseAdminVehicleLock({
      vehicleId: ' vehicle/1 ',
      lockId: ' lock/1 ',
      reason: ' done '
    })
    await createAdminVehicleOperationRecord({
      vehicleId: ' vehicle/1 ',
      recordType: ' maintenance ',
      title: ' 五一后基础保养 ',
      status: ' completed ',
      occurredAt: ' 2026-05-20T09:00:00.000Z ',
      cost: 680.5,
      mileage: 12880,
      handlerName: ' 杭州门店整备组 ',
      description: ' 更换机油 ',
      attachments: [' https://example.com/a.jpg ', '', 123]
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1/profile')
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      storeId: 'store_hz_002',
      sourceType: 'partner',
      licensePlate: '浙A-RV901',
      vin: 'LDDRV202605050001',
      dailyPrice: 680,
      insuranceExpireAt: '2026-12-31T00:00:00.000Z',
      telematicsProvider: 'iot_vendor',
      telematicsDeviceId: 'IMEI-860000000000001',
      telematicsBindingStatus: 'bound',
      telematicsActivatedAt: '2026-05-30T09:00:00.000Z',
      reason: 'profile update'
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1/locks')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      lockType: 'manual_unavailable',
      startDate: '2026-08-10T00:00:00.000Z',
      endDate: '2026-08-12T23:59:59.000Z',
      reason: 'inspection'
    })
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1/locks/lock%2F1/release'
    )
    expect(JSON.parse(fetchMock.mock.calls[2]?.[1]?.body as string)).toEqual({ reason: 'done' })
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1/operation-records'
    )
    expect(JSON.parse(fetchMock.mock.calls[3]?.[1]?.body as string)).toEqual({
      recordType: 'maintenance',
      title: '五一后基础保养',
      status: 'completed',
      occurredAt: '2026-05-20T09:00:00.000Z',
      cost: 680.5,
      mileage: 12880,
      handlerName: '杭州门店整备组',
      description: '更换机油',
      attachments: ['https://example.com/a.jpg']
    })
  })

  it('requests model catalog and vehicle create APIs', async () => {
    const {
      createAdminVehicle,
      createAdminVehicleModel,
      fetchAdminVehicleModels,
      uploadAdminVehicleAsset,
      updateAdminVehicleModel
    } = await import('@/api/vehicles')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ models: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'model/1', code: 'VM-AB12CD34' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'model/1', status: 'active' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ url: 'https://example.com/uploads/model-cover.png' }))

    await fetchAdminVehicleModels({
      keyword: ' V90 ',
      status: ' all ',
      page: 1,
      pageSize: '20'
    } as any)
    await createAdminVehicleModel({
      name: ' V90 Plus ',
      brand: ' 上汽大通 ',
      model: ' V90 ',
      type: ' camper_van ',
      defaultDailyPrice: 899,
      description: '<p>支持富文本</p><p><img src="https://example.com/model-cover.png"></p>',
      features: [' 独立卫浴 ', '', '太阳能'],
      reason: ' create model '
    } as any)
    await updateAdminVehicleModel({
      modelId: ' model/1 ',
      status: ' active ',
      tags: [' 高配 '],
      reason: ' update model '
    } as any)
    await createAdminVehicle({
      modelCatalogId: ' model/1 ',
      storeId: ' store_hz_001 ',
      status: ' available ',
      licensePlate: ' 浙A-RV777 ',
      vin: ' LDDRV202605050777 ',
      sourceType: ' agency ',
      telematicsProvider: ' iot_vendor ',
      telematicsDeviceId: ' IMEI-860000000000002 ',
      telematicsBindingStatus: ' pending ',
      reason: ' create vehicle '
    } as any)
    await uploadAdminVehicleAsset(new File(['cover'], 'cover.png', { type: 'image/png' }))

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles/models?keyword=V90&page=1&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/vehicles/models')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      name: 'V90 Plus',
      brand: '上汽大通',
      model: 'V90',
      type: 'camper_van',
      defaultDailyPrice: 899,
      description: '<p>支持富文本</p><p><img src="https://example.com/model-cover.png"></p>',
      features: ['独立卫浴', '太阳能'],
      reason: 'create model'
    })
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/vehicles/models/model%2F1')
    expect(JSON.parse(fetchMock.mock.calls[2]?.[1]?.body as string)).toEqual({
      status: 'active',
      tags: ['高配'],
      reason: 'update model'
    })
    expect(fetchMock.mock.calls[3]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/vehicles')
    expect(JSON.parse(fetchMock.mock.calls[3]?.[1]?.body as string)).toEqual({
      modelCatalogId: 'model/1',
      storeId: 'store_hz_001',
      status: 'available',
      licensePlate: '浙A-RV777',
      vin: 'LDDRV202605050777',
      sourceType: 'agency',
      telematicsProvider: 'iot_vendor',
      telematicsDeviceId: 'IMEI-860000000000002',
      telematicsBindingStatus: 'pending',
      reason: 'create vehicle'
    })
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/vehicles/assets/upload')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBeInstanceOf(FormData)
    expect(new Headers(fetchMock.mock.calls[4]?.[1]?.headers).get('content-type')).toBeNull()
  })

  it('requests vehicle transfer and retire APIs', async () => {
    const { retireAdminVehicle, transferAdminVehicle } = await import('@/api/vehicles')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'transfer/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ vehicle: { id: 'vehicle/1', status: 'retired' } }))

    await transferAdminVehicle({
      vehicleId: ' vehicle/1 ',
      toStoreId: ' store_hz_002 ',
      scheduledAt: ' 2026-10-01T09:30:00.000Z ',
      statusAfterTransfer: ' maintenance ',
      reason: ' seasonal transfer '
    } as any)
    await retireAdminVehicle({
      vehicleId: ' vehicle/1 ',
      retireType: ' retired ',
      occurredAt: ' 2026-11-01T08:00:00.000Z ',
      reason: ' lifecycle complete ',
      description: ' no longer rentable ',
      attachments: [' https://example.com/retire.pdf ', '', 123]
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1/transfers'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      toStoreId: 'store_hz_002',
      scheduledAt: '2026-10-01T09:30:00.000Z',
      statusAfterTransfer: 'maintenance',
      reason: 'seasonal transfer'
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/vehicles/vehicle%2F1/retire'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      retireType: 'retired',
      occurredAt: '2026-11-01T08:00:00.000Z',
      reason: 'lifecycle complete',
      description: 'no longer rentable',
      attachments: ['https://example.com/retire.pdf']
    })
  })

  it('normalizes vehicle source types for profile and creation payloads', async () => {
    const { createAdminVehicle, updateAdminVehicleProfile } = await import('@/api/vehicles')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))

    await createAdminVehicle({
      modelCatalogId: ' model/1 ',
      storeId: ' store_hz_001 ',
      licensePlate: ' 浙A-RV888 ',
      vin: ' LDDRV202605050888 ',
      sourceType: ' hosting ',
      reason: ' create vehicle '
    } as any)
    await updateAdminVehicleProfile({
      vehicleId: ' vehicle/1 ',
      sourceType: ' agency '
    } as any)

    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      sourceType: 'hosting'
    })
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toMatchObject({
      sourceType: 'agency'
    })
  })
})
