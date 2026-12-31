import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { sealSystemConfig } from '../src/services/system-settings-service.js'
import { checkRentalWindowOccupancy } from '../src/services/rental-inventory.js'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { setPaymentPassword } from '../src/services/payment-password-service.js'
import { acceptanceContentHash, legacyAcceptanceContent } from '../src/services/vehicle-acceptance-content.js'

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

async function selectWorkspace(token: string, storeId: string) {
  const response = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: 'Bearer ' + token }, payload: { storeId } })
  expect(response.statusCode, response.body).toBe(200)
}

function formatDate(offsetDays: number, hour: string) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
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

async function createPaidOrder(specialTicket?: string) {
  const ocrToken = await createDriverLicenseOcrToken()
  const offer = { offerId: 'offer_hz_qdh_3d', returnStoreId: 'store_hz_001', pickupDate: '2028-05-20', pickupTime: '09:00', insuranceType: 'standard', selectedServices: [] }
  let quoteVersion: string | undefined
  if (specialTicket) {
    const quote = await app.inject({ method: 'POST', url: '/api/v1/special-offers/calculate-price', headers: { authorization: 'Bearer ' + customerToken }, payload: offer })
    expect(quote.statusCode, quote.body).toBe(200)
    quoteVersion = quote.json().data.quoteVersion
  }
  const createResponse = await app.inject({
    method: 'POST',
    url: specialTicket ? '/api/v1/special-offers/orders' : '/api/v1/orders',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      ...(specialTicket ? { ...offer, attemptId: crypto.randomUUID(), quoteVersion, shareTicket: specialTicket } : { vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(1, '10'),
      returnTime: formatDate(3, '10'),
      insuranceType: 'basic' }),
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

  const orderId = (specialTicket ? createdPayload.data.orderId : createdPayload.data.id) as string
  const orderNo = createdPayload.data.orderNo as string
  const actualAmount = (specialTicket ? createdPayload.data.amount.totalAmount : createdPayload.data.actualAmount) as number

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

async function createConfirmedOrder(specialTicket?: string) {
  const paidOrder = await createPaidOrder(specialTicket)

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

async function createConfirmedOrderWithPickupTask(specialTicket?: string) {
  const confirmedOrder = await createConfirmedOrder(specialTicket)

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

async function signHandoff(taskId: string, staffToken: string, staffId: string, otherStoreToken?: string) {
  const content = legacyAcceptanceContent()
  content.mileage = 100
  content.conclusion = 'normal'
  content.checks = content.checks.map(check => ({ ...check, result: 'normal' }))
  const contentHash = acceptanceContentHash(content)
  // Draft, photos and freeze are exercised separately by the acceptance contracts.
  await prisma.vehicleAcceptance.create({
    data: { taskId, version: 1, content, contentHash, status: 'awaiting_signatures', createdById: staffId, updatedById: staffId }
  })
  const payload = {
    expectedVersion: 1, contentHash, confirmed: true,
    strokes: [Array.from({ length: 20 }, (_, index) => ({ x: index / 20, y: (index % 3) / 3 }))]
  }
  process.env.UNIFIED_ACCEPTANCE_ENABLED = 'true'
  try {
    const customer = await app.inject({
      method: 'POST', url: `/api/v1/vehicle-acceptances/${taskId}/sign`,
      headers: { authorization: `Bearer ${customerToken}` }, payload
    })
    expect(customer.statusCode, customer.body).toBe(200)
    const signAsStaff = (token: string) => app.inject({
      method: 'POST', url: '/api/ops/v1/tasks/' + taskId + '/acceptance/sign',
      headers: { authorization: 'Bearer ' + token }, payload
    })
    if (otherStoreToken) {
      const snapshot = () => prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId }, include: {
        order: true, logs: { orderBy: { id: 'asc' } }, acceptance: { include: { signatures: true } }, completionResult: true
      } })
      const before = await snapshot()
      const denied = await signAsStaff(otherStoreToken)
      expect(denied.statusCode, denied.body).toBe(404)
      expect(denied.json().message).toBe('未找到可验收的订单执行节点')
      expect(await snapshot()).toEqual(before)
    }
    return await signAsStaff(staffToken)
  } finally {
    process.env.UNIFIED_ACCEPTANCE_ENABLED = 'false'
  }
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
    await tx.vehicleAcceptanceSignature.deleteMany({ where: { acceptance: { taskId: { in: taskIds } } } })
    await tx.vehicleAcceptance.deleteMany({ where: { taskId: { in: taskIds } } })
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

    await tx.handoffServiceOrder.deleteMany({ where: { creatorId: 'test-swap', platformOrderId: { in: orderIds } } })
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
    rentalSummary: { pending: number; inProgress: number }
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

let originalVehicle: { status: string; storeId: string } | undefined
let originalMobileAdminStoreId: string | null = null

beforeAll(async () => {
  // These cases cover the evidence-based task flow; unified dual-sign acceptance has its own contracts.
  vi.stubEnv('UNIFIED_ACCEPTANCE_ENABLED', 'false')
  app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)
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
  await prisma.systemConfig.upsert({ where: { category: 'payment' }, create: { category: 'payment', value: sealSystemConfig('payment', { enabled: true, bankAccountName: '履约测试收款户', bankAccountNo: 'FULFILLMENT-TEST', bankName: '测试银行' }) }, update: { value: sealSystemConfig('payment', { enabled: true, bankAccountName: '履约测试收款户', bankAccountNo: 'FULFILLMENT-TEST', bankName: '测试银行' }) } })
  const vehicle = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' }, include: { store: true } })
  originalVehicle = { status: vehicle.status, storeId: vehicle.storeId }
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
  await selectWorkspace(mobileAdminToken, 'store_hz_001')
  await cleanupTestOrders()
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
})

afterEach(async () => {
  if (originalVehicle) await prisma.vehicle.update({ where: { id: 'vehicle_001' }, data: originalVehicle })
  await cleanupTestOrders()
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
})

afterAll(async () => {
  vi.unstubAllEnvs()
  if (!customerAccountId) return app?.close()
  if (originalVehicle) await prisma.vehicle.update({ where: { id: 'vehicle_001' }, data: originalVehicle })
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
    const chargeRoles = [{ code: roleCode, name: '费用办理', type: 'admin', id: 906 }]
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    await prisma.adminRolePermission.create({ data: { roleCode, roleName: '费用办理', permissions: ['orders.amount.adjust'] } })
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: chargeRoles } })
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
      const cancelCharge = (charge: string) => app.inject({ method: 'POST', url: `/api/ops/v1/orders/${orderId}/additional-charges/${charge}/cancel`, headers })
      const snapshot = async () => ({
        order: await prisma.order.findUniqueOrThrow({ where: { id: orderId } }),
        charges: await prisma.rentalAdditionalCharge.findMany({ where: { orderId }, orderBy: { id: 'asc' } }),
        logs: await prisma.orderStatusLog.count({ where: { orderId } }),
        wallet: await prisma.walletTransaction.count({ where: { relatedType: 'rental_additional_charge', relatedId: ordinary.id } })
      })
      const before = await snapshot()
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [] } })
      const denied = await cancelCharge(ordinary.id)
      expect(denied.statusCode, denied.body).toBe(403)
      expect(denied.json().message).toBe('当前账号没有对应订单操作权限')
      expect(await snapshot()).toEqual(before)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: chargeRoles } })
      for (const [charge, status] of [[protectedCharge.id, 409], [ordinary.id, 200]] as const) {
        const cancel = await cancelCharge(charge)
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
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [] } })
      expect((await dial()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: mobileAdminId }, data: {
        roles: [{ id: 904, code: roleCode, name: '拨号测试角色', type: 'admin' }]
      } })
      await selectWorkspace(mobileAdminToken, 'store_sh_001')
      expect((await dial()).statusCode).toBe(404)
      await selectWorkspace(mobileAdminToken, order.pickupStoreId)
      const detail = await app.inject({ url, headers })
      expect(detail.json().data).toMatchObject({ canCallCustomer: true })
      expect(detail.json().data).not.toHaveProperty('contactPhone')
      const result = await dial()
      expect(result.statusCode, result.body).toBe(200)
      expect(result.headers['cache-control']).toBe('no-store')
      expect(result.json().data).toEqual({ phone: order.contactPhone })
      const returnStoreId = 'store_sh_001'
      await prisma.order.update({ where: { id: orderId }, data: { returnStoreId } })
      await prisma.staffStoreRoleGrant.create({ data: { accountId: mobileAdminId, storeId: order.pickupStoreId, roleCode } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { usesScopedRoleGrants: true } })
      expect((await dial()).statusCode).toBe(200)
      await selectWorkspace(mobileAdminToken, returnStoreId)
      expect((await dial()).statusCode).toBe(403)
      await selectWorkspace(mobileAdminToken, order.pickupStoreId)
      await prisma.order.update({ where: { id: orderId }, data: { status: 'completed' } })
      expect((await dial()).statusCode).toBe(409)
    } finally {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue, usesScopedRoleGrants: account.usesScopedRoleGrants } })
      await prisma.staffStoreRoleGrant.deleteMany({ where: { accountId: mobileAdminId, roleCode } })
      await selectWorkspace(mobileAdminToken, order.pickupStoreId)
      await prisma.adminRolePermission.delete({ where: { roleCode } })
    }
  })

  it('scopes mobile incident submission to authorized order stores', async () => {
    const { orderId } = await createConfirmedOrderWithPickupTask()
    const role = 'contract_mobile_incident'
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId }, select: { roles: true } })
    await prisma.adminRolePermission.create({ data: { roleCode: role, roleName: '现场异常测试角色', permissions: ['orders.aftersale.incidents.handle', 'orders.aftersale.resolutions.manage'] } })
    const submit = () => app.inject({ method: 'POST', url: '/api/ops/v1/orders/incidents', headers: { authorization: `Bearer ${mobileAdminToken}` },
      payload: { orderIdOrOrderNo: orderId, reportType: 'accident', description: '门店现场事故权限测试', location: { address: '测试门店' } } })
    const returnBinding = { accountId: mobileAdminId, storeId: 'store_hz_002' }
    const added = await prisma.staffStoreBinding.createMany({ data: [returnBinding], skipDuplicates: true })
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [] } })
      expect((await submit()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ id: 903, code: role, name: '现场异常测试角色', type: 'admin' }] } })
      await selectWorkspace(mobileAdminToken, 'store_sh_001')
      expect((await submit()).statusCode).toBe(404)
      await selectWorkspace(mobileAdminToken, 'store_hz_001')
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
      await selectWorkspace(mobileAdminToken, 'store_hz_002')
      expect((await createResolution(50)).statusCode).toBe(404)
      await selectWorkspace(mobileAdminToken, 'store_hz_001')
      expect((await createResolution(101)).statusCode).toBe(409)
      const created = await createResolution(50)
      expect(created.statusCode, created.body).toBe(200)
      const resolutionId = created.json().data.id
      expect(created.json().data).toMatchObject({ status: 'draft', deductGuaranteeAmount: 50 })
      expect(created.json().data).not.toHaveProperty('customer')
      const confirm = () => app.inject({ method: 'PATCH', url: `/api/ops/v1/orders/incidents/resolutions/${resolutionId}/status`, headers, payload: { status: 'confirmed' } })
      await selectWorkspace(mobileAdminToken, 'store_hz_002')
      expect((await confirm()).statusCode).toBe(404)
      await selectWorkspace(mobileAdminToken, 'store_hz_001')
      const confirmed = await confirm()
      expect(confirmed.statusCode, confirmed.body).toBe(200)
      expect(confirmed.json().data.status).toBe('confirmed')
      expect((await confirm()).statusCode).toBe(409)
    } finally {
      await prisma.orderIncidentResolutionLedger.deleteMany({ where: { orderId } })
      await prisma.orderIncidentReport.deleteMany({ where: { orderId } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue } })
      await selectWorkspace(mobileAdminToken, 'store_hz_001')
      if (added.count) await prisma.staffStoreBinding.delete({ where: { accountId_storeId: returnBinding } })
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
    const returnBinding = { accountId: mobileAdminId, storeId: order.returnStoreId }
    const added = await prisma.staffStoreBinding.createMany({ data: [returnBinding], skipDuplicates: true })
    try {
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [], adminOrganizationId: null } })
      expect((await review()).statusCode).toBe(403)
      expect((await renewals()).statusCode).toBe(403)
      expect((await incidents()).statusCode).toBe(403)
      await prisma.account.update({ where: { id: mobileAdminId }, data: {
        roles: [{ id: 905, code: roleCode, name: '续租审核测试角色', type: 'admin' }]
      } })
      await selectWorkspace(mobileAdminToken, order.returnStoreId)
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
      await selectWorkspace(mobileAdminToken, order.pickupStoreId)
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
      await selectWorkspace(mobileAdminToken, order.pickupStoreId)
      if (added.count) await prisma.staffStoreBinding.delete({ where: { accountId_storeId: returnBinding } })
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
    const baseline = await get(`${url}?pageSize=5`)
    expect(baseline.statusCode, baseline.body).toBe(200)
    const existing: number = baseline.json().data.pagination.total
    const binding = { accountId: mobileAdminId, storeId: base.storeId }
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
      await prisma.staffStoreBinding.delete({ where: { accountId_storeId: binding } })
      expect((await get(url)).json().data).toMatchObject({ items: [], pagination: { total: 0, pages: 0 } })
    } finally {
      await prisma.staffStoreBinding.upsert({ where: { accountId_storeId: binding }, create: binding, update: {} })
      await selectWorkspace(mobileAdminToken, base.storeId)
      await prisma.notificationMessage.deleteMany({ where: { id: { startsWith: prefix } } })
    }
  })

  it('仅在 A 店有租赁办理权限的员工切到 B 店后不能查看或标记 B 店排期风险通知', async () => {
    const storeA = 'store_hz_001'
    const storeB = 'store_hz_002'
    const roleCode = 'rental_notice_test'
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    const binding = { accountId: mobileAdminId, storeId: storeB }
    const grant = { accountId: mobileAdminId, storeId: storeA, roleCode }
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    const url = '/api/ops/v1/handoff-notifications'
    const notices = [storeA, storeB].map(storeId => ({
      id: randomUUID(), storeId, type: 'rental_schedule_risk', title: '租赁排期风险', content: '请处理', createdAt: new Date('2099-01-01')
    }))
    const messageIds = notices.map(row => row.id)
    const list = async () => {
      const response = await app.inject({ url, headers })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.items as { id: string }[]
    }
    const added = await prisma.staffStoreBinding.createMany({ data: [binding], skipDuplicates: true })
    try {
      await prisma.adminRolePermission.create({ data: { roleCode, roleName: '租赁通知测试', permissions: ['rental.handoff.operate'] } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: {
        roles: [{ id: 907, code: roleCode, name: '租赁通知测试', type: 'admin' }], usesScopedRoleGrants: true
      } })
      await prisma.staffStoreRoleGrant.create({ data: grant })
      await prisma.notificationMessage.createMany({ data: notices })
      await selectWorkspace(mobileAdminToken, storeA)
      expect(await list()).toContainEqual(expect.objectContaining({ id: notices[0].id }))

      await selectWorkspace(mobileAdminToken, storeB)
      const { sessionId } = app.jwt.decode<{ sessionId: string }>(mobileAdminToken)!
      expect((await prisma.session.findUniqueOrThrow({ where: { id: sessionId } })).currentStoreId).toBe(storeB)
      const id = notices[1].id
      expect(await list()).not.toContainEqual(expect.objectContaining({ id }))
      const response = await app.inject({ method: 'PUT', url: `${url}/${id}/read`, headers })
      expect(response.statusCode, response.body).toBe(404)
      expect(await prisma.staffNoticeRead.count({ where: { accountId: mobileAdminId, messageId: id } })).toBe(0)
      expect(await prisma.notificationMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'sent', readAt: null })
    } finally {
      await prisma.staffNoticeRead.deleteMany({ where: { messageId: { in: messageIds } } })
      await prisma.notificationMessage.deleteMany({ where: { id: { in: messageIds } } })
      await prisma.staffStoreRoleGrant.deleteMany({ where: grant })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue, usesScopedRoleGrants: account.usesScopedRoleGrants } })
      await prisma.adminRolePermission.deleteMany({ where: { roleCode } })
      await selectWorkspace(mobileAdminToken, storeA)
      if (added.count) await prisma.staffStoreBinding.delete({ where: { accountId_storeId: binding } })
    }
  })

  it('取还车生产通知只允许当前有办理岗位的门店员工查看和标记已读', async () => {
    const prefix = randomUUID()
    const roleCode = 'handoff_notice_test'
    const storeId = 'store_hz_001'
    const account = await prisma.account.findUniqueOrThrow({ where: { id: mobileAdminId } })
    const grant = { accountId: mobileAdminId, storeId, roleCode }
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    const url = '/api/ops/v1/handoff-notifications'
    const types = ['handoff_service_due', 'handoff_schedule_changed', 'handoff_return_store_changed', 'handoff_order_cancelled']
    const rows = types.map((type, index) => ({ id: `${prefix}-${index}`, type, storeId, status: 'sent', title: '取还车提醒', content: '请处理', createdAt: new Date('2099-01-01') }))
    const list = async () => (await app.inject({ url, headers })).json().data.items as { id: string; readAt: string | null }[]
    const mark = (id: string) => app.inject({ method: 'PUT', url: `${url}/${id}/read`, headers })
    try {
      await prisma.adminRolePermission.create({ data: { roleCode, roleName: '取还车通知测试', permissions: ['handoff.orders.execute'] } })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: [{ id: 905, code: roleCode, name: '取还车通知测试', type: 'admin' }], usesScopedRoleGrants: true } })
      await prisma.notificationMessage.createMany({ data: [...rows, { ...rows[0], id: `${prefix}-other`, storeId: 'store_hz_002' }] })
      expect((await list()).filter(item => item.id.startsWith(prefix))).toEqual([])
      expect((await mark(rows[0].id)).statusCode).toBe(404)
      await prisma.staffStoreRoleGrant.create({ data: grant })
      expect((await list()).filter(item => item.id.startsWith(prefix)).map(item => item.id).sort()).toEqual(rows.map(row => row.id))
      expect((await mark(`${prefix}-other`)).statusCode).toBe(404)
      const read = await mark(rows[0].id)
      expect(read.statusCode, read.body).toBe(200)
      expect((await list()).find(item => item.id === rows[0].id)?.readAt).toBe(read.json().data.readAt)
    } finally {
      await prisma.staffNoticeRead.deleteMany({ where: { messageId: { startsWith: prefix } } })
      await prisma.notificationMessage.deleteMany({ where: { id: { startsWith: prefix } } })
      await prisma.staffStoreRoleGrant.deleteMany({ where: grant })
      await prisma.account.update({ where: { id: mobileAdminId }, data: { roles: account.roles as Prisma.InputJsonValue, usesScopedRoleGrants: account.usesScopedRoleGrants } })
      await prisma.adminRolePermission.deleteMany({ where: { roleCode } })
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
      phone: '13700000083', passwordHash, nickname: '还车门店员工', roles: [{ id: 3, code: 'mobile_admin', name: '门店员工', type: 'admin' }], userType: 'staff', staffScope: 'store', status: 'active', staffStores: { create: { storeId: 'store_hz_002' } }
    } })
    const otherStaff = await prisma.account.create({ data: {
      phone: '13700000084', passwordHash, nickname: '其他门店员工', roles: [{ id: 3, code: 'mobile_admin', name: '门店员工', type: 'admin' }], userType: 'staff', staffScope: 'store', status: 'active', staffStores: { create: { storeId: 'store_sh_001' } }
    } })
    await prisma.order.update({ where: { id: orderId }, data: { returnStoreId: 'store_hz_002', inventoryDecisionStatus: 'confirmed' } })
    await prisma.fulfillmentTask.update({ where: { id: pickupTaskId }, data: { assigneeId: otherStaff.id } })
    const tokens = new Map([[mobileAdminId, mobileAdminToken]])
    for (const [account, storeId] of [[returnStaff, 'store_hz_002'], [otherStaff, 'store_sh_001']] as const) {
      const token = await login(account.phone)
      await selectWorkspace(token, storeId)
      tokens.set(account.id, token)
    }
    const headers = (id: string) => ({ authorization: 'Bearer ' + tokens.get(id) })
    const listUrl = '/api/ops/v1/rental-orders?pageSize=50'
    const list = async (id: string) => {
      const response = await app.inject({ method: 'GET', url: listUrl, headers: headers(id) })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.orders.find((row: { orderNo: string }) => row.orderNo === orderNo)
    }
    const noticeWhere = { storeId: 'store_hz_002', type: 'rental_cross_store_pickup_completed', metadata: { path: '$.orderId', equals: orderId } }
    try {
      const deniedList = await app.inject({ url: listUrl, headers: { authorization: 'Bearer ' + customerToken } })
      expect(deniedList.statusCode).toBe(403)
      expect(deniedList.json().message).toBe('当前账号未绑定门店')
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
      const otherStoreToken = tokens.get(otherStaff.id)
      expect(otherStoreToken).toBeTruthy()
      const result = await signHandoff(pickupTaskId, mobileAdminToken, mobileAdminId, otherStoreToken)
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
      const returned = await signHandoff(returnTask.id, returnToken, returnStaff.id)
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

  it('订单详情按租赁筛选时保留无备注任务，排除托管记录', async () => {
    const { orderId, orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const query = async (domain: string) => {
      const response = await app.inject({ method: 'GET',
        url: `/api/admin/v1/fulfillment/tasks?orderNo=${orderNo}&domain=${domain}`,
        headers: { authorization: `Bearer ${adminToken}` } })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data.tasks.map((task: { id: string }) => task.id)
    }
    try {
      await prisma.order.update({ where: { id: orderId }, data: { remarks: null } })
      expect(await query('rental')).toEqual([pickupTaskId])
      expect(await query('hosting')).toEqual([])
      await prisma.order.update({ where: { id: orderId }, data: { remarks: 'hosting-owner-car:fixture' } })
      expect(await query('rental')).toEqual([])
      expect(await query('hosting')).toEqual([pickupTaskId])
    } finally {
      await prisma.order.update({ where: { id: orderId }, data: { remarks: TEST_ORDER_REMARK } })
    }
  })

  it('向门店提供待取车记录并允许直接开始办理', async () => {
    const { orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    const tasksUrl = '/api/ops/v1/tasks?orderNo=' + orderNo
    const denied = await app.inject({ url: tasksUrl, headers: { authorization: 'Bearer ' + customerToken } })
    expect(denied.statusCode).toBe(403)
    expect(denied.json().message).toBe('请使用员工账号')
    const response = await app.inject({ method: 'GET', url: tasksUrl, headers })
    expect(response.statusCode, response.body).toBe(200)
    expect(response.json().data.tasks).toMatchObject([{ id: pickupTaskId, taskType: 'pickup', pickupStoreId: 'store_hz_001' }])
    const workbench = await getOpsWorkbenchData()
    await prisma.fulfillmentTask.update({ where: { id: pickupTaskId }, data: { dueAt: new Date(Date.now() + 7 * 86400000) } })
    const pending = workbench.summary.pending
    const update = await app.inject({ method: 'PUT', url: '/api/ops/v1/tasks/' + pickupTaskId + '/status', headers, payload: { status: 'in_progress' } })
    expect(update.statusCode, update.body).toBe(200)
    const updated = await getOpsWorkbenchData()
    expect(updated.summary.pending).toBe(pending - 1)
    expect(updated.summary.inProgress).toBe(workbench.summary.inProgress + 1)
    const active = await app.inject({ method: 'GET', url: '/api/ops/v1/tasks?view=workbench&workbenchStatus=active&pageSize=50', headers })
    expect(active.statusCode, active.body).toBe(200)
    expect(active.json().data.pagination.total).toBe(updated.rentalSummary.inProgress)
    expect(active.json().data.tasks).toEqual(expect.arrayContaining([expect.objectContaining({ id: pickupTaskId })]))
    expect(updated.rentalSummary.pending).toBe(workbench.rentalSummary.pending - 1)
  })

  it('limits the platform workbench summary to headquarters and includes pending reviews and withdrawals', async () => {
    const storeResponse = await app.inject({ method: 'GET', url: '/api/admin/v1/workbench', headers: { authorization: `Bearer ${mobileAdminToken}` } })
    expect(storeResponse.statusCode).toBe(403)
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

    const service = await prisma.handoffServiceOrder.create({ data: {
      platformOrderId: orderId, source: 'platform', vehiclePlate: '原车牌', creatorId: 'test-swap',
      requestKey: orderId, requestHash: '0'.repeat(64)
    } })
    const parking = await prisma.handoffParkingInterval.create({ data: {
      serviceOrderId: service.id, storeId: order.pickupStoreId, openPlate: service.vehiclePlate,
      enteredAt: new Date(), enteredBy: 'test-swap', entryKey: orderId
    } })
    const blocked = await app.inject({ method: 'PUT', url, headers, payload: {
      vehicleId: replacementId, quoteVersion: quoted.json().data.quoteVersion, reason: '停车时不得换车'
    } })
    expect(blocked.statusCode, blocked.body).toBe(409)
    expect(blocked.json().message).toContain('停车出场')
    await prisma.handoffParkingInterval.update({ where: { id: parking.id }, data: { openPlate: null, exitedAt: new Date() } })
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
    expect(await prisma.handoffServiceOrder.findUniqueOrThrow({ where: { id: service.id } }))
      .toMatchObject({ vehiclePlate: originalAlternative.licensePlate ?? '', version: 2 })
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
      await prisma.handoffParkingInterval.deleteMany({ where: { enteredBy: 'test-swap', entryKey: orderId } })
      await prisma.handoffServiceOrder.deleteMany({ where: { creatorId: 'test-swap', platformOrderId: orderId } })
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

  it('还车双签遇到未付异常补款时保留待办与保证金', async () => {
    const { orderId, orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const pickedUp = await signHandoff(pickupTaskId, mobileAdminToken, mobileAdminId)
    expect(pickedUp.statusCode, pickedUp.body).toBe(200)
    const task = await prisma.fulfillmentTask.findFirstOrThrow({ where: { orderId, taskType: 'return' } })
    const scheduled = await prisma.notificationMessage.findMany({
      where: { id: { startsWith: `scheduled-return-sms-${orderId}-` }, status: 'pending' }
    })
    expect(scheduled).toEqual(expect.arrayContaining([
      expect.objectContaining({
        type: 'rental_return_notice_reminder',
        metadata: expect.objectContaining({ nextAttemptAt: task.dueAt?.toISOString() })
      })
    ]))
    const incident = await prisma.orderIncidentReport.create({ data: {
      orderId, reportNo: `RETURN-INC-${orderId}`, reportType: 'damage', description: '历史异常待补款',
      imageUrls: [], contactPhone: '13800000000', address: '测试门店'
    } })
    const resolution = await prisma.orderIncidentResolutionLedger.create({ data: {
      resolutionNo: `RETURN-RES-${orderId}`, incidentId: incident.id, reportNo: incident.reportNo,
      orderId, orderNo, accountId: customerAccountId, responsibility: 'customer', resolution: '历史异常结算',
      attachments: [], status: 'confirmed'
    } })
    await prisma.orderIncidentTopUp.create({ data: {
      topUpNo: `RETURN-DEBT-${orderId}`, orderId, orderNo, resolutionId: resolution.id,
      accountId: customerAccountId, amount: 100, reason: '历史异常待补款'
    } })
    const result = await signHandoff(task.id, mobileAdminToken, mobileAdminId)
    expect(result.statusCode, result.body).toBe(409)
    expect(result.json().message).toContain('异常补款尚未付清')
    expect(await prisma.fulfillmentTask.findUnique({ where: { id: task.id } })).toMatchObject({ status: 'pending' })
    expect(await prisma.order.findUnique({ where: { id: orderId } })).toMatchObject({ status: 'in_use' })
    expect(await prisma.orderGuaranteeLedger.count({ where: { orderId, status: 'frozen' } })).toBe(2)
    expect(await prisma.fulfillmentTask.count({ where: { orderId, taskType: 'cleaning' } })).toBe(0)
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

  it('拒绝移动端凭旧现场附件强制完成取车', async () => {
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

    expect(completePickupResponse.statusCode, completePickupResponse.body).toBe(409)
    expect(await prisma.fulfillmentTask.findUnique({ where: { id: pickupTaskId } })).toMatchObject({ status: 'pending' })
    expect(await prisma.fulfillmentTaskCompletionResult.findUnique({ where: { taskId: pickupTaskId } })).toBeNull()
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

  it('拒绝 PC 凭旧现场附件强制完成取车', async () => {
    const { pickupTaskId } = await createConfirmedOrderWithPickupTask()
    const pcCompletionAssetIds = await Promise.all([
      uploadFulfillmentEvidence(pickupTaskId, adminToken, 'admin', 'pc-pickup-front.png'),
      uploadFulfillmentEvidence(pickupTaskId, adminToken, 'admin', 'pc-pickup-signature.png')
    ])

    const complete = (url: string, token: string) => app.inject({
      method: 'PUT', url, headers: { authorization: 'Bearer ' + token },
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

    const hq = await complete(`/api/admin/v1/fulfillment/tasks/${pickupTaskId}/status`, adminToken)
    expect(hq.statusCode, hq.body).toBe(403)
    const store = await complete(`/api/ops/v1/tasks/${pickupTaskId}/status`, mobileAdminToken)
    expect(store.statusCode, store.body).toBe(409)
    expect(await prisma.fulfillmentTask.findUnique({ where: { id: pickupTaskId } })).toMatchObject({ status: 'pending' })
    expect(await prisma.fulfillmentTaskCompletionResult.findUnique({ where: { taskId: pickupTaskId } })).toBeNull()
  })
})

it.each(['普通租赁', '特惠租赁'])('%s从预订付款、交还车到分账与导出', async kind => {
  const original = await prisma.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
  const token = randomUUID().slice(0, 8)
  const owners = await Promise.all([0, 1].map(i => prisma.account.create({ data: { nickname: '换车验收' + i, phone: 'swap-' + token + i, passwordHash: 'test', userType: 'customer', roles: [] } })))
  const replacement = await prisma.vehicle.create({ data: { id: 'swap-' + token, storeId: original.storeId, name: '换车验收车辆', licensePlate: '浙' + token, sourceType: 'hosting', brand: '测试', model: '测试', status: 'available', seats: 2, beds: 1, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [] } })
  const prior = await prisma.hostingVehicleBinding.findFirst({ where: { vehicleId: original.id, status: 'active', terminatedAt: null } })
  const plan = await prisma.commissionPlan.create({ data: { planNo: '换车验收-' + token, version: 1, businessType: 'vehicle_rental', status: 'approved', effectiveFrom: new Date(0), basisType: 'order_distributable', participants: [], settlementTrigger: 'completion', settlementCycle: 'order', refundAdjustmentRule: 'proportional', createdById: adminId, snapshot: { rentalTerms: { sourceType: 'hosting', hostingBasis: 'order_distributable' }, serviceRules: { directBps: 1000, franchiseBps: 1000, channelBps: 1000 } }, scopes: { create: { resourceType: 'vehicle', resourceId: original.id } } } })
  const shareTicket = token.repeat(3)
  const prevFlag = process.env.COMMISSION_MANAGEMENT_ENABLED
  process.env.COMMISSION_MANAGEMENT_ENABLED = 'true'
  try {
    await prisma.vehicle.update({ where: { id: original.id }, data: { sourceType: 'hosting' } })
    if (prior) await prisma.hostingVehicleBinding.update({ where: { id: prior.id }, data: { status: 'inactive', terminatedAt: new Date() } })
    for (const [i, vehicleId] of [original.id, replacement.id].entries()) await prisma.hostingVehicleBinding.create({ data: { vehicleId, accountId: owners[i].id, sourceType: 'test', plateNumber: 'T' + token + i, contractNo: token + i, revenueSharePercent: i ? 60 : 70 } })
    const special = kind === '特惠租赁'
    if (special) {
      await prisma.shareRecord.create({ data: { id: shareTicket, accountId: owners[1].id, businessId: 'offer_hz_qdh_3d', scene: 'special_offer', method: 'friend' } })
      await prisma.inviteRewardRule.create({ data: { id: token, triggerEvent: 'hosting_rental_shared_order', name: '验收推广', rewardType: 'cash', rewardMode: 'order_rate', orderRateBps: 500 } })
    }
    const { orderId, orderNo, pickupTaskId } = await createConfirmedOrderWithPickupTask(special ? shareTicket : undefined)
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).commissionPlanId).toBe(plan.id)
    const pickup = await signHandoff(pickupTaskId, mobileAdminToken, mobileAdminId)
    expect(pickup.statusCode, pickup.body).toBe(200)
    const headers = { authorization: `Bearer ${adminToken}` }
    const swap = () => app.inject({ method: 'PUT', url: '/api/admin/v1/orders/' + orderId + '/in-use-vehicle', headers, payload: { previousVehicleId: original.id, vehicleId: replacement.id, reason: '现场交接替换车辆' } })
    if (!special) {
      await prisma.handoffServiceOrder.upsert({ where: { platformOrderId: orderId }, update: {}, create: {
        platformOrderId: orderId, source: 'platform', vehiclePlate: original.licensePlate ?? '', creatorId: 'test-swap', requestKey: orderId, requestHash: '0'.repeat(64)
      } })
      const originalLocks = await prisma.vehicleLock.findMany({where:{orderNo,vehicleId:original.id,releasedAt:null}})
      const beforeSwap=await prisma.order.findUniqueOrThrow({where:{id:orderId},select:{vehicleId:true,pickupTime:true,returnTime:true,status:true}})
      expect(beforeSwap).toMatchObject({vehicleId:original.id,status:'in_use'})
      const occupied = await prisma.vehicleLock.create({data:{vehicleId:replacement.id,accountId:adminId,orderNo:'repair-'+token,lockType:'maintenance',startDate:new Date(0),endDate:new Date('2099-01-01'),expiresAt:new Date('2099-01-01')}})
      try {
        const rejected=await swap()
        expect(rejected.statusCode,rejected.body).toBe(409)
        expect(rejected.json().message).toContain('已被占用')
        expect(await prisma.order.findUniqueOrThrow({where:{id:orderId},select:{vehicleId:true,pickupTime:true,returnTime:true,status:true}})).toEqual(beforeSwap)
        expect(await checkRentalWindowOccupancy(prisma,original.id,beforeSwap.pickupTime,beforeSwap.returnTime)).toBe(false)
        expect(await prisma.vehicleLock.findMany({where:{orderNo,vehicleId:original.id,releasedAt:null}})).toEqual(originalLocks)
      } finally { await prisma.vehicleLock.delete({where:{id:occupied.id}}) }
      const swapped = await swap()
      expect(swapped.statusCode, swapped.body).toBe(200)
      expect(await prisma.handoffServiceOrder.findUniqueOrThrow({where:{platformOrderId:orderId}})).toMatchObject({vehiclePlate:replacement.licensePlate})
      expect((await swap()).json().data).toEqual(swapped.json().data)
    }
    const task = await prisma.fulfillmentTask.findFirstOrThrow({ where: { orderId, taskType: 'return' } })
    const returned = await signHandoff(task.id, mobileAdminToken, mobileAdminId)
    expect(returned.statusCode, returned.body).toBe(200)
    const allocations = await prisma.commissionAllocation.findMany({ where: { orderId } })
    expect(allocations.filter(row => row.partyRole === 'hosting_owner').map(row => row.partyId).sort()).toEqual((special ? owners.slice(0, 1) : owners).map(row => row.id).sort())
    expect(allocations.reduce((total, row) => total + row.amountCents, 0)).toEqual(allocations[0].basisCents)
    if (!special) {
      const wholeLedger = await app.inject({ url: '/api/admin/v1/hosting/income-ledger?accountId=' + owners[0].id, headers })
      expect(wholeLedger.statusCode, wholeLedger.body).toBe(200)
      expect(wholeLedger.json().data.incomeRecords).toContainEqual(expect.objectContaining({
        id: orderId, ownerNames: expect.arrayContaining(owners.map(row => row.nickname))
      }))
      for (const [index, owner] of owners.entries()) {
        const vehicleId = index === 0 ? original.id : replacement.id
        const ledger = await app.inject({ url: '/api/admin/v1/hosting/income-ledger?accountId=' + owner.id + '&vehicleId=' + vehicleId, headers })
        expect(ledger.statusCode, ledger.body).toBe(200)
        expect(ledger.json().data.incomeRecords).toContainEqual(expect.objectContaining({ id: orderId, vehicleId, accountId: owner.id, ownerNames: [owner.nickname] }))
      }
    }
    if (special) {
      const promo = allocations.find(row => row.partyRole === 'user')!
      expect(promo).toMatchObject({ partyId: owners[1].id, amountCents: Math.floor(promo.basisCents * 0.05) })
      const payment = await prisma.payment.findFirstOrThrow({ where: { orderId, status: 'success' } })
      const refund = await app.inject({ method: 'POST', url: '/api/admin/v1/finance/refunds', headers, payload: { paymentNo: payment.paymentNo, amount: 100, reason: '验收租金退款', secondConfirmText: '确认创建退款单', feeItems: [{ id: 'special_offer_package', feeType: 'rental_fee', name: '特惠套餐租赁费', amountCents: 10000, excludeFromCommission: false }] } })
      expect(refund.statusCode, refund.body).toBe(200)
      const approved = await app.inject({ method: 'PATCH', url: '/api/admin/v1/finance/refunds/' + refund.json().data.id + '/review', headers, payload: { action: 'approve', secondConfirmText: '确认通过退款审核' } })
      expect(approved.statusCode, approved.body).toBe(200)
      expect((await prisma.commissionAllocation.findUniqueOrThrow({ where: { id: promo.id } })).adjustmentCents).toBe(500)
    }
    const report = await app.inject({ method: 'GET', url: '/api/admin/v1/commission/rental-reconciliation/export?keyword=' + encodeURIComponent(orderNo), headers })
    expect(report.statusCode, report.body).toBe(200)
    for (const [i, owner] of owners.entries()) { expect(report.body).toContain(owner.nickname); if (!special || i === 0) expect(report.body).toContain(token + i) }
  } finally {
    await prisma.shareRecord.deleteMany({ where: { id: shareTicket, accountId: owners[1].id } })
    await prisma.inviteRewardRule.deleteMany({ where: { id: token } })
    if (prevFlag === undefined) delete process.env.COMMISSION_MANAGEMENT_ENABLED
    else process.env.COMMISSION_MANAGEMENT_ENABLED = prevFlag
    await prisma.vehicle.update({ where: { id: original.id }, data: { sourceType: original.sourceType, status: original.status } })
    await prisma.hostingVehicleBinding.deleteMany({ where: { accountId: { in: owners.map(owner => owner.id) } } })
    if (prior) await prisma.hostingVehicleBinding.update({ where: { id: prior.id }, data: { status: prior.status, terminatedAt: prior.terminatedAt } })
    await prisma.commissionPlan.update({ where: { id: plan.id }, data: { status: 'disabled' } })
  }
})
