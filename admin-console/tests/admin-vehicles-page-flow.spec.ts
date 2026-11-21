import { describe, expect, it } from 'vitest'
import {
  buildVehicleCreatePlan,
  buildAdminVehicleInventoryCalendarQuery,
  buildVehicleLockBatchesFromDates,
  buildVehicleManualLockPlan,
  buildVehicleOperationRecordPlan,
  buildVehicleProfileForm,
  buildVehicleProfileUpdatePlan,
  buildVehicleRetirePlan,
  buildVehicleStatusPlan,
  buildVehicleTransferPlan,
  evaluateAdminVehicleLoad,
  getVehicleSourceTypeLabel,
  getVehicleTypeLabel,
  normalizeAdminVehicleListPayload,
  normalizeAdminVehiclePayload,
  normalizeAdminVehicleInventoryCalendarPayload,
  normalizeRichTextHtml,
  normalizeVehicleSourceType,
  normalizeVehicleType,
  normalizeAdminVehicleStatusFilter
} from '@/modules/vehicles/admin-vehicles-page-logic'

describe('admin vehicles page flow', () => {
  it('preserves vehicle detail fields when opening the edit form', () => {
    const vehicle = normalizeAdminVehiclePayload({
      id: 'vehicle-1', storeId: 'store-1', name: '房车', brand: '品牌', model: '型号',
      vehicleType: 'motorhome_c', status: 'available', rentalBasePriceCents: 68000,
      parameters: { code: '001', enabled: true },
      dimensions: { lengthMm: 5990, widthMm: 2100, heightMm: 2800 },
      store: {}, summary: {}
    })
    const form = buildVehicleProfileForm(vehicle)
    expect(form.parametersText).toContain('001')
    expect(form.dimensions).toEqual({ lengthMm: 5.99, widthMm: 2.1, heightMm: 2.8 })
  })

  it('preserves and submits the vehicle intake time', () => {
    const vehicle = normalizeAdminVehiclePayload({
      id: 'vehicle-intake-time', storeId: 'store-1', name: '房车', brand: '品牌', model: '型号',
      vehicleType: 'motorhome_c', status: 'available', rentalBasePriceCents: 68000,
      intakeAt: '2026-10-14T08:30:00.000Z', store: {}, summary: {}
    })
    const form = buildVehicleProfileForm(vehicle)
    expect(form.intakeAt).toBe('2026-10-14T08:30:00.000Z')
    expect(buildVehicleProfileUpdatePlan({ activeVehicleId: '', vehicleId: vehicle.id, form: { ...form, reason: '补录资料' } })).toMatchObject({
      status: 'ready',
      payload: { intakeAt: '2026-10-14T08:30:00.000Z' }
    })
  })

  it('preserves the selected source owner for partner vehicles', () => {
    const vehicle = normalizeAdminVehiclePayload({
      id: 'vehicle-source-owner', storeId: 'store-1', name: '合作房车', brand: '品牌', model: '型号',
      vehicleType: 'motorhome_c', status: 'available', rentalBasePriceCents: 68000,
      sourceType: 'partner', sourceOwnerId: 'partner-1', store: {}, summary: {}
    })
    const form = buildVehicleProfileForm(vehicle)
    expect(form.sourceOwnerId).toBe('partner-1')
    expect(buildVehicleProfileUpdatePlan({ activeVehicleId: '', vehicleId: vehicle.id, form: { ...form, reason: '补录合作方' } })).toMatchObject({
      status: 'ready', payload: { sourceType: 'partner', sourceOwnerId: 'partner-1' }
    })
  })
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
            rentalBasePriceCents: 120000,
            seats: 4,
            beds: 2,
            transmission: ' automatic ',
            fuelType: ' diesel ',
            sourceType: ' partner ',
            store: {
              id: 'store-1',
              cityId: '330100',
              name: 'West Lake'
            },
            summary: {
              activeLockCount: 1,
              orderCount: 2,
              hostingBindingCount: 3,
              riskAlerts: []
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
      sourceType: 'partner',
      summary: expect.objectContaining({
        latestMileage: null,
        latestMileageAt: null,
        latestOperationAt: null,
        riskAlerts: []
      }),
      store: {
        id: 'store-1'
      }
    })
    expect(buildVehicleStatusPlan({
      activeVehicleId: '',
      vehicle: payload.vehicles[0],
      status: 'maintenance',
      reason: ' 转入维保 '
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      nextStatus: 'maintenance',
      reason: '转入维保'
    })
    expect(buildVehicleStatusPlan({ activeVehicleId: '', vehicle: payload.vehicles[0], status: 'maintenance', reason: ' ' }))
      .toMatchObject({ status: 'invalid' })
  })

  it('normalizes vehicle inventory calendar payloads and builds calendar query params', () => {
    expect(buildAdminVehicleInventoryCalendarQuery({
      startDate: ' 2026-09-10 ',
      endDate: ' 2026-09-12 ',
      cityId: ' all ',
      storeId: ' store_hz_001 '
    })).toEqual({
      status: 'ready',
      query: {
        startDate: '2026-09-10',
        endDate: '2026-09-12',
        storeId: 'store_hz_001'
      }
    })

    expect(buildAdminVehicleInventoryCalendarQuery({
      startDate: '2026-09-12',
      endDate: '2026-09-10'
    })).toMatchObject({ status: 'invalid' })

    const calendar = normalizeAdminVehicleInventoryCalendarPayload({
      startDate: ' 2026-09-10 ',
      endDate: ' 2026-09-12 ',
      summary: {
        vehicleCount: 2,
        dayCount: 3,
        totalVehicleDays: 6,
        availableDays: 2,
        occupiedDays: 2,
        inTransitDays: 1,
        maintenanceDays: 1,
        lockedDays: 1,
        offlineDays: 0,
        latestMileage: 12880,
        latestMileageAt: '2026-05-20T09:00:00.000Z',
        latestOperationAt: '2026-05-21T09:00:00.000Z',
        utilizationRate: 33.33,
        utilizationBreakdown: [
          { status: ' occupied ', label: ' 订单占用 ', days: 2, percentage: 33.33 },
          { status: ' in_transit ', label: ' 调拨在途 ', days: 1, percentage: 16.67 },
          { status: ' ', label: ' 空项 ', days: 99, percentage: 99 }
        ],
        transferFlowSummary: {
          transferCount: 1,
          vehicleCount: 1,
          routeCount: 1,
          inTransitVehicleDays: 1,
          plannedTransferCount: 1,
          missingScheduleCount: 0,
          sameDayCompletedCount: 1,
          earlyCompletedCount: 0,
          extendedTransferCount: 0,
          statusBreakdown: [
            { status: ' same_day_completed ', label: ' 当日完成调拨 ', count: 1, percentage: 100 },
            { status: ' ', label: ' 空项 ', count: 99, percentage: 99 }
          ],
          routeRecords: [
            {
              routeKey: ' store_hz_001->store_hz_002 ',
              fromStoreId: ' store_hz_001 ',
              fromStoreName: ' 杭州西湖门店 ',
              toStoreId: ' store_hz_002 ',
              toStoreName: ' 杭州东站门店 ',
              routeLabel: ' 杭州西湖门店 -> 杭州东站门店 ',
              transferCount: 1,
              vehicleCount: 1,
              inTransitVehicleDays: 1,
              plannedTransferCount: 1,
              missingScheduleCount: 0,
              sameDayCompletedCount: 1,
              earlyCompletedCount: 0,
              extendedTransferCount: 0,
              latestScheduledAt: ' 2026-09-11T00:00:00.000Z ',
              latestTransferredAt: ' 2026-09-11T23:59:59.000Z ',
              statusAfterTransferCounts: {
                available: 1
              },
              reasons: [' scheduled cross-store transfer ', ''],
              statusBreakdown: [
                { status: ' same_day_completed ', label: ' 当日完成调拨 ', count: 1, percentage: 100 }
              ]
            },
            {
              routeKey: ' ',
              routeLabel: ' 空路线 ',
              transferCount: 9
            }
          ]
        },
        storeBreakdown: [
          {
            storeId: ' store_hz_001 ',
            storeName: ' 杭州西湖门店 ',
            cityId: ' 330100 ',
            cityName: ' 杭州 ',
            vehicleCount: 2,
            dayCount: 3,
            totalVehicleDays: 6,
            availableDays: 1,
            occupiedDays: 2,
            inTransitDays: 1,
            maintenanceDays: 1,
            lockedDays: 1,
            offlineDays: 0,
            inUseDays: 0,
            utilizationRate: 33.33,
            utilizationBreakdown: [
              { status: ' occupied ', label: ' 订单占用 ', days: 2, percentage: 33.33 }
            ]
          },
          {
            storeId: ' ',
            storeName: ' 空门店 ',
            utilizationRate: 99
          }
        ],
        storeRiskAlerts: [
          {
            storeId: ' store_hz_001 ',
            storeName: ' 杭州西湖门店 ',
            level: ' warning ',
            code: ' low_available_days ',
            message: ' 可租车日不足 ',
            metric: ' availableRate ',
            value: 16.67,
            threshold: 20
          },
          {
            storeId: ' ',
            code: ' empty ',
            message: ' 应过滤 '
          }
        ],
        vehicleUtilization: [
          {
            vehicleId: ' vehicle-1 ',
            vehicleName: ' RV A ',
            licensePlate: ' INV-A ',
            storeId: ' store_hz_001 ',
            storeName: ' 杭州西湖门店 ',
            cityId: ' 330100 ',
            cityName: ' 杭州 ',
            sourceType: ' self_operated ',
            totalVehicleDays: 3,
            availableDays: 0,
            occupiedDays: 2,
            inTransitDays: 0,
            maintenanceDays: 0,
            lockedDays: 1,
            offlineDays: 0,
            inUseDays: 0,
            nonOrderBlockedDays: 1,
            utilizationRate: 66.67,
            availableRate: 0,
            nonOrderBlockedRate: 33.33
          },
          {
            vehicleId: ' ',
            vehicleName: ' 空车辆 ',
            nonOrderBlockedRate: 100
          }
        ]
      },
      days: [
        {
          date: ' 2026-09-10 ',
          total: 2,
          available: 1,
          occupied: 1,
          inTransit: 1
        }
      ],
      vehicles: [
        {
          id: ' vehicle-1 ',
          name: ' RV A ',
          licensePlate: ' INV-A ',
          storeId: ' store_hz_001 ',
          storeName: ' Hangzhou ',
          days: [
            {
              date: ' 2026-09-10 ',
              status: ' occupied ',
              source: ' order ',
              orderNos: [' ADMIN_INV_CAL_ORDER ', ''],
              lockTypes: []
            },
            {
              date: ' 2026-09-11 ',
              status: ' in_transit ',
              source: ' transfer ',
              transferIds: [' transfer-1 ', ''],
              transferRouteLabels: [' Hangzhou -> Shanghai ', ''],
              reasons: [' scheduled cross-store transfer ']
            }
          ]
        }
      ]
    })

    expect(calendar).toMatchObject({
      startDate: '2026-09-10',
      endDate: '2026-09-12',
      summary: {
        vehicleCount: 2,
        inTransitDays: 1,
        utilizationRate: 33.33,
        utilizationBreakdown: [
          { status: 'occupied', label: '订单占用', days: 2, percentage: 33.33 },
          { status: 'in_transit', label: '调拨在途', days: 1, percentage: 16.67 }
        ],
        transferFlowSummary: expect.objectContaining({
          transferCount: 1,
          vehicleCount: 1,
          routeCount: 1,
          inTransitVehicleDays: 1,
          sameDayCompletedCount: 1,
          statusBreakdown: [
            { status: 'same_day_completed', label: '当日完成调拨', count: 1, percentage: 100 }
          ],
          routeRecords: [
            expect.objectContaining({
              routeKey: 'store_hz_001->store_hz_002',
              routeLabel: '杭州西湖门店 -> 杭州东站门店',
              transferCount: 1,
              vehicleCount: 1,
              inTransitVehicleDays: 1,
              latestScheduledAt: '2026-09-11T00:00:00.000Z',
              latestTransferredAt: '2026-09-11T23:59:59.000Z',
              statusAfterTransferCounts: {
                available: 1
              },
              reasons: ['scheduled cross-store transfer'],
              statusBreakdown: [
                { status: 'same_day_completed', label: '当日完成调拨', count: 1, percentage: 100 }
              ]
            })
          ]
        }),
        storeBreakdown: [
          expect.objectContaining({
            storeId: 'store_hz_001',
            storeName: '杭州西湖门店',
            cityId: '330100',
            cityName: '杭州',
            vehicleCount: 2,
            totalVehicleDays: 6,
            occupiedDays: 2,
            inTransitDays: 1,
            utilizationRate: 33.33,
            utilizationBreakdown: [
              { status: 'occupied', label: '订单占用', days: 2, percentage: 33.33 }
            ]
          })
        ],
        storeRiskAlerts: [
          {
            storeId: 'store_hz_001',
            storeName: '杭州西湖门店',
            level: 'warning',
            code: 'low_available_days',
            message: '可租车日不足',
            metric: 'availableRate',
            value: 16.67,
            threshold: 20
          }
        ],
        vehicleUtilization: [
          expect.objectContaining({
            vehicleId: 'vehicle-1',
            vehicleName: 'RV A',
            licensePlate: 'INV-A',
            storeId: 'store_hz_001',
            storeName: '杭州西湖门店',
            cityId: '330100',
            cityName: '杭州',
            sourceType: 'self_operated',
            totalVehicleDays: 3,
            occupiedDays: 2,
            lockedDays: 1,
            nonOrderBlockedDays: 1,
            utilizationRate: 66.67,
            availableRate: 0,
            nonOrderBlockedRate: 33.33
          })
        ]
      },
      days: [
        expect.objectContaining({
          date: '2026-09-10',
          occupied: 1,
          inTransit: 1
        })
      ],
      vehicles: [
        expect.objectContaining({
          id: 'vehicle-1',
          licensePlate: 'INV-A',
          days: [
            expect.objectContaining({
              status: 'occupied',
              source: 'order',
              orderNos: ['ADMIN_INV_CAL_ORDER']
            }),
            expect.objectContaining({
              status: 'in_transit',
              source: 'transfer',
              transferIds: ['transfer-1'],
              transferRouteLabels: ['Hangzhou -> Shanghai'],
              reasons: ['scheduled cross-store transfer']
            })
          ]
        })
      ]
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
            rentalBasePriceCents: 68000,
            seats: 6,
            beds: 4,
            transmission: ' automatic ',
            fuelType: ' diesel ',
            licensePlate: ' 浙A-RV001 ',
            sourceType: ' self_operated ',
            operationCertificateNo: ' 运证001 ',
            insuranceStatus: ' valid ',
            insuranceExpireAt: ' 2026-12-31T00:00:00.000Z ',
            inspectionExpireAt: ' 2027-05-31T00:00:00.000Z ',
            nextMaintenanceAt: ' 2026-09-01T00:00:00.000Z ',
            assetOwner: ' 道道房车 ',
            adminNotes: ' 内部备注 ',
            telematicsProvider: ' iot_vendor ',
            telematicsDeviceId: ' IMEI-860000000000001 ',
            telematicsBindingStatus: ' bound ',
            telematicsActivatedAt: ' 2026-05-30T09:00:00.000Z ',
            telematicsLastEventAt: ' 2026-05-30T10:00:00.000Z ',
            store: {
              id: 'store-1',
              cityId: '330100',
              name: 'West Lake'
            },
            summary: {
              activeLockCount: 1,
              orderCount: 2,
              hostingBindingCount: 3,
              latestMileage: 12880,
              latestMileageAt: '2026-05-20T09:00:00.000Z',
              latestOperationAt: '2026-05-21T09:00:00.000Z',
              riskAlerts: [
                {
                  level: 'warning',
                  code: 'operation_certificate_missing',
                  message: '未录入运营证号',
                  metric: 'operationCertificateNo',
                  value: null,
                  threshold: null
                }
              ],
              telematicsReadiness: {
                provider: ' iot_vendor ',
                deviceId: ' IMEI-860000000000001 ',
                bindingStatus: ' bound ',
                ready: true,
                missing: []
              }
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
      sourceType: 'self_operated',
      summary: expect.objectContaining({
        latestMileage: 12880,
        latestMileageAt: '2026-05-20T09:00:00.000Z',
        latestOperationAt: '2026-05-21T09:00:00.000Z',
        riskAlerts: expect.arrayContaining([
          expect.objectContaining({
            code: 'operation_certificate_missing'
          })
        ]),
        telematicsReadiness: expect.objectContaining({
          ready: true,
          deviceId: 'IMEI-860000000000001'
        })
      }),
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
    expect(form.featuresText).toBe('')
    expect(form.tagsText).toBe('')
    expect(form.telematicsDeviceId).toBe('IMEI-860000000000001')
    expect(buildVehicleProfileUpdatePlan({
      activeVehicleId: '',
      vehicleId: vehicle.id,
      form: {
        ...form,
        sourceType: ' agency ',
        licensePlate: ' 浙A-RV901 ',
        telematicsBindingStatus: ' bound ',
        reason: ' 资料校准 '
      }
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      payload: expect.objectContaining({
        sourceType: 'agency',
        licensePlate: '浙A-RV901',
        telematicsBindingStatus: 'bound',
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

    expect(buildVehicleLockBatchesFromDates([
      '2026-08-10',
      '2026-08-12',
      '2026-08-11',
      '2026-08-15',
      '2026-08-15',
      'invalid-date'
    ])).toEqual([
      {
        startDate: '2026-08-10T00:00:00.000Z',
        endDate: '2026-08-12T23:59:59.000Z',
        dates: ['2026-08-10', '2026-08-11', '2026-08-12']
      },
      {
        startDate: '2026-08-15T00:00:00.000Z',
        endDate: '2026-08-15T23:59:59.000Z',
        dates: ['2026-08-15']
      }
    ])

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
        assetIds: [' asset-vehicle-1 ', '', 'asset-vehicle-1']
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
        assetIds: ['asset-vehicle-1']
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

  it('builds independent vehicle create plans', () => {
    expect(buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: ' 房车 ', brand: ' 品牌 ', model: ' 型号 ', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: '', images: [], features: [], parametersText: '', dimensions: {}, businessForms: ['rental', 'hosting'],
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        sourceType: ' partner ',
        telematicsProvider: ' iot_vendor ',
        telematicsDeviceId: ' IMEI-860000000000002 ',
        telematicsBindingStatus: ' pending ',
        telematicsActivatedAt: ' 2026-05-30T09:00:00.000Z ',
        reason: ' 新增车辆 '
      }
    })).toMatchObject({
      status: 'ready',
      payload: {
        name: '房车', brand: '品牌', model: '型号', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, images: [], features: [], businessForms: ['rental', 'hosting'],
        storeId: 'store_hz_001',
        status: 'available',
        licensePlate: '浙A-RV777',
        sourceType: 'partner',
        telematicsProvider: 'iot_vendor',
        telematicsDeviceId: 'IMEI-860000000000002',
        telematicsBindingStatus: 'pending',
        telematicsActivatedAt: '2026-05-30T09:00:00.000Z',
        reason: '新增车辆'
      }
    })

    expect(buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: '', brand: '', model: '', vehicleType: '', seats: 1, beds: 0, transmission: '', fuelType: '', description: '', images: [], features: [], parametersText: '', dimensions: {},
        storeId: '',
        licensePlate: '',
        reason: ''
      }
    })).toMatchObject({ status: 'invalid' })
  })

  it('requires a selected brand model for vehicle creation', () => {
    const form = {
      name: '房车', brand: '品牌', model: '型号', vehicleType: 'motorhome_c',
      seats: 4, beds: 2, transmission: '', fuelType: '', description: '',
      images: [], features: [], parametersText: '', dimensions: {}, businessForms: ['rental'],
      storeId: 'store-1', licensePlate: '粤A12345', reason: '新增车辆'
    }
    expect(buildVehicleCreatePlan({ activeVehicleId: '', form })).toMatchObject({ status: 'invalid' })
    expect(buildVehicleCreatePlan({ activeVehicleId: '', form: { ...form, brandModelProfileId: 'model-1' } })).toMatchObject({ status: 'ready' })
  })

  it('includes rich-text description in create payload when provided', () => {
    const richDescription = '<p>富文本车辆说明 <strong>加粗</strong></p>'
    const plan = buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: ' 房车 ', brand: ' 品牌 ', model: ' 型号 ', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: richDescription, images: [], features: [], parametersText: '', dimensions: {}, businessForms: ['rental'],
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        sourceType: ' self_operated ',
        reason: ' 新增车辆 '
      }
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    expect(plan.payload).toMatchObject({
      name: '房车', brand: '品牌', model: '型号', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
      seats: 6, beds: 5, richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: richDescription }], assets: [] },
      storeId: 'store_hz_001',
      status: 'available',
      licensePlate: '浙A-RV777',
      sourceType: 'self_operated',
      reason: '新增车辆'
    })
  })

  it('normalizes rich text html through normalizeRichTextHtml', () => {
    expect(normalizeRichTextHtml('  <p>hello</p>  ')).toBe('<p>hello</p>')
    expect(normalizeRichTextHtml('')).toBe('')
    expect(normalizeRichTextHtml('<p>  </p>')).toBe('')
    expect(normalizeRichTextHtml('<p><br></p>')).toBe('')
    expect(normalizeRichTextHtml('<p>text</p><p></p>')).toBe('<p>text</p><p></p>')
    expect(normalizeRichTextHtml('<img src="x.jpg" alt="">')).toBe('<img src="x.jpg" alt="">')
  })

  it('includes parameters in create payload', () => {
    const params = { 水箱容量L: 200, 电池容量Ah: 400 }
    const configs = ['太阳能板', '自行车架']
    const plan = buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: ' 房车 ', brand: ' 品牌 ', model: ' 型号 ', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: '', images: [], features: [],
        parametersText: JSON.stringify(params), dimensions: {},
        businessForms: ['rental'],
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        sourceType: ' self_operated ',
        reason: ' 新增车辆 '
      }
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    expect(plan.payload.parameters).toEqual(params)
  })

  it('defaults parameters when omitted in create form', () => {
    const plan = buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: ' 房车 ', brand: ' 品牌 ', model: ' 型号 ', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: '', images: [], features: [],
        parametersText: '', dimensions: {},
        businessForms: ['rental'],
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        sourceType: ' self_operated ',
        reason: ' 新增车辆 '
      }
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    expect(plan.payload.parameters).toEqual({})
  })

  it('preserves complex parameter types through JSON text round-trip', () => {
    const complexParams = {
      nested: { a: 1 },
      list: [1, 2],
      enabled: true,
      code: '001',
      weight: 3500,
      label: '豪华版'
    }
    const plan = buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: ' 房车 ', brand: ' 品牌 ', model: ' 型号 ', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: '', images: [], features: [],
        parametersText: JSON.stringify(complexParams, null, 2), dimensions: {},
        businessForms: ['rental'],
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        sourceType: ' self_operated ',
        reason: ' 新增车辆 '
      }
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    // Types must be preserved — no String()→Number() conversion.
    expect(plan.payload.parameters).toEqual(complexParams)
    expect((plan.payload.parameters as Record<string, unknown>).nested).toEqual({ a: 1 })
    expect((plan.payload.parameters as Record<string, unknown>).list).toEqual([1, 2])
    expect((plan.payload.parameters as Record<string, unknown>).enabled).toBe(true)
    expect((plan.payload.parameters as Record<string, unknown>).code).toBe('001')
    expect((plan.payload.parameters as Record<string, unknown>).weight).toBe(3500)
  })

  it('blocks invalid JSON parameters and returns Chinese error', () => {
    const plan = buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: ' 房车 ', brand: ' 品牌 ', model: ' 型号 ', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: '', images: [], features: [],
        parametersText: '{invalid json', dimensions: {},
        businessForms: ['rental'],
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        sourceType: ' self_operated ',
        reason: ' 新增车辆 '
      }
    })
    expect(plan.status).toBe('invalid')
    if (plan.status !== 'invalid') return
    expect(plan.message).toContain('JSON')
  })

  it('blocks array parameters and returns Chinese error', () => {
    const plan = buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: ' 房车 ', brand: ' 品牌 ', model: ' 型号 ', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: '', images: [], features: [],
        parametersText: '[1, 2, 3]', dimensions: {},
        businessForms: ['rental'],
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        sourceType: ' self_operated ',
        reason: ' 新增车辆 '
      }
    })
    expect(plan.status).toBe('invalid')
    if (plan.status !== 'invalid') return
    expect(plan.message).toContain('对象')
  })

  it('preserves empty parameters object for clearing (not stripped)', () => {
    const form = buildVehicleProfileForm(undefined)
    const plan = buildVehicleProfileUpdatePlan({
      activeVehicleId: '',
      vehicleId: 'vehicle-1',
      form: { ...form, parametersText: '{}', reason: 'clear params' }
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    // Empty object must survive cleanup — distinguishes "clear" from "omit".
    expect(plan.payload.parameters).toEqual({})
  })

  it('includes dimensions in create payload when provided', () => {
    const dims = { lengthMm: 5.99, widthMm: 2.1, heightMm: 2.8 }
    const plan = buildVehicleCreatePlan({
      activeVehicleId: '',
      form: {
        name: '房车', brand: '品牌', model: '型号', vehicleType: 'motorhome_c', brandModelProfileId: 'model-1',
        seats: 6, beds: 5, transmission: '', fuelType: '', description: '', images: [], features: [],
        parametersText: '', dimensions: dims,
        businessForms: ['rental'],
        storeId: 'store_hz_001', status: 'available',
        licensePlate: '浙A-RV777',
        sourceType: 'self_operated', reason: '新增'
      }
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    expect(plan.payload.dimensions).toEqual({ lengthMm: 5990, widthMm: 2100, heightMm: 2800 })
  })

  it('includes dimensions in profile update payload', () => {
    const dims = { lengthMm: 5.99, widthMm: 2.1, heightMm: 2.8 }
    const plan = buildVehicleProfileUpdatePlan({
      activeVehicleId: '',
      vehicleId: 'vehicle-1',
      form: { ...buildVehicleProfileForm(undefined), dimensions: dims, reason: 'update dims' }
    })
    expect(plan.status).toBe('ready')
    if (plan.status !== 'ready') return
    expect(plan.payload.dimensions).toEqual({ lengthMm: 5990, widthMm: 2100, heightMm: 2800 })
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
            rentalBasePriceCents: 68000,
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
              hostingBindingCount: 0,
              riskAlerts: [],
              telematicsReadiness: {
                bindingStatus: 'unbound',
                ready: false,
                missing: [
                  {
                    code: 'telematics_device_missing',
                    message: '未绑定车联网设备编号',
                    metric: 'telematicsDeviceId'
                  }
                ]
              }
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
        assetIds: [' asset-retire-1 ', '']
      }
    })).toEqual({
      status: 'ready',
      vehicleId: 'vehicle-1',
      payload: {
        retireType: 'retired',
        occurredAt: '2026-11-01T08:00:00.000Z',
        reason: 'lifecycle complete',
        description: 'no longer rentable',
        assetIds: ['asset-retire-1']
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

  it('normalizes source type labels for vehicles', () => {
    expect(normalizeVehicleSourceType(' agency ')).toBe('agency')
    expect(normalizeVehicleSourceType(' partner ')).toBe('partner')
    expect(getVehicleSourceTypeLabel('partner')).toBe('合作商车辆')
    expect(getVehicleSourceTypeLabel('hosting')).toBe('托管车辆')
  })
})


