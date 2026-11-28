import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { OrderRecord } from '@/api/types/orders'
import * as orderListLogic from '@/modules/orders/order-list-page-logic'
import * as orderUtils from '@/modules/orders/order-utils'

it('renders Chinese payment states without exposing unknown provider codes', () => {
  const getStatus = orderListLogic.getOrderListPaymentStatusText
  expect(getStatus({ paymentStatus: 'failed' })).toBe('支付失败')
  expect(getStatus({ paymentStatus: 'failed', reviewStatus: 'rejected' })).toBe('凭证已驳回')
  expect(getStatus({ paymentStatus: 'future_provider_status' })).toBe('支付状态待核查')
  expect(getStatus(null)).toBe('')
})
import {
  buildOrderDetailNavigationPlan,
  buildOrderFulfillmentNavigationPlan,
  buildOrderListActionPlan,
  buildOrderOperationsOverview,
  buildOrderRiskQueue,
  buildOrderStatusCounts,
  buildOrderListRequestQuery,
  formatOrderBookingExtras,
  getOrderNextStepText,
  getOrderPrimaryActionLabel,
  getOrderWorkStatusCode,
  getOrderListRowId,
  isOrderListActionBusy,
  normalizeOrderWorkStatusKey,
  normalizeOrderListPayload,
  normalizeOrderListSummary
} from '@/modules/orders/order-list-page-logic'

const orderListPageSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/modules/orders/pages/OrderListPage.vue'),
  'utf8'
)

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
  it('keeps only the newest list request eligible to write page state', () => {
    const createLoadTracker = (orderListLogic as Record<string, unknown>).createOrderListLoadTracker

    expect(typeof createLoadTracker).toBe('function')
    if (typeof createLoadTracker !== 'function') {
      return
    }

    const tracker = createLoadTracker()
    const activeRequest = tracker.begin()
    const archivedRequest = tracker.begin()

    expect(tracker.isLatest(activeRequest)).toBe(false)
    expect(tracker.isLatest(archivedRequest)).toBe(true)
  })

  it('builds a trimmed server search query and resets search submissions to page one', () => {
    expect(
      buildOrderListRequestQuery({
        activeStatus: 'paid',
        archiveStatus: 'archived',
        keyword: '  DD202607150001  ',
        pagination: { current: 4, pageSize: 50, total: 181, pages: 4 },
        resetPage: true
      })
    ).toEqual({
      status: 'paid',
      archiveStatus: 'archived',
      keyword: 'DD202607150001',
      page: 1,
      pageSize: 50
    })

    expect(
      buildOrderListRequestQuery({
        activeStatus: 'aftersale',
        archiveStatus: 'active',
        keyword: '   ',
        pagination: { current: 3, pageSize: 20, total: 60, pages: 3 }
      })
    ).toEqual({
      status: 'aftersale',
      archiveStatus: 'active',
      page: 3,
      pageSize: 20
    })
  })

  it('normalizes backend full-match summary independently from current page rows', () => {
    expect(
      normalizeOrderListSummary({
        evaluatedAt: '2026-07-15T00:00:00.000Z',
        statusCounts: {
          all: 120,
          pending: 4,
          paid: 7,
          pickup: 8,
          return: 3,
          completed: 91,
          aftersale: 5
        },
        operationCounts: {
          payment_review: 4,
          order_confirm: 7,
          pickup_handover: 8,
          return_handover: 3,
          aftersale: 5,
          overdue: 2
        },
        riskQueue: [
          {
            kind: 'return_overdue',
            orderNo: ' DD-RISK-001 ',
            vehicleName: ' 房车 A ',
            dueAt: ' 2026-07-01T08:00:00.000Z ',
          },
          null
        ]
      })
    ).toEqual({
      statusCounts: {
        all: 120,
        pending: 4,
        paid: 7,
        pickup: 8,
        return: 3,
        completed: 91,
        aftersale: 5
      },
      operationsOverview: [
        {
          key: 'payment_review',
          label: '收款待审核',
          value: 4,
          helper: '线下凭证需先核款，避免未收款交车',
          severity: 'warning',
          targetStatus: 'pending'
        },
        {
          key: 'order_confirm',
          label: '订单待确认',
          value: 7,
          helper: '确认后生成取车交付记录和执行安排',
          severity: 'warning',
          targetStatus: 'paid'
        },
        {
          key: 'pickup_handover',
          label: '取车交付',
          value: 8,
          helper: '按验车表、照片和签收完成交付',
          severity: 'warning',
          targetStatus: 'pickup'
        },
        {
          key: 'return_handover',
          label: '还车回收',
          value: 3,
          helper: '回收检查是发现损伤和费用的第一现场',
          severity: 'warning',
          targetStatus: 'return'
        },
        {
          key: 'aftersale',
          label: '售后风险',
          value: 5,
          helper: '续租、异常、理赔、费用需跟单闭环',
          severity: 'warning',
          targetStatus: 'aftersale'
        },
        {
          key: 'overdue',
          label: '逾期节点',
          value: 2,
          helper: '逾期取车或还车会影响车辆周转和下一单',
          severity: 'danger',
          targetStatus: 'all'
        }
      ],
      riskQueue: [
        {
          orderNo: 'DD-RISK-001',
          title: '还车回收逾期',
          helper: '房车 A 需要确认还车、损伤和费用',
          dueAt: '2026-07-01T08:00:00.000Z',
          severity: 'danger',
          targetStatus: 'return',
          priority: 10
        }
      ]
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

  it('keeps special-offer wrong-return and settlement fields on the normalized order', () => {
    const [order] = normalizeOrderListPayload({ orders: [{
      id: 'order_1',
      orderNo: 'DD1',
      specialOfferId: 'offer_1',
      specialOfferWrongReturn: { actualReturnStoreId: 'wrong_store', transportCents: 50000, transportEvidenceAssetIds: ['asset_1'] },
      specialOfferReturnSettlement: { reason: 'wrong_store', additionalChargeId: 'charge_1', rentalCents: 180000, rentalCreditCents: 120000, scheduledRouteCents: 30000, wrongRouteCents: 40000, transportCents: 50000, amountDueCents: 180000 }
    }] })

    expect(order).toMatchObject({
      specialOfferId: 'offer_1',
      specialOfferWrongReturn: { actualReturnStoreId: 'wrong_store', transportCents: 50000, transportEvidenceAssetIds: ['asset_1'] },
      specialOfferReturnSettlement: { reason: 'wrong_store', additionalChargeId: 'charge_1', rentalCents: 180000, rentalCreditCents: 120000, scheduledRouteCents: 30000, wrongRouteCents: 40000, transportCents: 50000, amountDueCents: 180000 }
    })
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
        archivedAt: null,
        archivedById: null,
        archiveReason: null,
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

  it('keeps archived time, reason, and backend actor snapshot id when normalizing rows', () => {
    expect(
      normalizeOrderListPayload({
        orders: [
          createOrder({
            archivedAt: ' 2026-07-14T02:30:00.000Z ',
            archivedById: ' admin-account-1 ',
            archiveReason: ' 历史订单整理 '
          })
        ]
      })[0]
    ).toMatchObject({
      archivedAt: '2026-07-14T02:30:00.000Z',
      archivedById: 'admin-account-1',
      archiveReason: '历史订单整理'
    })
  })

  it('keeps complete backend archive capabilities and never falls back over explicit false', () => {
    const [terminalOrder, archivedOrder] = normalizeOrderListPayload({
      orders: [
        {
          ...createOrder({
            id: 'terminal-order',
            status: { code: 'completed', name: '已完成' }
          }),
          archiveCapabilities: {
            canArchive: false,
            canUnarchive: false
          }
        },
        {
          ...createOrder({
            id: 'archived-order',
            archivedAt: '2026-07-14T02:30:00.000Z'
          }),
          archiveCapabilities: {
            canArchive: false,
            canUnarchive: false
          }
        }
      ]
    })

    expect(terminalOrder).toMatchObject({
      archiveCapabilities: {
        canArchive: false,
        canUnarchive: false
      }
    })
    expect(archivedOrder).toMatchObject({
      archiveCapabilities: {
        canArchive: false,
        canUnarchive: false
      }
    })
    expect(orderUtils.canArchiveOrder(terminalOrder!)).toBe(false)
    expect(orderUtils.canUnarchiveOrder(archivedOrder!)).toBe(false)
  })

  it('normalizes active, archived, and all list archive filters with active as the default', () => {
    const archiveOptions = (orderListLogic as Record<string, unknown>).ORDER_ARCHIVE_STATUS_OPTIONS
    const normalizeArchiveStatus = (orderListLogic as Record<string, unknown>).normalizeOrderArchiveStatus

    expect(Array.isArray(archiveOptions)).toBe(true)
    expect(typeof normalizeArchiveStatus).toBe('function')
    if (!Array.isArray(archiveOptions) || typeof normalizeArchiveStatus !== 'function') {
      return
    }

    expect(archiveOptions.map((item: any) => item.value)).toEqual(['active', 'archived', 'all'])
    expect(normalizeArchiveStatus(' active ')).toBe('active')
    expect(normalizeArchiveStatus('archived')).toBe('archived')
    expect(normalizeArchiveStatus('all')).toBe('all')
    expect(normalizeArchiveStatus('deleted')).toBe('active')
  })

  it('normalizes backend pagination so every archived page remains reachable', () => {
    const normalizePagination = (orderListLogic as Record<string, unknown>).normalizeOrderListPagination

    expect(typeof normalizePagination).toBe('function')
    if (typeof normalizePagination !== 'function') {
      return
    }

    expect(
      normalizePagination(
        { current: 3, pageSize: 20, total: 145, pages: 8 },
        { current: 1, pageSize: 20, total: 0, pages: 0 },
        20
      )
    ).toEqual({ current: 3, pageSize: 20, total: 145, pages: 8 })
    expect(
      normalizePagination(
        { current: 0, pageSize: Infinity, total: -1, pages: Number.NaN },
        { current: 2, pageSize: 50, total: 80, pages: 2 },
        7
      )
    ).toEqual({ current: 2, pageSize: 50, total: 7, pages: 2 })
  })

  it('renders archive filtering, archive metadata, archive prompt, and restore without delete wording', () => {
    expect(orderListPageSource).toContain('ORDER_ARCHIVE_STATUS_OPTIONS')
    expect(orderListPageSource).toContain('archiveStatus')
    expect(orderListPageSource).toContain('archiveStatus: archiveStatus.value')
    expect(orderListPageSource).toContain('keyword: keyword.value')
    expect(orderListPageSource).toContain('normalizeOrderListSummary')
    expect(orderListPageSource).not.toContain('buildOrderStatusCounts(orders.value)')
    expect(orderListPageSource).not.toContain('buildOrderOperationsOverview(orders.value)')
    expect(orderListPageSource).not.toContain('buildOrderRiskQueue(orders.value)')
    expect(orderListPageSource).toContain('createOrderListLoadTracker')
    expect(orderListPageSource).toContain('normalizeOrderListPagination')
    expect(orderListPageSource).toContain('ElPagination')
    expect(orderListPageSource).toContain('page: pagination.value.current')
    expect(orderListPageSource).toContain('pageSize: pagination.value.pageSize')
    expect(orderListPageSource).toContain('archiveOrder')
    expect(orderListPageSource).toContain('unarchiveOrder')
    expect(orderListPageSource).toContain('ElMessageBox.prompt')
    expect(orderListPageSource).toContain("inputErrorMessage: '请填写归档原因'")
    expect(orderListPageSource).toContain('归档时间')
    expect(orderListPageSource).toContain('归档原因')
    expect(orderListPageSource).toContain('归档人')
    expect(orderListPageSource).toContain('ElTooltip')
    expect(orderListPageSource).toMatch(/await unarchiveOrder\(actionPlan\.orderId\)[\s\S]*?await loadOrders\(\)/)
    expect(orderListPageSource).not.toMatch(/deleteOrder|handleDelete|删除订单/)
  })

  it('trims archive reasons and blocks blank reasons before page requests', () => {
    const buildReasonPlan = (orderUtils as Record<string, unknown>).buildOrderArchiveReasonPlan

    expect(typeof buildReasonPlan).toBe('function')
    if (typeof buildReasonPlan !== 'function') {
      return
    }

    expect(buildReasonPlan('   ')).toEqual({
      status: 'invalid',
      message: '请填写归档原因'
    })
    expect(buildReasonPlan('  历史订单整理  ')).toEqual({
      status: 'ready',
      reason: '历史订单整理'
    })
  })

  it('only allows terminal active orders to archive and archived orders to restore', () => {
    const canArchiveOrder = (orderUtils as Record<string, unknown>).canArchiveOrder
    const canUnarchiveOrder = (orderUtils as Record<string, unknown>).canUnarchiveOrder

    expect(typeof canArchiveOrder).toBe('function')
    expect(typeof canUnarchiveOrder).toBe('function')
    if (typeof canArchiveOrder !== 'function' || typeof canUnarchiveOrder !== 'function') {
      return
    }

    expect(canArchiveOrder(createOrder({ status: { code: 'completed', name: '已完成' } }))).toBe(true)
    expect(canArchiveOrder(createOrder({ status: { code: 'cancelled', name: '已取消' } }))).toBe(true)
    expect(canArchiveOrder(createOrder({ status: { code: 'refunded', name: '已退款' } }))).toBe(true)
    expect(canArchiveOrder(createOrder({ status: { code: 'ready', name: '待取车' } }))).toBe(false)
    expect(
      canArchiveOrder(
        createOrder({
          status: { code: 'completed', name: '已完成' },
          archivedAt: '2026-07-14T02:30:00.000Z'
        })
      )
    ).toBe(false)
    expect(canUnarchiveOrder(createOrder({ archivedAt: '2026-07-14T02:30:00.000Z' }))).toBe(true)
    expect(canUnarchiveOrder(createOrder({ archivedAt: null }))).toBe(false)
  })

  it('maps status tabs to backend order filters and rejects unknown tab keys', () => {
    expect(getOrderWorkStatusCode('all')).toBeUndefined()
    expect(getOrderWorkStatusCode('pending')).toBe('pending')
    expect(getOrderWorkStatusCode('pickup')).toBe('pickup')
    expect(getOrderWorkStatusCode('return')).toBe('return')
    expect(getOrderWorkStatusCode('aftersale')).toBeUndefined()
    expect(normalizeOrderWorkStatusKey(' paid ')).toBe('paid')
    expect(normalizeOrderWorkStatusKey('unknown')).toBe('all')
  })

  it('counts orders by reference-backend style work tabs', () => {
    expect(
      buildOrderStatusCounts([
        createOrder({ id: 'pending', status: { code: 'pending', name: '待付款' } }),
        createOrder({ id: 'paid', status: { code: 'paid', name: '已付款' } }),
        createOrder({ id: 'confirmed', status: { code: 'confirmed', name: '已确认' } }),
        createOrder({ id: 'ready', status: { code: 'ready', name: '待取车' } }),
        createOrder({ id: 'return', status: { code: 'in_use', name: '使用中' } }),
        createOrder({ id: 'done', status: { code: 'completed', name: '已完成' } }),
        createOrder({
          id: 'aftersale',
          status: { code: 'completed', name: '已完成' },
          aftersaleSummary: {
            hasAftersale: true,
            renewals: { total: 0, pendingCount: 0, approvedCount: 0, rejectedCount: 0, latest: null },
            incidents: { total: 1, statusCounts: { reported: 1 }, latest: null },
            resolutions: {
              total: 0,
              statusCounts: {},
              totalApprovedClaimAmount: 0,
              totalCompensationAmount: 0,
              totalDeductGuaranteeAmount: 0,
              latest: null
            },
            expenses: {
              total: 0,
              pendingCount: 0,
              approvedCount: 0,
              rejectedCount: 0,
              approvedAmount: 0,
              taxAmount: 0,
              statusCounts: {},
              latest: null
            },
            guarantees: {
              total: 0,
              frozenAmount: 0,
              deductedAmount: 0,
              releasedAmount: 0,
              statusCounts: {},
              latest: null
            },
            vendorSettlements: {
              total: 0,
              pendingCount: 0,
              confirmedCount: 0,
              paidCount: 0,
              cancelledCount: 0,
              payableAmount: 0,
              paidAmount: 0,
              statusCounts: {},
              latest: null
            }
          }
        })
      ])
    ).toMatchObject({
      all: 7,
      pending: 1,
      paid: 1,
      pickup: 2,
      return: 1,
      completed: 2,
      aftersale: 1
    })
  })

  it('builds an operations overview and risk queue for urgent order work', () => {
    const aftersaleSummary = {
      hasAftersale: true,
      renewals: { total: 0, pendingCount: 0, approvedCount: 0, rejectedCount: 0, latest: null },
      incidents: { total: 1, statusCounts: { reported: 1 }, latest: null },
      resolutions: {
        total: 0,
        statusCounts: {},
        totalApprovedClaimAmount: 0,
        totalCompensationAmount: 0,
        totalDeductGuaranteeAmount: 0,
        latest: null
      },
      expenses: {
        total: 0,
        pendingCount: 0,
        approvedCount: 0,
        rejectedCount: 0,
        approvedAmount: 0,
        taxAmount: 0,
        statusCounts: {},
        latest: null
      },
      guarantees: {
        total: 0,
        frozenAmount: 0,
        deductedAmount: 0,
        releasedAmount: 0,
        statusCounts: {},
        latest: null
      },
      vendorSettlements: {
        total: 0,
        pendingCount: 0,
        confirmedCount: 0,
        paidCount: 0,
        cancelledCount: 0,
        payableAmount: 0,
        paidAmount: 0,
        statusCounts: {},
        latest: null
      }
    }
    const orders = [
      createOrder({
        id: 'proof',
        orderNo: 'DD-PROOF',
        status: { code: 'pending', name: '待付款' },
        paymentSummary: {
          paymentNo: 'PM1',
          paymentMethod: 'bank_transfer',
          paymentStatus: 'pending',
          amount: 1200,
          proofCount: 1,
          latestProofAt: '2026-06-04T08:00:00.000Z',
          reviewStatus: 'pending'
        }
      }),
      createOrder({
        id: 'pickup-overdue',
        orderNo: 'DD-PICKUP',
        status: { code: 'ready', name: '待取车' },
        pickupTime: '2026-06-04T07:30:00.000Z',
        vehicleName: '房车 A'
      }),
      createOrder({
        id: 'return-overdue',
        orderNo: 'DD-RETURN',
        status: { code: 'in_use', name: '使用中' },
        returnTime: '2026-06-04T07:00:00.000Z',
        vehicleName: '房车 B'
      }),
      createOrder({
        id: 'aftersale',
        orderNo: 'DD-AFTER',
        status: { code: 'completed', name: '已完成' },
        aftersaleSummary
      })
    ]

    expect(buildOrderOperationsOverview(orders, new Date('2026-06-04T09:00:00.000Z'))).toMatchObject([
      { key: 'payment_review', value: 1, severity: 'warning' },
      { key: 'order_confirm', value: 0, severity: 'normal' },
      { key: 'pickup_handover', value: 1, severity: 'warning' },
      { key: 'return_handover', value: 1, severity: 'warning' },
      { key: 'aftersale', value: 1, severity: 'warning' },
      { key: 'overdue', value: 2, severity: 'danger' }
    ])
    expect(buildOrderRiskQueue(orders, new Date('2026-06-04T09:00:00.000Z')).map((item) => item.title)).toEqual([
      '还车回收逾期',
      '取车交付逾期',
      '收款凭证待审核',
      '售后事项待跟进'
    ])
  })

  it('derives the primary operation copy from the real order state', () => {
    expect(getOrderPrimaryActionLabel(createOrder({ status: { code: 'pending', name: '待付款' } }))).toBe('等待付款')
    expect(
      getOrderPrimaryActionLabel(
        createOrder({
          status: { code: 'pending', name: '待付款' },
          paymentSummary: {
            paymentNo: 'PM1',
            paymentMethod: 'bank_transfer',
            paymentStatus: 'pending',
            amount: 1200,
            reviewStatus: 'pending'
          }
        })
      )
    ).toBe('确认付款')
    expect(getOrderPrimaryActionLabel(createOrder({ status: { code: 'paid', name: '已付款' } }))).toBe('确认订单')
    expect(getOrderPrimaryActionLabel(createOrder({ status: { code: 'in_use', name: '使用中' } }))).toBe('确认还车')
    expect(getOrderNextStepText(createOrder({ status: { code: 'ready', name: '待取车' } }))).toContain('取车验车')
    const completedOrder = createOrder({ status: { code: 'completed', name: '已完成' }, archivedAt: null })
    const archivedOrder = createOrder({
      status: { code: 'completed', name: '已完成' },
      archivedAt: '2026-07-14T03:30:00.000Z'
    })
    expect(getOrderPrimaryActionLabel(completedOrder)).toBe('查看详情')
    expect(getOrderNextStepText(completedOrder)).toContain('可按需归档')
    expect(getOrderNextStepText(completedOrder)).not.toContain('订单已归档')
    expect(getOrderNextStepText(archivedOrder)).toContain('订单已归档')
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

  it('requires order id before cancel, archive, or unarchive requests', () => {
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

  it('rejects cancel, archive, or unarchive actions that do not match the current order state', () => {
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
        action: 'archive'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单不可归档'
    })

    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({ status: { code: 'completed', name: '已完成' }, archivedAt: null }),
        action: 'unarchive'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单未归档'
    })
  })

  it('builds cancel, archive, and unarchive action plans with the request order id', () => {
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
        order: createOrder({ id: 'order-archive', status: { code: 'cancelled', name: '已取消' } }),
        action: 'archive'
      })
    ).toEqual({
      status: 'ready',
      action: 'archive',
      orderId: 'order-archive',
      orderNo: 'DD202604270101'
    })

    expect(
      buildOrderListActionPlan({
        busyOrderId: '',
        order: createOrder({
          id: 'order-unarchive',
          status: { code: 'completed', name: '已完成' },
          archivedAt: '2026-07-14T02:30:00.000Z'
        }),
        action: 'unarchive'
      })
    ).toEqual({
      status: 'ready',
      action: 'unarchive',
      orderId: 'order-unarchive',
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
