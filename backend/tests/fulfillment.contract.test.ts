vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { setPaymentPassword } from '../src/services/payment-password-service.js'
import { advanceRentalAfterIncidentTopUp } from '../src/services/rental-incident-top-up.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''
let mobileAdminToken = ''
let adminId = ''
let mobileAdminId = ''
let customerAccountId = ''
let originalPaymentConfig: { value: unknown } | null = null

const TEST_ORDER_REMARK = 'fulfillment-contract-test'
const VALID_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

type OpsWorkbenchSummary = {
  total: number
  pending: number
  accepted: number
  inProgress: number
  completed: number
}

type AdminWorkbenchSummary = OpsWorkbenchSummary & {
  unassigned: number
  pendingPaymentReviews: number
  pendingWalletWithdrawals: number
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
  expect(typeof payload.data.token).toBe('string')
  return payload.data.token as string
}

function formatDate(offsetDays: number, hour: string) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
}

function buildInspectionCompletionResult(taskType: 'pickup' | 'return' | 'cleaning', summary: string, assetIds: readonly string[]) {
  return {
    resultType: taskType === 'pickup'
      ? 'mobile_onsite_inspection'
      : taskType === 'return'
        ? 'mobile_return_inspection'
        : 'mobile_turnaround_inspection',
    summary,
    assetIds: [assetIds[0]],
    checklist: [
      {
        code: `${taskType}_onsite_inspection`,
        label: taskType === 'cleaning' ? '整备验收单' : '现场验车单',
        passed: true,
        remark: summary,
        assetIds: [assetIds[1]]
      }
    ]
  }
}

async function uploadFulfillmentEvidence(taskId: string, token: string, endpoint: 'ops' | 'admin', filename = 'fulfillment-evidence.png') {
  const boundary = `fulfillment-contract-${endpoint}`
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: image/png\r\n\r\n`),
    VALID_PNG,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ])
  const response = await app.inject({
    method: 'POST',
    url: endpoint === 'ops'
      ? `/api/ops/v1/tasks/${taskId}/evidence/upload`
      : `/api/admin/v1/fulfillment/tasks/${taskId}/evidence/upload`,
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': `multipart/form-data; boundary=${boundary}`
    },
    payload
  })
  expect(response.statusCode).toBe(200)
  const payloadJson = response.json()
  expect(payloadJson).toMatchObject({ code: 0, data: { id: expect.any(String), publicPath: '' } })
  return payloadJson.data.id as string
}

async function createTransferProofAsset(orderId: string) {
  const objectKey = `private/payments/${orderId}/transfer-proof/${randomUUID()}.png`
  const asset = await prisma.fileAsset.create({
    data: {
      kind: 'transfer-proof',
      url: '',
      path: objectKey,
      objectKey,
      filename: 'transfer-proof.png',
      mimeType: 'image/png',
      size: 1,
      uploadedBy: customerAccountId,
      storageProvider: 'oss',
      mirrorStatus: 'synced'
    }
  })
  return asset.id
}

async function createDriverLicenseOcrToken() {
  const assets = await Promise.all(['front', 'back'].map(side => prisma.fileAsset.create({ data: { kind: 'image', url: '', path: `fulfillment-${side}.jpg`, filename: `${side}.jpg`, mimeType: 'image/jpeg', size: 1, uploadedBy: customerAccountId, storageProvider: 'oss', objectKey: `private/users/${customerAccountId}/driver-license/${randomUUID()}-${side}.jpg` } })))
  return (await prisma.driverLicenseOcrSession.create({ data: { accountId: customerAccountId, frontAssetId: assets[0]!.id, backAssetId: assets[1]!.id, licenseNo: 'DL-FULFILLMENT-001', name: '履约联系人', carClass: 'C1', validTo: new Date('2035-12-31T00:00:00.000Z'), expiresAt: new Date(Date.now() + 600000) } })).id
}

async function createPaidOrder() {
  const ocrToken = await createDriverLicenseOcrToken()
  const createResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(1, '10'),
      returnTime: formatDate(3, '10'),
      insuranceType: 'basic',
      rentalNoticeVersion: '2026.04.17',
      rentalNoticeAccepted: true,
      remarks: TEST_ORDER_REMARK,
      contactInfo: {
        name: '履约联系人',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken
      }
    }
  })

  expect(createResponse.statusCode, createResponse.body).toBe(200)
  const createdPayload = createResponse.json()
  expect(createdPayload.code).toBe(0)

  const orderId = createdPayload.data.id as string
  const orderNo = createdPayload.data.orderNo as string
  const actualAmount = createdPayload.data.actualAmount as number

  expect(orderId).toBeTruthy()
  expect(orderNo).toBeTruthy()
  expect(typeof actualAmount).toBe('number')
  const storedOrder = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
  expect({ status: storedOrder.status, inventoryDecisionStatus: storedOrder.inventoryDecisionStatus, paymentDeadline: storedOrder.paymentDeadline }, createResponse.body).toMatchObject({
    status: 'pending',
    inventoryDecisionStatus: expect.stringMatching(/^(pending|confirmed)$/)
  })

  const paymentResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/payments',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      orderId,
      orderNo,
      paymentMethod: 'balance',
      amount: actualAmount,
      paymentPassword: '123456'
    }
  })

  expect(paymentResponse.statusCode, paymentResponse.body).toBe(200)
  expect(paymentResponse.json()).toMatchObject({
    code: 0,
    data: {
      orderNo,
      status: 'success',
      paymentMethod: 'balance'
    }
  })

  // 交车节点的生产前置：车辆保证金和违章保证金均已冻结。
  await prisma.orderGuaranteeLedger.createMany({
    data: [
      { guaranteeNo: `FGV-${randomUUID()}`, orderId, orderNo, accountId: customerAccountId, guaranteeType: 'rental_deposit', status: 'frozen', amount: 1000000, frozenAmount: 1000000, reason: '履约契约测试保证金' },
      { guaranteeNo: `FGT-${randomUUID()}`, orderId, orderNo, accountId: customerAccountId, guaranteeType: 'violation_deposit', status: 'frozen', amount: 500000, frozenAmount: 500000, reason: '履约契约测试保证金' }
    ]
  })
  const guaranteeLedgers = await prisma.orderGuaranteeLedger.findMany({ where: { orderId }, orderBy: { guaranteeType: 'asc' } })
  await prisma.businessOnlinePayment.createMany({
    data: guaranteeLedgers.map((ledger) => ({
      paymentNo: `FGP-${randomUUID()}`, businessType: 'order_guarantee', businessId: ledger.id,
      accountId: customerAccountId, provider: 'wechat', amount: ledger.amount, status: 'success'
    }))
  })

  return {
    orderId,
    orderNo
  }
}

async function createConfirmedOrder() {
  const paidOrder = await createPaidOrder()

  await prisma.$transaction(async (tx) => {
    await tx.order.update({
      where: { id: paidOrder.orderId },
      data: {
        status: 'ready'
      }
    })

    await tx.orderStatusLog.create({
      data: {
        orderId: paidOrder.orderId,
        status: 'ready',
        message: 'fulfillment contract fixture confirmed the paid order'
      }
    })

    const order = await tx.order.findUniqueOrThrow({ where: { id: paidOrder.orderId } })
    await tx.electronicContract.create({
      data: {
        businessType: 'rental', businessId: order.id, accountId: order.accountId, storeId: order.pickupStoreId,
        templateId: 'rental-pdf-v1', version: 1, title: '履约测试租赁主合同', html: '{}',
        contentHash: `fulfillment-${order.id}`, signers: [], status: 'signed', createdBy: mobileAdminId
      }
    })
  })

  return paidOrder
}

async function createConfirmedOrderWithPickupTask() {
  const confirmedOrder = await createConfirmedOrder()

  const pickupTask = await prisma.fulfillmentTask.create({
    data: {
      taskNo: `TKCONFIRM${Date.now()}`,
      orderId: confirmedOrder.orderId,
      taskType: 'pickup',
      status: 'pending',
      dueAt: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000),
      assigneeId: mobileAdminId,
      createdById: customerAccountId,
      lastNote: 'pickup task fixture for fulfillment progress'
    }
  })

  await prisma.fulfillmentTaskLog.create({
    data: {
      taskId: pickupTask.id,
      action: 'created',
      status: 'pending',
      note: 'pickup task fixture for fulfillment progress',
      operatorId: customerAccountId
    }
  })

  return {
    ...confirmedOrder,
    pickupTaskId: pickupTask.id
  }
}

async function createPendingTransferProofOrder() {
  const ocrToken = await createDriverLicenseOcrToken()
  const createResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(1, '10'),
      returnTime: formatDate(3, '10'),
      insuranceType: 'basic',
      rentalNoticeVersion: '2026.04.17',
      rentalNoticeAccepted: true,
      remarks: TEST_ORDER_REMARK,
      contactInfo: {
        name: '履约联系人',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken
      }
    }
  })

  expect(createResponse.statusCode).toBe(200)
  const createdPayload = createResponse.json()
  expect(createdPayload.code).toBe(0)

  const orderId = createdPayload.data.id as string
  const orderNo = createdPayload.data.orderNo as string
  const transferProofAssetId = await createTransferProofAsset(orderId)

  const transferProofResponse = await app.inject({
    method: 'POST',
    url: '/api/v1/payments/transfer-proof',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      orderNo,
      assetIds: [transferProofAssetId],
      remark: 'workbench pending payment review'
    }
  })

  expect(transferProofResponse.statusCode, transferProofResponse.body).toBe(200)
  expect(transferProofResponse.json()).toMatchObject({
    code: 0,
    data: {
      orderNo,
      status: 'submitted'
    }
  })

  return {
    orderId,
    orderNo
  }
}

async function createPendingWithdrawal(amount = 100) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/wallet/withdraw',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      amount,
      accountType: 'wechat',
      accountInfo: 'wechat-13800000000',
      paymentPassword: '123456'
    }
  })

  expect(response.statusCode, response.body).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      amount,
      status: 'pending'
    }
  })

  return response.json().data as {
    id: string
    withdrawalNo: string
    amount: number
  }
}

async function getCustomerOrders() {
  const response = await app.inject({
    method: 'GET',
    url: '/api/v1/orders?page=1&pageSize=50',
    headers: {
      authorization: `Bearer ${customerToken}`
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return Array.isArray(payload.data.orders) ? payload.data.orders : []
}

async function cleanupTestOrders() {
  const orders = await getCustomerOrders()
  const targetOrders = orders.filter((order: { remarks?: string }) => order.remarks === TEST_ORDER_REMARK)

  if (targetOrders.length === 0) {
    return
  }

  const orderIds = targetOrders.map((order: { id: string }) => order.id)
  const orderNos = targetOrders.map((order: { orderNo: string }) => order.orderNo)
  const fulfillmentTaskIds = await prisma.fulfillmentTask.findMany({
    where: {
      orderId: {
        in: orderIds
      }
    },
    select: {
      id: true
    }
  })
  const taskIds = fulfillmentTaskIds.map((task) => task.id)

  await prisma.$transaction(async (tx) => {
    await tx.orderIncidentTopUp.deleteMany({ where: { orderId: { in: orderIds }, topUpNo: { startsWith: 'RETURN-DEBT-' } } })
    await tx.orderIncidentResolutionLedger.deleteMany({ where: { orderId: { in: orderIds }, resolutionNo: { startsWith: 'RETURN-RES-' } } })
    if (taskIds.length > 0) {
      await tx.adminAuditLog.deleteMany({
        where: {
          module: 'fulfillment',
          targetType: 'fulfillment_task',
          targetId: {
            in: taskIds
          }
        }
      })
    }

    await tx.fulfillmentTaskCompletionResult.deleteMany({
      where: {
        task: {
          orderId: {
            in: orderIds
          }
        }
      }
    })

    await tx.fulfillmentTaskLog.deleteMany({
      where: {
        task: {
          orderId: {
            in: orderIds
          }
        }
      }
    })

    await tx.fulfillmentTask.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await tx.orderIncidentReport.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    const contracts = await tx.electronicContract.findMany({ where: { businessType: 'rental', businessId: { in: orderIds } }, select: { id: true } })
    await tx.electronicContractEvent.deleteMany({ where: { contractId: { in: contracts.map(contract => contract.id) } } })
    await tx.electronicContract.deleteMany({ where: { id: { in: contracts.map(contract => contract.id) } } })

    await tx.transferProof.deleteMany({
      where: {
        orderNo: {
          in: orderNos
        }
      }
    })

    await tx.orderGuaranteeLedger.deleteMany({ where: { orderId: { in: orderIds } } })

    await tx.payment.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await tx.orderStatusLog.deleteMany({
      where: {
        orderId: {
          in: orderIds
        }
      }
    })

    await tx.order.deleteMany({
      where: {
        id: {
          in: orderIds
        }
      }
    })

    await tx.vehicleLock.updateMany({
      where: {
        orderNo: {
          in: orderNos
        },
        releasedAt: null
      },
      data: {
        releasedAt: new Date()
      }
    })
  })

}

async function cleanupWalletArtifacts(accountId: string) {
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.walletFundingLot.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletWithdrawal\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletTransaction\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
}

async function resetWalletBalance(accountId: string, balance = 5000000) {
  await prisma.account.update({
    where: { id: accountId },
    data: { balance }
  })
  if (balance > 0) {
    const lot = await prisma.walletFundingLot.create({ data: { accountId, fundingType: 'commission', sourceType: 'fulfillment_contract_fixture', sourceId: `fixture-${Date.now()}-${Math.random()}`, originalAmount: balance, remainingAmount: balance, refundableAmount: 0, withdrawableAmount: balance, status: 'active' } })
    await prisma.walletFundingMovement.create({ data: { accountId, lotId: lot.id, movementType: 'credit', amount: balance, relatedType: 'fulfillment_contract_fixture', relatedId: lot.id, description: '履约合同测试可提现分润' } })
  }
}

async function getOpsWorkbenchData() {
  const response = await app.inject({
    method: 'GET',
    url: '/api/ops/v1/workbench',
    headers: {
      authorization: `Bearer ${mobileAdminToken}`
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      summary: {
        total: expect.any(Number),
        pending: expect.any(Number),
        accepted: expect.any(Number),
        inProgress: expect.any(Number),
        completed: expect.any(Number)
      },
      recentTasks: expect.any(Array)
    }
  })

  return payload.data as {
    summary: OpsWorkbenchSummary
    recentTasks: Array<Record<string, unknown>>
  }
}

async function getAdminWorkbenchData() {
  const response = await app.inject({
    method: 'GET',
    url: '/api/admin/v1/workbench',
    headers: {
      authorization: `Bearer ${adminToken}`
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      summary: {
        total: expect.any(Number),
        pending: expect.any(Number),
        accepted: expect.any(Number),
        inProgress: expect.any(Number),
        completed: expect.any(Number),
        unassigned: expect.any(Number),
        pendingPaymentReviews: expect.any(Number),
        pendingWalletWithdrawals: expect.any(Number)
      },
      recentTasks: expect.any(Array)
    }
  })

  return payload.data as {
    summary: AdminWorkbenchSummary
    recentTasks: Array<Record<string, unknown>>
  }
}

function getTaskStatusCode(task: Record<string, unknown> | undefined) {
  if (typeof task?.status === 'string') {
    return task.status
  }

  const status = task?.status as { code?: string } | undefined
  return status?.code ?? ''
}

let originalMobileAdminStoreId: string | null = null

beforeAll(async () => {
  // These cases cover the evidence-based task flow; unified dual-sign acceptance has its own contracts.
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'false')
  app = await createApp()
  await app.ready()
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { OR: [{ id: { startsWith: 'orders-' } }, { id: { startsWith: 'payments-' } }, { id: { startsWith: 'fulfillment-' } }, { id: { startsWith: 'pub-' } }] } })

  const customer = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })
  const mobileAdmin = await prisma.account.findUnique({
    where: { phone: '13700000000' }
  })
  const admin = await prisma.account.findUnique({
    where: { phone: '13900000000' }
  })

  if (!customer) {
    throw new Error('seeded customer missing')
  }
  if (!mobileAdmin) {
    throw new Error('seeded mobile admin missing')
  }
  if (!admin) {
    throw new Error('seeded pc admin missing')
  }

  customerAccountId = customer.id
  adminId = admin.id
  mobileAdminId = mobileAdmin.id
  originalMobileAdminStoreId = mobileAdmin.adminStoreId
  await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: 'store_hz_001' } })
  await setPaymentPassword(prisma, customerAccountId, '123456', customer.paymentPasswordHash ? '123456' : undefined)
  originalPaymentConfig = await prisma.systemConfig.findUnique({ where: { category: 'payment' }, select: { value: true } })
  await prisma.systemConfig.upsert({ where: { category: 'payment' }, create: { category: 'payment', value: { enabled: true, bankAccountName: '履约测试收款户', bankAccountNo: 'FULFILLMENT-TEST', bankName: '测试银行' } }, update: { value: { enabled: true, bankAccountName: '履约测试收款户', bankAccountNo: 'FULFILLMENT-TEST', bankName: '测试银行' } } })
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, include: { store: true } })
  const sharedRule = { active: true, reason: '履约契约测试价格', createdById: admin.id }
  await prisma.vehicleRentalPriceRule.create({ data: {
    id: 'fulfillment-time', name: '履约时段', kind: 'time_factor', factorBasisPoints: 10000, amountCents: null,
    startDate: '2026-01-01', endDate: '2028-12-31', ...sharedRule
  } })
  await prisma.vehicleRentalPriceRule.create({ data: {
    id: 'fulfillment-city', name: '履约城市', kind: 'city_factor', factorBasisPoints: 10000, amountCents: null,
    startDate: null, endDate: null, ...sharedRule,
    targets: { create: { id: 'fulfillment-city-target', targetKey: 'fulfillment-city', cityId: vehicle.store.cityId } }
  } })
  await prisma.vehicleRentalPriceRule.create({ data: {
    id: 'fulfillment-add', name: '履约车型', kind: 'city_add', factorBasisPoints: null, amountCents: 0,
    startDate: '2026-01-01', endDate: '2028-12-31', ...sharedRule,
    targets: { create: { id: 'fulfillment-add-target', targetKey: 'fulfillment-add', cityId: vehicle.store.cityId, brandModelProfileId: vehicle.brandModelProfileId } }
  } })
  await prisma.vehicleRentalPriceRule.create({ data: {
    id: 'fulfillment-vehicle', name: '履约车辆', kind: 'vehicle_add', factorBasisPoints: null, amountCents: 0,
    startDate: '2026-01-01', endDate: '2028-12-31', ...sharedRule,
    targets: { create: { id: 'fulfillment-vehicle-target', targetKey: 'fulfillment-vehicle', vehicleId: vehicle.id } }
  } })
  customerToken = await login('13800000000')
  adminToken = await login('13900000000')
  mobileAdminToken = await login('13700000000')
  await cleanupTestOrders()
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
})

afterEach(async () => {
  await cleanupTestOrders()
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  if (mobileAdminId) await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: originalMobileAdminStoreId } })
  await cleanupTestOrders()
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: ['fulfillment-time', 'fulfillment-city', 'fulfillment-add', 'fulfillment-vehicle'] } } })
  if (originalPaymentConfig) await prisma.systemConfig.update({ where: { category: 'payment' }, data: { value: originalPaymentConfig.value as any } })
  else await prisma.systemConfig.deleteMany({ where: { category: 'payment' } })
  await app.close()
})

describe('fulfillment contract', () => {
  it('取车门店可撤销普通待付费用，特惠还车结算费用不可撤销', async () => {
    const { orderId } = await createConfirmedOrderWithPickupTask()
    const roleCode = 'contract_store_charge_cancel'
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    await prisma.adminRolePermission.create({ data: { roleCode, roleName: '费用办理', permissions: ['orders.amount.adjust'] } })
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ code: roleCode, name: '费用办理', type: 'admin', id: 906 }] } })
      const fixture = { orderId, amount: 1200, createdById: mobileAdminId, status: 'pending_payment' }
      const protectedCharge = await prisma.rentalAdditionalCharge.create({ data: { ...fixture, reason: '特惠还车' } })
      const ordinary = await prisma.rentalAdditionalCharge.create({ data: { ...fixture, reason: '交车附加费' } })
      await prisma.order.update({ where: { id: orderId }, data: { pricingSnapshot: { specialOfferReturnSettlement: { reason: 'overdue', additionalChargeId: protectedCharge.id } } } })
      const response = await app.inject({ url: `/api/ops/v1/rental-orders/${orderId}`, headers })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data).not.toHaveProperty('pricingSnapshot')
      expect(response.json().data.additionalCharges).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: protectedCharge.id, canCancel: false }), expect.objectContaining({ id: ordinary.id, canCancel: true })
      ]))
      for (const [charge, status] of [[protectedCharge.id, 409], [ordinary.id, 200]] as const) {
        const cancel = await app.inject({ method: 'POST', url: `/api/ops/v1/orders/${orderId}/additional-charges/${charge}/cancel`, headers })
        expect(cancel.statusCode, cancel.body).toBe(status)
      }
      const customerHeaders = { authorization: `Bearer ${customerToken}` }
      const customerPath = `/api/v1/orders/additional-charges/${ordinary.id}`
      const staleConfirm = await app.inject({ method: 'POST', url: `${customerPath}/confirm`, headers: customerHeaders })
      expect(staleConfirm.statusCode, staleConfirm.body).toBe(200)
      expect(staleConfirm.json().data).toMatchObject({ id: ordinary.id, status: 'cancelled' })
      const stalePay = await app.inject({ method: 'POST', url: `${customerPath}/pay-wallet`, headers: customerHeaders, payload: { paymentPassword: '123456' } })
      expect(stalePay.statusCode, stalePay.body).toBe(409)
      expect(await prisma.walletTransaction.count({ where: { relatedType: 'rental_additional_charge', relatedId: ordinary.id } })).toBe(0)
      const refreshed = await app.inject({ url: `/api/v1/orders/${orderId}/additional-charges`, headers: customerHeaders })
      expect(refreshed.statusCode, refreshed.body).toBe(200)
      expect(refreshed.json().data).toContainEqual(expect.objectContaining({ id: ordinary.id, status: 'cancelled' }))
    } finally {
      await prisma.rentalAdditionalCharge.deleteMany({ where: { orderId } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue } })
      await prisma.adminRolePermission.delete({ where: { roleCode } })
    }
  })
  it('only supplies dial numbers to authorized staff of an active rental order', async () => {
    const { orderId } = await createConfirmedOrderWithPickupTask()
    const roleCode = 'contract_mobile_order_contact'
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    const url = `/api/ops/v1/rental-orders/${orderId}`
    const dial = () => app.inject({ url: url + '/customer-contact', headers })
    await prisma.adminRolePermission.create({ data: {
      roleCode, roleName: '拨号测试角色', permissions: ['orders.contact.call']
    } })
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [], adminStoreId: order.pickupStoreId } })
      expect((await dial()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: mobileAdminId }, data: {
        roles: [{ id: 904, code: roleCode, name: '拨号测试角色', type: 'admin' }], adminStoreId: 'store_sh_001'
      } })
      expect((await dial()).statusCode).toBe(404)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: order.pickupStoreId } })
      const detail = await app.inject({ url, headers })
      expect(detail.json().data).toMatchObject({ canCallCustomer: true })
      expect(detail.json().data).not.toHaveProperty('contactPhone')
      const result = await dial()
      expect(result.statusCode, result.body).toBe(200)
      expect(result.headers['cache-control']).toBe('no-store')
      expect(result.json().data).toEqual({ phone: order.contactPhone })
      await prisma.order.update({ where: { id: orderId }, data: { status: 'completed' } })
      expect((await dial()).statusCode).toBe(409)
    } finally {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue, adminStoreId: account.adminStoreId } })
      await prisma.adminRolePermission.delete({ where: { roleCode } })
    }
  })

  it('scopes mobile incident submission to authorized order stores', async () => {
    const { orderId } = await createConfirmedOrderWithPickupTask()
    const role = 'contract_mobile_incident'
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId }, select: { roles: true, adminStoreId: true } })
    await prisma.adminRolePermission.create({ data: { roleCode: role, roleName: '现场异常测试角色', permissions: ['orders.aftersale.incidents.handle', 'orders.aftersale.resolutions.manage'] } })
    const submit = () => app.inject({ method: 'POST', url: '/api/ops/v1/orders/incidents', headers: { authorization: `Bearer ${mobileAdminToken}` },
      payload: { orderIdOrOrderNo: orderId, reportType: 'accident', description: '门店现场事故权限测试', location: { address: '测试门店' } } })
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [], adminStoreId: 'store_hz_001' } })
      expect((await submit()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ id: 903, code: role, name: '现场异常测试角色', type: 'admin' }], adminStoreId: 'store_sh_001' } })
      expect((await submit()).statusCode).toBe(404)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: 'store_hz_001' } })
      const result = await submit()
      expect(result.statusCode, result.body).toBe(200)
      expect(result.json().data).toMatchObject({ status: 'reported' })
      expect(await prisma.orderIncidentReport.findUnique({ where: { id: result.json().data.id } })).toMatchObject({ orderId, reportType: 'accident' })
      const incidentId = result.json().data.id
      const headers = { authorization: `Bearer ${mobileAdminToken}` }
      const createResolution = (deductGuaranteeAmount: number) => app.inject({
        method: 'POST', url: `/api/ops/v1/orders/incidents/${incidentId}/resolution`, headers,
        payload: { responsibility: 'customer', claimAmount: 100, deductGuaranteeAmount, resolution: '现场责任金额核对' }
      })
      await prisma.order.update({ where: { id: orderId }, data: { returnStoreId: 'store_hz_002' } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: 'store_hz_002' } })
      expect((await createResolution(50)).statusCode).toBe(404)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: 'store_hz_001' } })
      expect((await createResolution(101)).statusCode).toBe(409)
      const created = await createResolution(50)
      expect(created.statusCode, created.body).toBe(200)
      const resolutionId = created.json().data.id
      expect(created.json().data).toMatchObject({ status: 'draft', deductGuaranteeAmount: 50 })
      expect(created.json().data).not.toHaveProperty('customer')
      const confirm = () => app.inject({ method: 'PATCH', url: `/api/ops/v1/orders/incidents/resolutions/${resolutionId}/status`, headers, payload: { status: 'confirmed' } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: 'store_hz_002' } })
      expect((await confirm()).statusCode).toBe(404)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: 'store_hz_001' } })
      const confirmed = await confirm()
      expect(confirmed.statusCode, confirmed.body).toBe(200)
      expect(confirmed.json().data.status).toBe('confirmed')
      expect((await confirm()).statusCode).toBe(409)
    } finally {
      await prisma.orderIncidentResolutionLedger.deleteMany({ where: { orderId } })
      await prisma.orderIncidentReport.deleteMany({ where: { orderId } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue, adminStoreId: account.adminStoreId } })
      await prisma.adminRolePermission.delete({ where: { roleCode: role } })
    }
  })

  it('仅允许具备续租审核权限的取车门店员工处理异地续租', async () => {
    const { orderId } = await createConfirmedOrderWithPickupTask()
    const order = await prisma.order.update({ where: { id: orderId }, data: { status: 'in_use', returnStoreId: 'store_hz_002' } })
    const renewal = await prisma.orderExtensionRequest.create({ data: {
      orderId, extensionNo: `MOBILE-${orderId}`, originalReturnTime: order.returnTime,
      newReturnTime: new Date(order.returnTime.getTime() + 86400000), requestedDays: 1,
      dailyPrice: 10000, totalAmount: 10000, status: 'pending'
    } })
    const roleCode = 'contract_mobile_renewal'
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId }, select: { roles: true, adminStoreId: true, adminOrganizationId: true } })
    await prisma.adminRolePermission.create({ data: { roleCode, roleName: '续租审核测试角色', permissions: ['orders.aftersale.view', 'orders.aftersale.renewals.review'] } })
    const incident = await prisma.orderIncidentReport.create({ data: {
      orderId, reportNo: `MOBILE-INC-${orderId}`, reportType: 'breakdown', status: 'reported',
      description: '测试现场故障', imageUrls: [], contactPhone: '13800000000', address: '测试门店'
    } })
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    const review = () => app.inject({ method: 'POST', url: `/api/ops/v1/orders/renewals/${renewal.id}/review`, headers, payload: { action: 'reject' } })
    const detail = () => app.inject({ method: 'GET', url: `/api/ops/v1/rental-orders/${orderId}`, headers })
    const renewals = () => app.inject({ method: 'GET', url: '/api/ops/v1/orders/renewals?status=pending', headers })
    const incidents = () => app.inject({ method: 'GET', url: `/api/ops/v1/orders/incidents?incidentId=${incident.id}&reportType=breakdown`, headers })
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [], adminStoreId: order.pickupStoreId, adminOrganizationId: null } })
      expect((await review()).statusCode).toBe(403)
      expect((await renewals()).statusCode).toBe(403)
      expect((await incidents()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: mobileAdminId }, data: {
        roles: [{ id: 905, code: roleCode, name: '续租审核测试角色', type: 'admin' }], adminStoreId: order.returnStoreId
      } })
      expect((await detail()).json().data).toMatchObject({ canReviewRenewals: false, renewals: null })
      expect((await review()).statusCode).toBe(404)
      const returnRenewals = await renewals()
      expect(returnRenewals.statusCode, returnRenewals.body).toBe(200)
      expect(returnRenewals.json().data.renewals).not.toContainEqual(expect.objectContaining({ id: renewal.id }))
      const returnIncidents = await incidents()
      expect(returnIncidents.statusCode, returnIncidents.body).toBe(200)
      expect(returnIncidents.json().data.incidents).toEqual([{
        id: incident.id, reportNo: incident.reportNo, orderId, orderNo: order.orderNo,
        reportType: 'breakdown', status: 'reported', createdAt: incident.createdAt.toISOString()
      }])
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: order.pickupStoreId } })
      expect((await detail()).json().data).toMatchObject({ canReviewRenewals: true, renewals: [{ id: renewal.id, status: 'pending' }] })
      const pickupRenewals = await renewals()
      expect(pickupRenewals.statusCode, pickupRenewals.body).toBe(200)
      const listedRenewal = pickupRenewals.json().data.renewals.find((row: { id: string }) => row.id === renewal.id)
      expect(listedRenewal).toMatchObject({ orderId, orderNo: order.orderNo, status: 'pending' })
      expect(listedRenewal).not.toHaveProperty('customer')
      const pickupStore = await prisma.store.findUniqueOrThrow({ where: { id: order.pickupStoreId }, select: { cityId: true } })
      const otherCity = await prisma.city.findFirstOrThrow({ where: { id: { not: pickupStore.cityId } } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminOrganizationId: otherCity.id } })
      expect((await incidents()).json().data.incidents).toEqual([])
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminOrganizationId: null } })
      const response = await review()
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data).toMatchObject({ id: renewal.id, status: 'rejected' })
      expect(response.json().data).not.toHaveProperty('customer')
      expect((await review()).statusCode).toBe(409)
    } finally {
      await prisma.orderIncidentReport.delete({ where: { id: incident.id } })
      await prisma.orderExtensionRequest.delete({ where: { id: renewal.id } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue, adminStoreId: account.adminStoreId, adminOrganizationId: account.adminOrganizationId } })
      await prisma.adminRolePermission.delete({ where: { roleCode } })
    }
  })

  it('交接通知分页与工作台共享门店范围，能查看第五条之后的记录', async () => {
    const prefix = randomUUID()
    const base = { storeId: 'store_hz_001', type: 'rental_cross_store_pickup_completed', title: '交接提醒', content: '请查看订单', status: 'sent', createdAt: new Date('2099-01-01') }
    const visible = Array.from({ length: 7 }, (_, i) => ({ ...base, id: prefix + i, metadata: { orderId: `order-${i}` } }))
    const url = '/api/ops/v1/handoff-notifications'
    const get = (path: string, token = mobileAdminToken) => app.inject({ method: 'GET', url: path, headers: { authorization: `Bearer ${token}` } })
    const ids = (rows: { id: string }[]) => rows.map(row => row.id)
    const existing = await prisma.notificationMessage.count({ where: { storeId: base.storeId, type: base.type, status: base.status } })
    try {
      await prisma.notificationMessage.createMany({ data: [...visible, { ...base, id: prefix + 'z', storeId: 'store_hz_002' },
        { ...base, id: prefix + 'y', status: 'pending' }, { ...base, id: prefix + 'x', type: 'other' }] })
      const first = await get(`${url}?pageSize=5&storeId=store_hz_002`)
      expect(first.statusCode, first.body).toBe(200)
      expect(first.json().data.pagination).toEqual({ current: 1, pageSize: 5, total: existing + 7, pages: Math.ceil((existing + 7) / 5) })
      const ordered = ids(visible).reverse()
      expect(ids(first.json().data.items)).toEqual(ordered.slice(0, 5))
      expect((await get('/api/ops/v1/workbench')).json().data.notifications).toEqual(first.json().data.items)
      expect(ids((await get(`${url}?page=2&pageSize=5`)).json().data.items).slice(0, 2)).toEqual(ordered.slice(5))
      expect((await get(`${url}?pageSize=51`)).statusCode).toBe(400)
      expect((await get(url, customerToken)).statusCode).toBe(403)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: null } })
      expect((await get(url)).json().data).toMatchObject({ items: [], pagination: { total: 0, pages: 0 } })
    } finally {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { adminStoreId: base.storeId } })
      await prisma.notificationMessage.deleteMany({ where: { id: { startsWith: prefix } } })
    }
  })

  it('按订单来源、还车异常和本店职责组合筛选列表及总数', async () => {
    const { orderId, orderNo } = await createConfirmedOrderWithPickupTask()
    const check = async (source: string, count: number, role = 'pickup') => {
      const query = new URLSearchParams({ keyword: orderNo, pageSize: '1' })
      if (role) query.set('storeRole', role)
      if (source) query.set('rentalSource', source)
      const response = await app.inject({ url: '/api/ops/v1/rental-orders?' + query, headers: { authorization: 'Bearer ' + mobileAdminToken } })
      expect(response.statusCode, response.body).toBe(200)
      const { orders, pagination } = response.json().data
      expect(orders.map((order: { id: string }) => order.id)).toEqual(count ? [orderId] : [])
      expect(pagination.total).toBe(count)
    }
    const update = (data: Prisma.OrderUncheckedUpdateInput) => prisma.order.update({ where: { id: orderId }, data })
    await update({ returnStoreId: 'store_hz_002' })
    await check('ordinary', 1)
    await check('special-offer', 0)
    await update({ specialOfferId: 'offer_hz_qdh_3d' })
    await check('ordinary', 0)
    await check('special-offer', 1)
    await check('special-offer-return-exception', 0)
    await update({ pricingSnapshot: { specialOfferWrongReturn: { actualReturnStoreId: 'store_sh_001' } } })
    await check('special-offer-return-exception', 1)
    await check('special-offer-return-exception', 0, 'return')
    await update({ pricingSnapshot: { specialOfferReturnSettlement: { reason: 'overdue' } } })
    await check('special-offer-return-exception', 1)
    await update({ pricingSnapshot: {}, status: 'in_use', returnTime: new Date(Date.now() - 60000) })
    await check('special-offer-return-exception', 1)
    await check('', 1)
    await update({ pickupStoreId: 'store_sh_001' })
    await check('special-offer-return-exception', 0, '')
  })

  it('异地订单两店即时可见，交车后仅还车门店取得收车任务和通知', async () => {
    const { orderId, orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    const returnStaff = await prisma.account.create({ data: {
      phone: '13700000083', passwordHash, nickname: '还车门店员工', roles: [], userType: 'mobile_admin', status: 'active', adminStoreId: 'store_hz_002'
    } })
    const otherStaff = await prisma.account.create({ data: {
      phone: '13700000084', passwordHash, nickname: '其他门店员工', roles: [], userType: 'mobile_admin', status: 'active', adminStoreId: 'store_sh_001'
    } })
    await prisma.order.update({ where: { id: orderId }, data: { returnStoreId: 'store_hz_002', inventoryDecisionStatus: 'confirmed' } })
    await prisma.fulfillmentTask.update({ where: { id: pickupTaskId }, data: { assigneeId: otherStaff.id } })
    const headers = (id: string) => ({ authorization: 'Bearer ' + app.jwt.sign({ sub: id, phone: '', userType: 'mobile_admin', roles: [] }) })
    const list = async (id: string) => {
      const response = await app.inject({ method: 'GET', url: '/api/ops/v1/rental-orders?pageSize=50', headers: headers(id) })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.orders.find((row: { orderNo: string }) => row.orderNo === orderNo)
    }
    const noticeWhere = { storeId: 'store_hz_002', type: 'rental_cross_store_pickup_completed', metadata: { path: '$.orderId', equals: orderId } }
    try {
      expect(await list(mobileAdminId)).toMatchObject({ id: orderId, storeRole: 'pickup', pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_002' })
      expect(await list(returnStaff.id)).toMatchObject({ id: orderId, storeRole: 'return', handoffs: [{ id: pickupTaskId, status: 'pending', statusName: '待接单' }] })
      expect(await list(otherStaff.id)).toBeUndefined()
      await prisma.fulfillmentTask.update({ where: { id: pickupTaskId }, data: { dueAt: new Date(0) } })
      const workbenchForNode = async (taskType: string) => {
        const response = await app.inject({ method: 'GET', url: `/api/ops/v1/tasks?view=workbench&taskType=${taskType}&pageSize=1`, headers: headers(mobileAdminId) })
        expect(response.statusCode, response.body).toBe(200)
        return response.json().data
      }
      const all = await app.inject({ method: 'GET', url: '/api/ops/v1/tasks?view=workbench&pageSize=1', headers: headers(mobileAdminId) })
      const pickups = await workbenchForNode('pickup')
      expect(pickups.tasks[0]).toMatchObject({ id: pickupTaskId, taskType: 'pickup' })
      const returns = await workbenchForNode('return')
      const incidents = await workbenchForNode('incident_followup')
      expect(pickups.pagination.total + returns.pagination.total + incidents.pagination.total).toBe(all.json().data.pagination.total)
      expect(returns.tasks.every((task: { taskType: string }) => task.taskType === 'return')).toBe(true)
      const detailUrl = `/api/ops/v1/rental-orders/${orderId}`
      const detail = await app.inject({ method: 'GET', url: detailUrl, headers: headers(returnStaff.id) })
      expect(detail.statusCode, detail.body).toBe(200)
      expect(detail.json().data).toMatchObject({ id: orderId, refundSummary: null, canReviewInventory: false, canChangeDeliveryVehicle: false })
      expect(detail.json().data).not.toHaveProperty('contactPhone')
      expect(detail.json().data.handoffs).toEqual([expect.objectContaining({ id: pickupTaskId, taskType: 'pickup', status: 'pending', canOpen: false })])
      expect((await app.inject({ method: 'GET', url: detailUrl, headers: headers(otherStaff.id) })).statusCode).toBe(404)
      const filtered = await app.inject({ method: 'GET', url: `/api/ops/v1/rental-orders?keyword=${encodeURIComponent(orderNo)}&storeRole=return`, headers: headers(returnStaff.id) })
      expect(filtered.statusCode, filtered.body).toBe(200)
      expect(filtered.json().data.orders.map((row: { id: string }) => row.id)).toEqual([orderId])
      const taskUrl = '/api/ops/v1/tasks/' + pickupTaskId + '/status'
      for (const id of [returnStaff.id, otherStaff.id]) {
        const result = await app.inject({ method: 'PUT', url: taskUrl, headers: headers(id), payload: { status: 'in_progress' } })
        expect(result.statusCode).toBe(404)
      }
      expect(await prisma.notificationMessage.count({ where: noticeWhere })).toBe(0)
      const evidence = await Promise.all([
        uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'cross-store-front.png'),
        uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'cross-store-checklist.png')
      ])
      const result = await app.inject({ method: 'PUT', url: taskUrl, headers: headers(mobileAdminId), payload: {
        status: 'completed', completionResult: buildInspectionCompletionResult('pickup', '异地交车完成', evidence)
      } })
      expect(result.statusCode, result.body).toBe(200)
      const returnTask = await prisma.fulfillmentTask.findFirstOrThrow({ where: { orderId, taskType: 'return' } })
      expect(returnTask.assigneeId).toBeNull()
      expect(await list(returnStaff.id)).toMatchObject({ id: orderId, status: 'in_use', handoffs: expect.arrayContaining([
        expect.objectContaining({ id: pickupTaskId, status: 'completed' }), expect.objectContaining({ id: returnTask.id, status: 'pending' })
      ]) })
      for (const [id, canOpenPickup] of [[mobileAdminId, true], [returnStaff.id, false]] as const) {
        const response = await app.inject({ method: 'GET', url: detailUrl, headers: headers(id) })
        expect(response.statusCode, response.body).toBe(200)
        expect(response.json().data.handoffs).toEqual(expect.arrayContaining([
          expect.objectContaining({ id: pickupTaskId, canOpen: canOpenPickup }),
          expect.objectContaining({ id: returnTask.id, canOpen: !canOpenPickup })
        ]))
        process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true'
        try {
          const pickupDetails = await app.inject({ method: 'GET', url: `/api/ops/v1/tasks/${pickupTaskId}/acceptance`, headers: headers(id) })
          const returnDetails = await app.inject({ method: 'GET', url: `/api/ops/v1/tasks/${returnTask.id}/acceptance`, headers: headers(id) })
          expect(pickupDetails.statusCode, pickupDetails.body).toBe(canOpenPickup ? 200 : 404)
          expect(returnDetails.statusCode, returnDetails.body).toBe(canOpenPickup ? 404 : 200)
        } finally {
          process.env.UNIFIED_ACCEPTANCE_ENABLED = 'false'
        }
      }
      expect(await prisma.notificationMessage.count({ where: noticeWhere })).toBe(1)
      const workbench = await app.inject({ method: 'GET', url: '/api/ops/v1/workbench', headers: headers(returnStaff.id) })
      expect(workbench.json().data).toMatchObject({
        recentTasks: expect.arrayContaining([expect.objectContaining({ id: returnTask.id })]),
        notifications: expect.arrayContaining([expect.objectContaining({ metadata: expect.objectContaining({ orderId }) })])
      })
      const returnUrl = '/api/ops/v1/tasks/' + returnTask.id + '/status'
      expect((await app.inject({ method: 'PUT', url: returnUrl, headers: headers(mobileAdminId), payload: { status: 'in_progress' } })).statusCode).toBe(404)
      expect((await app.inject({ method: 'PUT', url: returnUrl, headers: headers(returnStaff.id), payload: { status: 'in_progress' } })).statusCode).toBe(200)
      const returnToken = headers(returnStaff.id).authorization.slice('Bearer '.length)
      const returnEvidence = await Promise.all([
        uploadFulfillmentEvidence(returnTask.id, returnToken, 'ops', 'cross-store-return-front.png'),
        uploadFulfillmentEvidence(returnTask.id, returnToken, 'ops', 'cross-store-return-checklist.png')
      ])
      const returned = await app.inject({ method: 'PUT', url: returnUrl, headers: headers(returnStaff.id), payload: {
        status: 'completed', completionResult: buildInspectionCompletionResult('return', '异地收车完成', returnEvidence)
      } })
      expect(returned.statusCode, returned.body).toBe(200)
      expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({ status: 'completed' })
      expect(await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: returnTask.id } })).toMatchObject({
        assigneeId: null, status: 'completed', completedAt: expect.any(Date)
      })
      expect(await prisma.fulfillmentTaskLog.findFirst({ where: { taskId: returnTask.id, status: 'completed' } })).toMatchObject({
        operatorId: returnStaff.id
      })
    } finally {
      await prisma.notificationMessage.deleteMany({ where: noticeWhere })
      await prisma.fulfillmentTask.update({ where: { id: pickupTaskId }, data: { assigneeId: null } })
      await prisma.fulfillmentTaskLog.updateMany({ where: { operatorId: returnStaff.id }, data: { operatorId: null } })
      await prisma.account.deleteMany({ where: { id: { in: [returnStaff.id, otherStaff.id] } } })
    }
  })

  it('向门店提供待取车记录并允许直接开始办理', async () => {
    const { orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    const response = await app.inject({ method: 'GET', url: '/api/ops/v1/tasks?orderNo=' + orderNo, headers })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.tasks).toMatchObject([{ id: pickupTaskId, taskType: 'pickup', pickupStoreId: 'store_hz_001' }])
    const workbench = await getOpsWorkbenchData()
    const pending = workbench.summary.pending
    const update = await app.inject({ method: 'PUT', url: '/api/ops/v1/tasks/' + pickupTaskId + '/status', headers, payload: { status: 'in_progress' } })
    expect(update.statusCode, update.body).toBe(200)
    const updated = await getOpsWorkbenchData()
    expect(updated.summary.pending).toBe(pending - 1)
    expect(updated.summary.inProgress).toBe(workbench.summary.inProgress + 1)
  })

  it('includes pending payment reviews and wallet withdrawals in pc admin workbench summary', async () => {
    const baselineWorkbench = await getAdminWorkbenchData()
    const baselineSummary = baselineWorkbench.summary

    await createPendingTransferProofOrder()
    await createPendingWithdrawal(100)

    const updatedWorkbench = await getAdminWorkbenchData()

    expect(updatedWorkbench.summary).toMatchObject({
      pendingPaymentReviews: baselineSummary.pendingPaymentReviews + 1,
      pendingWalletWithdrawals: baselineSummary.pendingWalletWithdrawals + 1
    })
  })

  it('拒绝给租赁取车记录指派个人', async () => {
    const { pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const response = await app.inject({ method: 'PUT', url: '/api/admin/v1/fulfillment/tasks/' + pickupTaskId + '/assign', headers: { authorization: `Bearer ${adminToken}` }, payload: { assigneeId: mobileAdminId } })
    expect(response.statusCode).toBe(409)
  })

  it('lets pc admin change the confirmed order vehicle without duplicating vehicle locks', async () => {
    const { orderId, orderNo } = await createConfirmedOrder()
    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: { vehicle: true } })
    const originalAlternative = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_002' } })
    const replacementId = originalAlternative.id
    const headers = { authorization: `Bearer ${adminToken}` }
    const url = `/api/admin/v1/orders/${encodeURIComponent(orderNo)}/fulfillment-vehicle`
    await prisma.vehicle.update({ where: { id: replacementId }, data: { storeId: order.pickupStoreId, status: 'available', businessForms: ['rental'], brandModelProfileId: order.vehicle.brandModelProfileId } })
    const replacementTarget = await prisma.vehicleRentalPriceRuleTarget.create({ data: { ruleId: 'fulfillment-vehicle', targetKey: 'fulfillment-replacement', vehicleId: replacementId } })
    try {
    const quoted = await app.inject({ method: 'POST', url: `${url}/quote`, headers, payload: { vehicleId: replacementId } })
    expect(quoted.statusCode, quoted.body).toBe(200)
    expect(quoted.json().data).toMatchObject({ vehicleId: replacementId, oldAmount: order.actualAmount / 100, newAmount: order.actualAmount / 100, topUpAmount: 0, refundAmount: 0 })
    const lockCountBefore = await prisma.vehicleLock.count({
      where: {
        orderNo,
        vehicleId: 'vehicle_001',
        releasedAt: null
      }
    })

    const assignResponse = await app.inject({
      method: 'PUT',
      url,
      headers,
      payload: {
        vehicleId: replacementId,
        quoteVersion: quoted.json().data.quoteVersion,
        reason: '门店确认车辆可交付'
      }
    })

    expect(assignResponse.statusCode).toBe(200)
    expect(assignResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo,
        status: 'ready',
        vehicleId: replacementId,
        fulfillmentTaskId: expect.any(String),
        fulfillmentTaskNo: expect.any(String)
      }
    })

    expect(await prisma.electronicContract.findFirst({ where: { businessType: 'rental', businessId: orderId },
      select: { status: true, events: { select: { kind: true } } } })).toMatchObject({
      status: 'superseded', events: [{ kind: 'vehicle_swap_superseded:signed' }]
    })

    const lockCountAfter = await prisma.vehicleLock.count({
      where: {
        orderNo,
        vehicleId: replacementId,
        releasedAt: null
      }
    })
    expect(lockCountAfter).toBe(1)
    if (lockCountBefore) expect(await prisma.vehicleLock.count({ where: { orderNo, vehicleId: order.vehicleId, releasedAt: null } })).toBe(0)

    const pickupTask = await prisma.fulfillmentTask.findFirstOrThrow({
      where: {
        orderId,
        taskType: 'pickup',
        status: 'pending'
      }
    })
    expect(pickupTask.assigneeId).toBeNull()

    const assignmentLog = await prisma.fulfillmentTaskLog.findFirstOrThrow({
      where: {
        taskId: pickupTask.id,
        action: 'vehicle_changed'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    expect(assignmentLog).toMatchObject({
      operatorSource: 'admin_console',
      note: '门店确认车辆可交付'
    })

    const taskBeforeRejection = await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: pickupTask.id } })
    const logsBeforeRejection = await prisma.fulfillmentTaskLog.count({ where: { taskId: pickupTask.id } })
    for (const status of ['pending', 'in_use', 'suspended', 'settled_pending_payment', 'completed', 'cancelled', 'unknown_fixture']) {
      const orderBeforeRejection = await prisma.order.update({ where: { id: orderId }, data: { status } })
      const rejected = await app.inject({
        method: 'PUT', url: `/api/admin/v1/orders/${encodeURIComponent(orderNo)}/fulfillment-vehicle`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { vehicleId: 'vehicle_001', reason: '非待取车订单不得再次指派' }
      })
      expect(rejected.statusCode, status + ': ' + rejected.body).toBe(409)
      expect(await prisma.order.findUnique({ where: { id: orderId } })).toEqual(orderBeforeRejection)
      expect(await prisma.fulfillmentTask.findUnique({ where: { id: pickupTask.id } })).toEqual(taskBeforeRejection)
      expect(await prisma.vehicleLock.count({ where: { orderNo, releasedAt: null } })).toBe(lockCountAfter)
      expect(await prisma.fulfillmentTaskLog.count({ where: { taskId: pickupTask.id } })).toBe(logsBeforeRejection)
    }
    } finally {
      await prisma.vehicleRentalPriceRuleTarget.delete({ where: { id: replacementTarget.id } })
      const { storeId, status, businessForms, brandModelProfileId } = originalAlternative
      await prisma.vehicle.update({ where: { id: replacementId }, data: { storeId, status, businessForms: businessForms ?? Prisma.JsonNull, brandModelProfileId } })
    }
  })

  it('lists incident repair tasks for both pc admin and mobile admin task centers', async () => {
    const { orderId, orderNo } = await createPaidOrder()
    const repairTask = await prisma.fulfillmentTask.create({
      data: {
        taskNo: `TKREPAIR${Date.now()}`,
        orderId,
        taskType: 'repair',
        status: 'pending',
        dueAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        assigneeId: mobileAdminId,
        createdById: customerAccountId,
        lastNote: 'repair task created from incident'
      }
    })

    await prisma.fulfillmentTaskLog.create({
      data: {
        taskId: repairTask.id,
        action: 'created',
        status: 'pending',
        note: 'repair task created from incident',
        operatorId: customerAccountId
      }
    })

    const incident = await prisma.orderIncidentReport.create({
      data: {
        orderId,
        reportNo: `IRFULFILL${Date.now()}`,
        reportType: 'breakdown',
        description: 'repair task source incident',
        imageUrls: [],
        contactPhone: '13800000000',
        address: 'onsite repair address',
        status: 'processing',
        followUpTaskId: repairTask.id
      }
    })

    const adminListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=repair&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(adminListResponse.statusCode).toBe(200)
    const adminListPayload = adminListResponse.json()
    expect(adminListPayload.code).toBe(0)
    const adminRepairTask = adminListPayload.data.tasks.find((task: Record<string, unknown>) => task.id === repairTask.id)
    expect(adminRepairTask).toMatchObject({
      id: repairTask.id,
      taskNo: repairTask.taskNo,
      taskType: 'repair',
      taskTypeName: '维修处理记录',
      orderNo,
      sourceType: 'order_incident_task',
      sourceId: incident.id,
      incidentReportId: incident.id,
      incidentReportNo: incident.reportNo,
      incidentStatus: 'processing',
      assigneeId: mobileAdminId,
      status: {
        code: 'pending'
      }
    })

    const opsListResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/tasks?taskType=repair&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      }
    })

    expect(opsListResponse.statusCode).toBe(200)
    const opsListPayload = opsListResponse.json()
    expect(opsListPayload.code).toBe(0)
    const opsRepairTask = opsListPayload.data.tasks.find((task: Record<string, unknown>) => task.id === repairTask.id)
    expect(opsRepairTask).toMatchObject({
      id: repairTask.id,
      taskType: 'repair',
      orderNo,
      sourceType: 'order_incident_task',
      sourceId: incident.id,
      incidentReportId: incident.id,
      incidentReportNo: incident.reportNo,
      incidentStatus: 'processing',
      assigneeId: mobileAdminId
    })

    const completeRepairResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${repairTask.id}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'repair task completed with structured result',
        completionResult: {
          resultType: 'normal',
          summary: 'replaced water pump and passed final inspection',
          costCents: 28000,
          checklist: [
            {
              code: 'repair_finished',
              label: 'repair finished',
              passed: true,
              assetIds: []
            },
            {
              code: 'inspection_passed',
              label: 'inspection passed',
              passed: true
            }
          ],
          issueReports: [
            {
              code: 'water_pump',
              severity: 'medium',
              resolved: true
            }
          ],
          assetIds: []
        }
      }
    })

    expect(completeRepairResponse.statusCode).toBe(200)
    expect(completeRepairResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: repairTask.id,
        taskType: 'repair',
        status: {
          code: 'completed'
        },
        completionResult: {
          resultType: 'normal',
          summary: 'replaced water pump and passed final inspection',
          costCents: 28000,
          checklist: expect.arrayContaining([
            expect.objectContaining({
              code: 'repair_finished',
              passed: true
            })
          ]),
          issueReports: expect.arrayContaining([
            expect.objectContaining({
              code: 'water_pump',
              resolved: true
            })
          ])
        }
      }
    })

    const persistedCompletion = await prisma.fulfillmentTaskCompletionResult.findUniqueOrThrow({
      where: {
        taskId: repairTask.id
      }
    })
    expect(persistedCompletion).toMatchObject({
      taskId: repairTask.id,
      taskType: 'repair',
      resultType: 'normal',
      summary: 'replaced water pump and passed final inspection',
      costCents: 28000,
      createdById: mobileAdminId
    })

    const completedAdminListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=repair&status=completed&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(completedAdminListResponse.statusCode).toBe(200)
    const completedAdminTask = completedAdminListResponse
      .json()
      .data.tasks.find((task: Record<string, unknown>) => task.id === repairTask.id)
    expect(completedAdminTask).toMatchObject({
      id: repairTask.id,
      taskType: 'repair',
      completionResult: {
        resultType: 'normal',
        summary: 'replaced water pump and passed final inspection',
        costCents: 28000
      }
    })
  })

  it.each([['无欠款', false, false], ['补款未支付', true, false], ['历史欠款与新还车异常并存', true, true]] as const)('移动端交还车完成后的订单状态：%s', async (_label, unpaid, newException) => {
    const { orderId, orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask()

    const acceptPickupResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${pickupTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'in_progress'
      }
    })

    expect(acceptPickupResponse.statusCode).toBe(200)

    const acceptedPickupLog = await prisma.fulfillmentTaskLog.findFirstOrThrow({
      where: {
        taskId: pickupTaskId,
        action: 'status_changed',
        status: 'in_progress'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    expect(acceptedPickupLog).toMatchObject({
      operatorSource: 'mobile_admin',
      previousStatus: 'pending',
      nextStatus: 'in_progress',
      attachmentCount: 0,
      sensitiveOverride: false
    })

    const pickupEvidenceIds = await Promise.all([
      uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'pickup-front.png'),
      uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'pickup-checklist.png')
    ])

    const completePickupResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${pickupTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'pickup finished',
        completionResult: buildInspectionCompletionResult('pickup', 'pickup finished', pickupEvidenceIds)
      }
    })

    expect(completePickupResponse.statusCode).toBe(200)

    const completedPickupLog = await prisma.fulfillmentTaskLog.findFirstOrThrow({
      where: {
        taskId: pickupTaskId,
        action: 'status_changed',
        status: 'completed'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    expect(completedPickupLog).toMatchObject({
      operatorSource: 'mobile_admin',
      previousStatus: 'in_progress',
      nextStatus: 'completed',
      completionSummary: 'pickup finished',
      attachmentCount: 2,
      sensitiveOverride: false
    })

    const inUseOrderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${encodeURIComponent(orderNo)}`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      }
    })

    expect(inUseOrderDetailResponse.statusCode).toBe(200)
    expect(inUseOrderDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo,
        status: {
          code: 'in_use'
        }
      }
    })

    const returnTask = await prisma.fulfillmentTask.findFirstOrThrow({
      where: {
        orderId,
        taskType: 'return',
        status: 'pending'
      }
    })
    const returnTaskId = returnTask.id
    const returnEvidenceIds = await Promise.all([
      uploadFulfillmentEvidence(returnTaskId, mobileAdminToken, 'ops', 'return-front.png'),
      uploadFulfillmentEvidence(returnTaskId, mobileAdminToken, 'ops', 'return-checklist.png')
    ])

    const completeReturnRequest = {
      method: 'PUT' as const,
      url: `/api/ops/v1/tasks/${returnTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'return finished',
        completionResult: {
          ...buildInspectionCompletionResult('return', 'return finished', returnEvidenceIds),
          ...(newException ? { issueReports: [{ code: 'return_exception', severity: 'normal', resolved: false, remark: '还车发现新异常' }] } : {})
        }
      }
    }
    await prisma.order.update({ where: { id: orderId }, data: { status: 'ready' } })
    const invalidReturnResponse = await app.inject(completeReturnRequest)
    expect(invalidReturnResponse.statusCode).toBe(409)
    expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({ status: 'ready' })
    expect(await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: returnTaskId } })).toMatchObject({ status: 'pending' })

    const targetStatus = unpaid ? 'settled_pending_payment' : 'completed'
    await prisma.order.update({ where: { id: orderId }, data: { status: unpaid ? 'settled_pending_payment' : 'in_use' } })
    if (unpaid) {
      const incident = await prisma.orderIncidentReport.create({ data: { orderId, reportNo: `RETURN-INC-${orderId}`, reportType: 'damage', description: '历史异常待补款', imageUrls: [], contactPhone: '13800000000', address: '测试门店' } })
      const resolution = await prisma.orderIncidentResolutionLedger.create({ data: { resolutionNo: `RETURN-RES-${orderId}`, incidentId: incident.id, reportNo: incident.reportNo, orderId, orderNo, accountId: customerAccountId, responsibility: 'customer', resolution: '历史异常结算', attachments: [], status: 'confirmed' } })
      await prisma.orderIncidentTopUp.create({ data: { topUpNo: `RETURN-DEBT-${orderId}`, orderId, orderNo, resolutionId: resolution.id, accountId: customerAccountId, amount: 100, reason: '历史异常待补款' } })
    }
    const completeReturnResponse = await app.inject(completeReturnRequest)
    expect(completeReturnResponse.statusCode).toBe(200)
    expect(completeReturnResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: returnTaskId,
        status: {
          code: 'completed'
        }
      }
    })

    if (!unpaid) {
      expect(await prisma.fulfillmentTask.findFirst({ where: { orderId, taskType: 'cleaning' } })).toMatchObject({ assigneeId: mobileAdminId })
    }

    const completedOrderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${encodeURIComponent(orderNo)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(completedOrderDetailResponse.statusCode).toBe(200)
    expect(completedOrderDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo,
        status: {
          code: targetStatus
        }
      }
    })
    if (newException) {
      await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
        await tx.orderIncidentTopUp.updateMany({ where: { orderId }, data: { status: 'paid' } })
        await advanceRentalAfterIncidentTopUp(tx, orderId)
      })
      expect(await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({ status: 'suspended' })
    }
  })

  it.each([
    { scan: { source: 'vehicle_vin', code: 'LFV3A24G9P3000001' } },
    { nested: [{ vehicleVin: 'LFV3A24G9P3000001' }] }
  ])('rejects VIN in ops completion metrics without advancing the task: %j', async (metrics) => {
    const { pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const response = await app.inject({
      method: 'PUT', url: `/api/ops/v1/tasks/${pickupTaskId}/status`,
      headers: { authorization: `Bearer ${mobileAdminToken}` },
      payload: { status: 'in_progress', completionResult: { metrics } }
    })
    expect(response.statusCode, response.body).toBe(400)
    expect((await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: pickupTaskId } })).status).toBe('pending')
  })

  it('persists mobile onsite inspection evidence when ops completes a pickup task', async () => {
    const { pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const onsiteEvidenceIds = await Promise.all([
      uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'onsite-front.png'),
      uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'onsite-signature.png'),
      uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'onsite-scratch.png')
    ])

    const completePickupResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${pickupTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'mobile onsite inspection completed',
        completionResult: {
          resultType: 'mobile_onsite_inspection',
          summary: 'mobile pickup evidence completed',
          metrics: {
            signature: {
              signerName: 'onsite customer',
              assetId: onsiteEvidenceIds[1]
            },
            location: {
              address: 'Hangzhou West Lake Store',
              latitude: 30.2501,
              longitude: 120.1551
            },
            scan: {
              code: '浙A12345',
              source: 'license_plate'
            },
            offlineDraft: {
              id: 'pickup-draft-1',
              savedAt: '2026-05-26T09:00:00.000Z'
            }
          },
          assetIds: onsiteEvidenceIds.slice(0, 2),
          checklist: [
            {
              code: 'pickup_onsite_inspection',
              label: '现场验车单',
              passed: true,
              remark: 'mobile pickup evidence completed'
            }
          ],
          issueReports: [
            {
              code: 'onsite_exception',
              severity: 'normal',
              resolved: false,
              remark: 'awning scratch reported onsite',
              assetIds: [onsiteEvidenceIds[2]]
            }
          ]
        }
      }
    })

    expect(completePickupResponse.statusCode).toBe(200)
    expect(completePickupResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: pickupTaskId,
        status: {
          code: 'completed'
        },
        completionResult: {
          resultType: 'mobile_onsite_inspection',
          summary: 'mobile pickup evidence completed',
          metrics: {
            signature: {
              signerName: 'onsite customer',
              assetId: onsiteEvidenceIds[1]
            },
            location: {
              address: 'Hangzhou West Lake Store',
              latitude: 30.2501,
              longitude: 120.1551
            },
            scan: {
              code: '浙A12345',
              source: 'license_plate'
            },
            offlineDraft: {
              id: 'pickup-draft-1',
              savedAt: '2026-05-26T09:00:00.000Z'
            }
          },
          assetIds: onsiteEvidenceIds.slice(0, 2),
          checklist: [
            {
              code: 'pickup_onsite_inspection',
              label: '现场验车单',
              passed: true,
              remark: 'mobile pickup evidence completed'
            }
          ],
          issueReports: [
            {
              code: 'onsite_exception',
              severity: 'normal',
              resolved: false,
              remark: 'awning scratch reported onsite',
              assetIds: [onsiteEvidenceIds[2]]
            }
          ]
        }
      }
    })

    const persistedCompletion = await prisma.fulfillmentTaskCompletionResult.findUniqueOrThrow({
      where: {
        taskId: pickupTaskId
      }
    })
    expect(persistedCompletion).toMatchObject({
      taskId: pickupTaskId,
      taskType: 'pickup',
      resultType: 'mobile_onsite_inspection',
      summary: 'mobile pickup evidence completed',
      createdById: mobileAdminId
    })
    expect(persistedCompletion.metrics).toMatchObject({
      signature: {
        signerName: 'onsite customer',
        assetId: onsiteEvidenceIds[1]
      },
      location: {
        address: 'Hangzhou West Lake Store',
        latitude: 30.2501,
        longitude: 120.1551
      },
      scan: {
        code: '浙A12345',
        source: 'license_plate'
      },
      offlineDraft: {
        id: 'pickup-draft-1',
        savedAt: '2026-05-26T09:00:00.000Z'
      }
    })
    expect(persistedCompletion.attachments).toEqual(onsiteEvidenceIds.slice(0, 2))
    expect(persistedCompletion.issueReports).toEqual([
      {
        code: 'onsite_exception',
        severity: 'normal',
        resolved: false,
        remark: 'awning scratch reported onsite',
        assetIds: [onsiteEvidenceIds[2]]
      }
    ])

    const completedPickupAuditLog = await prisma.fulfillmentTaskLog.findFirstOrThrow({
      where: {
        taskId: pickupTaskId,
        action: 'status_changed',
        status: 'completed'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    expect(completedPickupAuditLog).toMatchObject({
      operatorSource: 'mobile_admin',
      previousStatus: 'pending',
      nextStatus: 'completed',
      completionSummary: 'mobile pickup evidence completed',
      attachmentCount: 3,
      sensitiveOverride: false
    })

    await expect(
      prisma.adminAuditLog.count({
        where: {
          module: 'fulfillment',
          targetType: 'fulfillment_task',
          targetId: pickupTaskId
        }
      })
    ).resolves.toBe(0)
  })

  it('lets assigned mobile admin upload onsite evidence for an open fulfillment task', async () => {
    const { pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const assetId = await uploadFulfillmentEvidence(pickupTaskId, mobileAdminToken, 'ops', 'pickup-evidence.png')
    const fileAsset = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } })
    expect(fileAsset).toMatchObject({
      kind: 'fulfillment-evidence',
      filename: 'pickup-evidence.png',
      mimeType: 'image/png',
      uploadedBy: mobileAdminId,
      storageProvider: 'oss',
      mirrorStatus: 'synced',
      objectKey: expect.stringContaining(`private/fulfillment/${pickupTaskId}/evidence/`)
    })
  })

  it('lets pc admin upload onsite evidence for an open fulfillment task', async () => {
    const { pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const assetId = await uploadFulfillmentEvidence(pickupTaskId, adminToken, 'admin', 'pc-pickup-evidence.png')
    const fileAsset = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } })
    expect(fileAsset).toMatchObject({
      kind: 'fulfillment-evidence',
      filename: 'pc-pickup-evidence.png',
      mimeType: 'image/png',
      uploadedBy: adminId,
      storageProvider: 'oss',
      mirrorStatus: 'synced',
      objectKey: expect.stringContaining(`private/fulfillment/${pickupTaskId}/evidence/`)
    })
  })

  it('allows pc admin to complete a pickup task through the admin fulfillment status endpoint', async () => {
    const { orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const pcCompletionAssetIds = await Promise.all([
      uploadFulfillmentEvidence(pickupTaskId, adminToken, 'admin', 'pc-pickup-front.png'),
      uploadFulfillmentEvidence(pickupTaskId, adminToken, 'admin', 'pc-pickup-signature.png')
    ])

    const completePickupResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/fulfillment/tasks/${pickupTaskId}/status`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'completed',
        note: 'pc admin completed pickup handoff',
        completionResult: {
          resultType: 'pc_admin_pickup_completion',
          summary: 'pc admin completed pickup handoff',
          mileage: 12345,
          costCents: 3550,
          assetIds: pcCompletionAssetIds,
          checklist: [
            {
              code: 'pickup_mileage',
              label: '交付里程',
              passed: true,
              result: '12345'
            },
            {
              code: 'pickup_signature',
              label: '签收凭证',
              passed: true,
              assetIds: [pcCompletionAssetIds[1]]
            }
          ],
          metrics: {
            source: 'admin_console',
            fuelLevel: '80%',
            batteryLevel: '90%',
            waterLevel: '满水'
          },
          issueReports: [
            {
              code: 'pickup_exception',
              severity: 'normal',
              resolved: false,
              remark: 'customer noted awning scratch',
              assetIds: [pcCompletionAssetIds[0]]
            }
          ]
        }
      }
    })

    expect(completePickupResponse.statusCode).toBe(200)
    expect(completePickupResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: pickupTaskId,
        status: {
          code: 'completed'
        },
        completionResult: {
          resultType: 'pc_admin_pickup_completion',
          summary: 'pc admin completed pickup handoff',
          costCents: 3550,
          assetIds: pcCompletionAssetIds,
          metrics: {
            source: 'admin_console',
            mileage: 12345,
            fuelLevel: '80%',
            batteryLevel: '90%',
            waterLevel: '满水'
          },
          issueReports: [
            {
              code: 'pickup_exception',
              severity: 'normal',
              resolved: false,
              remark: 'customer noted awning scratch',
              assetIds: [pcCompletionAssetIds[0]]
            }
          ]
        }
      }
    })

    const completedPickupAuditLog = await prisma.fulfillmentTaskLog.findFirstOrThrow({
      where: {
        taskId: pickupTaskId,
        action: 'status_changed',
        status: 'completed'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    expect(completedPickupAuditLog).toMatchObject({
      operatorId: expect.any(String),
      operatorSource: 'admin_console',
      previousStatus: 'pending',
      nextStatus: 'completed',
      completionSummary: 'pc admin completed pickup handoff',
      attachmentCount: 2,
      sensitiveOverride: false
    })

    const adminAuditLog = await prisma.adminAuditLog.findFirstOrThrow({
      where: {
        module: 'fulfillment',
        action: 'fulfillment.task.status.update',
        targetType: 'fulfillment_task',
        targetId: pickupTaskId
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    expect(adminAuditLog).toMatchObject({
      actorPhone: '13900000000',
      reason: 'pc admin completed pickup handoff'
    })
    expect(adminAuditLog.before).toMatchObject({
      status: 'pending',
      assigneeId: mobileAdminId
    })
    expect(adminAuditLog.after).toMatchObject({
      status: 'completed',
      assigneeId: mobileAdminId
    })
    expect(adminAuditLog.metadata).toMatchObject({
      taskType: 'pickup',
      orderNo,
      operatorSource: 'admin_console',
      statusFlow: 'pending->completed',
      completionResultType: 'pc_admin_pickup_completion',
      attachmentCount: 2,
      hasAssetIntake: false
    })

    const inUseOrderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${encodeURIComponent(orderNo)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(inUseOrderDetailResponse.statusCode).toBe(200)
    expect(inUseOrderDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo,
        status: {
          code: 'in_use'
        }
      }
    })
  })
})
