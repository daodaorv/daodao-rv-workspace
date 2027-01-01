import { exportDates } from './helpers/contract-dates.js'
import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { issueTestCustomerToken } from './helpers/customer-session.js'
import { scheduleRentalReturnSms, scheduledReturnSmsPrefix } from '../src/services/rental-return-sms-service.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { authorizePrivateMediaAssetRead } from '../src/routes/v1/media-assets.js'
import { resolveOssConfig } from '../src/services/oss-config-service.js'
import { prisma } from '../src/lib/prisma.js'
import { signChannelCallbackPayload } from '../src/services/channel-callback-service.js'
import { autoSettleExpiredIncidentResolutions, cancelExpiredRenewalRequests } from '../src/services/order-timeout-worker.js'
import { hashPassword } from '../src/lib/auth.js'
import * as financialPostingService from '../src/services/financial-posting-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerId = ''
let mobileAdminId = ''
let orderId = ''
let renewalId = ''
let incidentId = ''

const ORDER_NO = 'ADMIN_AFTERSALE_ORDER'
const AFTERSALE_VEHICLE_ID = 'admin-aftersale-vehicle'

type FinancialPostingRow = {
  postingType: string
  direction: string
  status: string
  amount: number
  accountId: string | null
  orderNo: string | null
  relatedType: string
  relatedId: string
  channel: string | null
  channelTransactionNo: string | null
  idempotencyKey: string | null
  debitAccountCode: string | null
  debitAccountName: string | null
  creditAccountCode: string | null
  creditAccountName: string | null
}

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function cleanupAftersaleFixture() {
  const orders = await prisma.order.findMany({
    where: { orderNo: { in: [ORDER_NO, `${ORDER_NO}-COMPENSATION`] } },
    select: { id: true, orderNo: true }
  })

  if (orders.length === 0) {
    return
  }

  const orderIds = orders.map((order) => order.id)
  const [renewalIds, incidentIds, resolutionIds, guaranteeIds] = await Promise.all([
    prisma.orderExtensionRequest.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      select: { id: true }
    }),
    prisma.orderIncidentReport.findMany({
      where: {
        orderId: {
          in: orderIds
        }
      },
      select: { id: true }
    }),
    prisma.orderIncidentResolutionLedger.findMany({
      where: {
        orderNo: ORDER_NO
      },
      select: { id: true }
    }),
    prisma.orderGuaranteeLedger.findMany({
      where: { orderNo: ORDER_NO },
      select: { id: true }
    })
  ])
  const repairWorkOrders = await prisma.serviceWorkOrder.findMany({where:{incidentReportId:{in:incidentIds.map(row=>row.id)}},select:{workOrderNo:true}})
  if (repairWorkOrders.length) await prisma.vehicleLock.deleteMany({where:{lockType:'maintenance',orderNo:{in:repairWorkOrders.map(row=>row.workOrderNo)}}})
  await prisma.$executeRawUnsafe("DELETE FROM `FinancialPostingLedger` WHERE `orderNo` = ?", ORDER_NO).catch(() => undefined)
  await prisma.$executeRawUnsafe("DELETE FROM `ChannelCallbackJob` WHERE `relatedType` IN (?, ?)", 'order_incident_resolution_ledger', 'order_incident_vendor_settlement_ledger').catch(() => undefined)
  await prisma.walletTransaction.deleteMany({
    where: {
      relatedType: {
        in: ['order_incident_resolution_ledger', 'order_guarantee_ledger']
      },
      relatedId: {
        in: [...resolutionIds.map((resolution) => resolution.id), ...guaranteeIds.map((guarantee) => guarantee.id)]
      }
    }
  }).catch(() => undefined)
  await prisma.walletFreezeLedger.deleteMany({
    where: {
      relatedType: 'order_guarantee_ledger',
      relatedId: {
        in: guaranteeIds.map((guarantee) => guarantee.id)
      }
    }
  }).catch(() => undefined)
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'orders',
      targetType: {
        in: [
          'order_incident_vendor_settlement_ledger',
          'order_incident_reconciliation_export'
        ]
      }
    }
  })
  try {
    await prisma.$executeRawUnsafe("DELETE FROM `OrderIncidentVendorSettlementLedger` WHERE `orderNo` = ?", ORDER_NO)
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('OrderIncidentVendorSettlementLedger')) {
      throw error
    }
  }
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'orders',
      targetType: 'order_incident_expense_review'
    }
  })
  try {
    await prisma.$executeRawUnsafe("DELETE FROM `OrderIncidentExpenseReview` WHERE `orderNo` = ?", ORDER_NO)
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('OrderIncidentExpenseReview')) {
      throw error
    }
  }
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'orders',
      targetType: 'order_incident_resolution_ledger',
      targetId: {
        in: resolutionIds.map((resolution) => resolution.id)
      }
    }
  })
  await prisma.rentalAdditionalCharge.deleteMany({ where: { order: { orderNo: ORDER_NO } } })
  await prisma.orderIncidentTopUp.deleteMany({ where: { orderNo: ORDER_NO } })
  await prisma.orderIncidentResolutionLedger.deleteMany({
    where: { orderNo: ORDER_NO }
  })
  await prisma.orderGuaranteeLedger.deleteMany({
    where: { orderNo: ORDER_NO }
  }).catch(() => undefined)
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'orders',
      OR: [
        {
          targetType: 'order_extension_request',
          targetId: {
            in: renewalIds.map((renewal) => renewal.id)
          }
        },
        {
          targetType: 'order_incident_report',
          targetId: {
            in: incidentIds.map((incident) => incident.id)
          }
        }
      ]
    }
  })
  await prisma.fulfillmentTaskLog.deleteMany({
    where: {
      task: {
        orderId: {
          in: orderIds
        }
      }
    }
  })
  await prisma.fulfillmentTask.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })
  await prisma.vehicleOperationRecord.deleteMany({
    where: {
      vehicleId: AFTERSALE_VEHICLE_ID,
      title: {
        contains: 'Admin aftersale repair'
      }
    }
  })
  await prisma.orderIncidentReport.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })
  await prisma.orderExtensionRequest.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })
  await prisma.payment.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })
  await prisma.orderStatusLog.deleteMany({
    where: {
      orderId: {
        in: orderIds
      }
    }
  })
  await prisma.order.deleteMany({
    where: {
      id: {
        in: orderIds
      }
    }
  })
  await prisma.vehicle.updateMany({
    where: { id: AFTERSALE_VEHICLE_ID },
    data: { status: 'available' }
  })
}

async function getFinancialPostings(relatedType: string, relatedId: string) {
  return prisma.$queryRawUnsafe<FinancialPostingRow[]>(
    "SELECT `postingType`, `direction`, `status`, `amount`, `accountId`, `orderNo`, `relatedType`, `relatedId`, `channel`, `channelTransactionNo`, `idempotencyKey`, `debitAccountCode`, `debitAccountName`, `creditAccountCode`, `creditAccountName` FROM `FinancialPostingLedger` WHERE `relatedType` = ? AND `relatedId` = ? ORDER BY `createdAt` ASC", relatedType, relatedId
  )
}

function signedChannelPayload<T extends Record<string, unknown>>(payload: T) {
  const timestamp = '2026-05-09T12:00:00.000Z'
  const nonce = `nonce-${payload.channelTransactionNo}`
  const unsignedPayload = {
    paymentProofAssetIds: [],
    ...payload,
    timestamp,
    nonce
  }
  return {
    ...unsignedPayload,
    signature: signChannelCallbackPayload(unsignedPayload, 'test_bank_secret')
  }
}

async function createAftersaleFixture() {
  await cleanupAftersaleFixture()

  await prisma.account.update({
    where: { id: customerId },
    data: { balance: 500000 }
  })

  const order = await prisma.order.create({
    data: {
      orderNo: ORDER_NO,
      accountId: customerId,
      vehicleId: AFTERSALE_VEHICLE_ID,
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-05-10T10:00:00.000Z'),
      returnTime: new Date('2026-05-12T10:00:00.000Z'),
      status: 'in_use',
      totalAmount: 240000,
      actualAmount: 240000,
      insuranceType: 'basic',
      remarks: 'admin aftersale fixture',
      contactName: 'Admin Aftersale User',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-ADMIN-AFTERSALE'
    }
  })

  const renewal = await prisma.orderExtensionRequest.create({
    data: {
      orderId: order.id,
      extensionNo: 'RNADMIN001',
      requestedDays: 2,
      originalReturnTime: order.returnTime,
      newReturnTime: new Date('2026-05-14T10:00:00.000Z'),
      dailyPrice: 120000,
      totalAmount: 240000,
      status: 'pending'
    }
  })

  const incident = await prisma.orderIncidentReport.create({
    data: {
      orderId: order.id,
      reportNo: 'IRADMIN001',
      reportType: 'breakdown',
      description: 'Air conditioner failure',
      imageUrls: [
        'https://example.com/uploads/incident-1.jpg',
        'https://example.com/uploads/incident-2.jpg',
        'https://example.com/uploads/incident-3.jpg'
      ],
      contactPhone: '13800000000',
      address: 'Hangzhou West Lake Store',
      status: 'reported'
    }
  })

  orderId = order.id
  renewalId = renewal.id
  incidentId = incident.id
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)

  // Renewal and open-ended repair locks must not overlap bookings from other suites.
  const template = await prisma.vehicle.findUniqueOrThrow({
    where: { id: 'vehicle_001' },
    select: {
      brandModelProfileId: true, vehicleType: true, brand: true, model: true,
      seats: true, beds: true, transmission: true, fuelType: true
    }
  })
  await prisma.vehicle.create({ data: {
    ...template, id: AFTERSALE_VEHICLE_ID, name: '售后契约测试车辆', storeId: 'store_hz_001',
    status: 'available', image: '', images: [], features: [], tags: []
  } })

  const [customer, mobileAdmin] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13700000000' } })
  ])

  if (!customer) {
    throw new Error('seeded customer missing')
  }
  if (!mobileAdmin) {
    throw new Error('seeded mobile admin missing')
  }

  customerId = customer.id
  mobileAdminId = mobileAdmin.id
  ;[adminToken, customerToken] = await Promise.all([login('13900000000'), login('13800000000')])
})

beforeEach(async () => {
  await createAftersaleFixture()
})

afterEach(async () => {
  await cleanupAftersaleFixture()
})

afterAll(async () => {
  if (!customerId) return app?.close()
  await cleanupAftersaleFixture()
  await prisma.vehicle.deleteMany({ where: { id: AFTERSALE_VEHICLE_ID } })
  await app.close()
})

describe('admin order aftersale contract', () => {
  it('blocks unknown and terminal incident statuses and does not create duplicate work on concurrent same-state requests', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const setProcessing = () => app.inject({ method: 'PATCH', url: `/api/admin/v1/orders/incidents/${incidentId}/status`, headers,
      payload: { status: 'processing', createTask: true, taskType: 'incident_followup', assigneeId: mobileAdminId } })
    for (const status of ['future_status', 'closed', 'rejected']) {
      await prisma.orderIncidentReport.update({ where: { id: incidentId }, data: { status } })
      expect((await setProcessing()).statusCode).toBe(409)
      expect(await prisma.fulfillmentTask.count({ where: { orderId } })).toBe(0)
      expect(await prisma.serviceWorkOrder.count({ where: { sourceType: 'order_incident_report', sourceId: incidentId } })).toBe(0)
      expect((await prisma.orderIncidentReport.findUniqueOrThrow({ where: { id: incidentId } })).status).toBe(status)
    }
    await prisma.orderIncidentReport.update({ where: { id: incidentId }, data: { status: 'reported' } })
    const results = await Promise.all([setProcessing(), setProcessing()])
    expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
    expect(await prisma.fulfillmentTask.count({ where: { orderId, taskType: 'incident_followup' } })).toBe(1)
    expect((await prisma.orderIncidentReport.findUniqueOrThrow({ where: { id: incidentId } })).status).toBe('processing')
  })

  it('rejects manual insurance registration for closed, unknown, or non-claimable resolutions', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const created = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/incidents/${incidentId}/resolution`, headers,
      payload: { responsibility: 'platform', claimStatus: 'submitted', claimAmount: 100, resolution: '人工理赔门禁测试', status: 'confirmed' } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id as string
    for (const [index, state] of [
      { status: 'settled', claimStatus: 'submitted', claimAmount: 10000 },
      { status: 'cancelled', claimStatus: 'submitted', claimAmount: 10000 },
      { status: 'future_status', claimStatus: 'submitted', claimAmount: 10000 },
      { status: 'confirmed', claimStatus: 'not_required', claimAmount: 10000 },
      { status: 'confirmed', claimStatus: 'submitted', claimAmount: 0 }
    ].entries()) {
      await prisma.orderIncidentResolutionLedger.update({ where: { id }, data: state })
      const response = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/incidents/resolutions/${id}/claim-callback`, headers,
        payload: { channel: 'mock_insurer', channelTransactionNo: `BLOCK-CLAIM-${index}`, claimStatus: 'approved', approvedClaimAmount: 0 } })
      expect(response.statusCode, response.body).toBe(409)
      expect(await prisma.orderIncidentResolutionLedger.findUniqueOrThrow({ where: { id } })).toMatchObject({ ...state, approvedClaimAmount: 0 })
    }
    expect(await getFinancialPostings('order_incident_resolution_ledger', id)).toHaveLength(0)
  })

  it('rejects every resolution decision when the persisted status is unrecognized', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const created = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/incidents/${incidentId}/resolution`, headers,
      payload: { responsibility: 'platform', compensationType: 'wallet_credit', compensationAmount: 30, resolution: '未知状态门禁测试', status: 'confirmed' } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id as string
    await prisma.orderIncidentResolutionLedger.update({ where: { id }, data: { status: 'future_status' } })
    const account = () => prisma.account.findUniqueOrThrow({ where: { id: customerId }, select: { balance: true } })
    const before = await account()
    for (const status of ['confirmed', 'settled', 'cancelled']) {
      const response = await app.inject({ method: 'PATCH', url: `/api/admin/v1/orders/incidents/resolutions/${id}/status`, headers, payload: { status } })
      expect(response.statusCode, response.body).toBe(409)
    }
    expect(await account()).toEqual(before)
    expect(await prisma.orderIncidentResolutionLedger.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'future_status', settledAt: null })
    expect(await prisma.walletTransaction.count({ where: { relatedId: id } })).toBe(0)
    expect(await getFinancialPostings('order_incident_resolution_ledger', id)).toHaveLength(0)
  })

  it('protects correction history and rejects corrections before settlement', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const created = await app.inject({ method: 'POST', url: `/api/admin/v1/orders/incidents/${incidentId}/resolution`, headers, payload: { responsibility: 'customer', resolution: '测试更正路由门禁', status: 'confirmed' } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id
    const url = `/api/admin/v1/orders/incidents/resolutions/${id}/corrections`
    const payload = { amountCents: 100, reason: '核对更正门禁', idempotencyKey: 'test-correction' }
    expect((await app.inject({ url })).statusCode).toBe(401)
    const customerHeaders = { authorization: `Bearer ${customerToken}` }
    expect((await app.inject({ url, headers: customerHeaders })).statusCode).toBe(403)
    expect((await app.inject({ method: 'POST', url, headers: customerHeaders, payload })).statusCode).toBe(403)
    expect((await app.inject({ method: 'POST', url, headers, payload: { ...payload, amountCents: 1.1 } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'POST', url, headers, payload })).statusCode).toBe(409)
    const lineUrl = `${url}/wrong-correction/lines/wrong-line`
    expect((await app.inject({ method: 'PATCH', url: `${lineUrl}/review`, headers, payload: { action: 'reject', remark: ' ' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url: `${lineUrl}/review`, headers, payload: { action: 'approve' } })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: `${lineUrl}/refresh`, headers })).statusCode).toBe(404)
    const history = await app.inject({ url, headers })
    expect(history.statusCode, history.body).toBe(200)
    expect(history.json().data).toEqual({ items: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } })
  })
  it('expires only the renewal at 30 minutes even when two timeout workers race', async () => {
    const approvedAt = new Date()
    await prisma.orderExtensionRequest.update({
      where: { id: renewalId },
      data: { status: 'pending_payment', updatedAt: approvedAt }
    })
    const before = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const locksBefore = await prisma.vehicleLock.findMany({ where: { orderNo: before.orderNo }, orderBy: { id: 'asc' } })
    const tasksBefore = await prisma.fulfillmentTask.findMany({ where: { orderId }, orderBy: { id: 'asc' } })
    const deadline = new Date(approvedAt.getTime() + 30 * 60_000)
    await cancelExpiredRenewalRequests(prisma, new Date(deadline.getTime() - 1))
    expect(await prisma.orderExtensionRequest.findUnique({ where: { id: renewalId } })).toMatchObject({ status: 'pending_payment' })
    await Promise.all([cancelExpiredRenewalRequests(prisma, deadline), cancelExpiredRenewalRequests(prisma, deadline)])
    expect(await prisma.orderExtensionRequest.findUnique({ where: { id: renewalId } })).toMatchObject({ status: 'cancelled' })
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toEqual(before)
    expect(await prisma.vehicleLock.findMany({ where: { orderNo: before.orderNo }, orderBy: { id: 'asc' } })).toEqual(locksBefore)
    expect(await prisma.fulfillmentTask.findMany({ where: { orderId }, orderBy: { id: 'asc' } })).toEqual(tasksBefore)
    expect(await prisma.orderStatusLog.count({ where: { orderId, message: { contains: '超过30分钟未支付' } } })).toBe(1)
  })

  it('rejects a new inventory conflict, then charges once and extends the same vehicle and return task', async () => {
    const returnTime = new Date(Date.now() + 3 * 86400000)
    const order = await prisma.order.update({ where: { id: orderId }, data: { returnTime } })
    const renewal = await prisma.orderExtensionRequest.update({
      where: { id: renewalId },
      data: {
        status: 'pending_payment',
        originalReturnTime: returnTime,
        newReturnTime: new Date(returnTime.getTime() + 2 * 86400000)
      }
    })
    const previousPassword = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { paymentPasswordHash: true, paymentPasswordFailedAttempts: true, paymentPasswordLockedUntil: true }
    })
    const scope = { relatedType: 'order_extension_request', relatedId: renewal.id }
    const lot = await prisma.walletFundingLot.create({ data: {
      accountId: customerId, fundingType: 'commission', sourceType: 'renewal_fixture',
      sourceId: renewal.id, originalAmount: renewal.totalAmount, remainingAmount: renewal.totalAmount,
      refundableAmount: 0, withdrawableAmount: renewal.totalAmount, status: 'active'
    } })
    try {
      await prisma.account.update({ where: { id: customerId }, data: {
        paymentPasswordHash: await hashPassword('123456'), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null
      } })
      const dueAt = order.returnTime
      const returnTask = await prisma.fulfillmentTask.create({ data: {
        taskNo: 'RETURN-' + renewal.id, orderId, taskType: 'return', status: 'pending', dueAt
      } })
      const activeExpiry = new Date(Date.now() + 600_000)
      const lock = await prisma.vehicleLock.create({ data: {
        vehicleId: order.vehicleId, accountId: customerId, orderNo: order.orderNo,
        startDate: order.pickupTime, endDate: dueAt, expiresAt: activeExpiry, lockType: 'customer_order'
      } })
      const conflict = await prisma.vehicleLock.create({ data: {
        vehicleId: order.vehicleId, accountId: customerId,
        startDate: dueAt, endDate: renewal.newReturnTime, expiresAt: activeExpiry, lockType: 'customer_temporary'
      } })
      const pay = () => app.inject({
        method: 'POST', url: `/api/v1/orders/${renewal.id}/renewal/pay-wallet`,
        headers: { authorization: `Bearer ${customerToken}` }, payload: { paymentPassword: '123456' }
      })
      try {
        expect((await pay()).statusCode).toBe(409)
        expect(await prisma.walletTransaction.count({ where: scope })).toBe(0)
        await prisma.vehicleLock.delete({ where: { id: conflict.id } })
        const overlappingOrder = await prisma.order.create({ data: {
          orderNo: 'RENEWAL-CONFLICT-' + renewal.id, accountId: customerId, vehicleId: order.vehicleId,
          pickupStoreId: order.pickupStoreId, returnStoreId: order.returnStoreId,
          pickupTime: dueAt, returnTime: renewal.newReturnTime, status: 'paid',
          totalAmount: renewal.totalAmount, actualAmount: renewal.totalAmount,
          contactName: '续租档期冲突测试', contactPhone: '13800000000'
        } })
        try {
          const conflictResponse = await pay()
          expect(conflictResponse.statusCode, conflictResponse.body).toBe(409)
          expect(conflictResponse.json().message).toContain('后续订单冲突')
          expect(await prisma.walletTransaction.count({ where: scope })).toBe(0)
        } finally {
          await prisma.order.delete({ where: { id: overlappingOrder.id } })
        }
        const balanceBefore = await prisma.account.findUniqueOrThrow({ where: { id: customerId }, select: { balance: true } })
        for (const [payload, code] of [[{}, 400], [{ paymentPassword: '654321' }, 409]] as const) {
          const rejected = await app.inject({ method: 'POST', url: `/api/v1/orders/${renewal.id}/renewal/pay-wallet`, headers: { authorization: `Bearer ${customerToken}` }, payload })
          expect(rejected.statusCode, rejected.body).toBe(code)
          if (code === 409) expect(rejected.json().message).toContain('支付密码不正确')
        }
        expect(await prisma.walletTransaction.count({ where: scope })).toBe(0)
        expect(await prisma.account.findUniqueOrThrow({ where: { id: customerId }, select: { balance: true } })).toEqual(balanceBefore)
        expect(await prisma.orderExtensionRequest.findUniqueOrThrow({ where: { id: renewal.id } })).toMatchObject({ status: 'pending_payment' })
        await prisma.$transaction(tx => scheduleRentalReturnSms(tx, order, new Date(order.returnTime.getTime() - 86400001)))
        const appointments = () => prisma.notificationMessage.findMany({
          where: { id: { startsWith: `${scheduledReturnSmsPrefix}${orderId}-` } }
        })
        expect(await appointments()).toHaveLength(2)
        const responses = await Promise.all([pay(), pay()])
        for (const response of responses) expect(response.statusCode, response.body).toBe(200)
        expect(await prisma.walletTransaction.count({ where: scope })).toBe(1)
        expect(await prisma.order.findUnique({ where: { id: orderId } })).toMatchObject({
          vehicleId: order.vehicleId, status: 'in_use', returnTime: renewal.newReturnTime
        })
        expect(await prisma.vehicleLock.findUnique({ where: { id: lock.id } })).toMatchObject({ endDate: renewal.newReturnTime })
        expect(await prisma.fulfillmentTask.findUnique({ where: { id: returnTask.id } })).toMatchObject({ dueAt: renewal.newReturnTime })
        const schedules = await appointments()
        expect(schedules.filter(message => message.status === 'skipped')).toHaveLength(2)
        expect(schedules.filter(message => message.status === 'pending').map(message => message.metadata)).toEqual(expect.arrayContaining([
          expect.objectContaining({ nextAttemptAt: renewal.newReturnTime.toISOString() }),
          expect.objectContaining({ nextAttemptAt: new Date(renewal.newReturnTime.getTime() - 86400000).toISOString() })
        ]))
      } finally {
        await prisma.vehicleLock.deleteMany({ where: { id: { in: [lock.id, conflict.id] } } })
      }
    } finally {
      await prisma.walletFundingMovement.deleteMany({ where: { lotId: lot.id } })
      await prisma.walletFundingLot.delete({ where: { id: lot.id } })
      await prisma.account.update({ where: { id: customerId }, data: previousPassword })
    }
  })

  it.each(['already reviewed', 'ended order', 'changed return time'] as const)(
    'rejects renewal review without writes for %s', async (scenario) => {
      if (scenario === 'already reviewed') {
        await prisma.orderExtensionRequest.update({ where: { id: renewalId }, data: { status: 'pending_payment' } })
      } else if (scenario === 'ended order') {
        await prisma.order.update({ where: { id: orderId }, data: { status: 'completed' } })
      } else {
        const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
        await prisma.order.update({ where: { id: orderId }, data: { returnTime: new Date(order.returnTime.getTime() + 60_000) } })
      }
      const snapshot = () => Promise.all([
        prisma.order.findUniqueOrThrow({ where: { id: orderId } }),
        prisma.orderExtensionRequest.findUniqueOrThrow({ where: { id: renewalId } }),
        prisma.orderStatusLog.findMany({ where: { orderId }, orderBy: { id: 'asc' } }),
        prisma.adminAuditLog.findMany({ where: { targetId: renewalId }, orderBy: { id: 'asc' } })
      ])
      const before = await snapshot()
      for (const action of ['approve', 'reject']) {
        const response = await app.inject({
          method: 'POST', url: `/api/admin/v1/orders/renewals/${renewalId}/review`,
          headers: { authorization: `Bearer ${adminToken}` }, payload: { action, remark: '状态已变化' }
        })
        expect(response.statusCode, response.body).toBe(409)
        expect(response.json().message).toBe(scenario === 'already reviewed'
          ? '续租申请已审核，请刷新后查看'
          : '订单状态或还车时间已变化，请重新核对续租申请')
        expect(await snapshot()).toEqual(before)
      }
    }
  )

  it('车辆调店后续租试算、创建与并发审批均按原订单取车门店价格', async () => {
    const renewalFixture = await prisma.orderExtensionRequest.findUniqueOrThrow({ where: { id: renewalId }, include: { order: { include: { vehicle: true } } } })
    const vehicle = renewalFixture.order.vehicle
    const start = new Date('2036-05-12T10:00:00Z')
    const end = new Date('2036-05-14T10:00:00Z')
    await prisma.order.update({ where: { id: orderId }, data: { returnTime: start } })
    await prisma.orderExtensionRequest.update({ where: { id: renewalId }, data: { originalReturnTime: start, newReturnTime: end } })
    const shared = { active: true, reason: '续租审核报价测试', createdById: 'test', startDate: '2036-05-12', endDate: '2036-05-13' }
    const replacementId = 'renewal-confirmation-replacement'
    const otherStoreRuleId = 'renewal-current-store-replacement'
    const vehicleRuleId = 'renewal-confirmation-vehicle'
    await prisma.vehicleRentalPriceRule.create({ data: {
      ...shared, id: replacementId, name: '续租门店价', kind: 'replacement', amountCents: 88000,
      targets: { create: { targetKey: replacementId, storeId: vehicle.storeId, brandModelProfileId: vehicle.brandModelProfileId! } }
    } })
    await prisma.vehicleRentalPriceRule.create({ data: {
      ...shared, id: otherStoreRuleId, name: '调入门店价', kind: 'replacement', amountCents: 58000,
      targets: { create: { targetKey: otherStoreRuleId, storeId: 'store_hz_002', brandModelProfileId: vehicle.brandModelProfileId! } }
    } })
    await prisma.vehicleRentalPriceRule.create({ data: {
      ...shared, id: vehicleRuleId, name: '续租车辆差额', kind: 'vehicle_add', amountCents: 10000,
      targets: { create: { targetKey: vehicleRuleId, vehicleId: vehicle.id } }
    } })
    try {
    const headers = { authorization: `Bearer ${customerToken}` }
    const before = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    await prisma.vehicle.update({ where: { id: vehicle.id }, data: { storeId: 'store_hz_002' } })
    const preview = await app.inject({ method: 'POST', url: '/api/v1/orders/' + orderId + '/renewal/calculate', headers, payload: { days: 2 } })
    expect(preview.statusCode, preview.body).toBe(200)
    expect(preview.json().data).toMatchObject({ totalAmount: 1960 })
    const requested = await app.inject({
      method: 'POST', url: `/api/v1/orders/${orderId}/renewal`, headers, payload: { days: 2 }
    })
    expect(requested.statusCode, requested.body).toBe(200)
    const { extensionId } = requested.json().data
    expect(await prisma.orderExtensionRequest.findUniqueOrThrow({ where: { id: extensionId } })).toMatchObject({ status: 'pending', totalAmount: 196000 })
    const customerDetail = () => app.inject({ method: 'GET', url: `/api/v1/orders/${orderId}`, headers })
    const beforeApproval = await customerDetail()
    expect(beforeApproval.statusCode, beforeApproval.body).toBe(200)
    expect(beforeApproval.json().data.aftersaleSummary.renewals.payable).toBeNull()

    const payment = await app.inject({
      method: 'POST', url: `/api/v1/orders/${extensionId}/renewal/pay-wallet`, headers,
      payload: { paymentPassword: '123456' }
    })
    expect(payment.statusCode).toBe(409)
    expect(payment.json()).toMatchObject({ message: '续租尚未得到管理端确认' })
    expect(await prisma.walletTransaction.count({ where: { relatedType: 'order_extension_request', relatedId: extensionId } })).toBe(0)
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({
      status: before.status, returnTime: before.returnTime, actualAmount: before.actualAmount
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/renewals?status=pending&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        renewals: expect.arrayContaining([
          expect.objectContaining({
            id: renewalId,
            orderId,
            orderNo: ORDER_NO,
            status: 'pending',
            requestedDays: 2,
            customer: expect.objectContaining({
              id: customerId
            }),
            vehicle: expect.objectContaining({
              id: AFTERSALE_VEHICLE_ID
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const review = () => app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/renewals/${encodeURIComponent(renewalId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'renewal accepted'
      }
    })

    const reviews = await Promise.all([review(), review()])
    expect(reviews.map(response => response.statusCode).sort()).toEqual([200, 409])
    expect(reviews.find(response => response.statusCode === 409)?.json().message).toBe('续租申请已审核，请刷新后查看')
    const reviewResponse = reviews.find(response => response.statusCode === 200)!
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: renewalId,
        action: 'approve',
        status: 'pending_payment',
        orderNo: ORDER_NO,
        dailyPrice: 980,
        totalAmount: 1960
      }
    })

    const order = await prisma.order.findUnique({
      where: { id: orderId }
    })
    expect(order?.returnTime).toEqual(start)
    expect(await prisma.orderExtensionRequest.findUnique({ where: { id: renewalId } })).toMatchObject({
      dailyPrice: 98000, totalAmount: 196000, pricingSnapshot: { rentalFeeCents: 196000 }
    })
    const approved = await prisma.orderExtensionRequest.findUniqueOrThrow({ where: { id: renewalId } })
    const afterApproval = await customerDetail()
    expect(afterApproval.statusCode, afterApproval.body).toBe(200)
    expect(afterApproval.json().data.aftersaleSummary.renewals.payable).toEqual({ id: renewalId, totalAmount: 1960, paymentDeadline: new Date(approved.updatedAt.getTime() + 30 * 60 * 1000).toISOString() })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'orders',
        action: 'orders.renewal.review',
        targetType: 'order_extension_request',
        targetId: renewalId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLogs).toHaveLength(1)
    const [auditLog] = auditLogs
    expect(await prisma.orderStatusLog.count({ where: { orderId, message: { contains: `续租申请 ${approved.extensionNo} 已确认` } } })).toBe(1)

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'renewal accepted'
    })
    expect(auditLog?.before).toMatchObject({
      status: 'pending'
    })
    expect(auditLog?.after).toMatchObject({
      status: 'pending_payment'
    })
    } finally {
      await prisma.vehicle.update({ where: { id: vehicle.id }, data: { storeId: vehicle.storeId } })
      const ruleIds = [replacementId, otherStoreRuleId, vehicleRuleId]
      await prisma.vehicleRentalPriceRuleTarget.deleteMany({ where: { targetKey: { in: ruleIds } } })
      await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: ruleIds } } })
    }
  })

  it('微信异常上报响应丢失后重试只建一单并保留办理审计', async () => {
    const role = { id: 399, code: 'test_incident_retry', type: 'admin', name: '现场异常测试' }
    const staff = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    await prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, permissions: ['orders.aftersale.incidents.handle'] } })
    await prisma.account.update({ where: { id: staff.id }, data: { roles: [role] } })
    const session = await prisma.session.create({ data: { accountId: staff.id, currentStoreId: 'store_hz_001', refreshTokenHash: crypto.randomUUID(), expiresAt: new Date(Date.now() + 600000) } })
    const token = app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'staff', sessionId: session.id, roles: [role] })
    const description = '同一提交请求只登记一次'
    const payload = { requestId: crypto.randomUUID(), orderIdOrOrderNo: orderId, reportType: 'rescue', description }
    const submit = (body = payload) => app.inject({ method: 'POST', url: '/api/ops/v1/orders/incidents', headers: { authorization: `Bearer ${token}` }, payload: body })
    try {
      const results = await Promise.all([submit(), submit()])
      for (const result of results) expect(result.statusCode, result.body).toBe(200)
      const original = results[0].json().data
      expect(results[1].json().data).toEqual(original)
      expect(await prisma.orderIncidentReport.count({ where: { orderId, description } })).toBe(1)
      expect(await prisma.orderStatusLog.count({ where: { orderId, message: { contains: original.reportNo } } })).toBe(1)
      expect(await prisma.adminAuditLog.count({ where: { action: 'orders.incident.create', targetId: original.id, actorId: staff.id } })).toBe(1)
      expect((await submit({ ...payload, description: '改变原请求内容' })).statusCode).toBe(409)
    } finally {
      await prisma.session.delete({ where: { id: session.id } })
      await prisma.account.update({ where: { id: staff.id }, data: { roles: staff.roles ?? undefined } })
      await prisma.adminRolePermission.delete({ where: { roleCode: role.code } })
    }
  })

  it('lets pc admin create an incident report for an existing order', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/orders/incidents',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderIdOrOrderNo: ORDER_NO,
        reportType: 'rescue',
        description: '运营接到客户道路救援电话，需要安排救援跟进。',
        imageAssetIds: [],
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 200 号',
          latitude: 30.2085,
          longitude: 120.2122
        }
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        reportNo: expect.stringMatching(/^IR\d{8}[A-Z0-9]{6}$/),
        orderId,
        orderNo: ORDER_NO,
        reportType: 'rescue',
        description: '运营接到客户道路救援电话，需要安排救援跟进。',
        imageAssetIds: [],
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 200 号',
          latitude: 30.2085,
          longitude: 120.2122
        },
        status: 'reported',
        handlingTemplates: expect.arrayContaining([
          expect.objectContaining({
            code: 'rescue_followup',
            label: '救援跟进处理'
          })
        ])
      }
    })

    const created = await prisma.orderIncidentReport.findUnique({
      where: { reportNo: response.json().data.reportNo }
    })
    expect(created).toMatchObject({
      orderId,
      reportType: 'rescue',
      description: '运营接到客户道路救援电话，需要安排救援跟进。',
      contactPhone: '13800000000',
      address: '杭州市滨江区江南大道 200 号',
      status: 'reported'
    })

    const statusLog = await prisma.orderStatusLog.findFirst({
      where: {
        orderId,
        message: { contains: '运营新建救援异常单' }
      }
    })
    expect(statusLog).not.toBeNull()

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.create',
        targetType: 'order_incident_report',
        targetId: created?.id
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: '运营接到客户道路救援电话，需要安排救援跟进。'
    })
    expect(auditLog?.after).toMatchObject({
      reportType: 'rescue',
      orderNo: ORDER_NO
    })
  })

  it('lists incident reports and creates a mobile fulfillment follow-up task', async () => {
    const violationIncident = await prisma.orderIncidentReport.create({
      data: {
        orderId,
        reportNo: 'IRADMINVIOLATION001',
        reportType: 'violation',
        description: 'Customer reported a traffic violation notice',
        imageUrls: [],
        contactPhone: '13800000000',
        address: 'Hangzhou West Lake Store',
        status: 'reported'
      }
    })
    await prisma.orderIncidentResolutionLedger.create({
      data: {
        resolutionNo: 'RSADMINLIST001',
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        responsibility: 'platform',
        claimStatus: 'approved',
        claimAmount: 150000,
        approvedClaimAmount: 120000,
        compensationType: 'wallet_credit',
        compensationAmount: 30000,
        deductGuaranteeAmount: 5000,
        resolution: 'Insurance approved part of the repair cost',
        negotiationSummary: 'Admin list summary fixture',
        attachments: [],
        status: 'confirmed'
      }
    })
    const summaryExpense = await prisma.orderIncidentExpenseReview.create({
      data: {
        expenseNo: 'EXADMINLIST001',
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor summary',
        invoiceNo: 'INV-ADMIN-SUMMARY-001',
        amount: 128000,
        taxAmount: 7680,
        description: 'Incident list summary expense fixture',
        attachments: [],
        status: 'approved',
        reviewRemark: 'approved for incident summary',
        reviewedAt: new Date('2026-05-11T08:30:00.000Z')
      }
    })
    await prisma.orderIncidentVendorSettlementLedger.create({
      data: {
        settlementNo: 'VSADMINLIST001',
        expenseId: summaryExpense.id,
        expenseNo: 'EXADMINLIST001',
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor summary',
        invoiceNo: 'INV-ADMIN-SUMMARY-001',
        payableAmount: 128000,
        taxAmount: 7680,
        payeeAccountName: 'Repair vendor summary Co.',
        payeeAccountNo: '6222000011113333',
        payeeBankName: 'Hangzhou Bank',
        settlementRemark: 'confirmed payable for incident summary',
        attachments: [],
        status: 'confirmed',
        operatedAt: new Date('2026-05-11T09:00:00.000Z')
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/incidents?status=reported&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        incidents: expect.arrayContaining([
          expect.objectContaining({
            id: incidentId,
            orderId,
            orderNo: ORDER_NO,
            reportType: 'breakdown',
            status: 'reported',
            customer: expect.objectContaining({
              id: customerId
            }),
            vehicle: expect.objectContaining({
              id: AFTERSALE_VEHICLE_ID
            }),
            resolutionSummary: expect.objectContaining({
              total: 1,
              statusCounts: expect.objectContaining({
                confirmed: 1
              }),
              claimStatusCounts: expect.objectContaining({
                approved: 1
              }),
              claimAmount: 1500,
              approvedClaimAmount: 1200,
              compensationAmount: 300,
              deductGuaranteeAmount: 50
            }),
            expenseSummary: expect.objectContaining({
              total: 1,
              statusCounts: expect.objectContaining({
                approved: 1
              }),
              amount: 1280,
              approvedAmount: 1280,
              taxAmount: 76.8
            }),
            vendorSettlementSummary: expect.objectContaining({
              total: 1,
              statusCounts: expect.objectContaining({
                confirmed: 1
              }),
              payableAmount: 1280,
              paidAmount: 0,
              taxAmount: 76.8
            }),
            handlingTemplates: expect.arrayContaining([
              expect.objectContaining({
                code: 'breakdown_repair',
                label: '故障维修处理',
                taskType: 'repair',
                vehicleStatus: 'maintenance',
                operationRecord: expect.objectContaining({
                  recordType: 'maintenance',
                  title: 'IRADMIN001 故障维修处理'
                })
              })
            ])
          }),
          expect.objectContaining({
            id: violationIncident.id,
            reportNo: 'IRADMINVIOLATION001',
            reportType: 'violation',
            handlingTemplates: expect.arrayContaining([
              expect.objectContaining({
                code: 'violation_followup',
                label: '违章核查处理',
                taskType: 'incident_followup',
                vehicleStatus: 'locked',
                operationRecord: expect.objectContaining({
                  recordType: 'inspection',
                  title: 'IRADMINVIOLATION001 违章核查处理'
                })
              })
            ])
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const focusedListResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents?incidentId=${encodeURIComponent(incidentId)}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(focusedListResponse.statusCode).toBe(200)
    expect(focusedListResponse.json()).toMatchObject({
      code: 0,
      data: {
        incidents: [
          expect.objectContaining({
            id: incidentId,
            reportNo: 'IRADMIN001'
          })
        ],
        pagination: expect.objectContaining({
          total: 1
        })
      }
    })

    const statusResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'processing',
        remark: 'dispatch field verification',
        createTask: true,
        assigneeId: mobileAdminId,
        dueAt: '2026-05-11T09:00:00.000Z'
      }
    })

    expect(statusResponse.statusCode).toBe(200)
    expect(statusResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: incidentId,
        status: 'processing',
        followUpTask: expect.objectContaining({
          orderId,
          taskType: 'incident_followup',
          assigneeId: mobileAdminId
        })
      }
    })

    const task = await prisma.fulfillmentTask.findFirst({
      where: {
        orderId,
        taskType: 'incident_followup',
        assigneeId: mobileAdminId
      }
    })
    expect(task).toBeTruthy()

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.status.update',
        targetType: 'order_incident_report',
        targetId: incidentId
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'dispatch field verification'
    })
    expect(auditLog?.before).toMatchObject({
      status: 'reported'
    })
    expect(auditLog?.after).toMatchObject({
      status: 'processing'
    })
    expect(auditLog?.metadata).toMatchObject({
      createdTaskId: expect.any(String),
      assigneeId: mobileAdminId
    })
  })

  it('links incident repair work orders with vehicle operation cost records', async () => {
    const statusResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'processing',
        remark: 'repair and cost follow-up',
        createTask: true,
        taskType: 'repair',
        assigneeId: mobileAdminId,
        dueAt: '2026-05-11T09:00:00.000Z',
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'maintenance',
          title: 'Admin aftersale repair - air conditioner',
          status: 'pending',
          occurredAt: '2026-05-11T08:00:00.000Z',
          cost: 860,
          mileage: 32000,
          handlerName: 'Repair vendor A',
          description: 'Created from incident IRADMIN001',
          attachments: []
        }
      }
    })

    expect(statusResponse.statusCode, statusResponse.body).toBe(200)
    const repairOrder = await prisma.serviceWorkOrder.findFirstOrThrow({where:{incidentReportId:incidentId}})
    const occupancy = await prisma.vehicleLock.findFirstOrThrow({where:{orderNo:repairOrder.workOrderNo,lockType:'maintenance',releasedAt:null}})
    expect(occupancy.vehicleId).toBe(repairOrder.vehicleId)
    expect(occupancy.endDate.getUTCFullYear()).toBe(9999)
    const responsePayload = statusResponse.json()
    expect(responsePayload).toMatchObject({
      code: 0,
      data: {
        id: incidentId,
        status: 'processing',
        followUpTask: expect.objectContaining({
          orderId,
          taskType: 'repair',
          assigneeId: mobileAdminId
        }),
        operationRecord: expect.objectContaining({
          vehicleId: AFTERSALE_VEHICLE_ID,
          recordType: 'maintenance',
          title: 'Admin aftersale repair - air conditioner',
          status: 'pending',
          cost: 860,
          mileage: 32000,
          handlerName: 'Repair vendor A',
          attachments: []
        })
      }
    })

    const linkedRows = await prisma.$queryRawUnsafe<Array<{
      followUpTaskId: string | null
      operationRecordId: string | null
    }>>(`SELECT \`followUpTaskId\`, \`operationRecordId\` FROM \`OrderIncidentReport\` WHERE \`id\` = '${incidentId}'`)
    expect(linkedRows[0]?.followUpTaskId).toBe(responsePayload.data.followUpTask.id)
    expect(linkedRows[0]?.operationRecordId).toBe(responsePayload.data.operationRecord.id)

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: AFTERSALE_VEHICLE_ID }
    })
    expect(vehicle?.status).toBe('maintenance')

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/orders/incidents?status=processing&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        incidents: expect.arrayContaining([
          expect.objectContaining({
            id: incidentId,
            followUpTask: expect.objectContaining({
              taskType: 'repair'
            }),
            operationRecord: expect.objectContaining({
              recordType: 'maintenance',
              cost: 860
            })
          })
        ])
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.status.update',
        targetType: 'order_incident_report',
        targetId: incidentId
      },
      orderBy: { createdAt: 'desc' }
    })

    expect(auditLog?.metadata).toMatchObject({
      createdTaskId: responsePayload.data.followUpTask.id,
      taskType: 'repair',
      operationRecordId: responsePayload.data.operationRecord.id,
      vehicleStatus: 'maintenance'
    })
  })

  it('requires confirmation and debits once for an existing rental charge after return', async () => {
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const adminHeaders = { authorization: `Bearer ${adminToken}` }
    const customerHeaders = { authorization: `Bearer ${customerToken}` }
    const createCharge = () => app.inject({
      method: 'POST', url: `/api/admin/v1/orders/${orderId}/additional-charges`,
      headers: adminHeaders, payload: { amountCents: 100, reason: '已发生的车辆清洁费用' }
    })
    for (const status of ['pending', 'paid', 'ready', 'completed', 'cancelled']) {
      await prisma.order.update({ where: { id: orderId }, data: { status } })
      expect((await createCharge()).statusCode).toBe(409)
    }
    await prisma.order.update({ where: { id: orderId }, data: { status: 'in_use' } })
    for (const amountCents of [0, -1]) {
      const invalid = await app.inject({
        method: 'POST', url: `/api/admin/v1/orders/${orderId}/additional-charges`, headers: adminHeaders,
        payload: { amountCents, reason: '验证附加费用金额下限' }
      })
      expect(invalid.statusCode).toBe(400)
    }
    const created = await createCharge()
    expect(created.statusCode, created.body).toBe(200)
    const chargeId = created.json().data.id
    await prisma.order.update({ where: { id: orderId }, data: { status: 'completed' } })
    const archive = await app.inject({
      method: 'POST', url: `/api/admin/v1/orders/${orderId}/archive`,
      headers: adminHeaders, payload: { reason: '验证附加费用归档门禁' }
    })
    expect(archive.statusCode, archive.body).toBe(409)
    expect(archive.json().message).toContain('附加费用尚未结清')
    const listCharges = () => app.inject({
      method: 'GET', url: `/api/v1/orders/${orderId}/additional-charges`, headers: customerHeaders
    })
    const beforePayment = await listCharges()
    expect(beforePayment.statusCode, beforePayment.body).toBe(200)
    expect(beforePayment.json().data).toContainEqual(expect.objectContaining({ id: chargeId, amount: 100, status: 'pending_confirmation' }))
    const url = `/api/v1/orders/additional-charges/${chargeId}`
    const other = await issueTestCustomerToken(app, (await prisma.account.findUniqueOrThrow({ where: { phone: '13600000000' } })).id)
    const foreignConfirmation = await app.inject({
      method: 'POST', url: url + '/confirm', headers: { authorization: `Bearer ${other}` }
    })
    expect(foreignConfirmation.statusCode).toBe(404)
    expect(await prisma.rentalAdditionalCharge.findUnique({ where: { id: chargeId } })).toMatchObject({ status: 'pending_confirmation' })
    const pay = () => app.inject({
      method: 'POST', url: url + '/pay-wallet', headers: customerHeaders, payload: { paymentPassword: '123456' }
    })
    expect((await pay()).statusCode).toBe(409)
    const priorPassword = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { paymentPasswordHash: true, paymentPasswordFailedAttempts: true, paymentPasswordLockedUntil: true }
    })
    const scope = { relatedType: 'rental_additional_charge', relatedId: chargeId }
    const lot = await prisma.walletFundingLot.create({ data: {
      accountId: customerId, fundingType: 'commission', sourceType: 'additional_charge_fixture', sourceId: chargeId,
      originalAmount: 100, remainingAmount: 100, refundableAmount: 0, withdrawableAmount: 100, status: 'active'
    } })
    try {
      await prisma.account.update({ where: { id: customerId }, data: {
        paymentPasswordHash: await hashPassword('123456'), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null
      } })
      const confirmed = await app.inject({ method: 'POST', url: url + '/confirm', headers: customerHeaders })
      expect(confirmed.statusCode, confirmed.body).toBe(200)
      for (const result of await Promise.all([pay(), pay()])) expect(result.statusCode, result.body).toBe(200)
      expect(await prisma.walletTransaction.count({ where: scope })).toBe(1)
      const afterPayment = await listCharges()
      expect(afterPayment.statusCode, afterPayment.body).toBe(200)
      expect(afterPayment.json().data).toContainEqual(expect.objectContaining({ id: chargeId, amount: 100, status: 'paid' }))
      expect(await prisma.rentalAdditionalCharge.findUnique({ where: { id: chargeId } })).toMatchObject({
        amount: 100, confirmedById: customerId, status: 'paid'
      })
      expect(await prisma.order.findUnique({ where: { id: orderId } })).toMatchObject({
        totalAmount: order.totalAmount, actualAmount: order.actualAmount, status: 'completed'
      })
    } finally {
      await prisma.walletTransaction.deleteMany({ where: scope })
      await prisma.walletFundingMovement.deleteMany({ where: { lotId: lot.id } })
      await prisma.walletFundingLot.delete({ where: { id: lot.id } })
      await prisma.account.update({ where: { id: customerId }, data: priorPassword })
      await prisma.order.update({ where: { id: orderId }, data: { status: order.status } })
    }
  })

  it('executes only one original settlement across concurrent drafts of the same incident', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const create = () => app.inject({ method: 'POST', url: `/api/admin/v1/orders/incidents/${incidentId}/resolution`, headers,
      payload: { responsibility: 'platform', compensationType: 'wallet_credit', compensationAmount: 30, resolution: '同一异常重复赔付验证', status: 'confirmed' } })
    const drafts = await Promise.all([create(), create()])
    for (const response of drafts) expect(response.statusCode, response.body).toBe(200)
    const ids = drafts.map(response => response.json().data.id as string)
    const { balance } = await prisma.account.findUniqueOrThrow({ where: { id: customerId }, select: { balance: true } })
    const settlements = await Promise.all(ids.map(id => app.inject({ method: 'PATCH', url: `/api/admin/v1/orders/incidents/resolutions/${id}/status`, headers, payload: { status: 'settled', remark: '执行原结算' } })))
    expect(settlements.map(response => response.statusCode).sort()).toEqual([200, 409])
    expect((await create()).statusCode).toBe(409)
    expect(await prisma.orderIncidentResolutionLedger.count({ where: { incidentId } })).toBe(2)
    expect(await prisma.walletTransaction.count({ where: { relatedId: { in: ids }, source: 'INCIDENT_COMPENSATION' } })).toBe(1)
    expect(await prisma.account.findUniqueOrThrow({ where: { id: customerId }, select: { balance: true } })).toEqual({ balance: balance + 3000 })
  })

  it('credits both incident compensations for concurrent settlements on different rentals of one account', async () => {
    const { id: _originalId, ...order } = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const other = await prisma.order.create({ data: {
      orderNo: `${ORDER_NO}-COMPENSATION`, accountId: customerId, vehicleId: order.vehicleId,
      pickupStoreId: order.pickupStoreId, returnStoreId: order.returnStoreId, pickupTime: order.pickupTime,
      returnTime: order.returnTime, status: 'in_use', totalAmount: order.totalAmount, actualAmount: order.actualAmount,
      insuranceType: order.insuranceType, contactName: order.contactName, contactPhone: order.contactPhone,
      contactIdCard: order.contactIdCard, contactDriverLicense: order.contactDriverLicense
    } })
    const otherIncident = await prisma.orderIncidentReport.create({ data: { orderId: other.id, reportNo: 'IR-COMPENSATION-OTHER', reportType: 'breakdown', description: '并发赔付测试', imageUrls: [], contactPhone: '13800000000', address: '测试门店', status: 'reported' } })
    const headers = { authorization: `Bearer ${adminToken}` }
    const requests = await Promise.all([incidentId, otherIncident.id].map(id => app.inject({
      method: 'POST', url: `/api/admin/v1/orders/incidents/${id}/resolution`, headers,
      payload: { responsibility: 'platform', compensationType: 'wallet_credit', compensationAmount: 30, resolution: '并发钱包赔付', status: 'confirmed' }
    })))
    for (const response of requests) expect(response.statusCode, response.body).toBe(200)
    const ids = requests.map(response => response.json().data.id as string)
    const { balance } = await prisma.account.findUniqueOrThrow({ where: { id: customerId }, select: { balance: true } })
    const settlements = await Promise.all(ids.map(id => app.inject({ method: 'PATCH', url: `/api/admin/v1/orders/incidents/resolutions/${id}/status`, headers, payload: { status: 'settled', remark: '并发钱包赔付' } })))
    for (const response of settlements) expect(response.statusCode, response.body).toBe(200)
    expect(await prisma.account.findUniqueOrThrow({ where: { id: customerId }, select: { balance: true } })).toEqual({ balance: balance + 6000 })
    const entries = await prisma.walletTransaction.findMany({ where: { relatedId: { in: ids }, source: 'INCIDENT_COMPENSATION' }, orderBy: { balanceAfter: 'asc' } })
    expect(entries.map(entry => [entry.amount, entry.balanceAfter])).toEqual([[3000, balance + 3000], [3000, balance + 6000]])
  })

  it('deducts both deposits and issues only one shortfall request under concurrent settlement', async () => {
    const created = await app.inject({
      method: 'POST', url: `/api/admin/v1/orders/incidents/${incidentId}/resolution`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        responsibility: 'customer', claimStatus: 'submitted', claimAmount: 1500, approvedClaimAmount: 1200,
        compensationType: 'wallet_credit', compensationAmount: 0, deductGuaranteeAmount: 900,
        resolution: '双保证金不足并发验证', negotiationSummary: '等待用户补款', assetIds: [], status: 'confirmed'
      }
    })
    expect(created.statusCode, created.body).toBe(200)
    const resolutionId = created.json().data.id
    await prisma.orderGuaranteeLedger.createMany({ data: [
      { guaranteeNo: 'GD-AFTERSALE-VEHICLE', guaranteeType: 'rental_deposit', amount: 30000, frozenAmount: 30000 },
      { guaranteeNo: 'GD-AFTERSALE-VIOLATION', guaranteeType: 'violation_deposit', amount: 20000, frozenAmount: 20000 }
    ].map(deposit => ({ ...deposit, orderId, orderNo: ORDER_NO, accountId: customerId, status: 'frozen', reason: '并发结算测试' })) })
    const now = new Date()
    const resolution = await prisma.orderIncidentResolutionLedger.update({
      where: { id: resolutionId }, data: { agreementDueAt: now }
    })
    await Promise.all([
      autoSettleExpiredIncidentResolutions(prisma, now),
      autoSettleExpiredIncidentResolutions(prisma, now)
    ])
    const reminderLogs = await prisma.orderStatusLog.findMany({ where: { orderId, message: { contains: `${resolution.resolutionNo} 已超过24小时未签署` } }, select: { status: true } })
    const currentOrder = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
    expect(currentOrder.status).not.toBe('settled_pending_payment')
    expect(reminderLogs).toEqual([{ status: currentOrder.status }])
    const reminders = await prisma.notificationMessage.findMany({ where: { id: `incident-overdue-${resolutionId}` } })
    expect(reminders).toHaveLength(1)
    expect(reminders[0]).toMatchObject({ storeId: 'store_hz_001', recipientAccountId: null, type: 'rental_incident_agreement_overdue', metadata: { orderNo: ORDER_NO, resolutionId } })
    const adminMessages = await app.inject({ url: `/api/admin/v1/notifications/messages?type=rental_incident_agreement_overdue&keyword=${encodeURIComponent(resolution.resolutionNo)}`, headers: { authorization: `Bearer ${adminToken}` } })
    expect(adminMessages.statusCode, adminMessages.body).toBe(200)
    expect(adminMessages.json().data.messages).toEqual([expect.objectContaining({ id: reminders[0]!.id, title: '异常协议逾期待处理', storeId: 'store_hz_001' })])
    expect(await prisma.orderGuaranteeLedger.count({ where: { orderId, status: 'frozen' } })).toBe(2)
    expect(await prisma.orderIncidentTopUp.count({ where: { resolutionId } })).toBe(0)
    expect(await prisma.orderIncidentResolutionLedger.findUniqueOrThrow({ where: { id: resolutionId } })).toMatchObject({ status: 'confirmed', settledAt: null })
    const settle = (deductGuaranteeAmount = 1000, remark = '按确认责任调整拟扣金额') => app.inject({
      method: 'PATCH', url: `/api/admin/v1/orders/incidents/resolutions/${resolutionId}/status`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { status: 'settled', deductGuaranteeAmount, remark }
    })
    expect((await settle(1201)).statusCode).toBe(409)
    expect((await settle(1000, '')).statusCode).toBe(400)
    expect(await prisma.orderGuaranteeLedger.count({ where: { orderId, status: 'frozen' } })).toBe(2)
    const results = await Promise.all([settle(), settle()])
    expect(results.map(result => result.statusCode).sort(), results.map(result => result.body).join('\n')).toEqual([200, 409])
    expect(results.find(result => result.statusCode === 200)?.json().data.hasIssuedTopUp).toBe(true)
    expect(await prisma.orderGuaranteeLedger.findMany({
      where: { orderId }, orderBy: { guaranteeType: 'asc' },
      select: { deductedAmount: true, frozenAmount: true, status: true }
    })).toEqual([
      { deductedAmount: 30000, frozenAmount: 0, status: 'deducted' },
      { deductedAmount: 20000, frozenAmount: 0, status: 'deducted' }
    ])
    expect(await prisma.orderIncidentTopUp.findMany({ where: { resolutionId }, select: { amount: true, status: true } }))
      .toEqual([{ amount: 50000, status: 'pending' }])
    expect(await prisma.notificationMessage.findMany({
      where: { recipientAccountId: customerId, type: 'rental_incident_settlement', metadata: { path: '$.resolutionId', equals: resolutionId } },
      select: { channel: true, status: true, title: true }
    })).toEqual([{ channel: 'in_app', status: 'sent', title: '异常结算待补款' }])
    expect(await prisma.order.findUnique({ where: { id: orderId } })).toMatchObject({ status: 'settled_pending_payment' })
    expect(await prisma.orderIncidentResolutionLedger.findUnique({ where: { id: resolutionId } })).toMatchObject({
      status: 'confirmed', settledAt: null
    })
    const archive = await app.inject({
      method: 'POST', url: `/api/admin/v1/orders/${orderId}/archive`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '验证异常补款归档门禁' }
    })
    expect(archive.statusCode, archive.body).toBe(409)
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({ archivedAt: null })
    await prisma.order.update({ where: { id: orderId }, data: { status: 'completed' } })
    const archiveWithPendingDebt = await app.inject({
      method: 'POST', url: `/api/admin/v1/orders/${orderId}/archive`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '验证已完成订单仍不可带欠款归档' }
    })
    expect(archiveWithPendingDebt.statusCode, archiveWithPendingDebt.body).toBe(409)
    expect(archiveWithPendingDebt.json().message).toContain('异常补款尚未付清')
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({ archivedAt: null })
    await prisma.order.update({ where: { id: orderId }, data: { status: 'settled_pending_payment' } })
    await prisma.orderIncidentTopUp.updateMany({ where: { resolutionId }, data: { status: 'expired' } })
    expect((await settle()).statusCode).toBe(409)
    expect(await prisma.orderIncidentTopUp.findMany({ where: { resolutionId }, select: { status: true } }))
      .toEqual([{ status: 'expired' }])
    await prisma.order.update({ where: { id: orderId }, data: { status: 'completed' } })
    const archiveWithExpiredDebt = await app.inject({
      method: 'POST', url: `/api/admin/v1/orders/${orderId}/archive`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '验证过期欠款仍阻止归档' }
    })
    expect(archiveWithExpiredDebt.statusCode).toBe(409)
    expect(archiveWithExpiredDebt.json().message).toContain('异常补款尚未付清')
  })

  it('settles incident resolution ledgers with wallet compensation and guarantee deduction postings', async () => {
    const refundCountBefore = await prisma.paymentRefund.count({
      where: { orderNo: ORDER_NO }
    })
    const accountBefore = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })
    const guarantee = await prisma.orderGuaranteeLedger.create({
      data: {
        guaranteeNo: 'GDADMINAFTERSALE001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        guaranteeType: 'violation_deposit',
        status: 'frozen',
        amount: 50000,
        frozenAmount: 50000,
        deductedAmount: 0,
        releasedAmount: 0,
        reason: 'aftersale resolution deposit fixture',
        operatedAt: new Date('2026-05-10T12:00:00.000Z')
      }
    })
    await prisma.walletFreezeLedger.create({
      data: {
        freezeNo: 'WFADMINAFTERSALE001',
        accountId: customerId,
        freezeType: 'violation_deposit',
        status: 'active',
        amount: 50000,
        remainingAmount: 50000,
        deductedAmount: 0,
        releasedAmount: 0,
        reason: 'aftersale resolution deposit fixture',
        relatedType: 'order_guarantee_ledger',
        relatedId: guarantee.id,
        operatedAt: new Date('2026-05-10T12:00:00.000Z')
      }
    })

    const resolutionWrite = {
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/resolution`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        responsibility: 'customer',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 1200,
        compensationType: 'wallet_credit',
        compensationAmount: 300,
        deductGuaranteeAmount: 200,
        resolution: 'Customer covers the repair gap after insurance approval',
        negotiationSummary: 'Customer agreed by phone, pending offline signature',
        assetIds: [],
        status: 'confirmed'
      }
    } as const
    const countBefore = await prisma.orderIncidentResolutionLedger.count({ where: { incidentId } })
    const aboveCap = await app.inject({ ...resolutionWrite, payload: { ...resolutionWrite.payload, deductGuaranteeAmount: 1200.01 } })
    expect(aboveCap.statusCode, aboveCap.body).toBe(409)
    expect(aboveCap.json().message).toBe('保证金扣除金额超过已确认责任金额上限')
    expect(await prisma.orderIncidentResolutionLedger.count({ where: { incidentId } })).toBe(countBefore)
    const createResponse = await app.inject(resolutionWrite)

    expect(createResponse.statusCode).toBe(200)
    const createdPayload = createResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        resolutionNo: expect.stringMatching(/^RS/),
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        responsibility: 'customer',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 1200,
        compensationType: 'wallet_credit',
        compensationAmount: 300,
        deductGuaranteeAmount: 200,
        resolution: 'Customer covers the repair gap after insurance approval',
        negotiationSummary: 'Customer agreed by phone, pending offline signature',
        assetIds: [],
        status: 'confirmed',
        customer: expect.objectContaining({
          id: customerId
        }),
        incident: expect.objectContaining({
          id: incidentId,
          reportNo: 'IRADMIN001'
        })
      }
    })

    const resolutionId = createdPayload.data.id as string
    const storedRows = await prisma.$queryRawUnsafe<Array<{
      claimAmount: number
      approvedClaimAmount: number
      compensationAmount: number
      deductGuaranteeAmount: number
      status: string
    }>>(`SELECT \`claimAmount\`, \`approvedClaimAmount\`, \`compensationAmount\`, \`deductGuaranteeAmount\`, \`status\` FROM \`OrderIncidentResolutionLedger\` WHERE \`id\` = '${resolutionId}'`)
    expect(storedRows[0]).toMatchObject({
      claimAmount: 150000,
      approvedClaimAmount: 120000,
      compensationAmount: 30000,
      deductGuaranteeAmount: 20000,
      status: 'confirmed'
    })

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/resolutions?incidentId=${encodeURIComponent(incidentId)}&status=confirmed&responsibility=customer&claimStatus=submitted&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        resolutions: expect.arrayContaining([
          expect.objectContaining({
            id: resolutionId,
            incidentId,
            orderNo: ORDER_NO,
            responsibility: 'customer',
            claimStatus: 'submitted',
            status: 'confirmed'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const agreementResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/agreement/sign`,
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: { assetIds: [] }
    })
    expect(agreementResponse.statusCode).toBe(404)
    await expect(prisma.orderIncidentResolutionLedger.findUnique({ where: { id: resolutionId } })).resolves.toMatchObject({ agreementSignedAt: null })

    const settleResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'settled',
        remark: 'offline settlement complete'
      }
    })

    expect(settleResponse.statusCode).toBe(200)
    expect(settleResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: resolutionId,
        status: 'settled',
        settledAt: expect.any(String),
        remark: 'offline settlement complete'
      }
    })

    const accountAfter = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })
    expect(accountAfter.balance).toBe(accountBefore.balance + 30000)

    const walletTransactions = await prisma.walletTransaction.findMany({
      where: {
        relatedId: {
          in: [resolutionId, guarantee.id]
        }
      },
      orderBy: { createdAt: 'asc' }
    })
    expect(walletTransactions).toEqual([
      expect.objectContaining({
        accountId: customerId,
        type: 'INCOME',
        source: 'INCIDENT_COMPENSATION',
        status: 'success',
        amount: 30000,
        description: expect.stringMatching(/^租赁异常赔付 \S+$/),
        relatedType: 'order_incident_resolution_ledger',
        relatedId: resolutionId
      })
    ])

    const updatedGuarantee = await prisma.orderGuaranteeLedger.findUniqueOrThrow({
      where: { id: guarantee.id }
    })
    expect(updatedGuarantee).toMatchObject({
      status: 'partially_deducted',
      frozenAmount: 30000,
      deductedAmount: 20000,
      releasedAmount: 0
    })

    const resolutionPostings = await getFinancialPostings('order_incident_resolution_ledger', resolutionId)
    expect(resolutionPostings).toEqual([
      expect.objectContaining({
        postingType: 'incident_wallet_compensation',
        direction: 'outbound',
        status: 'posted',
        amount: 30000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'wallet',
        channelTransactionNo: walletTransactions[0].id,
        idempotencyKey: `order_incident_resolution_ledger:${resolutionId}:wallet_compensation`
      })
    ])
    const guaranteePostings = await getFinancialPostings('order_guarantee_ledger', guarantee.id)
    expect(guaranteePostings).toEqual([
      expect.objectContaining({
        postingType: 'guarantee_deduct',
        direction: 'outbound',
        status: 'posted',
        amount: 20000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'guarantee_ledger',
        channelTransactionNo: null,
        idempotencyKey: `order_incident_resolution_ledger:${resolutionId}:guarantee_deduct:${guarantee.id}`
      })
    ])

    const closedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'cancelled',
        remark: 'should not reopen'
      }
    })

    expect(closedResponse.statusCode).toBe(409)
    await expect(getFinancialPostings('order_incident_resolution_ledger', resolutionId)).resolves.toHaveLength(1)

    const createAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.resolution.create',
        targetType: 'order_incident_resolution_ledger',
        targetId: resolutionId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(createAuditLog?.metadata).toMatchObject({
      reportNo: 'IRADMIN001',
      responsibility: 'customer',
      claimStatus: 'submitted'
    })

    const statusAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.resolution.status.update',
        targetType: 'order_incident_resolution_ledger',
        targetId: resolutionId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(statusAuditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'offline settlement complete'
    })
    expect(statusAuditLog?.before).toMatchObject({
      status: 'confirmed'
    })
    expect(statusAuditLog?.after).toMatchObject({
      status: 'settled'
    })
  })

  it('records insurer claim callbacks as inbound financial postings and rejects duplicate callback numbers', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/resolution`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        responsibility: 'platform',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 0,
        compensationType: 'none',
        compensationAmount: 0,
        deductGuaranteeAmount: 0,
        resolution: 'Insurance claim submitted to carrier',
        assetIds: [],
        status: 'confirmed'
      }
    })
    expect(createResponse.statusCode).toBe(200)
    const resolutionId = createResponse.json().data.id as string

    const excessiveResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-OVERPAY-001',
        claimStatus: 'approved',
        approvedClaimAmount: 1500.01,
        providerClaimNo: 'INS-CLAIM-OVERPAY-001'
      }
    })
    expect(excessiveResponse.statusCode).toBe(409)

    const callbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-20260508001',
        claimStatus: 'approved',
        approvedClaimAmount: 1180,
        providerClaimNo: 'INS-CLAIM-20260508001',
        remark: 'insurer approved partial claim',
        callbackPayload: {
          rawStatus: 'APPROVED',
          settledAt: '2026-05-08T10:00:00.000Z'
        }
      }
    })
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: resolutionId,
        claimStatus: 'approved',
        approvedClaimAmount: 1180,
        remark: 'insurer approved partial claim'
      })
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-20260508001',
        claimStatus: 'settled',
        approvedClaimAmount: 1180,
        providerClaimNo: 'INS-CLAIM-20260508001'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const postings = await getFinancialPostings('order_incident_resolution_ledger', resolutionId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'insurance_claim',
        direction: 'inbound',
        status: 'posted',
        amount: 118000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'mock_insurer',
        channelTransactionNo: 'INS-CB-20260508001',
        idempotencyKey: 'insurance_claim:mock_insurer:INS-CB-20260508001'
      })
    ])
  })

  it('verifies signed production insurer callbacks and exposes callback status in the resolution list', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/resolution`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        responsibility: 'platform',
        claimStatus: 'submitted',
        claimAmount: 1680,
        approvedClaimAmount: 0,
        compensationType: 'none',
        compensationAmount: 0,
        deductGuaranteeAmount: 0,
        resolution: 'Production insurance callback resolution fixture',
        assetIds: [],
        status: 'confirmed'
      }
    })
    expect(createResponse.statusCode).toBe(200)
    const resolutionId = createResponse.json().data.id as string

    const timestamp = '2026-05-09T15:00:00.000Z'
    const nonce = 'nonce-production-claim-001'
    const unsignedPayload = {
      channel: 'prod_insurer',
      channelTransactionNo: 'PROD-INS-20260509001',
      providerClaimNo: 'PROD-CLAIM-20260509001',
      claimStatus: 'approved',
      approvedClaimAmount: 1360,
      remark: 'signed production insurer callback',
      callbackPayload: {
        rawStatus: 'APPROVED',
        settledAt: '2026-05-09T15:00:00.000Z'
      },
      timestamp,
      nonce
    }
    const submitCallback = (payload: typeof unsignedPayload & { signature: string }) => app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/resolutions/${encodeURIComponent(resolutionId)}/production-claim-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload
    })
    const signedPayload = { ...unsignedPayload, signature: signChannelCallbackPayload(unsignedPayload, 'test_insurer_secret') }
    const unverified = await submitCallback({ ...signedPayload, channelTransactionNo: 'PROD-INS-UNVERIFIED' })
    expect(unverified.statusCode).toBe(401)
    expect(await prisma.financialPostingLedger.count({
      where: { postingType: 'insurance_claim', relatedId: resolutionId }
    })).toBe(0)
    const callbackResponse = await submitCallback(signedPayload)
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: resolutionId,
        claimStatus: 'approved',
        approvedClaimAmount: 1360,
        channelCallback: expect.objectContaining({
          jobId: expect.any(String),
          processingStatus: 'processed',
          signatureStatus: 'verified',
          idempotentReplay: false
        })
      })
    })
    const replay = await submitCallback(signedPayload)
    expect(replay.statusCode).toBe(200)
    expect(replay.json().data.channelCallback).toMatchObject({
      processingStatus: 'processed',
      signatureStatus: 'verified',
      idempotentReplay: true
    })
    expect(await prisma.financialPostingLedger.count({
      where: { postingType: 'insurance_claim', relatedId: resolutionId }
    })).toBe(1)
    expect(await prisma.adminAuditLog.count({
      where: { action: 'orders.incident.resolution.production_claim_callback', targetId: resolutionId }
    })).toBe(1)

    const resolutionListResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/resolutions?incidentId=${encodeURIComponent(incidentId)}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(resolutionListResponse.statusCode).toBe(200)
    expect(resolutionListResponse.json()).toMatchObject({
      code: 0,
      data: {
        resolutions: expect.arrayContaining([
          expect.objectContaining({
            id: resolutionId,
            channelCallback: expect.objectContaining({
              processingStatus: 'processed',
              signatureStatus: 'verified',
              channel: 'prod_insurer',
              channelTransactionNo: 'PROD-INS-20260509001',
              idempotentReplay: false
            })
          })
        ])
      }
    })
  })

  it('creates and reviews incident expense invoices without payment side effects', async () => {
    const workOrderResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'processing',
        remark: 'repair invoice follow-up',
        createTask: true,
        taskType: 'repair',
        assigneeId: mobileAdminId,
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'maintenance',
          title: 'Admin aftersale repair - invoice review',
          status: 'pending',
          cost: 980,
          handlerName: 'Repair vendor B',
          description: 'invoice review fixture',
          attachments: []
        }
      }
    })
    expect(workOrderResponse.statusCode, workOrderResponse.body).toBe(200)
    const operationRecordId = workOrderResponse.json().data.operationRecord.id as string
    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        operationRecordId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor B',
        invoiceNo: 'INV-ADMIN-001',
        amount: 980,
        taxAmount: 58.8,
        description: 'Air conditioner repair invoice',
        assetIds: [],
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const createdPayload = createResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        expenseNo: expect.stringMatching(/^EX/),
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        operationRecordId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor B',
        invoiceNo: 'INV-ADMIN-001',
        amount: 980,
        taxAmount: 58.8,
        status: 'pending',
        assetIds: [],
      }
    })

    const expenseId = createdPayload.data.id as string
    const storedRows = await prisma.$queryRawUnsafe<Array<{
      amount: number
      taxAmount: number
      status: string
    }>>(`SELECT \`amount\`, \`taxAmount\`, \`status\` FROM \`OrderIncidentExpenseReview\` WHERE \`id\` = '${expenseId}'`)
    expect(storedRows[0]).toMatchObject({
      amount: 98000,
      taxAmount: 5880,
      status: 'pending'
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/expenses?incidentId=${encodeURIComponent(incidentId)}&status=pending&expenseType=repair_invoice&vendorName=Repair%20vendor%20B&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        expenses: expect.arrayContaining([
          expect.objectContaining({
            id: expenseId,
            incidentId,
            orderNo: ORDER_NO,
            expenseType: 'repair_invoice',
            vendorName: 'Repair vendor B',
            status: 'pending'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const reviewResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'invoice verified'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: expenseId,
        action: 'approve',
        status: 'approved',
        reviewedAt: expect.any(String),
        reviewRemark: 'invoice verified'
      }
    })

    const repeatResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: 'repeat review'
      }
    })

    expect(repeatResponse.statusCode).toBe(409)
    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)

    const createAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.expense.create',
        targetType: 'order_incident_expense_review',
        targetId: expenseId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(createAuditLog?.metadata).toMatchObject({
      reportNo: 'IRADMIN001',
      expenseType: 'repair_invoice',
      vendorName: 'Repair vendor B'
    })

    const reviewAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.expense.review',
        targetType: 'order_incident_expense_review',
        targetId: expenseId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(reviewAuditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'invoice verified'
    })
    expect(reviewAuditLog?.before).toMatchObject({
      status: 'pending'
    })
    expect(reviewAuditLog?.after).toMatchObject({
      status: 'approved'
    })
  })

  it('allows exactly one concurrent incident expense decision and audits only the winner without posting', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const created = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers,
      payload: { expenseType: 'repair_invoice', vendorName: 'Concurrent review vendor', amount: 120, assetIds: [] }
    })
    expect(created.statusCode).toBe(200)
    const id = created.json().data.id as string
    const where = { orderNo: ORDER_NO }
    const financeCounts = () => Promise.all([
      prisma.financialPostingLedger.count({ where }),
      prisma.paymentRefund.count({ where }),
      prisma.orderGuaranteeLedger.count({ where })
    ])
    const before = await financeCounts()
    const actions = ['approve', 'reject'] as const
    const results = await Promise.all(actions.map(action => app.inject({
      method: 'PATCH', url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(id)}/review`, headers,
      payload: { action, remark: `concurrent ${action}` }
    })))
    expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
    const winner = actions[results.findIndex(result => result.statusCode === 200)]
    const status = winner === 'approve' ? 'approved' : 'rejected'
    await expect(prisma.orderIncidentExpenseReview.findUniqueOrThrow({ where: { id } })).resolves.toMatchObject({
      status, reviewRemark: `concurrent ${winner}`
    })
    await expect(prisma.adminAuditLog.findMany({ where: { action: 'orders.incident.expense.review', targetId: id } })).resolves.toEqual([
      expect.objectContaining({ before: { status: 'pending' }, after: { status }, reason: `concurrent ${winner}`, metadata: expect.objectContaining({ action: winner }) })
    ])
    await expect(financeCounts()).resolves.toEqual(before)
  })

  it('updates incident expense tax invoice validation without finance side effects', async () => {
    const createExpenseResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor Tax',
        invoiceNo: 'INV-TAX-001',
        amount: 620,
        taxAmount: 37.2,
        description: 'Tax invoice validation fixture',
        assetIds: []
      }
    })
    expect(createExpenseResponse.statusCode).toBe(200)
    const expenseId = createExpenseResponse.json().data.id as string

    const pendingValidationResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/tax-validation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'valid',
        remark: 'should require approved expense'
      }
    })
    expect(pendingValidationResponse.statusCode).toBe(409)

    const reviewExpenseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'approved for tax validation'
      }
    })
    expect(reviewExpenseResponse.statusCode).toBe(200)

    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })
    const walletTransactionCountBefore = await prisma.walletTransaction.count()

    const validResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/tax-validation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'valid',
        remark: ' Invoice manually verified ',
        taxValidationAssetIds: []
      }
    })
    expect(validResponse.statusCode).toBe(200)
    const validPayload = validResponse.json()
    expect(validPayload).toMatchObject({
      code: 0,
      data: {
        id: expenseId,
        invoiceNo: 'INV-TAX-001',
        taxValidationStatus: 'valid',
        taxValidationRemark: 'Invoice manually verified',
        taxValidationAssetIds: [],
        taxValidatedAt: expect.any(String),
        taxValidatedById: expect.any(String)
      }
    })

    const invalidResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/tax-validation`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'invalid',
        remark: 'tax amount mismatch'
      }
    })
    expect(invalidResponse.statusCode).toBe(200)
    expect(invalidResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: expenseId,
        taxValidationStatus: 'invalid',
        taxValidationRemark: 'tax amount mismatch'
      }
    })

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)
    await expect(prisma.walletTransaction.count()).resolves.toBe(walletTransactionCountBefore)

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.expense.tax_validation.update',
        targetType: 'order_incident_expense_review',
        targetId: expenseId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'tax amount mismatch'
    })
    expect(auditLog?.before).toMatchObject({
      taxValidationStatus: 'valid'
    })
    expect(auditLog?.after).toMatchObject({
      taxValidationStatus: 'invalid'
    })
    expect(auditLog?.metadata).toMatchObject({
      expenseNo: validPayload.data.expenseNo,
      invoiceNo: 'INV-TAX-001',
      taxValidationStatus: 'invalid'
    })
  })

  it('creates and marks vendor payable settlements without payment side effects', async () => {
    const createExpenseResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor C',
        invoiceNo: 'INV-ADMIN-SETTLE-001',
        amount: 1280,
        taxAmount: 76.8,
        description: 'Repair invoice payable settlement',
        assetIds: []
      }
    })
    expect(createExpenseResponse.statusCode).toBe(200)
    const expenseId = createExpenseResponse.json().data.id as string

    const reviewExpenseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'approved for vendor settlement'
      }
    })
    expect(reviewExpenseResponse.statusCode).toBe(200)

    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })
    const walletTransactionCountBefore = await prisma.walletTransaction.count()

    const createSettlementResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: ' Repair vendor C Co. ',
        payeeAccountNo: ' 6222000011112222 ',
        payeeBankName: ' Hangzhou Bank ',
        plannedPayAt: '2026-05-20T10:00:00.000Z',
        settlementRemark: ' Pay after finance confirmation ',
        assetIds: [],
        status: 'pending'
      }
    })

    expect(createSettlementResponse.statusCode).toBe(200)
    const createdPayload = createSettlementResponse.json()
    expect(createdPayload).toMatchObject({
      code: 0,
      data: {
        id: expect.any(String),
        settlementNo: expect.stringMatching(/^VS/),
        expenseId,
        incidentId,
        reportNo: 'IRADMIN001',
        orderId,
        orderNo: ORDER_NO,
        accountId: customerId,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor C',
        invoiceNo: 'INV-ADMIN-SETTLE-001',
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: 'Repair vendor C Co.',
        payeeAccountNo: '6222000011112222',
        payeeBankName: 'Hangzhou Bank',
        plannedPayAt: '2026-05-20T10:00:00.000Z',
        settlementRemark: 'Pay after finance confirmation',
        assetIds: [],
        status: 'pending',
        expense: expect.objectContaining({
          id: expenseId,
          status: 'approved'
        }),
        customer: expect.objectContaining({
          id: customerId
        })
      }
    })

    const settlementId = createdPayload.data.id as string
    const storedRows = await prisma.$queryRawUnsafe<Array<{
      payableAmount: number
      taxAmount: number
      status: string
    }>>(`SELECT \`payableAmount\`, \`taxAmount\`, \`status\` FROM \`OrderIncidentVendorSettlementLedger\` WHERE \`id\` = '${settlementId}'`)
    expect(storedRows[0]).toMatchObject({
      payableAmount: 128000,
      taxAmount: 7680,
      status: 'pending'
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        payableAmount: 1280,
        settlementRemark: 'duplicate should be rejected'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/vendor-settlements?expenseId=${encodeURIComponent(expenseId)}&status=pending&vendorName=Repair%20vendor%20C&orderNo=${ORDER_NO}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        settlements: expect.arrayContaining([
          expect.objectContaining({
            id: settlementId,
            expenseId,
            vendorName: 'Repair vendor C',
            orderNo: ORDER_NO,
            status: 'pending'
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const confirmSettlement = () => app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(settlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'confirmed',
        remark: 'finance confirmed payable'
      }
    })
    await prisma.orderIncidentVendorSettlementLedger.update({ where: { id: settlementId }, data: { status: 'future_status' } })
    expect((await confirmSettlement()).statusCode).toBe(409)
    expect((await prisma.orderIncidentVendorSettlementLedger.findUniqueOrThrow({ where: { id: settlementId } })).status).toBe('future_status')
    await prisma.orderIncidentVendorSettlementLedger.update({ where: { id: settlementId }, data: { status: 'pending' } })
    const confirmations = await Promise.all([confirmSettlement(), confirmSettlement()])
    expect(confirmations.map(result => result.statusCode).sort()).toEqual([200, 409])
    const confirmResponse = confirmations.find(result => result.statusCode === 200)!
    expect(confirmResponse.statusCode).toBe(200)
    expect(confirmResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: settlementId,
        status: 'confirmed',
        remark: 'finance confirmed payable'
      }
    })

    const paidResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(settlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'paid',
        remark: 'offline payment completed'
      }
    })
    expect(paidResponse.statusCode).toBe(200)
    expect(paidResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: settlementId,
        status: 'paid',
        settledAt: expect.any(String),
        remark: 'offline payment completed'
      }
    })

    const closedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(settlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'cancelled',
        remark: 'cannot update closed settlement'
      }
    })
    expect(closedResponse.statusCode).toBe(409)

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)
    await expect(prisma.walletTransaction.count()).resolves.toBe(walletTransactionCountBefore)

    const createAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.vendor_settlement.create',
        targetType: 'order_incident_vendor_settlement_ledger',
        targetId: settlementId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(createAuditLog?.metadata).toMatchObject({
      reportNo: 'IRADMIN001',
      expenseId,
      vendorName: 'Repair vendor C'
    })

    const statusAuditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.vendor_settlement.status.update',
        targetType: 'order_incident_vendor_settlement_ledger',
        targetId: settlementId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(statusAuditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'offline payment completed'
    })
    expect(statusAuditLog?.before).toMatchObject({
      status: 'confirmed'
    })
    expect(statusAuditLog?.after).toMatchObject({
      status: 'paid'
    })
  })

  it('registers vendor settlement payment proof without finance side effects', async () => {
    const createApprovedExpense = async (suffix: string, amount: number) => {
      const createExpenseResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          expenseType: 'repair_invoice',
          vendorName: `Payment proof vendor ${suffix}`,
          invoiceNo: `INV-PROOF-${suffix}`,
          amount,
          taxAmount: Number((amount * 0.06).toFixed(2)),
          description: `Payment proof invoice ${suffix}`,
          assetIds: []
        }
      })
      expect(createExpenseResponse.statusCode).toBe(200)
      const expenseId = createExpenseResponse.json().data.id as string

      const reviewExpenseResponse = await app.inject({
        method: 'PATCH',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'approve',
          remark: `approved for payment proof ${suffix}`
        }
      })
      expect(reviewExpenseResponse.statusCode).toBe(200)

      return expenseId
    }

    const createVendorSettlement = async (expenseId: string, status: 'pending' | 'confirmed', payableAmount: number) => {
      const createSettlementResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          payableAmount,
          taxAmount: Number((payableAmount * 0.06).toFixed(2)),
          payeeAccountName: `Payment proof vendor ${status}`,
          payeeAccountNo: `62220000${Math.round(payableAmount)}`,
          payeeBankName: 'Hangzhou Bank',
          plannedPayAt: '2026-05-20T10:00:00.000Z',
          settlementRemark: `payment proof ${status}`,
          assetIds: [],
          status
        }
      })
      expect(createSettlementResponse.statusCode).toBe(200)
      return createSettlementResponse.json().data.id as string
    }

    const confirmedExpenseId = await createApprovedExpense('CONFIRMED', 1280)
    const confirmedSettlementId = await createVendorSettlement(confirmedExpenseId, 'confirmed', 1280)
    const pendingExpenseId = await createApprovedExpense('PENDING', 640)
    const pendingSettlementId = await createVendorSettlement(pendingExpenseId, 'pending', 640)

    const refundCountBefore = await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    const guaranteeCountBefore = await prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })
    const walletTransactionCountBefore = await prisma.walletTransaction.count()

    const pendingProofResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/payment-proof`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paidAmount: 640,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-PENDING-001'
      }
    })
    expect(pendingProofResponse.statusCode).toBe(409)

    const overpayResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-proof`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paidAmount: 1280.01,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-OVERPAY-001'
      }
    })
    expect(overpayResponse.statusCode).toBe(409)

    const registerPaymentProof = () => app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-proof`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paidAmount: 1280,
        paymentMethod: ' bank_transfer ',
        paymentReferenceNo: ' PAY-20260506001 ',
        paymentProofAssetIds: [],
        paymentRemark: ' offline bank payment completed '
      }
    })
    const proofResults = await Promise.all([registerPaymentProof(), registerPaymentProof()])
    expect(proofResults.map(result => result.statusCode).sort()).toEqual([200, 409])
    const paymentProofResponse = proofResults.find(result => result.statusCode === 200)!
    expect(paymentProofResponse.statusCode).toBe(200)
    expect(paymentProofResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: confirmedSettlementId,
        status: 'paid',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-20260506001',
        paymentProofAssetIds: [],
        paymentRemark: 'offline bank payment completed',
        paidAt: expect.any(String),
        paidById: expect.any(String),
        settledAt: expect.any(String),
        operatedAt: expect.any(String),
        operatedById: expect.any(String)
      }
    })

    const listPaidResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/vendor-settlements?status=paid&orderNo=${ORDER_NO}&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(listPaidResponse.statusCode).toBe(200)
    expect(listPaidResponse.json()).toMatchObject({
      code: 0,
      data: {
        settlements: expect.arrayContaining([
          expect.objectContaining({
            id: confirmedSettlementId,
            status: 'paid',
            paidAmount: 1280,
            paymentReferenceNo: 'PAY-20260506001'
          })
        ])
      }
    })

    await expect(prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(refundCountBefore)
    await expect(prisma.orderGuaranteeLedger.count({ where: { orderNo: ORDER_NO } })).resolves.toBe(guaranteeCountBefore)
    await expect(prisma.walletTransaction.count()).resolves.toBe(walletTransactionCountBefore)

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.vendor_settlement.payment_proof.update',
        targetType: 'order_incident_vendor_settlement_ledger',
        targetId: confirmedSettlementId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String),
      reason: 'offline bank payment completed'
    })
    expect(auditLog?.before).toMatchObject({
      status: 'confirmed'
    })
    expect(auditLog?.after).toMatchObject({
      status: 'paid',
      paidAmount: 1280,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PAY-20260506001'
    })
    expect(auditLog?.metadata).toMatchObject({
      orderNo: ORDER_NO,
      expenseId: confirmedExpenseId,
      paidAmount: 1280,
      paymentReferenceNo: 'PAY-20260506001'
    })
  })

  it('records supplier bank payment callbacks as outbound financial postings', async () => {
    const createApprovedExpense = async (suffix: string, amount: number) => {
      const createExpenseResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          expenseType: 'repair_invoice',
          vendorName: `Callback vendor ${suffix}`,
          invoiceNo: `INV-CALLBACK-${suffix}`,
          amount,
          taxAmount: Number((amount * 0.06).toFixed(2)),
          description: `Payment callback invoice ${suffix}`,
          assetIds: []
        }
      })
      expect(createExpenseResponse.statusCode).toBe(200)
      const expenseId = createExpenseResponse.json().data.id as string

      const reviewExpenseResponse = await app.inject({
        method: 'PATCH',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'approve',
          remark: `approved for callback ${suffix}`
        }
      })
      expect(reviewExpenseResponse.statusCode).toBe(200)
      return expenseId
    }

    const createSettlement = async (expenseId: string, status: 'pending' | 'confirmed', payableAmount: number) => {
      const createSettlementResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          payableAmount,
          taxAmount: Number((payableAmount * 0.06).toFixed(2)),
          payeeAccountName: `Callback vendor ${status}`,
          payeeAccountNo: `62220000${Math.round(payableAmount)}`,
          payeeBankName: 'Hangzhou Bank',
          plannedPayAt: '2026-05-22T10:00:00.000Z',
          settlementRemark: `callback settlement ${status}`,
          assetIds: [],
          status
        }
      })
      expect(createSettlementResponse.statusCode).toBe(200)
      return createSettlementResponse.json().data.id as string
    }

    const pendingExpenseId = await createApprovedExpense('PENDING', 680)
    const pendingSettlementId = await createSettlement(pendingExpenseId, 'pending', 680)
    const confirmedExpenseId = await createApprovedExpense('CONFIRMED', 1280)
    const confirmedSettlementId = await createSettlement(confirmedExpenseId, 'confirmed', 1280)

    const pendingCallbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PENDING-001',
        paidAmount: 680,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-PENDING-REF-001'
      }
    })
    expect(pendingCallbackResponse.statusCode).toBe(409)

    const overpayResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-OVERPAY-001',
        paidAmount: 1280.01,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-OVERPAY-REF-001'
      }
    })
    expect(overpayResponse.statusCode).toBe(409)

    const callbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PAY-20260508001',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-REF-20260508001',
        paymentProofAssetIds: [],
        paymentRemark: 'bank callback paid supplier',
        callbackPayload: {
          rawStatus: 'SUCCESS',
          bankSerialNo: 'BANK-PAY-20260508001'
        }
      }
    })
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: confirmedSettlementId,
        status: 'paid',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-REF-20260508001',
        paymentRemark: 'bank callback paid supplier'
      })
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PAY-20260508001',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'BANK-REF-20260508001'
      }
    })
    expect(duplicateResponse.statusCode).toBe(409)

    const postings = await getFinancialPostings('order_incident_vendor_settlement_ledger', confirmedSettlementId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'vendor_payment',
        direction: 'outbound',
        status: 'posted',
        amount: 128000,
        accountId: customerId,
        orderNo: ORDER_NO,
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-PAY-20260508001',
        idempotencyKey: 'vendor_payment:mock_bank:BANK-PAY-20260508001'
      })
    ])
  })

  it('verifies signed production vendor callbacks, records retry jobs and replays idempotently', async () => {
    const createApprovedExpense = async (suffix: string, amount: number) => {
      const createExpenseResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          expenseType: 'repair_invoice',
          vendorName: `Production bank vendor ${suffix}`,
          invoiceNo: `INV-PROD-${suffix}`,
          amount,
          taxAmount: Number((amount * 0.06).toFixed(2)),
          description: `Production callback expense ${suffix}`,
          assetIds: []
        }
      })
      expect(createExpenseResponse.statusCode).toBe(200)
      const expenseId = createExpenseResponse.json().data.id as string

      const reviewExpenseResponse = await app.inject({
        method: 'PATCH',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'approve',
          remark: `approved production expense ${suffix}`
        }
      })
      expect(reviewExpenseResponse.statusCode).toBe(200)
      return expenseId
    }

    const createSettlement = async (expenseId: string, status: 'pending' | 'confirmed', payableAmount: number) => {
      const createSettlementResponse = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          payableAmount,
          taxAmount: Number((payableAmount * 0.06).toFixed(2)),
          payeeAccountName: `Production callback vendor ${status}`,
          payeeAccountNo: `62228888${Math.round(payableAmount)}`,
          payeeBankName: 'Production Bank',
          settlementRemark: `production callback ${status}`,
          assetIds: [],
          status
        }
      })
      expect(createSettlementResponse.statusCode).toBe(200)
      return createSettlementResponse.json().data.id as string
    }

    const pendingExpenseId = await createApprovedExpense('RETRY', 860)
    const pendingSettlementId = await createSettlement(pendingExpenseId, 'pending', 860)
    const confirmedExpenseId = await createApprovedExpense('SIGNED', 980)
    const confirmedSettlementId = await createSettlement(confirmedExpenseId, 'confirmed', 980)

    const badSignaturePayload = signedChannelPayload({
      channel: 'prod_bank',
      channelTransactionNo: 'PROD-BANK-BAD-SIGN-001',
      paidAmount: 980,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PROD-BANK-REF-BAD',
      callbackPayload: {
        rawStatus: 'SUCCESS'
      }
    })
    const badSignatureResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        ...badSignaturePayload,
        signature: 'bad-signature'
      }
    })
    expect(badSignatureResponse.statusCode).toBe(401)

    const retryPayload = signedChannelPayload({
      channel: 'prod_bank',
      channelTransactionNo: 'PROD-BANK-RETRY-001',
      paidAmount: 860,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PROD-BANK-REF-RETRY',
      paymentRemark: 'first attempt should enter retry queue',
      callbackPayload: {
        rawStatus: 'SUCCESS'
      }
    })
    const retryQueuedResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: retryPayload
    })
    expect(retryQueuedResponse.statusCode).toBe(409)

    const retryJob = await prisma.channelCallbackJob.findFirstOrThrow({
      where: {
        businessType: 'vendor_payment',
        channelTransactionNo: 'PROD-BANK-RETRY-001'
      }
    })
    expect(retryJob).toMatchObject({
      processingStatus: 'retry_scheduled',
      retryCount: 1,
      signatureStatus: 'verified',
      relatedId: pendingSettlementId
    })
    expect(retryJob.nextRetryAt).toBeInstanceOf(Date)

    const failedRetry = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/channel-callback-jobs/${retryJob.id}/retry`,
      headers: { authorization: `Bearer ${adminToken}` }
    })
    expect(failedRetry.statusCode).toBe(409)
    const failedJob = await prisma.channelCallbackJob.findUniqueOrThrow({ where: { id: retryJob.id } })
    expect(failedJob).toMatchObject({ processingStatus: 'retry_scheduled', retryCount: 2, signatureStatus: 'verified' })
    expect(failedJob.nextRetryAt!.getTime()).toBeGreaterThan(retryJob.nextRetryAt!.getTime())
    expect(failedJob.errorMessage).toBeTruthy()
    expect(await prisma.orderIncidentVendorSettlementLedger.findUniqueOrThrow({ where: { id: pendingSettlementId } })).toMatchObject({ status: 'pending' })
    expect(await prisma.financialPostingLedger.count({ where: { postingType: 'vendor_payment', channelTransactionNo: 'PROD-BANK-RETRY-001' } })).toBe(0)

    const validPayload = signedChannelPayload({
      channel: 'prod_bank',
      channelTransactionNo: 'PROD-BANK-PAY-20260509001',
      paidAmount: 980,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PROD-BANK-REF-20260509001',
      paymentProofAssetIds: [],
      paymentRemark: 'signed production bank callback',
      callbackPayload: {
        rawStatus: 'SUCCESS',
        bankSerialNo: 'PROD-BANK-PAY-20260509001'
      }
    })
    const postingFailure = vi.spyOn(financialPostingService, 'createFinancialPosting')
      .mockRejectedValueOnce(new Error('隔离测试：资金台账写入失败'))
    try {
      const failedPosting = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/production-payment-callback`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: validPayload
      })
      expect(failedPosting.statusCode).toBe(500)
      expect(postingFailure).toHaveBeenCalledTimes(1)
    } finally {
      postingFailure.mockRestore()
    }
    expect(await prisma.orderIncidentVendorSettlementLedger.findUniqueOrThrow({ where: { id: confirmedSettlementId } })).toMatchObject({ status: 'confirmed', paidAmount: null })
    expect(await prisma.financialPostingLedger.count({ where: { postingType: 'vendor_payment', channelTransactionNo: validPayload.channelTransactionNo } })).toBe(0)
    expect(await prisma.channelCallbackJob.findFirstOrThrow({ where: { businessType: 'vendor_payment', channelTransactionNo: validPayload.channelTransactionNo } })).toMatchObject({ processingStatus: 'retry_scheduled', retryCount: 1 })

    const callbackResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: validPayload
    })
    expect(callbackResponse.statusCode).toBe(200)
    expect(callbackResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: confirmedSettlementId,
        status: 'paid',
        paidAmount: 980,
        channelCallback: expect.objectContaining({
          processingStatus: 'processed',
          idempotentReplay: false
        })
      })
    })

    const replayResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(confirmedSettlementId)}/production-payment-callback`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: validPayload
    })
    expect(replayResponse.statusCode).toBe(200)
    expect(replayResponse.json()).toMatchObject({
      data: expect.objectContaining({
        id: confirmedSettlementId,
        channelCallback: expect.objectContaining({
          processingStatus: 'processed',
          idempotentReplay: true
        })
      })
    })

    const postings = await getFinancialPostings('order_incident_vendor_settlement_ledger', confirmedSettlementId)
    expect(postings).toEqual([
      expect.objectContaining({
        postingType: 'vendor_payment',
        direction: 'outbound',
        channel: 'prod_bank',
        channelTransactionNo: 'PROD-BANK-PAY-20260509001',
        debitAccountCode: '6602.03',
        debitAccountName: '维修供应商成本',
        creditAccountCode: '1002.01',
        creditAccountName: '银行存款'
      })
    ])

    const confirmPendingResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/vendor-settlements/${encodeURIComponent(pendingSettlementId)}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'confirmed',
        remark: 'confirm before retry'
      }
    })
    expect(confirmPendingResponse.statusCode).toBe(200)

    const manualRetryResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/channel-callback-jobs/${retryJob.id}/retry`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(manualRetryResponse.statusCode).toBe(200)
    expect(manualRetryResponse.json()).toMatchObject({
      data: expect.objectContaining({
        id: pendingSettlementId,
        status: 'paid',
        channelCallback: expect.objectContaining({
          jobId: retryJob.id,
          processingStatus: 'processed'
        })
      })
    })

    const settlementListResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/vendor-settlements?orderNo=${ORDER_NO}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(settlementListResponse.statusCode).toBe(200)
    expect(settlementListResponse.json()).toMatchObject({
      code: 0,
      data: {
        settlements: expect.arrayContaining([
          expect.objectContaining({
            id: confirmedSettlementId,
            channelCallback: expect.objectContaining({
              processingStatus: 'processed',
              signatureStatus: 'verified',
              channel: 'prod_bank',
              channelTransactionNo: 'PROD-BANK-PAY-20260509001',
              idempotentReplay: false
            })
          }),
          expect.objectContaining({
            id: pendingSettlementId,
            channelCallback: expect.objectContaining({
              jobId: retryJob.id,
              processingStatus: 'processed',
              signatureStatus: 'verified',
              channel: 'prod_bank',
              channelTransactionNo: 'PROD-BANK-RETRY-001',
              idempotentReplay: false
            })
          })
        ])
      }
    })
  })

  it('exports incident expense and vendor settlement reconciliation rows', async () => {
    const startedAt = Date.now()
    const createExpenseResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/${encodeURIComponent(incidentId)}/expenses`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor Export, C',
        invoiceNo: 'INV-ADMIN-EXPORT-001',
        amount: 1330,
        taxAmount: 79.8,
        description: 'Repair invoice export, includes comma\nand newline',
        assetIds: []
      }
    })
    expect(createExpenseResponse.statusCode).toBe(200)
    const expenseId = createExpenseResponse.json().data.id as string

    const reviewExpenseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'approved for reconciliation export'
      }
    })
    expect(reviewExpenseResponse.statusCode).toBe(200)

    const createSettlementResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/incidents/expenses/${encodeURIComponent(expenseId)}/vendor-settlement`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: 'Repair vendor Export Co.',
        settlementRemark: 'CSV export should include this payable row',
        status: 'confirmed'
      }
    })
    expect(createSettlementResponse.statusCode).toBe(200)
    const settlementId = createSettlementResponse.json().data.id as string

    const { from, to } = exportDates(startedAt, Date.now())
    const exportResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/orders/incidents/reconciliation/export?from=${from}&to=${to}&expenseType=repair_invoice&vendorName=${encodeURIComponent('Repair vendor Export')}&orderNo=${ORDER_NO}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    const roles = [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const reviewer = await prisma.account.create({ data: { phone: 'wx-aftersale-export', nickname: '对账员工', passwordHash: 'unused', userType: 'staff', staffScope: 'headquarters', roles } })
    try {
      const session = await prisma.session.create({ data: { accountId: reviewer.id, refreshTokenHash: crypto.randomUUID(), expiresAt: new Date(Date.now() + 600000) } })
      const authorization = 'Bearer ' + app.jwt.sign({ sub: reviewer.id, phone: reviewer.phone, userType: 'staff', sessionId: session.id, roles })
      const exportMobile = () => app.inject({ method: 'GET', url: '/api/ops/v1/orders/incidents/reconciliation/export?orderNo=' + ORDER_NO, headers: { authorization } })
      const exported = await exportMobile()
      expect(exported.statusCode, exported.body).toBe(200)
      expect(exported.json().data.rows.map((row: { recordId: string }) => row.recordId)).toEqual(expect.arrayContaining([expenseId, settlementId]))
      await prisma.account.update({ where: { id: reviewer.id }, data: { staffScope: 'store', staffStores: { create: { storeId: 'store_hz_001' } } } })
      expect((await exportMobile()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: reviewer.id }, data: { staffScope: 'headquarters', staffStores: { deleteMany: {} }, roles: [] } })
      expect((await exportMobile()).statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: reviewer.id } })
    }
    expect(exportResponse.statusCode).toBe(200)
    const payload = exportResponse.json()
    expect(payload).toMatchObject({
      code: 0,
      data: {
        exportBatchNo: expect.stringMatching(/^ASX/),
        summary: {
          expenseCount: 1,
          expenseAmount: 1330,
          settlementCount: 1,
          payableAmount: 1280,
          taxAmount: 156.6
        },
        rows: expect.arrayContaining([
          expect.objectContaining({
            category: 'incident_expense',
            recordId: expenseId,
            orderNo: ORDER_NO,
            expenseType: 'repair_invoice',
            vendorName: 'Repair vendor Export, C',
            amount: 1330,
            taxAmount: 79.8,
            status: 'approved'
          }),
          expect.objectContaining({
            category: 'vendor_settlement',
            recordId: settlementId,
            orderNo: ORDER_NO,
            expenseType: 'repair_invoice',
            vendorName: 'Repair vendor Export, C',
            payableAmount: 1280,
            taxAmount: 76.8,
            status: 'confirmed'
          })
        ]),
        csvText: expect.stringContaining('category,recordId,recordNo,expenseNo,settlementNo,orderNo')
      }
    })
    expect(payload.data.csvText).toContain('"Repair vendor Export, C"')
    expect(payload.data.csvText).toContain('"Repair invoice export, includes comma\nand newline"')

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'orders',
        action: 'orders.incident.reconciliation.export',
        targetType: 'order_incident_reconciliation_export',
        targetId: payload.data.exportBatchNo
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      actorId: expect.any(String)
    })
    expect(auditLog?.metadata).toMatchObject({
      query: {
        from,
        to,
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor Export',
        orderNo: ORDER_NO
      },
      summary: {
        expenseCount: 1,
        settlementCount: 1
      }
    })
  })
})

it('微信售后费用从登记、税验到应付确认，付款必须使用正确动作并实时校验权限', async () => {
  const roles = [{ id: 2, code: 'pc_admin', type: 'admin', name: '平台管理员' }]
  const staff = await prisma.account.create({ data: { phone: 'ops-expense-test', nickname: '微信售后', passwordHash: 'unused', userType: 'staff', staffScope: 'headquarters', roles } })
  const session = await prisma.session.create({ data: { accountId: staff.id, refreshTokenHash: crypto.randomUUID(), expiresAt: new Date(Date.now() + 600000) } })
  const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'staff', sessionId: session.id, roles }) }
  const base = '/api/ops/v1/orders/incidents'
  try {
    const expense = await app.inject({ method: 'POST', url: `${base}/${incidentId}/expenses`, headers, payload: { expenseType: 'repair_invoice', vendorName: '维修单位', invoiceNo: 'FP-01', amount: 100 } })
    expect(expense.statusCode, expense.body).toBe(200)
    const expenseUrl = `${base}/expenses/${expense.json().data.id}`
    const expenseId = expense.json().data.id
    const { pathPrefix } = await resolveOssConfig(prisma)
    const proof = {
      id: 'invoice-preview',
      storageProvider: 'oss',
      objectKey: [pathPrefix, `private/aftersale/${expenseId}/invoice/proof.pdf`].filter(Boolean).join('/'),
      references: [{ visibility: 'private', ownerType: 'order_incident_expense', ownerId: expenseId, field: 'assetIds', purpose: 'invoice' }]
    }
    const canPreview = () => authorizePrivateMediaAssetRead(app, { user: { sub: staff.id, userType: 'staff', sessionId: session.id } }, proof)
    await prisma.orderIncidentExpenseReview.update({ where: { id: expenseId }, data: { attachments: [proof.id] } })
    expect(await canPreview()).toBe(true)
    const storeRole = { id: 390, code: 'test_expense_store', type: 'admin', name: '测试门店费用' }
    const otherStore = await prisma.store.findFirstOrThrow({ where: { id: { not: 'store_hz_001' } }, select: { id: true } })
    await prisma.adminRolePermission.create({ data: { roleCode: storeRole.code, roleName: storeRole.name, permissions: ['orders.aftersale.view', 'orders.aftersale.expenses.create', 'orders.aftersale.expenses.review'] } })
    try {
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [storeRole], staffScope: 'store', staffStores: { create: [{ storeId: otherStore.id }, { storeId: 'store_hz_001' }] } } })
      await prisma.session.update({ where: { id: session.id }, data: { currentStoreId: otherStore.id } })
      const other = await app.inject({ method: 'GET', url: `${base}/expenses?orderNo=${ORDER_NO}`, headers })
      expect(other.statusCode, other.body).toBe(200)
      expect(other.json().data.expenses).toHaveLength(0)
      expect(await canPreview()).toBe(false)
      const outside = await app.inject({ method: 'POST', url: `${base}/${incidentId}/expenses`, headers, payload: { expenseType: 'repair_invoice', vendorName: '其他门店', amount: 10 } })
      expect(outside.statusCode).toBe(404)
      await prisma.session.update({ where: { id: session.id }, data: { currentStoreId: 'store_hz_001' } })
      const own = await app.inject({ method: 'GET', url: `${base}/expenses?orderNo=${ORDER_NO}`, headers })
      expect(own.statusCode, own.body).toBe(200)
      expect(own.json().data.expenses).toHaveLength(1)
      expect(await canPreview()).toBe(true)
      const storeReview = await app.inject({ method: 'PATCH', url: expenseUrl + '/review', headers, payload: { action: 'approve' } })
      expect(storeReview.statusCode).toBe(403)
    } finally {
      await prisma.account.update({ where: { id: staff.id }, data: { roles, staffScope: 'headquarters', staffStores: { deleteMany: {} } } })
      await prisma.adminRolePermission.delete({ where: { roleCode: storeRole.code } })
    }
    const review = await app.inject({ method: 'PATCH', url: expenseUrl + '/review', headers, payload: { action: 'approve' } })
    expect(review.statusCode, review.body).toBe(200)
    const financeSnapshot = async () => ({
      postings: await prisma.financialPostingLedger.count({ where: { orderNo: ORDER_NO } }),
      wallet: await prisma.walletTransaction.count({ where: { accountId: customerId } }),
      refunds: await prisma.paymentRefund.count({ where: { orderNo: ORDER_NO } })
    })
    const expenseSnapshot = async () => ({
      expense: await prisma.orderIncidentExpenseReview.findUniqueOrThrow({ where: { id: expenseId }, include: { vendorSettlement: true } }),
      finance: await financeSnapshot(),
      audits: await prisma.adminAuditLog.count({ where: { module: 'orders', actorId: staff.id } })
    })
    const checkAccess = async (action: string, method: 'GET' | 'PATCH' | 'POST', url: string, payload?: object) => {
      const send = () => app.inject({ method, url, headers, payload })
      const before = await expenseSnapshot()
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      try {
        const denied = await send()
        expect(denied.statusCode, denied.body).toBe(403)
        expect(await prisma.adminAuditLog.count({ where: {
          actorId: staff.id, action: 'system.permission.denied', targetType: 'admin_action', targetId: action
        } })).toBe(1)
        expect(await expenseSnapshot()).toEqual(before)
      } finally {
        await prisma.account.update({ where: { id: staff.id }, data: { roles } })
      }
      return send()
    }
    const listed = await checkAccess('orders.aftersale.view', 'GET', base + '/expenses?orderNo=' + ORDER_NO)
    expect(listed.statusCode, listed.body).toBe(200)
    expect(listed.json().data.expenses).toEqual([expect.objectContaining({ id: expenseId, status: 'approved', amount: 100 })])
    const tax = await checkAccess('orders.aftersale.tax_invoices.validate', 'PATCH', expenseUrl + '/tax-validation', { status: 'valid' })
    expect(tax.statusCode, tax.body).toBe(200)
    expect(tax.json().data).toMatchObject({ id: expenseId, taxValidationStatus: 'valid', taxValidatedById: staff.id })
    const settlement = await checkAccess('orders.aftersale.vendor_settlements.create', 'POST', expenseUrl + '/vendor-settlement', { payableAmount: 100 })
    expect(settlement.statusCode, settlement.body).toBe(200)
    const settlementUrl = `${base}/vendor-settlements/${settlement.json().data.id}`
    const settlementId = settlement.json().data.id
    expect(settlement.json().data).toMatchObject({ expenseId, status: 'pending', payableAmount: 100 })
    const confirm = await checkAccess('orders.aftersale.vendor_settlements.manage', 'PATCH', settlementUrl + '/status', { status: 'confirmed' })
    expect(confirm.json().data).toMatchObject({ id: settlementId, status: 'confirmed', operatedById: staff.id })
    expect(confirm.statusCode, confirm.body).toBe(200)
    const paid = await app.inject({ method: 'PATCH', url: settlementUrl + '/status', headers, payload: { status: 'paid' } })
    expect(paid.statusCode).toBe(400)
    const asset = await prisma.fileAsset.create({ data: {
      kind: 'aftersale-vendor-settlement-' + settlementId, uploadedBy: staff.id, storageProvider: 'oss',
      filename: 'proof.pdf', mimeType: 'application/pdf', size: 8, url: '', path: '',
      objectKey: [pathPrefix, 'private', 'aftersale', settlementId, 'transfer-proof', 'proof.pdf'].filter(Boolean).join('/')
    } })
    const recordProof = () => app.inject({ method: 'PATCH', url: settlementUrl + '/payment-proof', headers, payload: {
      paidAmount: 100, paymentMethod: 'bank_transfer', paymentReferenceNo: 'PAY-01', paymentProofAssetIds: [asset.id]
    } })
    const beforeProof = await expenseSnapshot()
    await prisma.account.update({ where: { id: staff.id }, data: { status: 'disabled' } })
    const denied = await recordProof()
    expect(await canPreview()).toBe(false)
    expect(denied.statusCode).toBe(401)
    expect((await prisma.orderIncidentVendorSettlementLedger.findUniqueOrThrow({ where: { id: settlement.json().data.id } })).status).toBe('confirmed')
    expect(await expenseSnapshot()).toEqual(beforeProof)
    expect(await prisma.fileAssetReference.count({ where: { assetId: asset.id } })).toBe(0)
    await prisma.account.update({ where: { id: staff.id }, data: { status: 'active' } })
    const recorded = await recordProof()
    expect(recorded.statusCode, recorded.body).toBe(200)
    expect(recorded.json().data).toMatchObject({
      id: settlementId, status: 'paid', paidAmount: 100, paidById: staff.id, paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PAY-01', paymentProofAssetIds: [asset.id], paidAt: expect.any(String)
    })
    expect(await prisma.orderIncidentVendorSettlementLedger.findUniqueOrThrow({ where: { id: settlementId } })).toMatchObject({
      status: 'paid', paidAmount: 10000, paidById: staff.id, paymentProofAttachments: [asset.id], paymentReferenceNo: 'PAY-01'
    })
    expect(await prisma.fileAssetReference.findMany({ where: { assetId: asset.id } })).toEqual([expect.objectContaining({
      ownerType: 'order_incident_vendor_settlement', ownerId: settlementId, field: 'paymentProofAssetIds', purpose: 'transfer-proof', visibility: 'private'
    })])
    expect(await prisma.adminAuditLog.count({ where: {
      actorId: staff.id, targetId: settlementId, action: 'orders.incident.vendor_settlement.payment_proof.update'
    } })).toBe(1)
    expect(await financeSnapshot()).toEqual(beforeProof.finance)
  } finally {
    await prisma.account.update({ where: { id: staff.id }, data: { phone: 'used-' + staff.id, status: 'disabled' } })
  }
})
