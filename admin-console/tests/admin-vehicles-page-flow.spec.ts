import { describe, expect, it } from 'vitest'
import {
  buildVehicleCreatePlan,
  buildAdminVehicleInventoryCalendarQuery,
  buildVehicleLockBatchesFromDates,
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
  getVehicleSourceTypeLabel,
  getVehicleTypeLabel,
  normalizeAdminVehicleListPayload,
  normalizeAdminVehicleInventoryCalendarPayload,
  normalizeAdminVehicleModelListPayload,
  normalizeRichTextHtml,
  normalizeVehicleSourceType,
  normalizeVehicleType,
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
      vin: 'LDDRV001',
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
    expect(normalizeVehicleType(' trailer ')).toBe('trailer')
    expect(getVehicleTypeLabel('camper_van')).toBe('露营车（待完善）')
    expect(normalizeRichTextHtml('<p><strong>车型亮点</strong></p><p><img src="https://example.com/model.jpg"></p>'))
      .toBe('<p><strong>车型亮点</strong></p><p><img src="https://example.com/model.jpg"></p>')
    expect(normalizeRichTextHtml('<p><br></p>')).toBe('')

    const modelForm = buildVehicleModelForm(models.models[0])
    expect(modelForm.featuresText).toBe('独立卫浴')
    expect(modelForm.tagsText).toBe('高配')
    expect(buildVehicleModelPlan({
      activeVehicleId: '',
      modelId: '',
      form: {
        ...modelForm,
        name: ' V90 Plus ',
        brand: ' 上汽大通 ',
        type: ' camping_vehicle ',
        defaultDailyPrice: 899,
        description: '<p>车型亮点</p><p><video controls src="https://example.com/model.mp4"></video></p>',
        featuresText: ' 独立卫浴 \n 太阳能 ',
        reason: ' 新增车型 '
      }
    })).toEqual({
      status: 'ready',
      modelId: '',
      payload: expect.objectContaining({
        name: 'V90 Plus',
        brand: '上汽大通',
        defaultDailyPrice: 899,
        features: ['独立卫浴', '太阳能'],
        type: 'camping_vehicle',
        description: '<p>车型亮点</p><p><video controls src="https://example.com/model.mp4"></video></p>',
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
        modelCatalogId: ' model-1 ',
        storeId: ' store_hz_001 ',
        status: ' available ',
        licensePlate: ' 浙A-RV777 ',
        vin: ' LDDRV202605050777 ',
        sourceType: ' partner ',
        telematicsProvider: ' iot_vendor ',
        telematicsDeviceId: ' IMEI-860000000000002 ',
        telematicsBindingStatus: ' pending ',
        telematicsActivatedAt: ' 2026-05-30T09:00:00.000Z ',
        reason: ' 新增车辆 '
      }
    })).toEqual({
      status: 'ready',
      payload: {
        modelCatalogId: 'model-1',
        storeId: 'store_hz_001',
        status: 'available',
        licensePlate: '浙A-RV777',
        vin: 'LDDRV202605050777',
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

  it('normalizes source type labels for vehicles', () => {
    expect(normalizeVehicleSourceType(' agency ')).toBe('agency')
    expect(normalizeVehicleSourceType(' partner ')).toBe('partner')
    expect(getVehicleSourceTypeLabel('partner')).toBe('合作商车辆')
    expect(getVehicleSourceTypeLabel('hosting')).toBe('托管车辆')
  })
})
