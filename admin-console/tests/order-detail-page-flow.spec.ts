import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { OrderRecord } from '@/api/types'
import * as orderDetailLogic from '@/modules/orders/order-detail-page-logic'
import {
  buildOrderDetailActionPlan,
  buildOrderDetailFulfillmentQuery,
  buildOrderDetailRouteChangePlan,
  buildOrderLifecycleStep,
  buildOrderDecisionPlan,
  canReviewOrderDecision,
  createOrderDetailFulfillmentLoadCoordinator,
  createOrderDetailFulfillmentSnapshot,
  evaluateOrderDetailLoad,
  normalizeOrderDetailPayload,
  normalizeOrderDetailTarget,
  shouldUseHostingFulfillmentLane
} from '@/modules/orders/order-detail-page-logic'

const orderDetailPageSource = fs.readFileSync(
  path.resolve(import.meta.dirname, '../src/modules/orders/pages/OrderDetailPage.vue'),
  'utf8'
)

type OrderDetailActionSnapshot = Readonly<{
  action: 'cancel' | 'archive' | 'unarchive'
  orderId: string
  orderNo: string
}>

type OrderDetailActionCoordinator = {
  run<T>(options: {
    snapshot: OrderDetailActionSnapshot
    execute: () => Promise<T> | T
    onSuccess?: (value: T, snapshot: OrderDetailActionSnapshot) => unknown
    onError?: (error: unknown, snapshot: OrderDetailActionSnapshot) => unknown
    onFinally?: (snapshot: OrderDetailActionSnapshot) => unknown
  }): Promise<'success' | 'stale'>
  invalidate(): void
}

type CreateOrderDetailActionSnapshot = (snapshot: OrderDetailActionSnapshot) => OrderDetailActionSnapshot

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

function createDeferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

describe('order detail page flow guards', () => {
  it('freezes action targets and suppresses stale success and finally writes after switching orders', async () => {
    const createCoordinator = (orderDetailLogic as Record<string, unknown>).createOrderDetailActionCoordinator
    const createSnapshot = (orderDetailLogic as Record<string, unknown>).createOrderDetailActionSnapshot

    expect(typeof createCoordinator).toBe('function')
    expect(typeof createSnapshot).toBe('function')
    if (typeof createCoordinator !== 'function' || typeof createSnapshot !== 'function') {
      return
    }

    const coordinator = (createCoordinator as () => OrderDetailActionCoordinator)()
    const snapshot = (createSnapshot as CreateOrderDetailActionSnapshot)({
      action: 'cancel',
      orderId: 'order-a',
      orderNo: 'DD-A'
    })
    const deferred = createDeferred<string>()
    const writes: string[] = []

    expect(Object.isFrozen(snapshot)).toBe(true)
    expect(snapshot).toEqual({
      action: 'cancel',
      orderId: 'order-a',
      orderNo: 'DD-A'
    })

    const action = coordinator.run({
      snapshot,
      execute: () => deferred.promise,
      onSuccess: (_value, currentSnapshot) => writes.push(`${currentSnapshot.orderNo}:success`),
      onError: (_error, currentSnapshot) => writes.push(`${currentSnapshot.orderNo}:error`),
      onFinally: (currentSnapshot) => writes.push(`${currentSnapshot.orderNo}:finally`)
    })

    coordinator.invalidate()
    deferred.resolve('cancelled')

    await expect(action).resolves.toBe('stale')
    expect(writes).toEqual([])
  })

  it('suppresses stale action errors and finally writes after switching orders', async () => {
    const createCoordinator = (orderDetailLogic as Record<string, unknown>).createOrderDetailActionCoordinator
    const createSnapshot = (orderDetailLogic as Record<string, unknown>).createOrderDetailActionSnapshot

    expect(typeof createCoordinator).toBe('function')
    expect(typeof createSnapshot).toBe('function')
    if (typeof createCoordinator !== 'function' || typeof createSnapshot !== 'function') {
      return
    }

    const coordinator = (createCoordinator as () => OrderDetailActionCoordinator)()
    const snapshot = (createSnapshot as CreateOrderDetailActionSnapshot)({
      action: 'archive',
      orderId: 'order-a',
      orderNo: 'DD-A'
    })
    const deferred = createDeferred<string>()
    const writes: string[] = []

    const action = coordinator.run({
      snapshot,
      execute: () => deferred.promise,
      onSuccess: () => writes.push('success'),
      onError: () => writes.push('error'),
      onFinally: () => writes.push('finally')
    })

    coordinator.invalidate()
    deferred.reject(new Error('stale archive failed'))

    await expect(action).resolves.toBe('stale')
    expect(writes).toEqual([])
  })

  it('lets the current action write and forces a detail refresh after success', async () => {
    const createCoordinator = (orderDetailLogic as Record<string, unknown>).createOrderDetailActionCoordinator
    const createSnapshot = (orderDetailLogic as Record<string, unknown>).createOrderDetailActionSnapshot

    expect(typeof createCoordinator).toBe('function')
    expect(typeof createSnapshot).toBe('function')
    if (typeof createCoordinator !== 'function' || typeof createSnapshot !== 'function') {
      return
    }

    const coordinator = (createCoordinator as () => OrderDetailActionCoordinator)()
    const snapshot = (createSnapshot as CreateOrderDetailActionSnapshot)({
      action: 'unarchive',
      orderId: 'order-b',
      orderNo: 'DD-B'
    })
    const writes: string[] = []
    const refreshes: Array<{ force?: boolean }> = []
    const loadDetail = async (options: { force?: boolean } = {}) => {
      refreshes.push(options)
    }

    const result = await coordinator.run({
      snapshot,
      execute: async () => 'restored',
      onSuccess: async (value, currentSnapshot) => {
        writes.push(`${currentSnapshot.orderNo}:${value}`)
        await loadDetail({ force: true })
      },
      onError: () => writes.push('error'),
      onFinally: (currentSnapshot) => writes.push(`${currentSnapshot.orderNo}:finally`)
    })

    expect(result).toBe('success')
    expect(writes).toEqual(['DD-B:restored', 'DD-B:finally'])
    expect(refreshes).toEqual([{ force: true }])
  })

  it('keeps immutable fulfillment snapshots and prevents an older deferred load from overwriting a newer order', async () => {
    const coordinator = createOrderDetailFulfillmentLoadCoordinator()
    const orderA = createOrder({
      id: 'order-a',
      orderNo: 'DD-A',
      pickupStoreId: 'store-a',
      vehicleId: 'vehicle-a',
      vehicleName: '车辆 A'
    })
    const orderB = createOrder({
      id: 'order-b',
      orderNo: 'DD-B',
      pickupStoreId: 'store-b',
      vehicleId: 'vehicle-b',
      vehicleName: '车辆 B'
    })
    const snapshotA = createOrderDetailFulfillmentSnapshot(orderA)
    const snapshotB = createOrderDetailFulfillmentSnapshot(orderB)
    const deferredA = createDeferred<string>()
    const deferredB = createDeferred<string>()
    const writes: string[] = []
    const settled: string[] = []

    expect(Object.isFrozen(snapshotA)).toBe(true)
    expect(Object.isFrozen(snapshotA.vehicle)).toBe(true)

    const loadA = coordinator.run({
      snapshot: snapshotA,
      load: () => deferredA.promise,
      onSuccess: (value, snapshot) => writes.push(`${snapshot.orderNo}:${value}`),
      onError: (_error, snapshot) => writes.push(`${snapshot.orderNo}:error`),
      onFinally: (snapshot) => settled.push(snapshot.orderNo)
    })
    const loadB = coordinator.run({
      snapshot: snapshotB,
      load: () => deferredB.promise,
      onSuccess: (value, snapshot) => writes.push(`${snapshot.orderNo}:${value}`),
      onError: (_error, snapshot) => writes.push(`${snapshot.orderNo}:error`),
      onFinally: (snapshot) => settled.push(snapshot.orderNo)
    })

    deferredB.resolve('loaded-b')
    await loadB
    deferredA.resolve('loaded-a')
    await loadA

    expect(writes).toEqual(['DD-B:loaded-b'])
    expect(settled).toEqual(['DD-B'])
  })

  it('ignores stale fulfillment load errors and their finally writes', async () => {
    const coordinator = createOrderDetailFulfillmentLoadCoordinator()
    const deferredA = createDeferred<string>()
    const deferredB = createDeferred<string>()
    const writes: string[] = []
    const settled: string[] = []
    const snapshotA = createOrderDetailFulfillmentSnapshot(createOrder({ orderNo: 'DD-A' }))
    const snapshotB = createOrderDetailFulfillmentSnapshot(createOrder({ orderNo: 'DD-B' }))

    const loadA = coordinator.run({
      snapshot: snapshotA,
      load: () => deferredA.promise,
      onSuccess: () => writes.push('A:success'),
      onError: () => writes.push('A:error'),
      onFinally: () => settled.push('A')
    })
    const loadB = coordinator.run({
      snapshot: snapshotB,
      load: () => deferredB.promise,
      onSuccess: () => writes.push('B:success'),
      onError: () => writes.push('B:error'),
      onFinally: () => settled.push('B')
    })

    deferredB.resolve('loaded-b')
    await loadB
    deferredA.reject(new Error('stale A failed'))
    await loadA

    expect(writes).toEqual(['B:success'])
    expect(settled).toEqual(['B'])
  })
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

  it('keeps archived time, reason, and backend actor snapshot id in detail payloads', () => {
    expect(
      normalizeOrderDetailPayload(
        createOrder({
          archivedAt: ' 2026-07-14T03:30:00.000Z ',
          archivedById: ' admin-account-2 ',
          archiveReason: ' 已退款订单归档 '
        })
      )
    ).toMatchObject({
      archivedAt: '2026-07-14T03:30:00.000Z',
      archivedById: 'admin-account-2',
      archiveReason: '已退款订单归档'
    })
  })

  it('renders archive metadata, archive prompt, and restore without delete wording', () => {
    expect(orderDetailPageSource).toContain('archiveOrder')
    expect(orderDetailPageSource).toContain('unarchiveOrder')
    expect(orderDetailPageSource).toContain('buildOrderArchiveReasonPlan')
    expect(orderDetailPageSource).toContain('ElMessageBox.prompt')
    expect(orderDetailPageSource).toContain("inputErrorMessage: '请填写归档原因'")
    expect(orderDetailPageSource).toContain('归档时间')
    expect(orderDetailPageSource).toContain('归档原因')
    expect(orderDetailPageSource).toContain('归档人')
    expect(orderDetailPageSource).toContain('恢复订单')
    expect(orderDetailPageSource).toContain('ElTooltip')
    expect(orderDetailPageSource).toContain('createOrderDetailActionCoordinator')
    expect(orderDetailPageSource).toContain('createOrderDetailActionSnapshot')
    expect(orderDetailPageSource).toContain('detailActionCoordinator.run')
    expect(orderDetailPageSource).toContain('await loadDetail({ force: true })')
    expect(orderDetailPageSource).toMatch(/detailActionCoordinator\.invalidate\(\)[\s\S]{0,160}?busy\.value = false/)
    expect(orderDetailPageSource.match(/runOrderDetailAction\(\{/g)).toHaveLength(3)
    expect(orderDetailPageSource).not.toMatch(/deleteOrder|handleDelete|删除订单/)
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

  it('requires loaded detail and order id before cancel, archive, or unarchive requests', () => {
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

  it('rejects cancel, archive, or unarchive actions that do not match the current detail state', () => {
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
        action: 'archive'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单不可归档'
    })

    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({ status: { code: 'completed', name: '已完成' }, archivedAt: null }),
        action: 'unarchive'
      })
    ).toEqual({
      status: 'not_allowed',
      message: '当前订单未归档'
    })
  })

  it('builds cancel, archive, and unarchive action plans with the request order id', () => {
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
        detail: createOrder({ id: 'order-archive', status: { code: 'completed', name: '已完成' } }),
        action: 'archive'
      })
    ).toEqual({
      status: 'ready',
      action: 'archive',
      orderId: 'order-archive',
      orderNo: 'DD202604270201'
    })

    expect(
      buildOrderDetailActionPlan({
        busy: false,
        detail: createOrder({
          id: 'order-unarchive',
          status: { code: 'refunded', name: '已退款' },
          archivedAt: '2026-07-14T03:30:00.000Z'
        }),
        action: 'unarchive'
      })
    ).toEqual({
      status: 'ready',
      action: 'unarchive',
      orderId: 'order-unarchive',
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

  it('builds the next rental lifecycle step from the real order status', () => {
    expect(
      buildOrderLifecycleStep(
        createOrder({
          status: {
            code: 'confirmed',
            name: '已确认'
          }
        })
      )
    ).toEqual({
      currentStatus: 'confirmed',
      currentLabel: '已确认',
      nextLabel: '补录执行人并准备交车',
      helper: '订单已确认，现场执行记录承接具体交车人员、车辆交接和验车证据。',
      severity: 'primary'
    })

    const returnStep = buildOrderLifecycleStep(
      createOrder({
        status: {
          code: 'in_use',
          name: '使用中'
        }
      })
    )

    expect(returnStep).toMatchObject({
      currentStatus: 'in_use',
      nextLabel: '办理还车回收验车'
    })
    expect(returnStep.helper).toContain('完成订单')
    expect(returnStep.helper).toContain('按需归档')
    expect(returnStep.helper).not.toContain('完成后进入归档')
  })

  it('points paid orders with unconfirmed transfer payment back to finance confirmation', () => {
    expect(
      buildOrderLifecycleStep(
        createOrder({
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
          }
        })
      )
    ).toEqual({
      currentStatus: 'paid',
      currentLabel: '已支付',
      nextLabel: '财务资金确认款项',
      helper: '订单支付尚未完成财务资金确认，请先到财务资金的支付审核确认款项，再进行订单确认或拒单',
      severity: 'warning'
    })
  })
})
