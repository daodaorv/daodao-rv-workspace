import { describe, expect, it } from 'vitest'
import type { OrderRecord } from '@/api/types'
import {
  buildOrderDetailActionPlan,
  buildOrderDetailFulfillmentQuery,
  buildOrderDetailRouteChangePlan,
  buildOrderDecisionPlan,
  canReviewOrderDecision,
  evaluateOrderDetailLoad,
  normalizeOrderDetailPayload,
  normalizeOrderDetailTarget,
  shouldUseHostingFulfillmentLane
} from '@/modules/orders/order-detail-page-logic'

function createOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'order-1',
    orderNo: 'DD202604270201',
    status: {
      code: 'paid',
      name: '已支付'
    },
    totalAmount: 1200,
    actualAmount: 1200,
    createdAt: '2026-04-27T10:00:00.000Z',
    ...overrides
  }
}

describe('order detail page flow guards', () => {
  it('returns busy before loading side effects when detail page is already loading', () => {
    expect(evaluateOrderDetailLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when detail page is idle', () => {
    expect(evaluateOrderDetailLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes string route targets before detail requests', () => {
    expect(normalizeOrderDetailTarget(' DD202604270202 ')).toEqual({
      status: 'ready',
      target: 'DD202604270202'
    })
  })

  it('normalizes array route targets by using the first valid string', () => {
    expect(normalizeOrderDetailTarget(['   ', 'order-id-2'])).toEqual({
      status: 'ready',
      target: 'order-id-2'
    })
  })

  it('skips reload when a reused detail route keeps the same normalized target', () => {
    expect(
      buildOrderDetailRouteChangePlan({
        previousTarget: ' DD202604270202 ',
        nextTarget: 'DD202604270202'
      })
    ).toEqual({
      status: 'unchanged'
    })
  })

  it('requests reload when a reused detail route receives a new normalized target', () => {
    expect(
      buildOrderDetailRouteChangePlan({
        previousTarget: 'DD202604270202',
        nextTarget: ['   ', ' DD202604270303 ']
      })
    ).toEqual({
      status: 'reload',
      target: 'DD202604270303'
    })
  })

  it('rejects invalid reused detail route targets before reload', () => {
    expect(
      buildOrderDetailRouteChangePlan({
        previousTarget: 'DD202604270202',
        nextTarget: '   '
      })
    ).toMatchObject({
      status: 'invalid',
      message: expect.any(String)
    })
  })

  it('rejects missing route targets before detail requests', () => {
    expect(normalizeOrderDetailTarget('   ')).toEqual({
      status: 'invalid',
      message: '缺少订单标识'
    })

    expect(normalizeOrderDetailTarget(undefined)).toEqual({
      status: 'invalid',
      message: '缺少订单标识'
    })
  })

  it('accepts detail payloads that include an order id or order number', () => {
    const order = createOrder()

    expect(normalizeOrderDetailPayload(order)).toMatchObject({
      id: 'order-1',
      orderNo: 'DD202604270201'
    })
    expect(normalizeOrderDetailPayload(createOrder({ id: '', orderNo: 'DD202604270203' }))).toMatchObject({
      orderNo: 'DD202604270203'
    })
  })

  it('keeps hosting self-use summary fields when normalizing detail payloads', () => {
    expect(
      normalizeOrderDetailPayload(
        createOrder({
          hostingSelfUseRequest: {
            applicationNo: 'TEST-HSU-001',
            serviceFee: 120,
            insuranceFee: 30,
            crossCityFee: 80
          }
        })
      )
    ).toMatchObject({
      hostingSelfUseRequest: {
        applicationNo: 'TEST-HSU-001',
        serviceFee: 120,
        insuranceFee: 30,
        crossCityFee: 80
      }
    })
  })

  it('routes normal rental order details to the rental fulfillment query', () => {
    expect(
      buildOrderDetailFulfillmentQuery(
        createOrder({
          orderNo: ' DD202604270888 '
        })
      )
    ).toEqual({
      status: 'ready',
      query: {
        domain: 'rental',
        orderNo: 'DD202604270888',
        page: 1,
        pageSize: 20
      }
    })
  })

  it('marks hosting self-use order details as handled by hosting center', () => {
    const detail = createOrder({
      orderNo: 'DD202604270889',
      hostingSelfUseRequest: {
        applicationNo: 'TEST-HSU-889',
        serviceFee: 120,
        insuranceFee: 30,
        crossCityFee: 50
      }
    })

    expect(shouldUseHostingFulfillmentLane(detail)).toBe(true)
    expect(buildOrderDetailFulfillmentQuery(detail)).toEqual({
      status: 'hosting',
      message: '托管自用订单请回托管中心处理'
    })
  })

  it('rejects invalid detail payloads before building fulfillment queries', () => {
    expect(buildOrderDetailFulfillmentQuery(null)).toEqual({
      status: 'invalid',
      message: '缺少订单详情'
    })

    expect(buildOrderDetailFulfillmentQuery(createOrder({ orderNo: '   ' }))).toEqual({
      status: 'invalid',
      message: '缺少订单号'
    })
  })

  it('normalizes detail payload fields before writing page state', () => {
    expect(
      normalizeOrderDetailPayload({
        id: ' order-1 ',
        orderNo: ' DD202604270204 ',
        status: {
          code: ' ready ',
          name: ' 待取车 '
        },
        vehicleName: ' 览众C7 ',
        vehicle: {
          id: ' vehicle-1 ',
          name: ' 车辆对象 ',
          brand: ' 上汽大通 ',
          model: ' RV90 '
        },
        pickupStoreName: 123,
        pickupStore: {
          id: ' store-pick ',
          name: ' 深圳门店 '
        },
        returnStoreName: ' 南山门店 ',
        returnStore: 'not-a-store',
        pickupTime: ' 2026-05-02T10:00:00.000Z ',
        returnTime: 42,
        insurancePlan: {
          id: ' basic ',
          name: ' 测试租赁基础险 ',
          fee: 100
        },
        insurancePlanName: ' 基础险 ',
        additionalServices: [
          {
            id: ' gps_navigation ',
            name: ' GPS导航 ',
            quantity: 1,
            perDay: true,
            price: 20,
            totalPrice: 40
          }
        ],
        rentalFee: Number.NaN,
        totalAmount: 'not-a-number',
        actualAmount: Number.POSITIVE_INFINITY,
        createdAt: ' 2026-05-01T10:00:00.000Z ',
        paymentSummary: {
          paymentNo: ' PM001 ',
          paymentMethod: ' bank_transfer ',
          paymentStatus: ' pending ',
          amount: Number.POSITIVE_INFINITY,
          proofCount: 'bad-count',
          reviewStatus: ' pending '
        },
        transferProofSubmitted: 'yes',
        transferProofCount: Number.POSITIVE_INFINITY,
        latestTransferProofReviewStatus: ' pending ',
        transferProofs: [
          null,
          {
            id: ' proof-1 ',
            orderNo: ' DD202604270204 ',
            imageUrls: [' https://example.com/a.jpg ', 123],
            remark: ' 已上传 ',
            createdAt: ' 2026-05-01T11:00:00.000Z '
          }
        ]
      })
    ).toMatchObject({
      id: 'order-1',
      orderNo: 'DD202604270204',
      status: {
        code: 'ready',
        name: '待取车'
      },
      vehicleName: '览众C7',
      vehicle: {
        id: 'vehicle-1',
        name: '车辆对象',
        brand: '上汽大通',
        model: 'RV90'
      },
      pickupStoreName: '',
      pickupStore: {
        id: 'store-pick',
        name: '深圳门店'
      },
      returnStoreName: '南山门店',
      returnStore: null,
      pickupTime: '2026-05-02T10:00:00.000Z',
      returnTime: '',
      insurancePlan: {
        id: 'basic',
        name: '测试租赁基础险',
        fee: 100
      },
      insurancePlanName: '基础险',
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
      rentalFee: 0,
      totalAmount: 0,
      actualAmount: 0,
      createdAt: '2026-05-01T10:00:00.000Z',
      paymentSummary: {
        paymentNo: 'PM001',
        paymentMethod: 'bank_transfer',
        paymentStatus: 'pending',
        amount: 0,
        proofCount: 0,
        reviewStatus: 'pending'
      },
      transferProofSubmitted: false,
      transferProofCount: 0,
      latestTransferProofReviewStatus: 'pending',
      transferProofs: [
        {
          id: 'proof-1',
          orderNo: 'DD202604270204',
          imageUrls: ['https://example.com/a.jpg'],
          remark: '已上传',
          createdAt: '2026-05-01T11:00:00.000Z'
        }
      ]
    })
  })

  it('rejects invalid detail payloads before writing page state', () => {
    expect(normalizeOrderDetailPayload(null)).toBeNull()
    expect(normalizeOrderDetailPayload({})).toBeNull()
    expect(normalizeOrderDetailPayload(createOrder({ id: '', orderNo: '' }))).toBeNull()
    expect(normalizeOrderDetailPayload({ id: 123, orderNo: [] })).toBeNull()
  })

  it('returns busy before confirmation side effects when another detail action is active', () => {
    expect(
      buildOrderDetailActionPlan({
        busy: true,
        detail: createOrder(),
        action: 'cancel'
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('requires loaded detail and order id before cancel or delete requests', () => {
    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: null,
        action: 'cancel'
      })
    ).toEqual({
      status: 'invalid',
      message: '缺少订单详情'
    })

    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({ id: '' }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'invalid',
      message: '缺少订单标识'
    })
  })

  it('returns invalid instead of throwing when detail action id has a malformed type', () => {
    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({ id: 123 as unknown as string }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'invalid',
      message: '缺少订单标识'
    })
  })

  it('rejects cancel or delete actions that do not match the current detail status', () => {
    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({ status: { code: 'completed', name: '已完成' } }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单不可取消'
    })

    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({ status: { code: 'ready', name: '待取车' } }),
        action: 'delete'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单不可删除'
    })
  })

  it('builds cancel and delete action plans with the request order id', () => {
    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({ id: 'order-cancel', status: { code: 'ready', name: '待取车' } }),
        action: 'cancel'
      })
    ).toEqual({
      status: 'ready',
      action: 'cancel',
      orderId: 'order-cancel',
      orderNo: 'DD202604270201'
    })

    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({ id: 'order-delete', status: { code: 'completed', name: '已完成' } }),
        action: 'delete'
      })
    ).toEqual({
      status: 'ready',
      action: 'delete',
      orderId: 'order-delete',
      orderNo: 'DD202604270201'
    })
  })

  it('blocks order approval until finance has confirmed the payment', () => {
    const pendingTransferOrder = createOrder({
      status: {
        code: 'paid',
        name: '已支付'
      },
      paymentSummary: {
        paymentNo: 'TEST-PAY-012',
        paymentMethod: 'bank_transfer',
        paymentStatus: 'pending',
        amount: 1980,
        proofCount: 1,
        reviewStatus: 'pending'
      },
      transferProofSubmitted: true,
      latestTransferProofReviewStatus: 'pending'
    })

    expect(canReviewOrderDecision(pendingTransferOrder)).toBe(false)
    expect(
      buildOrderDecisionPlan({
        busy: false,
        detail: pendingTransferOrder,
        action: 'approve'
      })
    ).toEqual({
      status: 'payment_unconfirmed',
      message: '订单支付尚未完成财务资金确认，请先到财务资金的支付审核确认款项，再进行订单确认或拒单'
    })
  })

  it('allows order approval after finance has confirmed the payment', () => {
    const confirmedPaymentOrder = createOrder({
      status: {
        code: 'paid',
        name: '已支付'
      },
      paymentSummary: {
        paymentNo: 'TEST-PAY-003',
        paymentMethod: 'bank_transfer',
        paymentStatus: 'success',
        amount: 1280,
        proofCount: 1,
        reviewStatus: 'approved'
      },
      transferProofSubmitted: true,
      latestTransferProofReviewStatus: 'approved'
    })

    expect(canReviewOrderDecision(confirmedPaymentOrder)).toBe(true)
    expect(
      buildOrderDecisionPlan({
        busy: false,
        detail: confirmedPaymentOrder,
        action: 'approve'
      })
    ).toMatchObject({
      status: 'ready',
      orderIdOrOrderNo: 'order-1',
      orderNo: 'DD202604270201',
      action: 'approve'
    })
  })
})
