import { beforeEach, describe, expect, it, vi } from 'vitest'

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:39217/api').replace(/\/+$/, '')
const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ code: 0, message: 'success', data })
  } as Response
}

const richContentFixture = {
  schema: 'daodaorv.rich-content' as const,
  version: 1 as const,
  nodes: [
    { type: 'heading' as const, html: '<h2>车辆详情</h2>' },
    { type: 'list' as const, html: '<ul><li>可预约</li></ul>' },
    { type: 'image' as const, assetId: 'asset-detail-image', alt: '车辆内饰' },
    { type: 'video' as const, assetId: 'asset-detail-video' }
  ],
  assets: [
    { assetId: 'asset-detail-image', url: 'https://media.example.com/detail.png', version: '', hash: '' },
    { assetId: 'asset-detail-video', url: 'https://media.example.com/detail.mp4', version: '', hash: '' }
  ]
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
      `${apiBaseUrl}/admin/v1/vehicles?keyword=rv&cityId=330100&storeId=store_hz_001&page=1&pageSize=20`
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

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1`)
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      `${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/status`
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
      `${apiBaseUrl}/admin/v1/vehicles/inventory-calendar?startDate=2026-09-10&endDate=2026-09-12&storeId=store_hz_001`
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
      brand: '错误品牌', model: '错误型号', vehicleType: 'motorhome_a',
      sourceType: ' partner ',
      licensePlate: ' 浙A-RV901 ',
      vin: ' LDDRV202605050001 ',
      rentalBasePriceCents: 68000,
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
      assetIds: [' asset-vehicle-1 ', '', 'asset-vehicle-1']
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/profile`)
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('PATCH')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      storeId: 'store_hz_002',
      sourceType: 'partner',
      licensePlate: '浙A-RV901',
      insuranceExpireAt: '2026-12-31T00:00:00.000Z',
      telematicsProvider: 'iot_vendor',
      telematicsDeviceId: 'IMEI-860000000000001',
      telematicsBindingStatus: 'bound',
      telematicsActivatedAt: '2026-05-30T09:00:00.000Z',
      reason: 'profile update'
    })
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty('rentalBasePriceCents')
    for (const field of ['brand', 'model', 'vehicleType']) {
      expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty(field)
    }
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/locks`)
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      lockType: 'manual_unavailable',
      startDate: '2026-08-10T00:00:00.000Z',
      endDate: '2026-08-12T23:59:59.000Z',
      reason: 'inspection'
    })
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      `${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/locks/lock%2F1/release`
    )
    expect(JSON.parse(fetchMock.mock.calls[2]?.[1]?.body as string)).toEqual({ reason: 'done' })
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      `${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/operation-records`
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
      assetIds: ['asset-vehicle-1']
    })
  })

  it('requests independent vehicle creation and media upload', async () => {
    const { createAdminVehicle, uploadAdminVehicleAsset } = await import('@/api/vehicles')
    fetchMock.mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ url: 'https://example.com/uploads/vehicle.png' }))
    await createAdminVehicle({
      brandModelProfileId: ' profile/1 ',
      vehicleType: 'motorhome_c', rentalBasePriceCents: 68025, businessForms: ['rental', 'hosting'],
      storeId: ' store_hz_001 ',
      status: ' available ',
      licensePlate: ' 浙A-RV777 ',
      vin: ' LDDRV202605050777 ',
      sourceType: ' agency ',
      sourceOwnerId: ' agency-owner-1 ',
      telematicsProvider: ' iot_vendor ',
      telematicsDeviceId: ' IMEI-860000000000002 ',
      telematicsBindingStatus: ' pending ',
      reason: ' create vehicle '
    } as any)
    await uploadAdminVehicleAsset(new File(['cover'], 'cover.png', { type: 'image/png' }))

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${apiBaseUrl}/admin/v1/vehicles`)
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      brandModelProfileId: 'profile/1',
      vehicleType: 'motorhome_c', businessForms: ['rental', 'hosting'],
      storeId: 'store_hz_001',
      status: 'available',
      licensePlate: '浙A-RV777',
      sourceType: 'agency',
      sourceOwnerId: 'agency-owner-1',
      telematicsProvider: 'iot_vendor',
      telematicsDeviceId: 'IMEI-860000000000002',
      telematicsBindingStatus: 'pending',
      reason: 'create vehicle'
    })
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).not.toHaveProperty('rentalBasePriceCents')
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${apiBaseUrl}/admin/v1/vehicles/assets/upload`)
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBeInstanceOf(FormData)
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('content-type')).toBeNull()
  })

  it('sends structured vehicle detail content and draft media sessions without the legacy description field', async () => {
    const { createAdminVehicle, updateAdminVehicleProfile } = await import('@/api/vehicles')
    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))

    await createAdminVehicle({
      name: '详情测试车', brand: '道道', model: 'C 型', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
      businessForms: ['rental'], storeId: 'store/1', licensePlate: '浙A-RV001', vin: 'VIN-001', reason: 'create detail',
      richContent: richContentFixture,
      description: '旧 description 不应进入请求体',
      images: ['https://media.example.com/cover.jpg'],
      mediaUploadSessionIds: ['session-image', 'session-video']
    } as any)
    await updateAdminVehicleProfile({
      vehicleId: ' vehicle/1 ',
      richContent: richContentFixture,
      description: '旧 description 不应进入请求体',
      mediaUploadSessionIds: ['session-image', 'session-video']
    } as any)

    const createBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)
    expect(createBody.richContent).toEqual(richContentFixture)
    expect(createBody.mediaUploadSessionIds).toEqual(['session-image', 'session-video'])
    expect(createBody.images).toEqual(['https://media.example.com/cover.jpg'])
    expect(createBody).not.toHaveProperty('description')

    const updateBody = JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)
    expect(updateBody.richContent).toEqual(richContentFixture)
    expect(updateBody.mediaUploadSessionIds).toEqual(['session-image', 'session-video'])
    expect(updateBody).not.toHaveProperty('description')
  })

  it('creates draft media sessions with detail/video purposes and uploads files through the session', async () => {
    const { createVehicleMediaUploadSession, uploadVehicleDraftMedia } = await import('@/api/vehicles')
    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ sessionId: 'session-detail', expiresAt: '2026-10-11T00:00:00.000Z', status: 'draft' }))
      .mockResolvedValueOnce(createSuccessPayload({ sessionId: 'session-video', expiresAt: '2026-10-11T00:00:00.000Z', status: 'draft' }))
      .mockResolvedValueOnce(createSuccessPayload({ assetId: 'asset-detail-image', url: 'https://media.example.com/detail.png', sessionId: 'session-detail' }))

    const imageSession = await createVehicleMediaUploadSession('vehicle-models', 'image')
    const videoSession = await createVehicleMediaUploadSession('vehicles', 'video')
    const uploaded = await uploadVehicleDraftMedia(imageSession.sessionId, new File(['image'], 'detail.png', { type: 'image/png' }))

    expect(fetchMock.mock.calls[0]?.[0]).toBe(`${apiBaseUrl}/v1/media-upload-sessions`)
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      domain: 'vehicle-models', purpose: 'detail', visibility: 'public', ttlMinutes: 1440
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`${apiBaseUrl}/v1/media-upload-sessions`)
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      domain: 'vehicles', purpose: 'video', visibility: 'public', ttlMinutes: 1440
    })
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`${apiBaseUrl}/v1/media-upload-sessions/session-detail/assets`)
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBeInstanceOf(FormData)
    expect(uploaded).toEqual({ assetId: 'asset-detail-image', url: 'https://media.example.com/detail.png', sessionId: 'session-detail' })
    expect(videoSession).toMatchObject({ sessionId: 'session-video', status: 'draft' })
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
      assetIds: [' asset-retire-1 ', '', 'asset-retire-1']
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/transfers`
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toEqual({
      toStoreId: 'store_hz_002',
      scheduledAt: '2026-10-01T09:30:00.000Z',
      statusAfterTransfer: 'maintenance',
      reason: 'seasonal transfer'
    })
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      `${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/retire`
    )
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(JSON.parse(fetchMock.mock.calls[1]?.[1]?.body as string)).toEqual({
      retireType: 'retired',
      occurredAt: '2026-11-01T08:00:00.000Z',
      reason: 'lifecycle complete',
      description: 'no longer rentable',
      assetIds: ['asset-retire-1']
    })
  })

  it('uploads a vehicle operation attachment and returns an asset id', async () => {
    const { uploadAdminVehicleOperationAsset } = await import('@/api/vehicles')
    fetchMock.mockResolvedValueOnce(createSuccessPayload({ assetId: 'asset-operation-1', mimeType: 'image/jpeg' }))

    const result = await uploadAdminVehicleOperationAsset(' vehicle/1 ', new File(['photo'], 'photo.jpg', { type: 'image/jpeg' }))

    expect(result).toEqual({ assetId: 'asset-operation-1', mimeType: 'image/jpeg' })
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      `${apiBaseUrl}/admin/v1/vehicles/vehicle%2F1/operation-assets/upload`
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBeInstanceOf(FormData)
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('content-type')).toBeNull()
  })

  it('normalizes vehicle source types for profile and creation payloads', async () => {
    const { createAdminVehicle, updateAdminVehicleProfile } = await import('@/api/vehicles')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'vehicle/1' }))

    await createAdminVehicle({
      name: '测试车辆', brand: '品牌', model: '型号', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1', businessForms: ['rental'],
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
