import { describe, expect, it } from 'vitest'
import type { OrderRecord } from '@/api/types'
import {
  buildOrderDetailNavigationPlan,
  buildOrderFulfillmentNavigationPlan,
  buildOrderListActionPlan,
  evaluateOrderListLoad,
  formatOrderBookingExtras,
  getOrderListRowId,
  isOrderListActionBusy,
  normalizeOrderListPayload
} from '@/modules/orders/order-list-page-logic'

function createOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'order-1',
    orderNo: 'DD202604270101',
    status: {
      code: 'pending',
      name: '待支付'
    },
    totalAmount: 1200,
    actualAmount: 1200,
    createdAt: '2026-04-27T10:00:00.000Z',
    ...overrides
  }
}

describe('order list page flow guards', () => {
  it('returns busy before loading side effects when order list page is already loading', () => {
    expect(evaluateOrderListLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when order list page is idle', () => {
    expect(evaluateOrderListLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes order list payload by preferring orders over list', () => {
    const orders = [createOrder({ id: 'orders-item' })]
    const list = [createOrder({ id: 'list-item' })]

    expect(normalizeOrderListPayload({ orders, list }).map((order) => order.id)).toEqual(['orders-item'])
  })

  it('normalizes order list payload by falling back to list', () => {
    const list = [createOrder({ id: 'list-item' })]

    expect(normalizeOrderListPayload({ list }).map((order) => order.id)).toEqual(['list-item'])
  })

  it('normalizes invalid order list payload to an empty array', () => {
    expect(normalizeOrderListPayload({ orders: null, list: null })).toEqual([])
  })

  it('filters malformed order list items and normalizes display fields before state writes', () => {
    expect(
      normalizeOrderListPayload({
        orders: [
          null,
          'not-an-order',
          {
            id: ' order-1 ',
            orderNo: ' DD202604270103 ',
            status: {
              code: ' paid ',
              name: ' 已支付 '
            },
            vehicleName: '  览众C7  ',
            vehicle: {
              id: ' vehicle-1 ',
              name: ' 备用车名 '
            },
            pickupStoreName: 123,
            pickupStore: {
              id: ' store-pick ',
              name: ' 深圳门店 '
            },
            returnStoreName: ' 南山门店 ',
            returnStore: 'not-a-store',
            pickupTime: ' 2026-05-01T10:00:00.000Z ',
            returnTime: 42,
            totalAmount: 'not-a-number',
            actualAmount: Number.POSITIVE_INFINITY,
            createdAt: ' 2026-04-30T10:00:00.000Z ',
            updatedAt: 123,
            paymentSummary: 'not-a-summary',
            transferProofs: 'not-a-list'
          }
        ]
      })
    ).toEqual([
      {
        id: 'order-1',
        orderNo: 'DD202604270103',
        status: {
          code: 'paid',
          name: '已支付'
        },
        statusText: '',
        vehicleId: '',
        vehicleName: '览众C7',
        vehicleBrand: '',
        vehicle: {
          id: 'vehicle-1',
          name: '备用车名'
        },
        pickupStoreId: '',
        pickupStoreName: '',
        pickupStore: {
          id: 'store-pick',
          name: '深圳门店'
        },
        returnStoreId: '',
        returnStoreName: '南山门店',
        returnStore: null,
        pickupTime: '2026-05-01T10:00:00.000Z',
        returnTime: '',
        insuranceType: '',
        insurancePlanId: null,
        insurancePlanName: null,
        insurancePlan: null,
        additionalServices: [],
        couponId: '',
        remarks: '',
        rentalFee: 0,
        insuranceFee: 0,
        serviceFee: 0,
        depositAmount: 0,
        totalAmount: 0,
        actualAmount: 0,
        contactName: '',
        contactPhone: '',
        createdAt: '2026-04-30T10:00:00.000Z',
        updatedAt: '',
        paymentSummary: null,
        transferProofSubmitted: false,
        transferProofCount: 0,
        latestTransferProofSubmittedAt: null,
        latestTransferProofReviewStatus: null,
        latestTransferProofReviewedAt: null,
        latestTransferProofReviewRemark: null,
        transferProofs: []
      }
    ])
  })

  it('normalizes rental insurance and additional service traceability fields', () => {
    expect(
      normalizeOrderListPayload({
        orders: [
          {
            id: ' order-extra ',
            orderNo: ' DD202605300001 ',
            status: 'pending',
            insuranceType: ' basic ',
            insurancePlanId: ' basic ',
            insurancePlanName: ' 基础险 ',
            insurancePlan: {
              id: ' basic ',
              name: ' 测试租赁基础险 ',
              fee: 100
            },
            additionalServices: [
              null,
              {
                id: ' gps_navigation ',
                name: ' GPS导航 ',
                quantity: 1,
                perDay: true,
                price: 20,
                totalPrice: 40
              },
              {
                id: '',
                name: '缺少 ID',
                quantity: 1
              }
            ],
            insuranceFee: 100,
            serviceFee: 40,
            totalAmount: 1140,
            actualAmount: 1140,
            createdAt: '2026-05-30T12:00:00.000Z'
          }
        ]
      })
    ).toMatchObject([
      {
        id: 'order-extra',
        orderNo: 'DD202605300001',
        insuranceType: 'basic',
        insurancePlanId: 'basic',
        insurancePlanName: '基础险',
        insurancePlan: {
          id: 'basic',
          name: '测试租赁基础险',
          fee: 100
        },
        additionalServices: [
          {
            id: 'gps_navigation',
            name: 'GPS导航',
            quantity: 1,
            perDay: true,
            price: 20,
            totalPrice: 40
          }
        ],
        insuranceFee: 100,
        serviceFee: 40
      }
    ])
  })

  it('formats rental insurance and additional service labels for list and detail pages', () => {
    expect(
      formatOrderBookingExtras(
        createOrder({
          insurancePlan: {
            id: 'basic',
            name: '测试租赁基础险',
            fee: 100
          },
          additionalServices: [
            {
              id: 'gps_navigation',
              name: 'GPS导航',
              quantity: 1,
              perDay: true,
              price: 20,
              totalPrice: 40
            }
          ]
        })
      )
    ).toEqual({
      insuranceLabel: '测试租赁基础险 ¥100.00',
      servicesLabel: 'GPS导航 x1',
      servicesCount: 1
    })
  })

  it('builds detail navigation params from order number before id', () => {
    expect(buildOrderDetailNavigationPlan(createOrder({ id: 'order-id-1', orderNo: 'DD202604270102' }))).toEqual({
      status: 'ready',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'DD202604270102'
        }
      }
    })
  })

  it('keeps hosting self-use detail navigation on the order detail page', () => {
    expect(
      buildOrderDetailNavigationPlan(
        createOrder({
          id: 'order-self-use',
          orderNo: 'DD202604270999',
          hostingSelfUseRequest: {
            applicationNo: 'TEST-HSU-001',
            serviceFee: 120,
            insuranceFee: 30,
            crossCityFee: 80
          }
        })
      )
    ).toEqual({
      status: 'ready',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'DD202604270999'
        }
      }
    })
  })

  it('routes hosting self-use fulfillment entry to hosting center instead of generic fulfillment', () => {
    expect(
      buildOrderFulfillmentNavigationPlan(
        createOrder({
          id: 'order-self-use',
          orderNo: 'DD202604270999',
          hostingSelfUseRequest: {
            applicationNo: 'TEST-HSU-001',
            serviceFee: 120,
            insuranceFee: 30,
            crossCityFee: 80
          }
        })
      )
    ).toEqual({
      status: 'ready',
      route: {
        name: 'hosting-self-use-requests',
        query: {
          orderNo: 'DD202604270999',
          applicationNo: 'TEST-HSU-001',
          source: 'order'
        }
      }
    })
  })

  it('routes standard rental fulfillment entry to order detail execution tab', () => {
    expect(
      buildOrderFulfillmentNavigationPlan(
        createOrder({
          id: 'order-rental',
          orderNo: 'DD202604271111'
        })
      )
    ).toEqual({
      status: 'ready',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'DD202604271111'
        },
        query: {
          tab: 'fulfillment'
        }
      }
    })
  })

  it('routes paid standard rental fulfillment entry to order detail confirmation before execution', () => {
    expect(
      buildOrderFulfillmentNavigationPlan(
        createOrder({
          id: 'order-rental-paid',
          orderNo: 'DD202604271222',
          status: {
            code: 'paid',
            name: '已支付'
          }
        })
      )
    ).toEqual({
      status: 'ready',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'DD202604271222'
        },
        query: {
          tab: 'fulfillment'
        }
      }
    })
  })

  it('falls back to order id for detail navigation and rejects missing identifiers', () => {
    expect(buildOrderDetailNavigationPlan(createOrder({ id: 'order-id-2', orderNo: '' }))).toEqual({
      status: 'ready',
      route: {
        name: 'order-detail',
        params: {
          orderIdOrOrderNo: 'order-id-2'
        }
      }
    })

    expect(buildOrderDetailNavigationPlan(createOrder({ id: '', orderNo: '' }))).toEqual({
      status: 'invalid',
      message: '缺少订单标识'
    })
  })

  it('returns busy before confirmation side effects when another order action is active', () => {
    expect(
      buildOrderListActionPlan({
        busyOrderId: 'order-busy',
        order: createOrder(),
        action: 'cancel'
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('requires order id before cancel or delete requests', () => {
    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({ id: '' }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'invalid',
      message: '缺少订单标识'
    })
  })

  it('returns invalid instead of throwing when action order id has a malformed type', () => {
    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({ id: 123 as unknown as string }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'invalid',
      message: '缺少订单标识'
    })
  })

  it('rejects cancel or delete actions that do not match the current order status', () => {
    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({ status: { code: 'completed', name: '已完成' } }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单不可取消'
    })

    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({ status: { code: 'paid', name: '已支付' } }),
        action: 'delete'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单不可删除'
    })
  })

  it('builds cancel and delete action plans with the request order id', () => {
    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({ id: 'order-cancel', status: { code: 'paid', name: '已支付' } }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'ready',
      action: 'cancel',
      orderId: 'order-cancel',
      orderNo: 'DD202604270101'
    })

    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({ id: 'order-delete', status: { code: 'cancelled', name: '已取消' } }),
        action: 'delete'
      })
    ).toEqual({
      status: 'ready',
      action: 'delete',
      orderId: 'order-delete',
      orderNo: 'DD202604270101'
    })
  })

  it('normalizes row ids before comparing action busy state', () => {
    expect(getOrderListRowId(createOrder({ id: ' order-1 ' }))).toBe('order-1')
    expect(getOrderListRowId(createOrder({ id: 123 as unknown as string }))).toBe('')
    expect(isOrderListActionBusy(' order-1 ', createOrder({ id: 'order-1' }))).toBe(true)
    expect(isOrderListActionBusy('order-1', createOrder({ id: ' order-2 ' }))).toBe(false)
    expect(isOrderListActionBusy('', createOrder({ id: 'order-1' }))).toBe(false)
  })
})
