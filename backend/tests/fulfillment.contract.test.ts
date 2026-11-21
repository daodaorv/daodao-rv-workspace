vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { afterAll, beforeAll, afterEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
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
  await cleanupTestOrders()
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
  await prisma.vehicleRentalPriceRule.deleteMany({ where: { id: { in: ['fulfillment-time', 'fulfillment-city', 'fulfillment-add', 'fulfillment-vehicle'] } } })
  if (originalPaymentConfig) await prisma.systemConfig.update({ where: { category: 'payment' }, data: { value: originalPaymentConfig.value as any } })
  else await prisma.systemConfig.deleteMany({ where: { category: 'payment' } })
  await app.close()
})

describe('fulfillment contract', () => {
  it('keeps ops workbench summary and recent tasks aligned as mobile admin advances a pickup task', async () => {
    const { orderNo } = await createConfirmedOrder()
    const baselineWorkbench = await getOpsWorkbenchData()
    const baselineSummary = baselineWorkbench.summary

    const assigneeResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/assignees',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(assigneeResponse.statusCode).toBe(200)
    expect(assigneeResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: expect.arrayContaining([
        expect.objectContaining({
          id: mobileAdminId,
          phone: '13700000000'
        })
      ])
    })

    const createTaskResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/fulfillment/tasks',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo,
        taskType: 'pickup',
        assigneeId: mobileAdminId,
        dueAt: formatDate(4, '18')
      }
    })

    expect(createTaskResponse.statusCode).toBe(200)
    const createdTaskPayload = createTaskResponse.json()
    expect(createdTaskPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        taskNo: expect.any(String),
        taskType: 'pickup',
        orderNo,
        assigneeId: mobileAdminId,
        status: {
          code: 'pending',
          name: expect.any(String)
        }
      }
    })
    const createdTaskId = createdTaskPayload.data.id as string

    const pendingWorkbench = await getOpsWorkbenchData()
    const pendingTask = pendingWorkbench.recentTasks.find((task) => task.id === createdTaskId)

    expect(pendingWorkbench.summary).toMatchObject({
      total: baselineSummary.total + 1,
      pending: baselineSummary.pending + 1,
      accepted: baselineSummary.accepted,
      inProgress: baselineSummary.inProgress,
      completed: baselineSummary.completed
    })
    expect(pendingTask).toMatchObject({
      id: createdTaskId,
      taskType: 'pickup',
      orderNo,
      assigneeId: mobileAdminId
    })
    expect(getTaskStatusCode(pendingTask)).toBe('pending')

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/tasks?status=pending',
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    expect(taskListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        tasks: expect.arrayContaining([
          expect.objectContaining({
            taskType: 'pickup',
            orderNo,
            assigneeId: mobileAdminId
          })
        ])
      }
    })

    const acceptTaskResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${createdTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'accepted'
      }
    })

    expect(acceptTaskResponse.statusCode).toBe(200)

    const acceptedWorkbench = await getOpsWorkbenchData()
    const acceptedTask = acceptedWorkbench.recentTasks.find((task) => task.id === createdTaskId)

    expect(acceptedWorkbench.summary).toMatchObject({
      total: baselineSummary.total + 1,
      pending: baselineSummary.pending,
      accepted: baselineSummary.accepted + 1,
      inProgress: baselineSummary.inProgress,
      completed: baselineSummary.completed
    })
    expect(getTaskStatusCode(acceptedTask)).toBe('accepted')

    const workbenchEvidenceIds = await Promise.all([
      uploadFulfillmentEvidence(createdTaskId, mobileAdminToken, 'ops', 'workbench-front.png'),
      uploadFulfillmentEvidence(createdTaskId, mobileAdminToken, 'ops', 'workbench-checklist.png')
    ])

    const completeTaskResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${createdTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'pickup completed from workbench summary contract',
        completionResult: buildInspectionCompletionResult('pickup', 'pickup completed from workbench summary contract', workbenchEvidenceIds)
      }
    })

    expect(completeTaskResponse.statusCode, completeTaskResponse.body).toBe(200)

    const completedWorkbench = await getOpsWorkbenchData()
    const completedTask = completedWorkbench.recentTasks.find((task) => task.id === createdTaskId)

    expect(completedWorkbench.summary).toMatchObject({
      total: baselineSummary.total + 2,
      pending: baselineSummary.pending + 1,
      accepted: baselineSummary.accepted,
      inProgress: baselineSummary.inProgress,
      completed: baselineSummary.completed + 1
    })
    expect(getTaskStatusCode(completedTask)).toBe('completed')
  })

  it('keeps pc admin workbench summary and recent tasks aligned through dispatch, assign, and completion', async () => {
    const { orderNo } = await createConfirmedOrder()
    const baselineWorkbench = await getAdminWorkbenchData()
    const baselineSummary = baselineWorkbench.summary

    const createTaskResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/fulfillment/tasks',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo,
        taskType: 'pickup'
      }
    })

    expect(createTaskResponse.statusCode).toBe(200)
    const createdTaskPayload = createTaskResponse.json()
    expect(createdTaskPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: expect.any(String),
        taskNo: expect.any(String),
        taskType: 'pickup',
        orderNo,
        assigneeId: null,
        status: {
          code: 'pending'
        }
      }
    })
    const taskId = createdTaskPayload.data.id as string

    const pendingWorkbench = await getAdminWorkbenchData()
    const pendingTask = pendingWorkbench.recentTasks.find((task) => task.id === taskId)

    expect(pendingWorkbench.summary).toMatchObject({
      total: baselineSummary.total + 1,
      pending: baselineSummary.pending + 1,
      accepted: baselineSummary.accepted,
      inProgress: baselineSummary.inProgress,
      completed: baselineSummary.completed,
      unassigned: baselineSummary.unassigned + 1
    })
    expect(pendingTask).toMatchObject({
      id: taskId,
      taskType: 'pickup',
      orderNo,
      assigneeId: null
    })
    expect(getTaskStatusCode(pendingTask)).toBe('pending')

    const assignTaskResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/fulfillment/tasks/${taskId}/assign`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        assigneeId: mobileAdminId,
        dueAt: formatDate(4, '18')
      }
    })

    expect(assignTaskResponse.statusCode).toBe(200)
    expect(assignTaskResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: taskId,
        taskType: 'pickup',
        orderNo,
        assigneeId: mobileAdminId,
        assigneePhone: '13700000000',
        status: {
          code: 'pending'
        }
      }
    })

    const assignedWorkbench = await getAdminWorkbenchData()
    const assignedTask = assignedWorkbench.recentTasks.find((task) => task.id === taskId)

    expect(assignedWorkbench.summary).toMatchObject({
      total: baselineSummary.total + 1,
      pending: baselineSummary.pending + 1,
      accepted: baselineSummary.accepted,
      inProgress: baselineSummary.inProgress,
      completed: baselineSummary.completed,
      unassigned: baselineSummary.unassigned
    })
    expect(assignedTask).toMatchObject({
      id: taskId,
      taskType: 'pickup',
      orderNo,
      assigneeId: mobileAdminId,
      assigneePhone: '13700000000'
    })
    expect(getTaskStatusCode(assignedTask)).toBe('pending')

    const acceptTaskResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${taskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'accepted'
      }
    })

    expect(acceptTaskResponse.statusCode).toBe(200)

    const acceptedWorkbench = await getAdminWorkbenchData()
    const acceptedTask = acceptedWorkbench.recentTasks.find((task) => task.id === taskId)

    expect(acceptedWorkbench.summary).toMatchObject({
      total: baselineSummary.total + 1,
      pending: baselineSummary.pending,
      accepted: baselineSummary.accepted + 1,
      inProgress: baselineSummary.inProgress,
      completed: baselineSummary.completed,
      unassigned: baselineSummary.unassigned
    })
    expect(getTaskStatusCode(acceptedTask)).toBe('accepted')

    const pcWorkbenchEvidenceIds = await Promise.all([
      uploadFulfillmentEvidence(taskId, mobileAdminToken, 'ops', 'pc-workbench-front.png'),
      uploadFulfillmentEvidence(taskId, mobileAdminToken, 'ops', 'pc-workbench-checklist.png')
    ])

    const completeTaskResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${taskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'pc admin workbench summary contract pickup completed',
        completionResult: buildInspectionCompletionResult('pickup', 'pc admin workbench summary contract pickup completed', pcWorkbenchEvidenceIds)
      }
    })

    expect(completeTaskResponse.statusCode, completeTaskResponse.body).toBe(200)

    const completedWorkbench = await getAdminWorkbenchData()
    const completedTask = completedWorkbench.recentTasks.find((task) => task.id === taskId)

    expect(completedWorkbench.summary).toMatchObject({
      total: baselineSummary.total + 2,
      pending: baselineSummary.pending + 1,
      accepted: baselineSummary.accepted,
      inProgress: baselineSummary.inProgress,
      completed: baselineSummary.completed + 1,
      unassigned: baselineSummary.unassigned
    })
    expect(getTaskStatusCode(completedTask)).toBe('completed')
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

  it('allows pc admin to assign an existing unassigned pickup task to a mobile admin', async () => {
    const { orderNo } = await createConfirmedOrder()

    const createTaskResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/fulfillment/tasks',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo,
        taskType: 'pickup'
      }
    })

    expect(createTaskResponse.statusCode).toBe(200)
    const taskId = createTaskResponse.json().data.id as string

    const assignTaskResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/fulfillment/tasks/${taskId}/assign`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        assigneeId: mobileAdminId,
        dueAt: formatDate(4, '18')
      }
    })

    expect(assignTaskResponse.statusCode).toBe(200)
    expect(assignTaskResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: taskId,
        taskType: 'pickup',
        orderNo,
        assigneeId: mobileAdminId,
        status: {
          code: 'pending'
        }
      }
    })

    const workbenchResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/workbench',
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      }
    })

    expect(workbenchResponse.statusCode).toBe(200)
    expect(workbenchResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        recentTasks: expect.arrayContaining([
          expect.objectContaining({
            id: taskId,
            taskType: 'pickup',
            orderNo,
            assigneeId: mobileAdminId
          })
        ])
      }
    })

    const assignedLogCount = await prisma.fulfillmentTaskLog.count({ where: { taskId, action: 'assigned' } })
    for (const status of ['completed', 'cancelled', 'future_status']) {
      const before = await prisma.fulfillmentTask.update({ where: { id: taskId }, data: { status } })
      const refused = await app.inject({
        method: 'PUT',
        url: `/api/admin/v1/fulfillment/tasks/${taskId}/assign`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { assigneeId: mobileAdminId, dueAt: formatDate(5, '18') }
      })
      expect(refused.statusCode).toBe(409)
      expect(await prisma.fulfillmentTask.findUnique({ where: { id: taskId } })).toEqual(before)
      expect(await prisma.fulfillmentTaskLog.count({ where: { taskId, action: 'assigned' } })).toBe(assignedLogCount)
    }

    await prisma.fulfillmentTask.update({ where: { id: taskId }, data: { status: 'pending' } })
    // Both requests reach the transaction with the same pre-write snapshot.
    const originalTransaction = prisma.$transaction
    let release = () => {}
    const barrier = new Promise<void>(resolve => { release = resolve })
    let arrived = 0
    const timeout = setTimeout(release, 3000)
    const transaction = vi.spyOn(prisma, '$transaction').mockImplementation((async (input: unknown, options?: unknown) => {
      if (++arrived === 2) release()
      await barrier
      return Reflect.apply(originalTransaction, prisma, [input, options])
    }) as typeof prisma.$transaction)
    try {
      const requests = [formatDate(6, '18'), formatDate(7, '18')].map(dueAt => app.inject({
        method: 'PUT',
        url: `/api/admin/v1/fulfillment/tasks/${taskId}/assign`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { assigneeId: mobileAdminId, dueAt }
      }))
      const results = await Promise.all(requests)
      expect(arrived).toBe(2)
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 409])
      const successful = results.find(result => result.statusCode === 200)!
      const saved = await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: taskId } })
      expect(saved.dueAt?.toISOString()).toBe(new Date(successful.json().data.dueAt).toISOString())
      expect(await prisma.fulfillmentTaskLog.count({ where: { taskId, action: 'assigned' } })).toBe(assignedLogCount + 1)
    } finally {
      clearTimeout(timeout)
      release()
      transaction.mockRestore()
      prisma.$transaction = originalTransaction
    }
  })

  it('lets pc admin assign the confirmed order vehicle and onsite assignee without duplicating vehicle locks', async () => {
    const { orderId, orderNo } = await createConfirmedOrder()
    const lockCountBefore = await prisma.vehicleLock.count({
      where: {
        orderNo,
        vehicleId: 'vehicle_001',
        releasedAt: null
      }
    })

    const assignResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/orders/${encodeURIComponent(orderNo)}/fulfillment-assignment`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        vehicleId: 'vehicle_001',
        assigneeId: mobileAdminId,
        dueAt: formatDate(5, '09'),
        reason: '门店确认车辆可交付'
      }
    })

    expect(assignResponse.statusCode).toBe(200)
    expect(assignResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo,
        status: 'ready',
        vehicleId: 'vehicle_001',
        assigneeId: mobileAdminId,
        fulfillmentTaskId: expect.any(String),
        fulfillmentTaskNo: expect.any(String)
      }
    })

    const lockCountAfter = await prisma.vehicleLock.count({
      where: {
        orderNo,
        vehicleId: 'vehicle_001',
        releasedAt: null
      }
    })
    expect(lockCountAfter).toBe(Math.max(lockCountBefore, 1))

    const pickupTask = await prisma.fulfillmentTask.findFirstOrThrow({
      where: {
        orderId,
        taskType: 'pickup',
        status: 'pending'
      }
    })
    expect(pickupTask.assigneeId).toBe(mobileAdminId)
    expect(pickupTask.lastNote).toBe('门店确认车辆可交付')

    const assignmentLog = await prisma.fulfillmentTaskLog.findFirstOrThrow({
      where: {
        taskId: pickupTask.id,
        action: 'assigned'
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
        method: 'PUT', url: `/api/admin/v1/orders/${encodeURIComponent(orderNo)}/fulfillment-assignment`,
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { vehicleId: 'vehicle_001', assigneeId: mobileAdminId, dueAt: formatDate(5, '09'), reason: '非待取车订单不得再次指派' }
      })
      expect(rejected.statusCode, status + ': ' + rejected.body).toBe(409)
      expect(await prisma.order.findUnique({ where: { id: orderId } })).toEqual(orderBeforeRejection)
      expect(await prisma.fulfillmentTask.findUnique({ where: { id: pickupTask.id } })).toEqual(taskBeforeRejection)
      expect(await prisma.vehicleLock.count({ where: { orderNo, releasedAt: null } })).toBe(lockCountAfter)
      expect(await prisma.fulfillmentTaskLog.count({ where: { taskId: pickupTask.id } })).toBe(logsBeforeRejection)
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
        status: 'accepted'
      }
    })

    expect(acceptPickupResponse.statusCode).toBe(200)

    const acceptedPickupLog = await prisma.fulfillmentTaskLog.findFirstOrThrow({
      where: {
        taskId: pickupTaskId,
        action: 'status_changed',
        status: 'accepted'
      },
      orderBy: {
        createdAt: 'desc'
      }
    })
    expect(acceptedPickupLog).toMatchObject({
      operatorSource: 'mobile_admin',
      previousStatus: 'pending',
      nextStatus: 'accepted',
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
      previousStatus: 'accepted',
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
      payload: { status: 'accepted', completionResult: { metrics } }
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
