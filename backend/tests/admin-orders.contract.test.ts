import bcrypt from 'bcryptjs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { finalizeSpecialOfferReturn } from '../src/services/special-offer-settlement.js'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { expireDeliveryAdditionalCharges } from '../src/services/order-timeout-worker.js'

const ORDER_NO = 'ADMIN_DELETE_DISABLED_ORDER'
const UNKNOWN_ORDER_ID = 'unknown-admin-delete-disabled-order'
const ARCHIVE_ORDER_PREFIX = 'ADMIN_ARCHIVE_CONTRACT_'
const ARCHIVE_STORE_OPERATOR_PHONE = '13955550998'
const ARCHIVE_STORE_ROLE = {
  id: 902,
  code: 'contract_archive_store_operator',
  name: '订单归档门店测试角色',
  type: 'admin'
}

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let adminAccountId = ''
let archiveStoreOperatorToken = ''
let archiveStoreOperatorId = ''
let customerAccountId = ''
let archiveFixtureSequence = 0

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      token: expect.any(String)
    }
  })
  return response.json().data.token as string
}

async function cleanupOrderFixture() {
  const orders = await app.prisma.order.findMany({
    where: {
      OR: [
        { orderNo: ORDER_NO },
        { orderNo: { startsWith: ARCHIVE_ORDER_PREFIX } }
      ]
    },
    select: {
      id: true,
      orderNo: true
    }
  })

  if (orders.length === 0) {
    return
  }

  const orderIds = orders.map((order) => order.id)
  const orderNos = orders.map((order) => order.orderNo)
  const tasks = await app.prisma.fulfillmentTask.findMany({
    where: { orderId: { in: orderIds } },
    select: { id: true }
  })
  const taskIds = tasks.map((task) => task.id)

  if (taskIds.length > 0) {
    await app.prisma.fulfillmentTaskCompletionResult.deleteMany({
      where: { taskId: { in: taskIds } }
    })
    await app.prisma.fulfillmentTaskLog.deleteMany({
      where: { taskId: { in: taskIds } }
    })
  }

  await app.prisma.adminAuditLog.deleteMany({
    where: {
      targetType: 'order',
      targetId: { in: orderIds }
    }
  })
  await app.prisma.transferProof.deleteMany({
    where: { orderNo: { in: orderNos } }
  })
  await app.prisma.orderIncidentReport.deleteMany({
    where: { orderId: { in: orderIds } }
  })
  await app.prisma.paymentRefund.deleteMany({ where: { orderId: { in: orderIds } } })
  await app.prisma.orderCancellationSettlement.deleteMany({ where: { orderId: { in: orderIds } } })
  await app.prisma.rentalAdditionalCharge.deleteMany({ where: { orderId: { in: orderIds } } })
  await app.prisma.payment.deleteMany({
    where: { orderId: { in: orderIds } }
  })
  await app.prisma.fulfillmentTask.deleteMany({
    where: { orderId: { in: orderIds } }
  })
  await app.prisma.orderStatusLog.deleteMany({
    where: { orderId: { in: orderIds } }
  })
  await app.prisma.vehicleLock.deleteMany({
    where: { orderNo: { in: orderNos } }
  })
  await app.prisma.order.deleteMany({
    where: { id: { in: orderIds } }
  })
}

async function cleanupArchiveStoreOperatorFixture() {
  const account = await app.prisma.account.findUnique({
    where: { phone: ARCHIVE_STORE_OPERATOR_PHONE },
    select: { id: true }
  })

  if (account) {
    await app.prisma.session.deleteMany({ where: { accountId: account.id } })
    await app.prisma.adminAuditLog.deleteMany({ where: { actorId: account.id } })
    await app.prisma.account.delete({ where: { id: account.id } })
  }

  await app.prisma.adminRolePermission.deleteMany({
    where: { roleCode: ARCHIVE_STORE_ROLE.code }
  })
}

async function createArchiveStoreOperatorFixture() {
  await cleanupArchiveStoreOperatorFixture()
  const passwordHash = await bcrypt.hash('Passw0rd!', 4)

  await app.prisma.adminRolePermission.create({
    data: {
      roleCode: ARCHIVE_STORE_ROLE.code,
      roleName: ARCHIVE_STORE_ROLE.name,
      roleType: ARCHIVE_STORE_ROLE.type,
      permissions: ['orders.archive', 'orders.view', 'orders.detail', 'orders.amount.adjust', 'orders.decision.review', 'fulfillment.dispatch']
    }
  })

  const account = await app.prisma.account.create({
    data: {
      phone: ARCHIVE_STORE_OPERATOR_PHONE,
      passwordHash,
      nickname: '订单归档门店测试账号',
      userType: 'staff',
      staffScope: 'store',
      status: 'active',
      roles: [ARCHIVE_STORE_ROLE],
      staffStores: { create: ['store_hz_001', 'store_hz_002', 'store_sh_001'].map(storeId => ({ storeId })) }
    }
  })

  archiveStoreOperatorId = account.id
  archiveStoreOperatorToken = await login(ARCHIVE_STORE_OPERATOR_PHONE)
}

async function setArchiveStoreOperatorScope(storeId: string) {
  const response = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace',
    headers: { authorization: `Bearer ${archiveStoreOperatorToken}` }, payload: { storeId } })
  expect(response.statusCode, response.body).toBe(200)
}

async function createArchiveOrderFixture(options: {
  status: string
  vehicleId?: string
  contactName?: string
  contactPhone?: string
  pickupTime?: Date
  returnTime?: Date
  pickupStoreId?: string
  returnStoreId?: string
  archivedAt?: Date | null
  archivedById?: string | null
  archiveReason?: string | null
  customerHiddenAt?: Date | null
  createdAt?: Date
  withChildren?: boolean
}) {
  archiveFixtureSequence += 1
  const suffix = archiveFixtureSequence.toString().padStart(3, '0')
  const orderNo = `${ARCHIVE_ORDER_PREFIX}${suffix}`
  const order = await app.prisma.order.create({
    data: {
      orderNo,
      accountId: customerAccountId,
      vehicleId: options.vehicleId ?? 'vehicle_001',
      pickupStoreId: options.pickupStoreId ?? 'store_hz_001',
      returnStoreId: options.returnStoreId ?? 'store_hz_002',
      pickupTime: options.pickupTime ?? new Date('2026-07-20T10:00:00.000Z'),
      returnTime: options.returnTime ?? new Date('2026-07-22T10:00:00.000Z'),
      status: options.status,
      totalAmount: 240000,
      actualAmount: 240000,
      insuranceType: 'basic',
      remarks: 'admin archive contract fixture',
      contactName: options.contactName ?? 'Admin Archive Contract User',
      contactPhone: options.contactPhone ?? '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-ADMIN-ARCHIVE-CONTRACT',
      customerHiddenAt: options.customerHiddenAt ?? null,
      archivedAt: options.archivedAt ?? null,
      archivedById: options.archivedAt ? (options.archivedById ?? adminAccountId) : null,
      archiveReason: options.archivedAt ? (options.archiveReason ?? 'seeded archive reason') : null,
      createdAt: options.createdAt
    }
  })

  if (options.withChildren) {
    await Promise.all([
      app.prisma.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: order.status,
          message: 'archive contract status log'
        }
      }),
      app.prisma.payment.create({
        data: {
          paymentNo: `ADMINARCHPAY${suffix}`,
          orderId: order.id,
          orderNo,
          paymentMethod: 'wechat',
          amount: order.actualAmount,
          status: 'success',
          paidAt: new Date('2026-07-19T10:00:00.000Z')
        }
      }),
      app.prisma.vehicleLock.create({
        data: {
          vehicleId: order.vehicleId,
          accountId: order.accountId,
          orderNo,
          startDate: order.pickupTime,
          endDate: order.returnTime,
          expiresAt: order.returnTime,
          lockType: 'customer_order',
          reason: 'archive contract vehicle lock'
        }
      }),
      app.prisma.fulfillmentTask.create({
        data: {
          taskNo: `ADMINARCHTASK${suffix}`,
          orderId: order.id,
          taskType: 'return',
          status: 'completed',
          lastNote: 'archive contract fulfillment task'
        }
      })
    ])
  }

  return order
}

async function snapshotArchiveProtectedChildren(orderId: string, orderNo: string) {
  const [statusLogs, payments, vehicleLocks, fulfillmentTasks] = await Promise.all([
    app.prisma.orderStatusLog.findMany({
      where: { orderId },
      select: { status: true, message: true },
      orderBy: { id: 'asc' }
    }),
    app.prisma.payment.findMany({
      where: { orderId },
      select: { paymentNo: true, orderNo: true, amount: true, status: true },
      orderBy: { paymentNo: 'asc' }
    }),
    app.prisma.vehicleLock.findMany({
      where: { orderNo },
      select: { orderNo: true, releasedAt: true, reason: true },
      orderBy: { id: 'asc' }
    }),
    app.prisma.fulfillmentTask.findMany({
      where: { orderId },
      select: { taskNo: true, taskType: true, status: true, assigneeId: true },
      orderBy: { taskNo: 'asc' }
    })
  ])

  return { statusLogs, payments, vehicleLocks, fulfillmentTasks }
}

async function postArchive(
  identifier: string,
  payload: Record<string, unknown> | undefined,
  token = adminToken
) {
  return app.inject({
    method: 'POST',
    url: `/api/admin/v1/orders/${encodeURIComponent(identifier)}/archive`,
    headers: {
      authorization: `Bearer ${token}`
    },
    payload
  })
}

async function postUnarchive(identifier: string, token = adminToken) {
  return app.inject({
    method: 'POST',
    url: `/api/admin/v1/orders/${encodeURIComponent(identifier)}/unarchive`,
    headers: {
      authorization: `Bearer ${token}`
    }
  })
}

async function withTestTimeout<T>(promise: Promise<T>, message: string, timeoutMs = 3000) {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error(message)), timeoutMs)
      })
    ])
  } finally {
    if (timeout) {
      clearTimeout(timeout)
    }
  }
}

async function runConcurrentArchiveStateRequests(
  orderId: string,
  requestFactories: [
    () => ReturnType<typeof postArchive>,
    () => ReturnType<typeof postArchive>
  ]
) {
  const originalTransaction = app.prisma.$transaction
  const runOriginalTransaction = originalTransaction.bind(app.prisma)
  let transactionSpy: { mockRestore: () => void } | null = null
  let rowLockTransaction: Promise<unknown> | null = null
  const pendingRequests: ReturnType<typeof postArchive>[] = []
  const updateManyCounts: number[] = []
  let zeroCountRereads = 0
  let releaseRowLock = () => {}
  let signalRowLocked = () => {}
  let signalBothUpdateManyStarted = () => {}
  const rowLocked = new Promise<void>((resolve) => {
    signalRowLocked = resolve
  })
  const rowLockRelease = new Promise<void>((resolve) => {
    releaseRowLock = resolve
  })
  const bothUpdateManyStarted = new Promise<void>((resolve) => {
    signalBothUpdateManyStarted = resolve
  })

  try {
    rowLockTransaction = (runOriginalTransaction as any)(async (tx: any) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Order\` WHERE \`id\` = ${orderId} FOR UPDATE`
      signalRowLocked()
      await rowLockRelease
    })
    await withTestTimeout(rowLocked, 'timed out acquiring the admin order row lock')

    let updateManyCallCount = 0
    transactionSpy = vi.spyOn(app.prisma, '$transaction').mockImplementation(((input: unknown, options?: unknown) => {
      if (typeof input !== 'function') {
        return (runOriginalTransaction as any)(input, options)
      }

      return (runOriginalTransaction as any)(async (tx: object) => {
        let latestUpdateManyCount: number | null = null
        const transactionProxy = new Proxy(tx, {
          get(target, property) {
            if (property === 'order') {
              const orderModel = Reflect.get(target, property, target) as object
              return new Proxy(orderModel, {
                get(model, method) {
                  const delegate = Reflect.get(model, method, model)
                  if (method === 'updateMany') {
                    return async (...args: unknown[]) => {
                      updateManyCallCount += 1
                      if (updateManyCallCount === 2) {
                        signalBothUpdateManyStarted()
                      }
                      const result = await Reflect.apply(delegate, model, args) as { count: number }
                      latestUpdateManyCount = result.count
                      updateManyCounts.push(result.count)
                      return result
                    }
                  }
                  if (method === 'findFirst') {
                    return async (...args: unknown[]) => {
                      if (latestUpdateManyCount === 0) {
                        zeroCountRereads += 1
                      }
                      return Reflect.apply(delegate, model, args)
                    }
                  }
                  return delegate
                }
              })
            }
            return Reflect.get(target, property, target)
          }
        })
        return (input as (client: object) => unknown)(transactionProxy)
      }, options)
    }) as any)

    const firstRequest = requestFactories[0]()
    pendingRequests.push(firstRequest)
    const secondRequest = requestFactories[1]()
    pendingRequests.push(secondRequest)

    await withTestTimeout(
      bothUpdateManyStarted,
      'concurrent admin archive state requests did not both reach order.updateMany'
    )
    releaseRowLock()
    await rowLockTransaction

    const responses = await withTestTimeout(
      Promise.all(pendingRequests),
      'concurrent admin archive state requests did not settle'
    )
    expect([...updateManyCounts].sort()).toEqual([0, 1])
    expect(zeroCountRereads).toBe(1)
    return responses
  } finally {
    releaseRowLock()
    if (rowLockTransaction) {
      await Promise.allSettled([rowLockTransaction])
    }
    await Promise.allSettled(pendingRequests)
    transactionSpy?.mockRestore()
    app.prisma.$transaction = originalTransaction
  }
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const databaseName = new URL(process.env.TEST_DATABASE_URL ?? 'mysql://localhost/').pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_/)
  const identity = await app.inject({
    method: 'GET', url: '/ready/identity',
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN ?? '' }
  })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(databaseName)
  adminToken = await login('13900000000')

  const [customer, admin] = await Promise.all([
    app.prisma.account.findUnique({
      where: { phone: '13800000000' },
      select: { id: true }
    }),
    app.prisma.account.findUnique({
      where: { phone: '13900000000' },
      select: { id: true }
    })
  ])

  if (!customer) {
    throw new Error('seeded customer account missing')
  }
  if (!admin) {
    throw new Error('seeded pc admin account missing')
  }
  customerAccountId = customer.id
  adminAccountId = admin.id
  await createArchiveStoreOperatorFixture()
})

beforeEach(async () => {
  await cleanupOrderFixture()
  await setArchiveStoreOperatorScope('store_hz_001')
})

afterEach(async () => {
  await cleanupOrderFixture()
})

afterAll(async () => {
  await cleanupOrderFixture()
  await cleanupArchiveStoreOperatorFixture()
  await app.close()
})

describe('admin orders contract', () => {
  it.each([0, 8000])('特惠错还兼逾期，券抵扣 %i 分，费率变化和并发重试不重复补款', async discount => {
    const vehicle = await app.prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, select: { storeId: true, status: true } })
    const order = await createArchiveOrderFixture({ status: 'in_use' })
    const paid = 120000 - discount
    await app.prisma.order.update({ where: { id: order.id }, data: { totalAmount: 120000, actualAmount: paid, pricingSnapshot: { couponDiscountCents: discount, specialOffer: {
      packageFeeCents: 120000, packagePaidCents: paid, originalRouteFeeCents: 30000,
      originalRouteFee: { perKmFeeCents: 150, distanceKm: 200, amountCents: 30000 },
      ordinaryPricingBasis: { vehicleId: order.vehicleId, brandModelProfileId: 'contract-model', cityId: 'contract-city', cityName: '杭州', basePriceCents: 60000, frozenDailyPriceCents: 60000, rules: [] }
    } } } })
    await app.prisma.payment.create({ data: { orderId: order.id, orderNo: order.orderNo,
      paymentNo: `${order.orderNo}-special`, paymentMethod: 'wechat', amount: paid, status: 'success' } })
    const url = `/api/admin/v1/orders/${order.id}/special-offer`
    const headers = { authorization: `Bearer ${adminToken}` }
    const returnTask = await app.prisma.fulfillmentTask.create({ data: { orderId: order.id, taskNo: `${order.orderNo}-return`, taskType: 'return', status: 'pending' } })
    const boundary = 'special-offer-transport-proof'
    const uploaded = await app.inject({
      method: 'POST', url: `/api/admin/v1/fulfillment/tasks/${returnTask.id}/evidence/upload`,
      headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="transport.png"\r\nContent-Type: image/png\r\n\r\n`),
        Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
        Buffer.from(`\r\n--${boundary}--\r\n`)
      ])
    })
    expect(uploaded.statusCode, uploaded.body).toBe(200)
    const evidence = uploaded.json().data
    expect(evidence).toMatchObject({ id: expect.any(String), publicPath: '' })
    const payload = { actualReturnStoreId: 'store_sh_001', actualReturnedAt: '2026-07-22T11:00:00.000Z', transportCents: 50000, transportEvidenceAssetIds: [evidence.id], note: '现场确认车辆错还' }
    const category = 'store_fee'
    const originalFee = await app.prisma.systemConfig.findUnique({ where: { category } })
    const destination = await app.prisma.store.findUniqueOrThrow({ where: { id: order.returnStoreId }, select: { supportsCrossStoreReturn: true } })
    const value = { perKmFeeCents: 200 }
    await app.prisma.systemConfig.upsert({ where: { category }, create: { category, value }, update: { value } })
    await app.prisma.store.update({ where: { id: order.returnStoreId }, data: { supportsCrossStoreReturn: false } })
    const mapKey = await app.prisma.mapKey.create({ data: { name: '特惠跨城契约', key: 'special-offer-route-test-key', status: 'healthy' } })
    const routes: URL[] = []
    const fetcher = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const route = new URL(String(input))
      if (route.origin !== 'https://apis.map.qq.com' || route.pathname !== '/ws/direction/v1/driving/') throw new Error('Unexpected external request')
      routes.push(route)
      return Response.json({ status: 0, result: { routes: [{ distance: 200000 }] } })
    })
    try {
      const denied = await app.inject({ method: 'POST', url: `${url}/wrong-return`, headers, payload: { ...payload, actualReturnStoreId: order.returnStoreId } })
      expect(denied.statusCode).toBe(400)
      const missingEvidence = await app.inject({ method: 'POST', url: `${url}/wrong-return`, headers, payload: { ...payload, transportEvidenceAssetIds: [] } })
      expect(missingEvidence.statusCode, missingEvidence.body).toBe(400)
      expect(missingEvidence.json().message).toContain('运输费用凭证')
      const record = await app.inject({ method: 'POST', url: `${url}/wrong-return`, headers, payload })
      expect(record.statusCode, record.body).toBe(200)
      expect(record.json().data).toMatchObject({ actualReturnStoreId: payload.actualReturnStoreId, wrongRouteCents: 40000,
        wrongRoutePricing: { pickupStoreId: payload.actualReturnStoreId, returnStoreId: order.returnStoreId } })
      expect(await app.prisma.fileAssetReference.findFirst({ where: { assetId: evidence.id, ownerId: order.id } })).toMatchObject({
        ownerType: 'order', field: 'wrongReturnTransport', visibility: 'private'
      })
      const [from, to] = await Promise.all([payload.actualReturnStoreId, order.returnStoreId].map(id =>
        app.prisma.store.findUniqueOrThrow({ where: { id } })))
      expect(routes[0]?.searchParams.get('from')).toBe(`${from!.latitude},${from!.longitude}`)
      expect(routes[0]?.searchParams.get('to')).toBe(`${to!.latitude},${to!.longitude}`)
      const requestsBeforeRetry = fetcher.mock.calls.length
      await app.prisma.systemConfig.update({ where: { category }, data: { value: { perKmFeeCents: 300 } } })
      fetcher.mockRejectedValue(new Error('地图暂不可用'))
      const repeated = await app.inject({ method: 'POST', url: `${url}/wrong-return`, headers, payload })
      expect(repeated.statusCode, repeated.body).toBe(200)
      expect(repeated.json().data).toEqual(record.json().data)
      expect(fetcher).toHaveBeenCalledTimes(requestsBeforeRetry)
      expect(await app.prisma.order.findUnique({ where: { id: order.id } })).toMatchObject({ status: 'suspended', returnStoreId: order.returnStoreId })
      expect(await app.prisma.vehicle.findUnique({ where: { id: order.vehicleId } })).toMatchObject({ storeId: payload.actualReturnStoreId, status: 'maintenance' })
      const transfer = await app.inject({ method: 'POST', url: `${url}/transfer-complete`, headers, payload: { note: '车辆已送达指定门店' } })
      expect(transfer.statusCode, transfer.body).toBe(200)
      expect(await app.prisma.order.findUnique({ where: { id: order.id } })).toMatchObject({ status: 'in_use', returnStoreId: order.returnStoreId })
      expect(await app.prisma.vehicle.findUnique({ where: { id: order.vehicleId } })).toMatchObject({ storeId: order.returnStoreId, status: 'maintenance' })
      const finalize = () => app.prisma.$transaction(tx => finalizeSpecialOfferReturn(tx, order.id, new Date()))
      const [chargeId, concurrentId] = await Promise.all([finalize(), finalize()])
      expect(concurrentId).toBe(chargeId)
      expect(chargeId).toEqual(expect.any(String))
      expect(await finalize()).toBe(chargeId)
      expect(await app.prisma.rentalAdditionalCharge.findMany({ where: { orderId: order.id } })).toMatchObject([
        { id: chargeId, amount: 180000 + discount, reason: '特惠订单错还重算补款' }
      ])
      expect(await app.prisma.order.findUnique({ where: { id: order.id } })).toMatchObject({ pricingSnapshot: {
        specialOfferReturnSettlement: { reason: 'wrong_store', actualReturnedAt: payload.actualReturnedAt,
          rentalCents: 180000, rentalCreditCents: paid, scheduledRouteCents: 30000, wrongRouteCents: 40000, transportCents: 50000, amountDueCents: 180000 + discount }
      } })
    } finally {
      fetcher.mockRestore()
      await app.prisma.mapKey.delete({ where: { id: mapKey.id } })
      await app.prisma.fileAssetReference.deleteMany({ where: { assetId: evidence.id, ownerId: order.id } })
      await app.prisma.fileAsset.delete({ where: { id: evidence.id } })
      await app.prisma.store.update({ where: { id: order.returnStoreId }, data: destination })
      if (originalFee) await app.prisma.systemConfig.update({ where: { category }, data: { value: { ...originalFee.value as object } } })
      else await app.prisma.systemConfig.delete({ where: { category } })
      await app.prisma.rentalAdditionalCharge.deleteMany({ where: { orderId: order.id } })
      await app.prisma.vehicle.update({ where: { id: order.vehicleId }, data: vehicle })
    }
  })
  it('rejects out-of-scope PC amount adjustments, inventory decisions and vehicle changes', async () => {
    const pending = await createArchiveOrderFixture({ status: 'pending' })
    const ready = await createArchiveOrderFixture({ status: 'ready' })
    await setArchiveStoreOperatorScope('store_sh_001')
    const headers = { authorization: `Bearer ${archiveStoreOperatorToken}` }
    const prefix = '/api/admin/v1/orders'
    expect((await app.inject({ method: 'PATCH', url: `${prefix}/${pending.id}/amount`, headers,
      payload: { actualAmount: 2300, reason: '门店改价测试' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: `${prefix}/${pending.id}/decision`, headers,
      payload: { action: 'reject', reason: '门店库存测试' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'PUT', url: `${prefix}/${ready.id}/fulfillment-vehicle`, headers,
      payload: { vehicleId: 'vehicle_001' } })).statusCode).toBe(404)
    await setArchiveStoreOperatorScope('store_hz_002')
    const sharedOrder = await app.inject({ method: 'GET', url: `${prefix}/${pending.id}`, headers })
    expect(sharedOrder.statusCode, sharedOrder.body).toBe(200)
    expect(sharedOrder.json().data).toMatchObject({ id: pending.id, canReviewInventory: false, canChangeDeliveryVehicle: false })
    expect((await app.inject({ method: 'POST', url: `${prefix}/${pending.id}/decision`, headers,
      payload: { action: 'reject', reason: '仅取车门店可确认库存' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'PUT', url: `${prefix}/${ready.id}/fulfillment-vehicle`, headers,
      payload: { vehicleId: 'vehicle_001' } })).statusCode).toBe(404)
    expect(await app.prisma.order.findUniqueOrThrow({ where: { id: pending.id } })).toMatchObject({ status: 'pending', actualAmount: 240000 })
    expect(await app.prisma.fulfillmentTask.count({ where: { orderId: ready.id } })).toBe(0)
  })

  it('limits PC cancellation to the order stores for a store operator', async () => {
    const order = await createArchiveOrderFixture({ status: 'pending' })
    const detail = () => app.inject({ method: 'GET', url: `/api/admin/v1/orders/${order.orderNo}`,
      headers: { authorization: `Bearer ${archiveStoreOperatorToken}` } })
    const cancel = () => app.inject({ method: 'POST', url: `/api/admin/v1/orders/${order.orderNo}/cancel`,
      headers: { authorization: `Bearer ${archiveStoreOperatorToken}` }, payload: { reason: '门店范围测试' } })
    await setArchiveStoreOperatorScope('store_sh_001')
    expect((await detail()).statusCode).toBe(404)
    expect((await cancel()).statusCode).toBe(404)
    expect((await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('pending')
    await setArchiveStoreOperatorScope('store_hz_001')
    expect((await detail()).statusCode).toBe(200)
    expect((await cancel()).statusCode).toBe(200)
    expect((await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('cancelled')
  })

  it('gates PC cancellation by rental status and allows retry without changing the outcome', async () => {
    const cancel = (id: string) => app.inject({
      method: 'POST', url: `/api/admin/v1/orders/${id}/cancel`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '管理端取消门禁检查' }
    })
    for (const status of ['in_use', 'suspended', 'settled_pending_payment', 'completed', 'refunded', 'unknown_fixture']) {
      const order = await createArchiveOrderFixture({ status })
      expect((await cancel(order.id)).statusCode, status).toBe(409)
      expect((await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe(status)
      expect(await app.prisma.orderCancellationSettlement.count({ where: { orderId: order.id } })).toBe(0)
    }
    const order = await createArchiveOrderFixture({ status: 'pending' })
    expect((await cancel(order.orderNo)).json().data).toMatchObject({ status: 'cancelled', orderNo: order.orderNo })
    expect((await cancel(order.id)).json().data).toMatchObject({ status: 'cancelled', orderNo: order.orderNo })
    expect(await app.prisma.paymentRefund.count({ where: { orderId: order.id } })).toBe(0)
  })

  it.each(['ordinary', 'special-customer', 'special-platform'] as const)('refunds a %s cancellation through the original bank channel', async (scenario) => {
    const order = await createArchiveOrderFixture({ status: 'ready', withChildren: true,
      pickupTime: new Date(Date.now() + 5 * 86400000), returnTime: new Date(Date.now() + 7 * 86400000) })
    await app.prisma.order.update({ where: { id: order.id }, data: { commissionFeeSnapshot: [{ id: 'rental_fee', amountCents: order.actualAmount }] } })
    const packagePaidCents = 120000
    if (scenario !== 'ordinary') {
      await app.prisma.order.update({ where: { id: order.id }, data: { specialOfferId: 'offer_hz_qdh_3d',
        pricingSnapshot: { specialOffer: { packagePaidCents } } } })
    }
    await app.prisma.payment.updateMany({ where: { orderId: order.id }, data: { paymentMethod: 'bank_transfer' } })
    if (scenario !== 'special-platform') {
      const customerToken = await login('13800000000')
      const request = await app.inject({ method: 'POST', url: `/api/v1/orders/${order.id}/cancel`,
        headers: { authorization: `Bearer ${customerToken}` }, payload: { reason: '申请取消测试' } })
      expect(request.statusCode).toBe(200)
      expect(request.json().data).toMatchObject({ status: 'ready', cancellationRequestStatus: 'pending' })
    }
    expect(await app.prisma.paymentRefund.count({ where: { orderId: order.id } })).toBe(0)
    const headers = { authorization: `Bearer ${adminToken}` }
    const approve = () => app.inject({ method: 'POST', url: `/api/admin/v1/orders/${order.id}/cancel`, headers, payload: {} })
    const approved = await approve()
    expect(approved.statusCode).toBe(200)
    expect(approved.json().data).toMatchObject({ status: 'cancelled', cashRefundStatus: 'pending' })
    if (scenario !== 'special-platform') expect(approved.json().data.cancellationRequestStatus).toBe('approved')
    expect((await approve()).statusCode).toBe(200)
    const refunds = await app.prisma.paymentRefund.findMany({ where: { orderId: order.id } })
    expect(refunds).toHaveLength(1)
    expect(refunds[0]).toMatchObject({ status: 'pending', settlementId: expect.any(String) })
    if (scenario === 'special-customer') expect(refunds[0].amount).toBe(order.actualAmount - packagePaidCents)
    if (scenario === 'special-platform') expect(refunds[0].amount).toBe(order.actualAmount)
    expect(await app.prisma.vehicleLock.count({ where: { orderNo: order.orderNo, releasedAt: null } })).toBe(0)
    const review = (reference?: string) => app.inject({ method: 'PATCH', url: `/api/admin/v1/finance/refunds/${refunds[0].id}/review`, headers,
      payload: { action: 'approve', secondConfirmText: '确认通过退款审核', ...(reference ? { bankRefundReference: reference } : {}) } })
    expect((await review()).statusCode).toBe(409)
    expect((await review(`BANK-${order.id}`)).statusCode).toBe(200)
    expect(await app.prisma.paymentRefund.findUniqueOrThrow({ where: { id: refunds[0].id } })).toMatchObject({ status: 'succeeded', walletTransactionId: null })
    expect(await app.prisma.orderCancellationSettlement.findUnique({ where: { orderId: order.id } })).toMatchObject({ cashRefundStatus: 'completed' })
  })

  it.each([
    ['rented', null, false, 'available'],
    ['rented', 'in_use', false, 'rented'],
    ['rented', null, true, 'rented'],
    ['maintenance', null, false, 'maintenance']
  ] as const)('reconciles vehicle status %s with another order %s and a separate lock %s', async (status, otherStatus, hasLock, expectedStatus) => {
    const vehicleId = 'vehicle_cancellation_contract'
    await app.prisma.vehicle.create({ data: {
      id: vehicleId, storeId: 'store_hz_001', name: '取消订单测试车辆', brand: '', model: '',
      status, seats: 4, beds: 4, transmission: '', fuelType: '', image: '', images: [], features: [], tags: []
    } })
    try {
      const order = await createArchiveOrderFixture({ status: 'confirmed', vehicleId })
      if (otherStatus) await createArchiveOrderFixture({ status: otherStatus, vehicleId })
      const lockData = {
        vehicleId, accountId: customerAccountId,
        startDate: order.pickupTime, endDate: order.returnTime, expiresAt: order.returnTime
      }
      const orderLock = await app.prisma.vehicleLock.create({ data: { ...lockData, orderNo: order.orderNo } })
      if (hasLock) await app.prisma.vehicleLock.create({ data: { ...lockData, lockType: 'admin' } })
      const result = await app.inject({
        method: 'POST', url: `/api/admin/v1/orders/${order.orderNo}/cancel`,
        headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '取消后释放车辆' }
      })
      expect(result.statusCode, result.body).toBe(200)
      expect((await app.prisma.vehicle.findUniqueOrThrow({ where: { id: vehicleId } })).status).toBe(expectedStatus)
      expect((await app.prisma.vehicleLock.findUniqueOrThrow({ where: { id: orderLock.id } })).releasedAt).not.toBeNull()
    } finally {
      await cleanupOrderFixture()
      await app.prisma.vehicle.delete({ where: { id: vehicleId } })
    }
  })

  it('rejects admin physical deletion before looking up the order', async () => {
    const order = await app.prisma.order.create({
      data: {
        orderNo: ORDER_NO,
        accountId: customerAccountId,
        vehicleId: 'vehicle_001',
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_001',
        pickupTime: new Date('2026-07-20T10:00:00.000Z'),
        returnTime: new Date('2026-07-22T10:00:00.000Z'),
        status: 'cancelled',
        totalAmount: 240000,
        actualAmount: 240000,
        insuranceType: 'basic',
        remarks: 'admin delete disabled contract fixture',
        contactName: 'Admin Delete Contract User',
        contactPhone: '13800000000',
        contactIdCard: '330102199001011234',
        contactDriverLicense: 'DL-ADMIN-DELETE-DISABLED'
      }
    })

    const originalOrderFindFirst = app.prisma.order.findFirst
    const originalTransaction = app.prisma.$transaction
    const originalAuditCreate = app.prisma.adminAuditLog.create
    const orderLookupSpy = vi.spyOn(app.prisma.order, 'findFirst').mockRejectedValue(
      new Error('admin physical deletion must not look up an order')
    )
    const transactionSpy = vi.spyOn(app.prisma, '$transaction').mockRejectedValue(
      new Error('admin physical deletion must not open a transaction')
    )
    const auditCreateSpy = vi.spyOn(app.prisma.adminAuditLog, 'create').mockRejectedValue(
      new Error('admin physical deletion must not create an audit log')
    )

    const expectedResponse = {
      code: 410,
      message: 'order deletion is disabled; use visibility or archive actions',
      data: {
        reasonCode: 'ORDER_DELETE_DISABLED'
      }
    }

    try {
      for (const orderId of [order.id, UNKNOWN_ORDER_ID]) {
        const response = await app.inject({
          method: 'DELETE',
          url: `/api/admin/v1/orders/${orderId}`,
          headers: {
            authorization: `Bearer ${adminToken}`
          }
        })

        expect(response.statusCode).toBe(410)
        expect(response.json()).toEqual(expectedResponse)
      }

      expect(orderLookupSpy).not.toHaveBeenCalled()
      expect(transactionSpy).not.toHaveBeenCalled()
      expect(auditCreateSpy).not.toHaveBeenCalled()
      await expect(
        app.prisma.order.findUnique({
          where: {
            id: order.id
          },
          select: {
            id: true
          }
        })
      ).resolves.toEqual({ id: order.id })
    } finally {
      vi.restoreAllMocks()
      // Prisma proxy method descriptors contain undefined, so Vitest cannot restore them by descriptor alone.
      app.prisma.order.findFirst = originalOrderFindFirst
      app.prisma.$transaction = originalTransaction
      app.prisma.adminAuditLog.create = originalAuditCreate
    }
  })

  it('validates the archive reason before mutating a terminal order', async () => {
    const order = await createArchiveOrderFixture({ status: 'cancelled' })

    for (const payload of [undefined, {}, { reason: '   ' }, { reason: 'x'.repeat(301) }]) {
      const response = await postArchive(order.id, payload)
      expect(response.statusCode).toBe(400)
    }

    await expect(app.prisma.order.findUnique({
      where: { id: order.id },
      select: { archivedAt: true, archivedById: true, archiveReason: true }
    })).resolves.toEqual({
      archivedAt: null,
      archivedById: null,
      archiveReason: null
    })
    await expect(app.prisma.adminAuditLog.count({
      where: { targetType: 'order', targetId: order.id }
    })).resolves.toBe(0)
  })

  it('archives cancelled completed and refunded orders by id or order number with safe audit snapshots', async () => {
    const statuses = ['cancelled', 'completed', 'refunded'] as const

    for (const [index, status] of statuses.entries()) {
      const order = await createArchiveOrderFixture({ status })
      const reason = `archive ${status} contract`
      const identifier = index === 1 ? order.orderNo : order.id
      const response = await postArchive(identifier, { reason: `  ${reason}  ` })

      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({
        code: 0,
        data: {
          id: order.id,
          orderNo: order.orderNo,
          status,
          archivedAt: expect.any(String),
          archivedById: adminAccountId,
          archiveReason: reason
        }
      })

      const persisted = await app.prisma.order.findUniqueOrThrow({
        where: { id: order.id },
        select: {
          archivedAt: true,
          archivedById: true,
          archiveReason: true
        }
      })
      expect(persisted.archivedAt?.toISOString()).toBe(response.json().data.archivedAt)
      expect(persisted).toMatchObject({
        archivedById: adminAccountId,
        archiveReason: reason
      })

      const audit = await app.prisma.adminAuditLog.findFirstOrThrow({
        where: {
          module: 'orders',
          action: 'orders.archive',
          targetType: 'order',
          targetId: order.id
        }
      })
      expect(audit).toMatchObject({
        actorId: adminAccountId,
        targetId: order.id,
        reason
      })
      expect(audit.before).toEqual({
        orderNo: order.orderNo,
        status,
        archivedAt: null,
        archivedById: null,
        archiveReason: null
      })
      expect(audit.after).toEqual({
        orderNo: order.orderNo,
        status,
        archivedAt: response.json().data.archivedAt,
        archivedById: adminAccountId,
        archiveReason: reason
      })
      expect(Object.keys(audit.before as object).sort()).toEqual([
        'archiveReason',
        'archivedAt',
        'archivedById',
        'orderNo',
        'status'
      ])
      expect(Object.keys(audit.after as object).sort()).toEqual([
        'archiveReason',
        'archivedAt',
        'archivedById',
        'orderNo',
        'status'
      ])
    }
  })

  it('rejects nonterminal and unknown order archive without changing audit or transaction children', async () => {
    const order = await createArchiveOrderFixture({ status: 'in_use', withChildren: true })
    const childrenBefore = await snapshotArchiveProtectedChildren(order.id, order.orderNo)
    for (const status of ['pending', 'paid', 'confirmed', 'ready', 'in_use', 'suspended', 'settled_pending_payment', 'unknown_fixture']) {
      const before = await app.prisma.order.update({ where: { id: order.id }, data: { status } })
      const response = await postArchive(order.id, { reason: '非终态归档门禁测试' })
      expect(response.statusCode, `${status}: ${response.body}`).toBe(409)
      expect(await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toEqual(before)
      await expect(app.prisma.adminAuditLog.count({ where: { targetType: 'order', targetId: order.id } })).resolves.toBe(0)
      await expect(snapshotArchiveProtectedChildren(order.id, order.orderNo)).resolves.toEqual(childrenBefore)
    }
  })

  it('keeps archive and unarchive idempotent while preserving the first archive snapshot', async () => {
    const order = await createArchiveOrderFixture({ status: 'completed' })
    const firstArchive = await postArchive(order.id, { reason: 'first immutable reason' })
    expect(firstArchive.statusCode).toBe(200)
    const firstSnapshot = firstArchive.json().data

    const repeatedArchive = await postArchive(order.orderNo, { reason: 'must not replace first reason' })
    expect(repeatedArchive.statusCode).toBe(200)
    expect(repeatedArchive.json().data).toEqual(firstSnapshot)
    await expect(app.prisma.adminAuditLog.count({
      where: { action: 'orders.archive', targetId: order.id }
    })).resolves.toBe(1)

    const unarchive = await postUnarchive(order.id)
    expect(unarchive.statusCode).toBe(200)
    expect(unarchive.json()).toMatchObject({
      code: 0,
      data: {
        id: order.id,
        orderNo: order.orderNo,
        status: 'completed',
        archivedAt: null,
        archivedById: null,
        archiveReason: null
      }
    })

    const unarchiveAudit = await app.prisma.adminAuditLog.findFirstOrThrow({
      where: { action: 'orders.unarchive', targetId: order.id }
    })
    expect(unarchiveAudit.reason).toBe('first immutable reason')
    expect(unarchiveAudit.before).toEqual({
      orderNo: order.orderNo,
      status: 'completed',
      archivedAt: firstSnapshot.archivedAt,
      archivedById: adminAccountId,
      archiveReason: 'first immutable reason'
    })
    expect(unarchiveAudit.after).toEqual({
      orderNo: order.orderNo,
      status: 'completed',
      archivedAt: null,
      archivedById: null,
      archiveReason: null
    })

    const repeatedUnarchive = await postUnarchive(order.orderNo)
    expect(repeatedUnarchive.statusCode).toBe(200)
    expect(repeatedUnarchive.json().data).toEqual(unarchive.json().data)
    await expect(app.prisma.adminAuditLog.count({
      where: { action: 'orders.unarchive', targetId: order.id }
    })).resolves.toBe(1)
  })

  it('re-reads the persisted archive state after concurrent conditional updates', async () => {
    const order = await createArchiveOrderFixture({ status: 'refunded' })
    const archiveResponses = await runConcurrentArchiveStateRequests(order.id, [
      () => postArchive(order.id, { reason: 'concurrent archive A' }),
      () => postArchive(order.orderNo, { reason: 'concurrent archive B' })
    ])

    expect(archiveResponses.map((response) => response.statusCode)).toEqual([200, 200])
    const persistedArchive = await app.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      select: { archivedAt: true, archivedById: true, archiveReason: true }
    })
    for (const response of archiveResponses) {
      expect(response.json().data).toMatchObject({
        archivedAt: persistedArchive.archivedAt?.toISOString(),
        archivedById: persistedArchive.archivedById,
        archiveReason: persistedArchive.archiveReason
      })
    }
    await expect(app.prisma.adminAuditLog.count({
      where: { action: 'orders.archive', targetId: order.id }
    })).resolves.toBe(1)

    const unarchiveResponses = await runConcurrentArchiveStateRequests(order.id, [
      () => postUnarchive(order.id),
      () => postUnarchive(order.orderNo)
    ])
    expect(unarchiveResponses.map((response) => response.statusCode)).toEqual([200, 200])
    for (const response of unarchiveResponses) {
      expect(response.json().data).toMatchObject({
        archivedAt: null,
        archivedById: null,
        archiveReason: null
      })
    }
    await expect(app.prisma.adminAuditLog.count({
      where: { action: 'orders.unarchive', targetId: order.id }
    })).resolves.toBe(1)
  })

  it('rolls back archive fields when audit creation fails inside the transaction', async () => {
    const order = await createArchiveOrderFixture({ status: 'cancelled' })
    const originalTransaction = app.prisma.$transaction
    const runOriginalTransaction = originalTransaction.bind(app.prisma)
    const transactionSpy = vi.spyOn(app.prisma, '$transaction').mockImplementation(((input: unknown, options?: unknown) => {
      if (typeof input !== 'function') {
        return (runOriginalTransaction as any)(input, options)
      }

      return (runOriginalTransaction as any)(async (tx: object) => {
        const transactionProxy = new Proxy(tx, {
          get(target, property) {
            if (property === 'adminAuditLog') {
              const auditModel = Reflect.get(target, property, target) as object
              return new Proxy(auditModel, {
                get(model, method) {
                  if (method === 'create') {
                    return async () => {
                      throw new Error('injected archive audit failure')
                    }
                  }
                  return Reflect.get(model, method, model)
                }
              })
            }
            return Reflect.get(target, property, target)
          }
        })
        return (input as (client: object) => unknown)(transactionProxy)
      }, options)
    }) as any)

    try {
      const response = await postArchive(order.id, { reason: 'must roll back with audit' })
      expect(response.statusCode).toBe(500)
      expect(response.json().message).toBe('服务器处理请求失败')
      await expect(app.prisma.order.findUnique({
        where: { id: order.id },
        select: { archivedAt: true, archivedById: true, archiveReason: true }
      })).resolves.toEqual({
        archivedAt: null,
        archivedById: null,
        archiveReason: null
      })
      await expect(app.prisma.adminAuditLog.count({
        where: { action: 'orders.archive', targetId: order.id }
      })).resolves.toBe(0)
    } finally {
      transactionSpy.mockRestore()
      app.prisma.$transaction = originalTransaction
    }
  })

  it('uses terminal responsibility stores and hides third-store archive targets as not found', async () => {
    const terminalCases = [
      { status: 'cancelled', responsibleStoreId: 'store_hz_001' },
      { status: 'completed', responsibleStoreId: 'store_hz_002' },
      { status: 'refunded', responsibleStoreId: 'store_hz_002' }
    ] as const

    for (const terminalCase of terminalCases) {
      const order = await createArchiveOrderFixture({
        status: terminalCase.status,
        pickupStoreId: 'store_hz_001',
        returnStoreId: 'store_hz_002'
      })
      await setArchiveStoreOperatorScope(terminalCase.responsibleStoreId)
      const response = await postArchive(
        terminalCase.status === 'completed' ? order.orderNo : order.id,
        { reason: `${terminalCase.status} responsibility store` },
        archiveStoreOperatorToken
      )
      expect(response.statusCode).toBe(200)
      expect(response.json().data.archivedById).toBe(archiveStoreOperatorId)
    }

    const hiddenTarget = await createArchiveOrderFixture({
      status: 'completed',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_002'
    })
    await setArchiveStoreOperatorScope('store_sh_001')

    const [crossStoreResponse, unknownResponse] = await Promise.all([
      postArchive(hiddenTarget.id, { reason: 'third store must not see target' }, archiveStoreOperatorToken),
      postArchive('unknown-archive-order', { reason: 'unknown target' }, archiveStoreOperatorToken)
    ])
    expect(crossStoreResponse.statusCode).toBe(404)
    expect(unknownResponse.statusCode).toBe(404)
    expect(crossStoreResponse.json()).toEqual(unknownResponse.json())
    await expect(app.prisma.order.findUnique({
      where: { id: hiddenTarget.id },
      select: { archivedAt: true, archivedById: true, archiveReason: true }
    })).resolves.toEqual({
      archivedAt: null,
      archivedById: null,
      archiveReason: null
    })
  })

  it('filters active archived and all admin order lists with shared count pagination and archive fields', async () => {
    const activeOld = await createArchiveOrderFixture({
      status: 'archive_list_contract',
      createdAt: new Date('2026-07-10T08:00:00.000Z')
    })
    const archived = await createArchiveOrderFixture({
      status: 'archive_list_contract',
      archivedAt: new Date('2026-07-11T08:00:00.000Z'),
      archiveReason: 'list archived fixture',
      createdAt: new Date('2026-07-11T08:00:00.000Z')
    })
    const customerHiddenActive = await createArchiveOrderFixture({
      status: 'archive_list_contract',
      customerHiddenAt: new Date('2026-07-12T08:00:00.000Z'),
      createdAt: new Date('2026-07-12T08:00:00.000Z')
    })

    const defaultResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders?status=archive_list_contract&page=1&pageSize=10',
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(defaultResponse.statusCode).toBe(200)
    expect(defaultResponse.json()).toMatchObject({
      code: 0,
      data: {
        orders: [
          {
            id: customerHiddenActive.id,
            archivedAt: null,
            archivedById: null,
            archiveReason: null
          },
          {
            id: activeOld.id,
            archivedAt: null,
            archivedById: null,
            archiveReason: null
          }
        ],
        pagination: {
          current: 1,
          pageSize: 10,
          total: 2,
          pages: 1
        }
      }
    })

    const archivedResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders?status=archive_list_contract&archiveStatus=archived&page=1&pageSize=10',
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(archivedResponse.statusCode).toBe(200)
    expect(archivedResponse.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{
          id: archived.id,
          archivedAt: archived.archivedAt?.toISOString(),
          archivedById: adminAccountId,
          archiveReason: 'list archived fixture'
        }],
        pagination: { total: 1, pages: 1 }
      }
    })

    const allFirstPage = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders?status=archive_list_contract&archiveStatus=all&page=1&pageSize=2',
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(allFirstPage.statusCode).toBe(200)
    expect(allFirstPage.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{ id: customerHiddenActive.id }, { id: archived.id }],
        pagination: { current: 1, pageSize: 2, total: 3, pages: 2 }
      }
    })

    const allSecondPage = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders?status=archive_list_contract&archiveStatus=all&page=2&pageSize=2',
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(allSecondPage.statusCode).toBe(200)
    expect(allSecondPage.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{ id: activeOld.id }],
        pagination: { current: 2, pageSize: 2, total: 3, pages: 2 }
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/${encodeURIComponent(archived.orderNo)}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: archived.id,
        archivedAt: archived.archivedAt?.toISOString(),
        archivedById: adminAccountId,
        archiveReason: 'list archived fixture'
      }
    })

    const invalidResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders?status=archive_list_contract&archiveStatus=deleted',
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(invalidResponse.statusCode).toBe(400)
  })

  it('searches by keyword before pagination so matches remain reachable across result pages', async () => {
    const keyword = 'TASK7-CROSS-PAGE-MATCH'
    const newerMatch = await createArchiveOrderFixture({
      status: 'paid',
      contactName: keyword,
      createdAt: new Date('2026-07-13T08:00:00.000Z')
    })
    const olderMatch = await createArchiveOrderFixture({
      status: 'completed',
      contactName: keyword,
      createdAt: new Date('2026-07-11T08:00:00.000Z')
    })
    await createArchiveOrderFixture({
      status: 'paid',
      contactName: 'nonmatching newer order',
      createdAt: new Date('2026-07-14T08:00:00.000Z')
    })

    const firstPage = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders?keyword=${encodeURIComponent(keyword)}&archiveStatus=active&page=1&pageSize=1`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    const secondPage = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders?keyword=${encodeURIComponent(keyword)}&archiveStatus=active&page=2&pageSize=1`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(firstPage.statusCode).toBe(200)
    expect(secondPage.statusCode).toBe(200)
    expect(firstPage.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{ id: newerMatch.id }],
        pagination: { current: 1, pageSize: 1, total: 2, pages: 2 }
      }
    })
    expect(secondPage.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{ id: olderMatch.id }],
        pagination: { current: 2, pageSize: 1, total: 2, pages: 2 }
      }
    })
  })

  it('returns pre-pagination summary while status counts retain keyword and archive filters but ignore status', async () => {
    const keyword = 'TASK7-FULL-SUMMARY'
    const pending = await createArchiveOrderFixture({
      status: 'pending',
      contactName: keyword,
      createdAt: new Date('2026-07-10T08:00:00.000Z')
    })
    const paid = await createArchiveOrderFixture({
      status: 'paid',
      contactName: keyword,
      createdAt: new Date('2026-07-09T08:00:00.000Z')
    })
    const pickup = await createArchiveOrderFixture({
      status: 'ready',
      contactName: keyword,
      pickupTime: new Date('2026-01-02T08:00:00.000Z'),
      createdAt: new Date('2026-07-08T08:00:00.000Z')
    })
    const returning = await createArchiveOrderFixture({
      status: 'in_use',
      contactName: keyword,
      returnTime: new Date('2026-01-01T08:00:00.000Z'),
      createdAt: new Date('2026-07-07T08:00:00.000Z')
    })
    const aftersale = await createArchiveOrderFixture({
      status: 'completed',
      contactName: keyword,
      createdAt: new Date('2026-07-06T08:00:00.000Z')
    })
    await createArchiveOrderFixture({
      status: 'completed',
      contactName: keyword,
      archivedAt: new Date('2026-07-12T08:00:00.000Z'),
      createdAt: new Date('2026-07-12T08:00:00.000Z')
    })
    await createArchiveOrderFixture({
      status: 'paid',
      contactName: 'keyword filter must exclude this order',
      createdAt: new Date('2026-07-13T08:00:00.000Z')
    })

    const payment = await app.prisma.payment.create({
      data: {
        paymentNo: `ADMINARCHPAYSUMMARY${archiveFixtureSequence}`,
        orderId: pending.id,
        orderNo: pending.orderNo,
        paymentMethod: 'bank_transfer',
        amount: pending.actualAmount,
        status: 'pending'
      }
    })
    const submittedProof = await app.prisma.transferProof.create({
      data: {
        paymentId: payment.id,
        orderNo: pending.orderNo,
        assetIds: ['submitted-proof-asset'],
        remark: '柜台转账回单',
        reviewStatus: 'pending',
        createdAt: new Date('2026-07-05T08:00:00.000Z')
      }
    })
    const proofDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/${pending.orderNo}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(proofDetailResponse.statusCode).toBe(200)
    expect(proofDetailResponse.json().data.transferProofs).toContainEqual(expect.objectContaining({
      id: submittedProof.id,
      assetIds: ['submitted-proof-asset'],
      remark: '柜台转账回单'
    }))
    await app.prisma.orderIncidentReport.create({
      data: {
        orderId: aftersale.id,
        reportNo: `ADMINARCHINCIDENT${archiveFixtureSequence}`,
        reportType: 'breakdown',
        description: 'task 7 summary aftersale fixture',
        imageUrls: ['https://example.com/task7-summary-incident.jpg'],
        contactPhone: '13800000000',
        address: 'Hangzhou task 7 test address',
        status: 'reported'
      }
    })

    const filteredStatusResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders?status=paid&keyword=${encodeURIComponent(keyword)}&archiveStatus=active&page=1&pageSize=1`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(filteredStatusResponse.statusCode).toBe(200)
    expect(filteredStatusResponse.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{ id: paid.id }],
        summary: {
          evaluatedAt: expect.any(String),
          statusCounts: {
            all: 5,
            pending: 1,
            paid: 1,
            pickup: 1,
            return: 1,
            completed: 1,
            aftersale: 1
          }
        },
        pagination: { current: 1, pageSize: 1, total: 1, pages: 1 }
      }
    })

    const fullSummaryResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders?keyword=${encodeURIComponent(keyword)}&archiveStatus=active&page=1&pageSize=1`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(fullSummaryResponse.statusCode).toBe(200)
    expect(fullSummaryResponse.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{ id: pending.id }],
        summary: {
          evaluatedAt: expect.any(String),
          statusCounts: {
            all: 5,
            pending: 1,
            paid: 1,
            pickup: 1,
            return: 1,
            completed: 1,
            aftersale: 1
          },
          operationCounts: {
            payment_review: 1,
            order_confirm: 1,
            pickup_handover: 1,
            return_handover: 1,
            aftersale: 1,
            overdue: 2
          },
          riskQueue: [
            { kind: 'return_overdue', orderNo: returning.orderNo },
            { kind: 'pickup_overdue', orderNo: pickup.orderNo },
            { kind: 'payment_review', orderNo: pending.orderNo },
            { kind: 'aftersale', orderNo: aftersale.orderNo }
          ]
        },
        pagination: { current: 1, pageSize: 1, total: 5, pages: 5 }
      }
    })
  })

  it('keeps store-scoped list rows pagination and summary within the operator store', async () => {
    const keyword = 'TASK7-STORE-SCOPED-SUMMARY'
    const visibleOrder = await createArchiveOrderFixture({
      status: 'paid',
      contactName: keyword,
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_002'
    })
    await createArchiveOrderFixture({
      status: 'paid',
      contactName: keyword,
      pickupStoreId: 'store_sh_001',
      returnStoreId: 'store_sh_001'
    })
    await setArchiveStoreOperatorScope('store_hz_001')

    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders?keyword=${encodeURIComponent(keyword)}&page=1&pageSize=1`,
      headers: { authorization: `Bearer ${archiveStoreOperatorToken}` }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        orders: [{ id: visibleOrder.id }],
        summary: {
          statusCounts: {
            all: 1,
            paid: 1
          },
          operationCounts: {
            order_confirm: 1
          }
        },
        pagination: {
          current: 1,
          pageSize: 1,
          total: 1,
          pages: 1
        }
      }
    })
  })

  it('selects payment-review Top-N by pending proof time before truncating candidates', async () => {
    const keyword = 'TASK7-PROOF-TOP-N'
    const earliestProofOrder = await createArchiveOrderFixture({
      status: 'pending',
      contactName: keyword,
      createdAt: new Date('2026-07-14T08:00:00.000Z')
    })

    async function createPendingProof(order: { id: string; orderNo: string; actualAmount: number }, createdAt: Date) {
      const payment = await app.prisma.payment.create({
        data: {
          paymentNo: `TASK7TOPN${order.orderNo}`,
          orderId: order.id,
          orderNo: order.orderNo,
          paymentMethod: 'bank_transfer',
          amount: order.actualAmount,
          status: 'pending'
        }
      })
      await app.prisma.transferProof.create({
        data: {
          paymentId: payment.id,
          orderNo: order.orderNo,
          assetIds: [],
          reviewStatus: 'pending',
          createdAt
        }
      })
    }

    await createPendingProof(earliestProofOrder, new Date('2026-01-01T08:00:00.000Z'))
    for (let index = 0; index < 7; index += 1) {
      const decoy = await createArchiveOrderFixture({
        status: 'pending',
        contactName: keyword,
        createdAt: new Date(`2026-07-${String(index + 1).padStart(2, '0')}T08:00:00.000Z`)
      })
      await createPendingProof(decoy, new Date(`2026-06-${String(index + 1).padStart(2, '0')}T08:00:00.000Z`))
    }

    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders?keyword=${encodeURIComponent(keyword)}&page=1&pageSize=1`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(response.statusCode).toBe(200)
    const payload = response.json()
    expect(payload).toMatchObject({
      code: 0,
      data: {
        summary: {
          operationCounts: {
            payment_review: 8
          }
        }
      }
    })
    expect(payload.data.summary.riskQueue).toHaveLength(6)
    expect(payload.data.summary.riskQueue[0]).toMatchObject({
      kind: 'payment_review',
      orderNo: earliestProofOrder.orderNo,
      dueAt: '2026-01-01T08:00:00.000Z'
    })
  })

  it('allocates a price decrease to the original payments without exceeding each payment', async () => {
    const order = await createArchiveOrderFixture({ status: 'paid' })
    const payments = await Promise.all([['wechat', 60000], ['alipay', 180000]].map(([method, amount], index) => app.prisma.payment.create({ data: {
      orderId: order.id, orderNo: order.orderNo, paymentNo: `${order.orderNo}-price-${index}`, paymentMethod: String(method), amount: Number(amount), status: 'success', updatedAt: new Date(2026, 9, 1, 12 - index)
    } })))
    const adjust = (actualAmount: number) => app.inject({ method: 'PATCH', url: `/api/admin/v1/orders/${order.id}/amount`, headers: { authorization: `Bearer ${adminToken}` }, payload: { actualAmount, reason: '已支付订单调价验证' } })
    const response = await adjust(1200)
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.refundAmount).toBe(1200)
    const refunds = await app.prisma.paymentRefund.findMany({ where: { orderId: order.id }, select: { paymentId: true, amount: true, status: true } })
    expect(refunds).toHaveLength(2)
    expect(refunds).toEqual(expect.arrayContaining(payments.map(payment => ({ paymentId: payment.id, amount: 60000, status: 'pending' }))))
    const detail = await app.inject({ url: `/api/admin/v1/orders/${order.id}`, headers: { authorization: `Bearer ${adminToken}` } })
    expect(detail.statusCode, detail.body).toBe(200)
    expect(detail.json().data.refundSummary).toMatchObject({ totalAmount: 1200, processingAmount: 1200, succeededAmount: 0, items: [expect.objectContaining({ amount: 600, status: 'pending' }), expect.objectContaining({ amount: 600, status: 'pending' })] })
    expect((await adjust(1300)).statusCode).toBe(409)
    await expect(app.prisma.order.findUnique({ where: { id: order.id } })).resolves.toMatchObject({ actualAmount: 120000 })
  })

  it('only permits additional-charge creation while the rental is in use', async () => {
    for (const status of ['pending', 'paid', 'confirmed', 'ready', 'suspended', 'settled_pending_payment', 'completed', 'cancelled', 'unknown_fixture']) {
      const order = await createArchiveOrderFixture({ status })
      const response = await app.inject({
        method: 'POST', url: `/api/admin/v1/orders/${order.id}/additional-charges`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { amountCents: 1200, reason: '附加费用状态门禁测试' }
      })
      expect(response.statusCode, `${status}: ${response.body}`).toBe(409)
      expect(await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toEqual(order)
      expect(await app.prisma.rentalAdditionalCharge.count({ where: { orderId: order.id } })).toBe(0)
    }
  })

  it('keeps physical custody and reviewed return charges separate from completing the rental', async () => {
    const order = await createArchiveOrderFixture({ status: 'in_use' })
    const task = await app.prisma.fulfillmentTask.create({ data: { orderId: order.id, taskNo: `${order.orderNo}-receive`, taskType: 'return', status: 'in_progress' } })
    const url = `/api/admin/v1/orders/${order.id}`
    const headers = { authorization: `Bearer ${adminToken}` }
    const receiptPayload = { taskId: task.id, vehicleId: order.vehicleId, note: '已接车，钥匙数量待核实' }
    const post = (path: string, payload: object) => app.inject({ method: 'POST', url: url + path, headers, payload })
    expect((await post('/return-receipt', { ...receiptPayload, vehicleId: 'another-car' })).statusCode).toBe(409)
    const [receipt, retried] = await Promise.all([post('/return-receipt', receiptPayload), post('/return-receipt', receiptPayload)])
    expect(receipt.statusCode, receipt.body).toBe(200)
    expect(retried.json().data.id).toBe(receipt.json().data.id)
    const chargePayload = { taskId: task.id, differenceKey: 'key:living', unitPriceCents: 5000, quantity: 1, reason: '起居室钥匙缺少一把' }
    const charge = await post('/return-charges', chargePayload)
    expect(charge.statusCode, charge.body).toBe(200)
    expect(charge.json().data).toMatchObject({ status: 'pending_review', amount: 5000 })
    expect((await post('/return-charges', chargePayload)).json().data.id).toBe(charge.json().data.id)
    expect((await post(`/return-charges/${charge.json().data.id}/review`, { approve: true, reason: '已核实' })).statusCode).toBe(403)
    expect((await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('in_use')
  })
  it('expires only unpaid delivery charges past their deadline', async () => {
    const order = await createArchiveOrderFixture({ status: 'ready' })
    const now = new Date()
    const expired = new Date(now.getTime() - 1000)
    const future = new Date(now.getTime() + 60000)
    const fixtures = [
      { reason: '过期待确认', status: 'pending_confirmation', expiresAt: expired, expected: 'cancelled' },
      { reason: '过期待支付', status: 'pending_payment', expiresAt: expired, expected: 'cancelled' },
      { reason: '到期已付款', status: 'paid', expiresAt: expired, expected: 'paid' },
      { reason: '未到期', status: 'pending_payment', expiresAt: future, expected: 'pending_payment' },
      { reason: '既有实际费用', status: 'pending_payment', expiresAt: null, expected: 'pending_payment' }
    ]
    const actor = app.jwt.verify<{ sub: string }>(adminToken).sub
    await app.prisma.rentalAdditionalCharge.createMany({ data: fixtures.map(({ expected: _expected, ...fixture }) => ({
      ...fixture, orderId: order.id, amount: 1200, createdById: actor
    })) })
    await expireDeliveryAdditionalCharges(app.prisma, now)
    const charges = await app.prisma.rentalAdditionalCharge.findMany({ where: { orderId: order.id }, select: { reason: true, status: true } })
    expect(Object.fromEntries(charges.map(charge => [charge.reason, charge.status]))).toEqual(Object.fromEntries(fixtures.map(fixture => [fixture.reason, fixture.expected])))
  })

  it('freezes delivery charge catalog price and rejects stale selections', async () => {
    const order = await createArchiveOrderFixture({ status: 'ready' })
    const headers = { authorization: `Bearer ${adminToken}` }
    const fee = await app.prisma.valueFee.create({ data: {
      code: 'test-delivery-addon', name: '交车测试套件', businessLine: 'rental', feeType: '附属产品包',
      pricingUnit: 'fixed', priceCents: 1200, maxQuantity: 3, excludeFromCommission: true
    } })
    try {
      const url = `/api/admin/v1/orders/${order.id}`
      const options = await app.inject({ url: `${url}/additional-charge-options`, headers })
      expect(options.statusCode, options.body).toBe(200)
      expect(options.json().data).toEqual(expect.arrayContaining([expect.objectContaining({ feeId: fee.id, amountCents: 1200 })]))
      const submit = (version: number) => app.inject({ method: 'POST', url: `${url}/delivery-additional-charges`, headers,
        payload: { feeId: fee.id, version, quantity: 2 } })
      const created = await submit(fee.version)
      expect(created.statusCode, created.body).toBe(200)
      expect(created.json().data).toMatchObject({ amount: 2400, status: 'pending_confirmation' })
      await app.prisma.valueFee.update({ where: { id: fee.id }, data: { version: { increment: 1 }, priceCents: 1500 } })
      expect((await submit(fee.version)).statusCode).toBe(409)
      const charge = await app.prisma.rentalAdditionalCharge.findUniqueOrThrow({ where: { id: created.json().data.id } })
      expect(charge.feeSnapshot).toMatchObject({ feeId: fee.id, priceCents: 1200, quantity: 2, version: fee.version })
      expect(charge.expiresAt!.getTime() - charge.createdAt.getTime()).toBeCloseTo(30 * 60 * 1000, -3)
      expect(await app.prisma.order.findUnique({ where: { id: order.id } })).toMatchObject({ actualAmount: order.actualAmount, status: 'ready' })
    } finally {
      await app.prisma.valueFee.delete({ where: { id: fee.id } })
    }
  })

  it('cancels unpaid additional charges once and preserves paid charges', async () => {
    const order = await createArchiveOrderFixture({ status: 'in_use' })
    const headers = { authorization: `Bearer ${adminToken}` }
    const create = async () => {
      const response = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/${order.id}/additional-charges`, headers,
        payload: { amountCents: 1200, reason: '附加费用撤销回归测试' } })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.id as string
    }
    const cancel = (chargeId: string) => app.inject({ method: 'POST', url: `/api/admin/v1/orders/${order.id}/additional-charges/${chargeId}/cancel`, headers })
    const unpaid = await create()
    const requests = await Promise.all([cancel(unpaid), cancel(unpaid)])
    for (const response of requests) {
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data).toEqual({ id: unpaid, status: 'cancelled' })
    }
    expect(await app.prisma.orderStatusLog.count({ where: { orderId: order.id, message: { contains: unpaid } } })).toBe(1)
    const paid = await create()
    await app.prisma.rentalAdditionalCharge.update({ where: { id: paid }, data: { status: 'paid', paidAt: new Date() } })
    expect((await cancel(paid)).statusCode).toBe(409)
    expect(await app.prisma.rentalAdditionalCharge.findUnique({ where: { id: paid } })).toMatchObject({ status: 'paid', amount: 1200 })
  })

  it('rejects inventory decisions outside the review stage without changing the order or pickup tasks', async () => {
    for (const status of ['ready', 'in_use', 'suspended', 'settled_pending_payment', 'completed', 'cancelled', 'unknown_fixture']) {
      const fixture = await createArchiveOrderFixture({ status })
      const order = await app.prisma.order.update({ where: { id: fixture.id }, data: { inventoryDecisionStatus: 'pending' } })
      const tasks = await app.prisma.fulfillmentTask.count({ where: { orderId: order.id } })
      for (const action of ['approve', 'reject']) {
        const response = await app.inject({
          method: 'POST', url: `/api/admin/v1/orders/${order.id}/decision`,
          headers: { authorization: `Bearer ${adminToken}` },
          payload: { action, reason: '库存状态门禁核验' }
        })
        expect(response.statusCode, `${status} / ${action}: ${response.body}`).toBe(409)
        expect(await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toEqual(order)
        expect(await app.prisma.fulfillmentTask.count({ where: { orderId: order.id } })).toBe(tasks)
      }
    }
  })

  it('enforces the current rental amount-adjustment stage matrix', async () => {
    const pending = await createArchiveOrderFixture({ status: 'pending' })
    const pendingResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/${pending.id}/amount`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { actualAmount: 9000, reason: '待支付阶段调整' }
    })
    expect(pendingResponse.statusCode, pendingResponse.body).toBe(200)

    const paid = await createArchiveOrderFixture({ status: 'paid' })
    const paidResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/${paid.id}/amount`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { actualAmount: 8800, reason: '已支付阶段调整并原路核算差额' }
    })
    expect(paidResponse.statusCode, paidResponse.body).toBe(200)

    for (const status of ['pending', 'paid']) {
      const rejected = await createArchiveOrderFixture({ status })
      await app.prisma.order.update({ where: { id: rejected.id }, data: { inventoryDecisionStatus: 'rejected' } })
      const response = await app.inject({ method: 'PATCH', url: `/api/admin/v1/orders/${rejected.id}/amount`,
        headers: { authorization: `Bearer ${adminToken}` }, payload: { actualAmount: 2300, reason: '库存拒绝门禁核验' } })
      expect(response.statusCode).toBe(409)
      expect(await app.prisma.order.findUniqueOrThrow({ where: { id: rejected.id } })).toMatchObject({
        actualAmount: rejected.actualAmount, pricingVersion: rejected.pricingVersion
      })
    }

    for (const status of ['ready', 'in_use', 'suspended', 'settled_pending_payment', 'completed', 'cancelled', 'unknown_fixture']) {
      const order = await createArchiveOrderFixture({ status })
      const response = await app.inject({
        method: 'PATCH',
        url: `/api/admin/v1/orders/${order.id}/amount`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { actualAmount: 9000, reason: `${status} 阶段不允许改价` }
      })
      expect(response.statusCode, `${status}: ${response.body}`).toBe(409)
      expect(await app.prisma.order.findUniqueOrThrow({ where: { id: order.id } })).toMatchObject({
        status, actualAmount: order.actualAmount
      })
    }
  })
})
