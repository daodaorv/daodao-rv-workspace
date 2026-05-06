import { describe, expect, it } from 'vitest'
import {
  buildVehicleCreatePlan,
  buildVehicleManualLockPlan,
  buildVehicleModelForm,
  buildVehicleModelPlan,
  buildVehicleOperationRecordPlan,
  buildVehicleProfileForm,
  buildVehicleProfileUpdatePlan,
  buildVehicleRetirePlan,
  buildVehicleStatusPlan,
  buildVehicleTransferPlan,
  evaluateAdminVehicleLoad,
  normalizeAdminVehicleListPayload,
  normalizeAdminVehicleModelListPayload,
  normalizeAdminVehicleStatusFilter
} from '@/modules/vehicles/admin-vehicles-page-logic'

describe('admin vehicles page flow', () => {
  it('guards duplicate loads and normalizes status filters', () => {
    expect(evaluateAdminVehicleLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAdminVehicleLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeAdminVehicleStatusFilter(' all ')).toBeUndefined()
    expect(normalizeAdminVehicleStatusFilter(' maintenance ')).toBe('maintenance')
  })

  it('normalizes vehicle list payloads and status actions', () => {
    const payload = normalizeAdminVehicleListPayload(
      {
        vehicles: [
          {
            id: ' vehicle-1 ',
            storeId: ' store-1 ',
            name: ' RV ',
            brand: ' Brand ',
            model: ' Model ',
            type: ' motorhome ',
            status: ' available ',
            dailyPrice: 1200,
            seats: 4,
            beds: 2,
            transmission: ' automatic ',
            fuelType: ' diesel ',
            store: {
              id: 'store-1',
              cityId: '330100',
              name: 'West Lake'
            },
            summary: {
              activeLockCount: 1,
              orderCount: 2,
              hostingBindingCount: 3
            },
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(payload.vehicles[0]).toMatchObject({
      id: 'vehicle-1',
      status: 'available',
      store: {
        id: 'store-1'
      }
    })
    expect(buildVehicleStatusPlan({ activeVehicleId: '', vehicle: payload.vehicles[0], status: 'maintenance' })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      nextStatus: 'maintenance'
    })
  })

  it('builds vehicle profile, manual lock and operation record plans', () => {
    const vehicle = normalizeAdminVehicleListPayload(
      {
        vehicles: [
          {
            id: ' vehicle-1 ',
            storeId: ' store-1 ',
            name: ' RV ',
            brand: ' Brand ',
            model: ' Model ',
            type: ' motorhome ',
            status: ' available ',
            dailyPrice: 680,
            seats: 6,
            beds: 4,
            transmission: ' automatic ',
            fuelType: ' diesel ',
            licensePlate: ' 浙A-RV001 ',
            vin: ' LDDRV001 ',
            sourceType: ' self_operated ',
            operationCertificateNo: ' 运证001 ',
            insuranceStatus: ' valid ',
            insuranceExpireAt: ' 2026-12-31T00:00:00.000Z ',
            inspectionExpireAt: ' 2027-05-31T00:00:00.000Z ',
            nextMaintenanceAt: ' 2026-09-01T00:00:00.000Z ',
            assetOwner: ' 道道房车 ',
            adminNotes: ' 内部备注 ',
            store: {
              id: 'store-1',
              cityId: '330100',
              name: 'West Lake'
            },
            summary: {
              activeLockCount: 1,
              orderCount: 2,
              hostingBindingCount: 3
            },
            lockCalendar: [
              {
                id: ' lock-1 ',
                lockType: ' manual_unavailable ',
                reason: ' inspection '
              }
            ],
            operationRecords: [
              {
                id: ' record-1 ',
                recordType: ' maintenance ',
                title: ' check '
              }
            ],
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).vehicles[0]

    expect(vehicle).toMatchObject({
      licensePlate: '浙A-RV001',
      vin: 'LDDRV001',
      sourceType: 'self_operated',
      lockCalendar: [
        expect.objectContaining({
          id: 'lock-1',
          lockType: 'manual_unavailable'
        })
      ],
      operationRecords: [
        expect.objectContaining({
          id: 'record-1',
          recordType: 'maintenance'
        })
      ]
    })

    const form = buildVehicleProfileForm(vehicle)
    expect(buildVehicleProfileUpdatePlan({
      activeVehicleId: '',
      vehicleId: vehicle.id,
      form: {
        ...form,
        licensePlate: ' 浙A-RV901 ',
        reason: ' 资料校准 '
      }
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      payload: expect.objectContaining({
        licensePlate: '浙A-RV901',
        reason: '资料校准'
      })
    })

    expect(buildVehicleManualLockPlan({
      activeVehicleId: '',
      vehicleId: ' vehicle-1 ',
      form: {
        lockType: ' manual_unavailable ',
        startDate: '2026-08-10T00:00:00.000Z',
        endDate: '2026-08-12T23:59:59.000Z',
        reason: ' 检修预留 '
      }
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      payload: {
        lockType: 'manual_unavailable',
        startDate: '2026-08-10T00:00:00.000Z',
        endDate: '2026-08-12T23:59:59.000Z',
        reason: '检修预留'
      }
    })

    expect(buildVehicleManualLockPlan({
      activeVehicleId: '',
      vehicleId: 'vehicle-1',
      form: {
        lockType: 'manual_unavailable',
        startDate: '2026-08-12T00:00:00.000Z',
        endDate: '2026-08-10T00:00:00.000Z',
        reason: 'bad'
      }
    })).toMatchObject({ status: 'invalid' })

    expect(buildVehicleOperationRecordPlan({
      activeVehicleId: '',
      vehicleId: ' vehicle-1 ',
      form: {
        recordType: ' maintenance ',
        title: ' 五一后基础保养 ',
        status: ' completed ',
        occurredAt: '2026-05-20T09:00:00.000Z',
        cost: 680.5,
        mileage: 12880,
        handlerName: ' 杭州门店整备组 ',
        description: ' 更换机油 ',
        attachmentsText: ' https://example.com/a.jpg \n\n '
      }
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      payload: {
        recordType: 'maintenance',
        title: '五一后基础保养',
        status: 'completed',
        occurredAt: '2026-05-20T09:00:00.000Z',
        cost: 680.5,
        mileage: 12880,
        handlerName: '杭州门店整备组',
        description: '更换机油',
        attachments: ['https://example.com/a.jpg']
      }
    })

    expect(buildVehicleOperationRecordPlan({
      activeVehicleId: '',
      vehicleId: 'vehicle-1',
      form: {
        recordType: 'maintenance',
        title: '保养',
        cost: -1
      }
    })).toMatchObject({ status: 'invalid' })
  })

  it('normalizes model catalogs and builds model and vehicle create plans', () => {
    const models = normalizeAdminVehicleModelListPayload(
      {
        models: [
          {
            id: ' model-1 ',
            code: ' model-v90 ',
            name: ' V90 Plus ',
            brand: ' 上汽大通 ',
            model: ' V90 ',
            defaultDailyPrice: 899,
            seats: 6,
            beds: 4,
            status: ' active ',
            features: [' 独立卫浴 ', ''],
            tags: [' 高配 '],
            createdAt: '2026-05-05T00:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(models.models[0]).toMatchObject({
      id: 'model-1',
      code: 'model-v90',
      name: 'V90 Plus',
      features: ['独立卫浴'],
      tags: ['高配']
    })

    const modelForm = buildVehicleModelForm(models.models[0])
    expect(buildVehicleModelPlan({
      activeVehicleId: '',
      modelId: '',
      form: {
        ...modelForm,
        code: ' model-v90-plus ',
        name: ' V90 Plus ',
        brand: ' 上汽大通 ',
        defaultDailyPrice: 899,
        featuresText: ' 独立卫浴 \n 太阳能 ',
        reason: ' 新增车型 '
      }
    })).toEqual({
      status: 'ready',
      modelId: '',
      payload: expect.objectContaining({
        code: 'model-v90-plus',
        name: 'V90 Plus',
        brand: '上汽大通',
        defaultDailyPrice: 899,
        features: ['独立卫浴', '太阳能'],
        reason: '新增车型'
      })
    })

    expect(buildVehicleModelPlan({
      activeVehicleId: '',
      modelId: '',
      form: {
        ...modelForm,
        name: '',
        defaultDailyPrice: -1
      }
    })).toMatchObject({ status: 'invalid' })

    expect(buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        id: ' vehicle-1 ',
        modelCatalogId: ' model-1 ',
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        vin: ' LDDRV202605050777 ',
        reason: ' 新增车辆 '
      }
    })).toEqual({
      status: 'ready',
      payload: {
        id: 'vehicle-1',
        modelCatalogId: 'model-1',
        storeId: 'store_hz_001',
        status: 'available',
        licensePlate: '浙A-RV777',
        vin: 'LDDRV202605050777',
        reason: '新增车辆'
      }
    })

    expect(buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        modelCatalogId: '',
        storeId: '',
        licensePlate: '',
        vin: '',
        reason: ''
      }
    })).toMatchObject({ status: 'invalid' })
  })

  it('normalizes transfer records and builds transfer and retire plans', () => {
    const vehicle = normalizeAdminVehicleListPayload(
      {
        vehicles: [
          {
            id: ' vehicle-1 ',
            storeId: ' store_hz_001 ',
            name: ' RV ',
            brand: ' Brand ',
            model: ' Model ',
            type: ' motorhome ',
            status: ' available ',
            dailyPrice: 680,
            seats: 6,
            beds: 4,
            transmission: ' automatic ',
            fuelType: ' diesel ',
            store: {
              id: 'store_hz_001',
              cityId: '330100',
              name: 'West Lake'
            },
            summary: {
              activeLockCount: 0,
              orderCount: 0,
              hostingBindingCount: 0
            },
            transferRecords: [
              {
                id: ' transfer-1 ',
                vehicleId: ' vehicle-1 ',
                fromStoreId: ' store_hz_001 ',
                toStoreId: ' store_hz_002 ',
                fromStoreName: ' West Lake ',
                toStoreName: ' East Station ',
                statusAfterTransfer: ' maintenance ',
                reason: ' seasonal transfer '
              }
            ],
            operationRecords: [
              {
                id: ' record-1 ',
                recordType: ' retire ',
                title: ' lifecycle complete ',
                status: ' completed '
              }
            ],
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 1,
          pages: 1
        }
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).vehicles[0]

    expect(vehicle.transferRecords).toEqual([
      expect.objectContaining({
        id: 'transfer-1',
        fromStoreId: 'store_hz_001',
        toStoreId: 'store_hz_002',
        reason: 'seasonal transfer'
      })
    ])
    expect(vehicle.operationRecords).toEqual([
      expect.objectContaining({
        recordType: 'retire',
        title: 'lifecycle complete'
      })
    ])

    expect(buildVehicleTransferPlan({
      activeVehicleId: '',
      vehicle,
      form: {
        toStoreId: ' store_hz_002 ',
        scheduledAt: '2026-10-01T09:30:00.000Z',
        statusAfterTransfer: ' maintenance ',
        reason: ' seasonal transfer '
      }
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      payload: {
        toStoreId: 'store_hz_002',
        scheduledAt: '2026-10-01T09:30:00.000Z',
        statusAfterTransfer: 'maintenance',
        reason: 'seasonal transfer'
      }
    })

    expect(buildVehicleTransferPlan({
      activeVehicleId: '',
      vehicle,
      form: {
        toStoreId: 'store_hz_001',
        reason: 'same store'
      }
    })).toMatchObject({ status: 'invalid' })

    expect(buildVehicleRetirePlan({
      activeVehicleId: '',
      vehicleId: ' vehicle-1 ',
      form: {
        retireType: ' retired ',
        occurredAt: '2026-11-01T08:00:00.000Z',
        reason: ' lifecycle complete ',
        description: ' no longer rentable ',
        attachmentsText: ' https://example.com/retire.pdf \n\n '
      }
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      payload: {
        retireType: 'retired',
        occurredAt: '2026-11-01T08:00:00.000Z',
        reason: 'lifecycle complete',
        description: 'no longer rentable',
        attachments: ['https://example.com/retire.pdf']
      }
    })

    expect(buildVehicleRetirePlan({
      activeVehicleId: '',
      vehicleId: 'vehicle-1',
      form: {
        retireType: 'retired',
        reason: ''
      }
    })).toMatchObject({ status: 'invalid' })
  })
})
