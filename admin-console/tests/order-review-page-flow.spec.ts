import { describe, expect, it } from 'vitest'
import {
  buildOrderReviewActionPlan,
  canReviewTransferProofOrder,
  evaluateOrderReviewLoad,
  getOrderReviewRowKey,
  isOrderReviewActionBusy,
  normalizeOrderReviewListPayload
} from '@/modules/orders/order-review-page-logic'
import type { OrderRecord } from '@/api/types/orders'

function createOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'order-1',
    orderNo: 'DD202604270001',
    status: {
      code: 'paid',
      name: '已支付'
    },
    totalAmount: 1200,
    actualAmount: 1200,
    createdAt: '2026-04-27T10:00:00.000Z',
    paymentSummary: {
      paymentNo: 'PM202604270001',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending',
      amount: 1200,
      reviewStatus: 'pending'
    },
    transferProofSubmitted: true,
    ...overrides
  }
}

describe('order review page flow guards', () => {
  it('returns busy before loading side effects when order review page is already loading', () => {
    expect(evaluateOrderReviewLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when order review page is idle', () => {
    expect(evaluateOrderReviewLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes order list payload by preferring orders over list', () => {
    const orders = [createOrder({ id: 'orders-item' })]
    const list = [createOrder({ id: 'list-item' })]

    expect(normalizeOrderReviewListPayload({ orders, list })).toMatchObject([
      {
        id: 'orders-item',
        orderNo: 'DD202604270001'
      }
    ])
  })

  it('normalizes order list payload by falling back to list', () => {
    const list = [createOrder({ id: 'list-item' })]

    expect(normalizeOrderReviewListPayload({ list })).toMatchObject([
      {
        id: 'list-item',
        orderNo: 'DD202604270001'
      }
    ])
  })

  it('normalizes invalid order list payload to an empty array', () => {
    expect(normalizeOrderReviewListPayload({ orders: null, list: null })).toEqual([])
  })

  it('normalizes dirty order review list payload before writing page state', () => {
    const normalized = normalizeOrderReviewListPayload({
      orders: [
        'not-an-order',
        {
          id: '   ',
          orderNo: '   ',
          status: 'paid',
          totalAmount: 1,
          actualAmount: 1,
          createdAt: '2026-04-27T10:00:00.000Z'
        },
        {
          id: ' order-2 ',
          orderNo: ' DD202604270002 ',
          status: {
            code: ' paid ',
            name: ' 已支付 '
          },
          totalAmount: '1200',
          actualAmount: 1200,
          createdAt: ' 2026-04-27T11:00:00.000Z ',
          paymentSummary: {
            paymentNo: ' PM202604270002 ',
            paymentMethod: ' bank_transfer ',
            paymentStatus: ' pending ',
            amount: '1200',
            proofCount: '2',
            reviewStatus: ' pending '
          },
          transferProofSubmitted: 'true',
          transferProofCount: '2'
        }
      ],
      list: [createOrder({ id: 'list-item' })]
    } as never)

    expect(normalized).toHaveLength(1)
    expect(normalized[0]).toMatchObject({
      id: 'order-2',
      orderNo: 'DD202604270002',
      status: {
        code: 'paid',
        name: '已支付'
      },
      totalAmount: 0,
      actualAmount: 1200,
      createdAt: '2026-04-27T11:00:00.000Z',
      transferProofSubmitted: false,
      transferProofCount: 0
    })
    expect(normalized[0].paymentSummary).toMatchObject({
      paymentNo: 'PM202604270002',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending',
      amount: 0,
      proofCount: 0,
      reviewStatus: 'pending'
    })
    expect(canReviewTransferProofOrder(normalized[0])).toBe(true)
  })

  it('returns busy before confirmation side effects when another review action is active', () => {
    expect(
      buildOrderReviewActionPlan({
        activeOrderNo: 'DD202604270099',
        order: createOrder(),
        action: 'approve'
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('rejects direct review attempts for orders that are not reviewable', () => {
    const order = createOrder({
      paymentSummary: {
        paymentNo: 'PM202604270002',
        paymentMethod: 'balance',
        paymentStatus: 'success',
        amount: 1200
      }
    })

    expect(canReviewTransferProofOrder(order)).toBe(false)
    expect(
      buildOrderReviewActionPlan({
        activeOrderNo: '',
        order,
        action: 'approve'
      })
    ).toMatchObject({
      status: 'not_reviewable',
      message: expect.any(String)
    })
  })

  it('rejects direct review attempts before API calls when order number is missing', () => {
    expect(
      buildOrderReviewActionPlan({
        activeOrderNo: '',
        order: createOrder({
          id: 'order-without-order-no',
          orderNo: '   '
        }),
        action: 'approve'
      })
    ).toMatchObject({
      status: 'invalid',
      message: expect.any(String)
    })
  })

  it('trims reviewability fields before building a ready review action', () => {
    expect(
      buildOrderReviewActionPlan({
        activeOrderNo: '',
        order: createOrder({
          id: ' order-3 ',
          orderNo: ' DD202604270003 ',
          status: {
            code: ' paid ',
            name: ' 已支付 '
          },
          paymentSummary: {
            paymentNo: ' PM202604270003 ',
            paymentMethod: ' bank_transfer ',
            paymentStatus: ' pending ',
            amount: 1200,
            reviewStatus: ' pending '
          }
        }),
        action: 'approve'
      })
    ).toEqual({
      status: 'ready',
      rowKey: 'order-3',
      orderNo: 'DD202604270003',
      action: 'approve'
    })
  })

  it('builds stable review row keys from normalized id before falling back to order number', () => {
    expect(
      getOrderReviewRowKey(
        createOrder({
          id: ' order-4 ',
          orderNo: ' DD202604270004 '
        })
      )
    ).toBe('order-4')
    expect(
      getOrderReviewRowKey(
        createOrder({
          id: '   ',
          orderNo: ' DD202604270005 '
        })
      )
    ).toBe('DD202604270005')
  })

  it('compares review action busy state with normalized row keys instead of raw order numbers', () => {
    expect(
      isOrderReviewActionBusy(
        'order-6',
        createOrder({
          id: ' order-6 ',
          orderNo: 'DD202604270006'
        })
      )
    ).toBe(true)
    expect(
      isOrderReviewActionBusy(
        'DD202604270006',
        createOrder({
          id: 'order-7',
          orderNo: ' DD202604270006 '
        })
      )
    ).toBe(false)
    expect(
      isOrderReviewActionBusy(
        'DD202604270008',
        createOrder({
          id: '   ',
          orderNo: ' DD202604270008 '
        })
      )
    ).toBe(true)
  })

  it('allows direct review attempts for paid pending bank transfer orders', () => {
    const order = createOrder()

    expect(canReviewTransferProofOrder(order)).toBe(true)
    expect(
      buildOrderReviewActionPlan({
        activeOrderNo: '',
        order,
        action: 'reject'
      })
    ).toEqual({
      status: 'ready',
      rowKey: 'order-1',
      orderNo: 'DD202604270001',
      action: 'reject'
    })
  })

  it('allows reviewing a submitted transfer while the rental order is awaiting payment', () => {
    expect(canReviewTransferProofOrder(createOrder({ status: { code: 'pending', name: '待支付' } }))).toBe(true)
  })
})
