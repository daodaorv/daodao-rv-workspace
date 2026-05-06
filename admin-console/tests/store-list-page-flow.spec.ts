import { describe, expect, it } from 'vitest'
import {
  buildAdminStoreCreatePlan,
  buildAdminStoreStatusUpdatePlan,
  buildAdminStoreUpdatePlan,
  buildAdminStoreConfigurationUpdatePlan,
  createAdminStoreCreateForm,
  createCityCardDisplay,
  createAdminStoreConfigurationForm,
  createAdminStoreConfigurationSummaryDisplay,
  createAdminStoreProfileForm,
  createAdminStoreTableRowDisplay,
  createStoreTableRowDisplay,
  evaluateStoreListLoad,
  normalizeAdminStoreListPayload,
  normalizeAdminStorePayload,
  normalizeCityPayload,
  normalizeSelectedCityId,
  normalizeAdminStoreConfiguration,
  normalizeStoreListPayload,
  normalizeStorePayload
} from '@/modules/stores/store-list-page-logic'

describe('store list page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateStoreListLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateStoreListLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes city and store payloads into renderable page state', () => {
    expect(
      normalizeStoreListPayload({
        cities: [
          {
            id: 'city-1',
            name: '深圳',
            storeCount: 2
          }
        ],
        stores: [
          {
            id: 'store-1',
            cityId: 'city-1',
            cityName: '深圳',
            name: '南山店',
            address: '南山区科技园',
            phone: '0755-100000',
            latitude: 22.5,
            longitude: 113.9,
            businessHours: '09:00-18:00',
            vehicleCount: 5,
            rating: 4.8,
            images: ['/store.jpg'],
            facilities: ['停车场'],
            services: ['取还车']
          }
        ]
      })
    ).toEqual({
      cities: [
        {
          id: 'city-1',
          name: '深圳',
          storeCount: 2
        }
      ],
      stores: [
        {
          id: 'store-1',
          cityId: 'city-1',
          cityName: '深圳',
          name: '南山店',
          address: '南山区科技园',
          phone: '0755-100000',
          latitude: 22.5,
          longitude: 113.9,
          businessHours: '09:00-18:00',
          vehicleCount: 5,
          rating: 4.8,
          images: ['/store.jpg'],
          facilities: ['停车场'],
          services: ['取还车']
        }
      ]
    })
  })

  it('defaults malformed city and store lists to empty arrays', () => {
    expect(
      normalizeStoreListPayload({
        cities: null,
        stores: 'not-stores'
      })
    ).toEqual({
      cities: [],
      stores: []
    })
  })

  it('filters and trims dirty city and store list payloads before writing page state', () => {
    expect(
      normalizeStoreListPayload({
        cities: [
          'not-a-city',
          {
            id: ' city-2 ',
            name: ' 深圳 ',
            storeCount: 3
          },
          {
            id: '   ',
            name: ' 空 id 城市 ',
            storeCount: 1
          }
        ],
        stores: [
          123,
          {
            id: ' store-2 ',
            cityId: ' city-2 ',
            cityName: ' 深圳 ',
            name: ' 南山店 ',
            address: ' 科技园 ',
            phone: ' 0755-200000 ',
            latitude: 22.5,
            longitude: 113.9,
            businessHours: ' 09:00-18:00 ',
            vehicleCount: 6,
            rating: 4.9,
            images: [' /store.jpg '],
            facilities: [' 停车场 '],
            services: [' 取还车 ']
          },
          {
            id: '   ',
            cityId: 'city-2',
            name: '空 id 门店'
          }
        ]
      })
    ).toEqual({
      cities: [
        {
          id: 'city-2',
          name: '深圳',
          storeCount: 3
        }
      ],
      stores: [
        {
          id: 'store-2',
          cityId: 'city-2',
          cityName: '深圳',
          name: '南山店',
          address: '科技园',
          phone: '0755-200000',
          latitude: 22.5,
          longitude: 113.9,
          businessHours: '09:00-18:00',
          vehicleCount: 6,
          rating: 4.9,
          images: ['/store.jpg'],
          facilities: ['停车场'],
          services: ['取还车']
        }
      ]
    })
  })

  it('creates safe city and store display rows for the page', () => {
    expect(
      createCityCardDisplay({
        id: ' city-3 ',
        name: '   ',
        storeCount: Number.NaN
      })
    ).toEqual({
      rowKey: 'city-3',
      name: '--',
      storeCount: 0
    })

    expect(
      createStoreTableRowDisplay({
        id: ' store-3 ',
        cityId: ' city-3 ',
        cityName: '   ',
        name: ' 福田店 ',
        address: '   ',
        phone: null,
        latitude: 0,
        longitude: 0,
        businessHours: ' 10:00-19:00 ',
        vehicleCount: Number.NaN,
        rating: 0
      } as never)
    ).toEqual({
      rowKey: 'store-3',
      name: '福田店',
      cityName: '--',
      address: '--',
      phone: '--',
      businessHours: '10:00-19:00',
      vehicleCount: 0
    })
  })

  it('normalizes selected city id before store requests', () => {
    expect(normalizeSelectedCityId(' city/1 ')).toBe('city/1')
    expect(normalizeSelectedCityId('   ')).toBeUndefined()
    expect(normalizeSelectedCityId(' all ')).toBeUndefined()
    expect(normalizeSelectedCityId(123)).toBeUndefined()
    expect(normalizeSelectedCityId(null)).toBeUndefined()
  })

  it('normalizes malformed city items before writing page state', () => {
    expect(
      normalizeCityPayload({
        id: 123,
        name: null,
        storeCount: Infinity
      })
    ).toEqual({
      id: '',
      name: '',
      storeCount: 0
    })
  })

  it('normalizes malformed store items before writing page state', () => {
    expect(
      normalizeStorePayload({
        id: 123,
        cityId: null,
        cityName: undefined,
        name: '门店',
        address: {},
        phone: [],
        latitude: Number.NaN,
        longitude: Infinity,
        businessHours: null,
        vehicleCount: '5',
        rating: null,
        images: 'not-images',
        facilities: [1, '停车场'],
        services: null
      })
    ).toEqual({
      id: '',
      cityId: '',
      cityName: '',
      name: '门店',
      address: '',
      phone: '',
      latitude: 0,
      longitude: 0,
      businessHours: '',
      vehicleCount: 0,
      rating: 0,
      images: [],
      facilities: ['停车场'],
      services: []
    })
  })

  it('normalizes admin store list payloads with summaries and pagination', () => {
    expect(
      normalizeAdminStoreListPayload(
        {
          stores: [
            {
              id: ' store-1 ',
              cityId: ' 330100 ',
              cityName: ' 杭州 ',
              name: ' 西湖店 ',
              address: ' 文三路 ',
              phone: ' 0571-88000001 ',
              latitude: 30.2,
              longitude: 120.1,
              businessHours: ' 09:00-18:00 ',
              openingDate: ' 2026-04-01 ',
              description: ' 核心门店 ',
              vehicleCount: 5,
              rating: 4.8,
              reviewCount: 12,
              images: ['/store.jpg'],
              facilities: [' 停车场 ', ' 充电桩 '],
              services: [' 取还车 ', ' 托管核验 '],
              serviceCapabilities: [
                {
                  code: ' pickup ',
                  name: ' 取车交付 ',
                  enabled: true,
                  description: ' 支持到店取车 '
                }
              ],
              serviceFeeRules: [
                {
                  code: ' basic_service ',
                  name: ' 基础服务费 ',
                  amount: 99,
                  unit: ' per_order ',
                  enabled: true,
                  description: ' 取还车交付 '
                }
              ],
              crossStoreReturnRules: {
                enabled: true,
                pricingMode: ' distance ',
                baseFee: 200,
                perKmFee: 3,
                freeDistanceKm: 30,
                cityWhitelist: [' 310000 ', ' 330100 '],
                description: ' 支持沪杭异店还车 '
              },
              notificationReceivers: [
                {
                  name: ' 门店值班 ',
                  phone: ' 0571-12345678 ',
                  role: ' store_manager ',
                  channels: [' sms ', ' in_app ']
                }
              ],
              defaultAssignees: [
                {
                  taskType: ' pickup ',
                  assigneeId: ' mobile-admin-seed ',
                  assigneeName: ' 现场执行员 ',
                  assigneePhone: ' 13700000000 '
                }
              ],
              summary: {
                vehicleCount: 5,
                pickupOrderCount: 2,
                returnOrderCount: 3,
                hostingApplicationCount: 1,
                selfUseRequestCount: 4
              },
              createdAt: '2026-05-04T00:00:00.000Z',
              updatedAt: '2026-05-05T00:00:00.000Z'
            }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toMatchObject({
      stores: [
        {
          id: 'store-1',
          cityName: '杭州',
          openingDate: '2026-04-01',
          summary: {
            pickupOrderCount: 2,
            selfUseRequestCount: 4
          },
          facilities: ['停车场', '充电桩'],
          services: ['取还车', '托管核验'],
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
              amount: 99,
              unit: 'per_order',
              enabled: true,
              description: '取还车交付'
            }
          ],
          crossStoreReturnRules: {
            enabled: true,
            pricingMode: 'distance',
            baseFee: 200,
            perKmFee: 3,
            freeDistanceKm: 30,
            cityWhitelist: ['310000', '330100'],
            description: '支持沪杭异店还车'
          },
          notificationReceivers: [
            {
              name: '门店值班',
              phone: '0571-12345678',
              role: 'store_manager',
              channels: ['sms', 'in_app']
            }
          ],
          defaultAssignees: [
            {
              taskType: 'pickup',
              assigneeId: 'mobile-admin-seed',
              assigneeName: '现场执行员',
              assigneePhone: '13700000000'
            }
          ]
        }
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 1,
        pages: 1
      }
    })
  })

  it('builds admin store display rows and editable profile forms', () => {
    const store = normalizeAdminStorePayload({
      id: ' store-2 ',
      cityName: ' 深圳 ',
      name: ' 南山店 ',
      address: ' 科技园 ',
      phone: ' 0755-200000 ',
      businessHours: ' 09:00-18:00 ',
      openingDate: ' 2026-05-01 ',
      facilities: [' 停车场 ', ' 交付区 '],
      services: [' 取还车 ', ' 救援咨询 '],
      serviceCapabilities: [
        {
          code: 'pickup',
          name: '取车交付',
          enabled: true,
          description: '支持到店取车'
        },
        {
          code: 'rescue',
          name: '道路救援',
          enabled: false,
          description: '仅提供咨询'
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
      summary: {
        vehicleCount: 6,
        pickupOrderCount: 1,
        returnOrderCount: 2,
        hostingApplicationCount: 3,
        selfUseRequestCount: 4
      }
    })

    expect(createAdminStoreTableRowDisplay(store)).toMatchObject({
      rowKey: 'store-2',
      name: '南山店',
      cityName: '深圳',
      facilitiesText: '停车场 / 交付区',
      servicesText: '取还车 / 救援咨询',
      pickupOrderCount: 1,
      selfUseRequestCount: 4
    })
    expect(createAdminStoreProfileForm(store)).toEqual({
      phone: '0755-200000',
      businessHours: '09:00-18:00',
      openingDate: '2026-05-01',
      description: '',
      latitude: 0,
      longitude: 0,
      serviceAreaRadiusKm: 0,
      serviceAreaCoverageCitiesText: '',
      serviceAreaDescription: '',
      reason: '',
      facilitiesText: '停车场\n交付区',
      servicesText: '取还车\n救援咨询'
    })
    expect(createAdminStoreConfigurationSummaryDisplay(store)).toEqual({
      capabilityText: '取车交付 / 道路救援(停用)',
      feeText: '基础服务费 88元/per_order',
      crossStoreReturnText: '支持 fixed / 基础 180元 / 免费 20km'
    })
    expect(createAdminStoreConfigurationForm(store)).toMatchObject({
      serviceCapabilitiesText: 'pickup|取车交付|enabled|支持到店取车\nrescue|道路救援|disabled|仅提供咨询',
      serviceFeeRulesText: 'basic_service|基础服务费|88|per_order|enabled|取还车交付',
      crossStoreReturnEnabled: true,
      pricingMode: 'fixed',
      baseFee: 180,
      freeDistanceKm: 20,
      cityWhitelistText: '330100',
      crossStoreReturnDescription: '城市内异店还车'
    })
  })

  it('builds guarded admin store update plans', () => {
    expect(
      buildAdminStoreUpdatePlan({
        activeStoreId: 'store-1',
        storeId: 'store-1',
        form: createAdminStoreProfileForm(null)
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminStoreUpdatePlan({
        activeStoreId: '',
        storeId: '  ',
        form: createAdminStoreProfileForm(null)
      })
    ).toEqual({ status: 'invalid', message: 'missing store id' })

    expect(
      buildAdminStoreUpdatePlan({
        activeStoreId: '',
        storeId: ' store-1 ',
        form: {
          phone: ' 0571-88990000 ',
          businessHours: ' 08:30-19:30 ',
          openingDate: '',
          description: ' Updated ',
          facilitiesText: '停车场\n交付区',
          servicesText: '取还车，异地还车咨询'
        }
      })
    ).toEqual({
      status: 'ready',
      storeId: 'store-1',
      payload: {
        storeId: 'store-1',
        phone: '0571-88990000',
        businessHours: '08:30-19:30',
        openingDate: null,
        description: 'Updated',
        facilities: ['停车场', '交付区'],
        services: ['取还车', '异地还车咨询']
      }
    })
  })

  it('normalizes admin store operating configuration and builds guarded update plans', () => {
    expect(
      normalizeAdminStoreConfiguration({
        serviceCapabilities: [
          {
            code: ' pickup ',
            name: ' 取车交付 ',
            enabled: true,
            description: ' 支持到店取车 '
          },
          {
            code: '',
            name: '空能力',
            enabled: true
          }
        ],
        serviceFeeRules: [
          {
            code: ' basic_service ',
            name: ' 基础服务费 ',
            amount: 99,
            unit: ' per_order ',
            enabled: true,
            description: ' 取还车交付 '
          },
          {
            code: 'bad_fee',
            name: '负数费用',
            amount: -1,
            unit: 'per_order',
            enabled: true
          }
        ],
        crossStoreReturnRules: {
          enabled: true,
          pricingMode: ' distance ',
          baseFee: 200,
          perKmFee: -2,
          freeDistanceKm: 30,
          cityWhitelist: [' 310000 ', ''],
          description: ' 支持沪杭异店还车 '
        },
        notificationReceivers: [
          {
            name: ' 门店值班 ',
            phone: ' 0571-12345678 ',
            role: ' store_manager ',
            channels: [' sms ', '', 1]
          }
        ],
        defaultAssignees: [
          {
            taskType: ' pickup ',
            assigneeId: ' mobile-admin-seed ',
            assigneeName: ' 现场执行员 ',
            assigneePhone: ' 13700000000 '
          }
        ]
      })
    ).toEqual({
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
          amount: 99,
          unit: 'per_order',
          enabled: true,
          description: '取还车交付'
        }
      ],
      crossStoreReturnRules: {
        enabled: true,
        pricingMode: 'distance',
        baseFee: 200,
        perKmFee: 0,
        freeDistanceKm: 30,
        cityWhitelist: ['310000'],
        description: '支持沪杭异店还车'
      },
      notificationReceivers: [
        {
          name: '门店值班',
          phone: '0571-12345678',
          role: 'store_manager',
          channels: ['sms']
        }
      ],
      defaultAssignees: [
        {
          taskType: 'pickup',
          assigneeId: 'mobile-admin-seed',
          assigneeName: '现场执行员',
          assigneePhone: '13700000000'
        }
      ]
    })

    expect(
      buildAdminStoreConfigurationUpdatePlan({
        activeStoreId: 'store-1',
        storeId: 'store-1',
        form: createAdminStoreConfigurationForm(null)
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminStoreConfigurationUpdatePlan({
        activeStoreId: '',
        storeId: ' ',
        form: createAdminStoreConfigurationForm(null)
      })
    ).toEqual({ status: 'invalid', message: 'missing store id' })

    expect(
      buildAdminStoreConfigurationUpdatePlan({
        activeStoreId: '',
        storeId: ' store-1 ',
        form: {
          serviceCapabilitiesText: 'pickup|取车交付|enabled|支持到店取车\nrescue|道路救援|disabled|仅咨询',
          serviceFeeRulesText: 'basic_service|基础服务费|88|per_order|enabled|取还车交付',
          crossStoreReturnEnabled: true,
          pricingMode: ' fixed ',
          baseFee: 180,
          perKmFee: -1,
          freeDistanceKm: 20,
          cityWhitelistText: '330100\n310000',
          crossStoreReturnDescription: ' 城市内异店还车 ',
          notificationReceiversText: '门店店长|0571-88990000|store_manager|sms,in_app',
          defaultAssigneesText: 'return|mobile-admin-seed|现场执行员|13700000000'
        }
      })
    ).toEqual({
      status: 'ready',
      storeId: 'store-1',
      payload: {
        storeId: 'store-1',
        serviceCapabilities: [
          {
            code: 'pickup',
            name: '取车交付',
            enabled: true,
            description: '支持到店取车'
          },
          {
            code: 'rescue',
            name: '道路救援',
            enabled: false,
            description: '仅咨询'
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
          cityWhitelist: ['330100', '310000'],
          description: '城市内异店还车'
        },
        notificationReceivers: [
          {
            name: '门店店长',
            phone: '0571-88990000',
            role: 'store_manager',
            channels: ['sms', 'in_app']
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
      }
    })
  })

  it('normalizes admin store status, service area and audit logs', () => {
    expect(
      normalizeAdminStorePayload({
        id: ' store-scope-1 ',
        cityId: ' city-1 ',
        cityName: ' Test City ',
        name: ' Test Store ',
        address: ' Test Road ',
        phone: ' 0571-00000000 ',
        latitude: 30.2,
        longitude: 120.1,
        businessHours: ' 09:00-18:00 ',
        status: ' active ',
        serviceArea: {
          radiusKm: 35,
          coverageCities: [' 330100 ', '', 123],
          description: ' Urban area '
        },
        auditLogs: [
          {
            id: ' log-1 ',
            action: ' create ',
            operatorId: ' admin-1 ',
            reason: ' initial setup ',
            createdAt: '2026-05-05T00:00:00.000Z'
          },
          {
            id: '',
            action: 'bad'
          }
        ],
        summary: {
          vehicleCount: 0,
          pickupOrderCount: 0,
          returnOrderCount: 0,
          hostingApplicationCount: 0,
          selfUseRequestCount: 0
        }
      })
    ).toMatchObject({
      id: 'store-scope-1',
      status: 'active',
      serviceArea: {
        radiusKm: 35,
        coverageCities: ['330100'],
        description: 'Urban area'
      },
      auditLogs: [
        {
          id: 'log-1',
          action: 'create',
          operatorId: 'admin-1',
          reason: 'initial setup',
          createdAt: '2026-05-05T00:00:00.000Z'
        }
      ]
    })
  })

  it('builds guarded admin store profile scope updates', () => {
    expect(
      buildAdminStoreUpdatePlan({
        activeStoreId: '',
        storeId: ' store-1 ',
        form: {
          phone: ' 0571-88990000 ',
          businessHours: ' 08:30-19:30 ',
          openingDate: '',
          description: ' Updated ',
          latitude: '30.2',
          longitude: 120.1,
          serviceAreaRadiusKm: '35',
          serviceAreaCoverageCitiesText: '330100\n310000',
          serviceAreaDescription: ' Urban area ',
          reason: ' profile sync ',
          facilitiesText: 'parking\ncharging',
          servicesText: 'pickup,return'
        }
      })
    ).toEqual({
      status: 'ready',
      storeId: 'store-1',
      payload: {
        storeId: 'store-1',
        phone: '0571-88990000',
        businessHours: '08:30-19:30',
        openingDate: null,
        description: 'Updated',
        latitude: 30.2,
        longitude: 120.1,
        serviceArea: {
          radiusKm: 35,
          coverageCities: ['330100', '310000'],
          description: 'Urban area'
        },
        reason: 'profile sync',
        facilities: ['parking', 'charging'],
        services: ['pickup', 'return']
      }
    })
  })

  it('builds guarded admin store create and status update plans', () => {
    expect(createAdminStoreCreateForm(null)).toMatchObject({
      id: '',
      cityId: '',
      name: '',
      latitude: 0,
      longitude: 0,
      serviceAreaRadiusKm: 0
    })

    expect(
      buildAdminStoreCreatePlan({
        activeStoreId: 'creating',
        form: createAdminStoreCreateForm(null)
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminStoreCreatePlan({
        activeStoreId: '',
        form: {
          id: ' ',
          cityId: 'city-1',
          name: 'Store'
        }
      })
    ).toEqual({ status: 'invalid', message: 'missing store id' })
    expect(
      buildAdminStoreCreatePlan({
        activeStoreId: '',
        form: {
          id: ' store-1 ',
          cityId: ' city-1 ',
          name: ' Test Store ',
          address: ' Test Road ',
          phone: ' 0571-00000000 ',
          latitude: '30.2',
          longitude: '120.1',
          businessHours: ' 09:00-18:00 ',
          openingDate: '',
          description: ' New store ',
          facilitiesText: 'parking\ncharging',
          servicesText: 'pickup,return',
          serviceAreaRadiusKm: '35',
          serviceAreaCoverageCitiesText: '330100\n310000',
          serviceAreaDescription: ' Urban area ',
          reason: ' initial setup '
        }
      })
    ).toEqual({
      status: 'ready',
      storeId: 'store-1',
      payload: {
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
        facilities: ['parking', 'charging'],
        services: ['pickup', 'return'],
        serviceArea: {
          radiusKm: 35,
          coverageCities: ['330100', '310000'],
          description: 'Urban area'
        },
        reason: 'initial setup'
      }
    })

    expect(
      buildAdminStoreStatusUpdatePlan({
        activeStoreId: 'store-1',
        storeId: 'store-1',
        currentStatus: 'active',
        nextStatus: 'disabled',
        reason: 'renovation'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminStoreStatusUpdatePlan({
        activeStoreId: '',
        storeId: ' ',
        currentStatus: 'active',
        nextStatus: 'disabled',
        reason: 'renovation'
      })
    ).toEqual({ status: 'invalid', message: 'missing store id' })
    expect(
      buildAdminStoreStatusUpdatePlan({
        activeStoreId: '',
        storeId: 'store-1',
        currentStatus: 'active',
        nextStatus: 'active',
        reason: 'no change'
      })
    ).toEqual({ status: 'noop' })
    expect(
      buildAdminStoreStatusUpdatePlan({
        activeStoreId: '',
        storeId: ' store-1 ',
        currentStatus: 'active',
        nextStatus: ' disabled ',
        reason: ' renovation '
      })
    ).toEqual({
      status: 'ready',
      storeId: 'store-1',
      payload: {
        storeId: 'store-1',
        status: 'disabled',
        reason: 'renovation'
      }
    })
  })
})
