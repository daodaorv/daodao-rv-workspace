import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerAccountId = ''
let accessToken = ''
let adminToken = ''

async function createOcrToken(name = '张三') {
  const ids = await Promise.all(['front', 'back'].map(async side => (await prisma.fileAsset.create({ data: { kind: 'image', url: `https://example.com/${side}-${randomUUID()}.jpg`, path: `${side}-${randomUUID()}.jpg`, filename: `${side}.jpg`, mimeType: 'image/jpeg', size: 100, uploadedBy: customerAccountId, storageProvider: 'oss', objectKey: `private/users/${customerAccountId}/driver-license/${side}-${randomUUID()}.jpg` } })).id))
  const session = await prisma.driverLicenseOcrSession.create({ data: { accountId: customerAccountId, frontAssetId: ids[0]!, backAssetId: ids[1]!, licenseNo: '330102199001011234', name, carClass: 'C1', validTo: new Date('2030-12-31T00:00:00.000Z'), expiresAt: new Date(Date.now() + 600000) } })
  return session.id
}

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
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function cleanupOrdersForAccount(accountId: string) {
  const orders = await prisma.order.findMany({
    where: { accountId },
    select: {
      id: true,
      orderNo: true
    }
  })

  if (orders.length > 0) {
    const orderIds = orders.map((order) => order.id)
    const orderNos = orders.map((order) => order.orderNo)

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

    await prisma.transferProof.deleteMany({
      where: {
        orderNo: {
          in: orderNos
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
  }

  await prisma.vehicleLock.deleteMany({
    where: { accountId }
  })
}

async function resetWalletBalance(accountId: string, balance = 500000) {
  await prisma.account.update({
    where: { id: accountId },
    data: { balance }
  })
  if (balance > 0) {
    const lot = await prisma.walletFundingLot.create({ data: { accountId, fundingType: 'commission', sourceType: 'payments_contract_fixture', sourceId: `fixture-${Date.now()}-${Math.random()}`, originalAmount: balance, remainingAmount: balance, refundableAmount: 0, withdrawableAmount: balance, status: 'active' } })
    await prisma.walletFundingMovement.create({ data: { accountId, lotId: lot.id, movementType: 'credit', amount: balance, relatedType: 'payments_contract_fixture', relatedId: lot.id, description: '支付合同测试资金' } })
  }
}

async function cleanupWalletArtifacts(accountId: string) {
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.walletFundingLot.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletWithdrawal\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletTransaction\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
}

async function createPendingOrder() {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/orders',
    headers: {
      authorization: `Bearer ${accessToken}`
    },
    payload: {
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: '2026-04-20 10:00:00',
      returnTime: '2026-04-22 10:00:00',
      insuranceType: 'basic',
      insurancePlanName: '测试租赁基础险',
      additionalServices: [{ id: 'gps_navigation', name: 'GPS导航', quantity: 1, perDay: true, price: 20 }],
      remarks: 'payments contract order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken: await createOcrToken()
      }
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      id: expect.any(String),
      orderNo: expect.any(String),
      actualAmount: expect.any(Number),
      status: {
        code: 'pending'
      }
    }
  })

  return payload.data as {
    id: string
    orderNo: string
    actualAmount: number
  }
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

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const rentalVehicles = await prisma.vehicle.findMany({ where: { businessForms: { array_contains: ['rental'] } }, include: { store: true, brandModelProfile: true } })
  const cityIds = [...new Set(rentalVehicles.map(vehicle => vehicle.store.cityId))]
  const cityModels = [...new Map(rentalVehicles.map(vehicle => [`${vehicle.store.cityId}:${vehicle.brandModelProfileId}`, { cityId: vehicle.store.cityId, brandModelProfileId: vehicle.brandModelProfileId! }])).values()]
  const shared = { active: true, reason: '支付隔离测试', createdById: 'test' }
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-time', name: '支付时段', kind: 'time_factor', factorBasisPoints: 10000, amountCents: null, startDate: '2026-01-01', endDate: '2028-12-31', ...shared } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-city', name: '支付城市', kind: 'city_factor', factorBasisPoints: 10000, amountCents: null, startDate: null, endDate: null, ...shared, targets: { create: cityIds.map((cityId, index) => ({ id: `payments-city-target-${index}`, targetKey: `payments-city-${index}`, cityId })) } } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-add', name: '支付车型调整', kind: 'city_add', factorBasisPoints: null, amountCents: 0, startDate: '2026-01-01', endDate: '2028-12-31', ...shared, targets: { create: cityModels.map((target, index) => ({ id: `payments-add-target-${index}`, targetKey: `payments-add-${index}`, ...target })) } } })
  await prisma.vehicleRentalPriceRule.create({ data: { id: 'payments-vehicle', name: '支付车辆差额', kind: 'vehicle_add', factorBasisPoints: null, amountCents: 0, startDate: '2026-01-01', endDate: '2028-12-31', ...shared, targets: { create: rentalVehicles.map((vehicle, index) => ({ id: `payments-vehicle-target-${index}`, targetKey: `payments-vehicle-${index}`, vehicleId: vehicle.id })) } } })

  const account = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!account) {
    throw new Error('seeded customer account missing')
  }

  customerAccountId = account.id
  await prisma.vehicle.updateMany({ where: { businessForms: { array_contains: ['rental'] } }, data: { parameters: { licenseTypes: ['C1'] } } })
  accessToken = await login('13800000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await cleanupOrdersForAccount(customerAccountId)
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
})

afterAll(async () => {
  await cleanupOrdersForAccount(customerAccountId)
  await cleanupWalletArtifacts(customerAccountId)
  await app.close()
})

it('confirms inventory before payment without requiring a successful payment', async () => {
  const createdOrder = await createPendingOrder()

  const decisionResponse = await app.inject({
    method: 'POST',
    url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
    headers: { authorization: `Bearer ${adminToken}` },
    payload: { action: 'approve' }
  })

  expect(decisionResponse.statusCode).toBe(200)
  expect(decisionResponse.json()).toMatchObject({
    code: 0,
    data: { orderNo: createdOrder.orderNo, action: 'approve', status: 'pending' }
  })

  const order = await prisma.order.findUniqueOrThrow({ where: { id: createdOrder.id } })
  expect(order.inventoryDecisionStatus).toBe('confirmed')
  expect(order.status).toBe('pending')
})

describe('payments contract', () => {
  it('returns wallet balance for the payment page', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/users/wallet',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        balance: 5000,
        frozenAmount: expect.any(Number),
        totalIncome: expect.any(Number),
        totalExpense: expect.any(Number)
      }
    })
  })

  it('marks the order as paid when creating a balance payment', async () => {
    const createdOrder = await createPendingOrder()

    const createPaymentResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderId: createdOrder.id,
        paymentMethod: 'balance',
        amount: createdOrder.actualAmount
      }
    })

    expect(createPaymentResponse.statusCode).toBe(200)
    const createPaymentPayload = createPaymentResponse.json()
    expect(createPaymentPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        paymentNo: expect.any(String),
        orderNo: createdOrder.orderNo,
        status: 'success',
        method: 'balance',
        paidAt: expect.any(String)
      }
    })

    const paymentStatusResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/payments/${createPaymentPayload.data.paymentNo}/status`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(paymentStatusResponse.statusCode).toBe(200)
    expect(paymentStatusResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        paymentNo: createPaymentPayload.data.paymentNo,
        orderNo: createdOrder.orderNo,
        status: 'success',
        method: 'balance',
        amount: createdOrder.actualAmount,
        paidAt: expect.any(String)
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'paid'
        }
      }
    })

    const walletResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/users/wallet',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(walletResponse.statusCode).toBe(200)
    expect(walletResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        balance: 5000 - createdOrder.actualAmount,
        totalExpense: createdOrder.actualAmount
      }
    })

    const transactionsResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/wallet/transactions?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(transactionsResponse.statusCode).toBe(200)
    expect(transactionsResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        list: [
          expect.objectContaining({
            type: 'EXPENSE',
            source: 'ORDER_PAYMENT',
            amount: createdOrder.actualAmount,
            status: 'success',
            relatedType: 'order',
            relatedId: createdOrder.id
          })
        ]
      }
    })
  })

  it('rejects unconfigured online payment without creating a mock payment', async () => {
    const order = await createPendingOrder()
    const response = await app.inject({ method: 'POST', url: '/api/v1/payments',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { orderId: order.id, paymentMethod: 'wechat', amount: order.actualAmount } })
    expect(response.statusCode).toBe(503)
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(0)
  })

  it('submits transfer proof and exposes a pending bank transfer payment summary', async () => {
    const createdOrder = await createPendingOrder()

    const transferProofResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'bank transfer submitted from contract test'
      }
    })

    expect(transferProofResponse.statusCode).toBe(200)
    expect(transferProofResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        proofId: expect.any(String),
        paymentNo: expect.any(String),
        orderNo: createdOrder.orderNo,
        status: 'submitted',
        assetIds: expect.any(Array),
        submittedAt: expect.any(String)
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'pending'
        },
        paymentSummary: {
          paymentMethod: 'bank_transfer',
          paymentStatus: 'pending',
          proofCount: 1,
          reviewStatus: 'pending'
        },
        transferProofs: [
          {
            assetIds: expect.any(Array),
            remark: 'bank transfer submitted from contract test',
            reviewStatus: 'pending'
          }
        ]
      }
    })
  })

  it('rejects transfer proofs that contain legacy public image URLs without private asset IDs', async () => {
    const createdOrder = await createPendingOrder()
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        orderNo: createdOrder.orderNo,
        imageUrls: ['https://example.invalid/legacy-proof.jpg'],
        remark: 'legacy URL must be rejected'
      }
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().message).toBe('请求参数不符合要求')
  })

  it('rejects order navigation metadata from the transfer proof submission contract', async () => {
    const createdOrder = await createPendingOrder()
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        orderType: 'removed_domain',
        projectId: 'project-navigation-only',
        remark: 'navigation metadata must not be part of submission'
      }
    })

    expect(response.statusCode).toBe(400)
    expect(response.json().message).toBe('请求参数不符合要求')
  })

  it('keeps payment approval in finance review and lets order confirmation create the pickup task handoff', async () => {
    const createdOrder = await createPendingOrder()
    const approvedRemark = 'payment verified'

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'approve this proof'
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        remark: approvedRemark
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    const reviewPayload = reviewResponse.json()
    expect(reviewPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        paymentNo: expect.any(String),
        paymentStatus: 'success',
        orderStatus: 'paid',
        fulfillmentTaskCreated: false,
        fulfillmentTaskId: null,
        fulfillmentTaskNo: null
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'paid'
        },
        paymentSummary: {
          paymentMethod: 'bank_transfer',
          paymentStatus: 'success',
          reviewStatus: 'approved',
          reviewRemark: approvedRemark
        },
        transferProofs: [
          {
            reviewStatus: 'approved',
            reviewRemark: approvedRemark,
            reviewedAt: expect.any(String)
          }
        ]
      }
    })

    const orderListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders?page=1&pageSize=50',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(orderListResponse.statusCode).toBe(200)
    const orderListPayload = orderListResponse.json()
    expect(orderListPayload.code).toBe(0)

    const approvedOrder = Array.isArray(orderListPayload.data?.orders)
      ? orderListPayload.data.orders.find((order: { orderNo?: string }) => order.orderNo === createdOrder.orderNo)
      : null

    expect(approvedOrder).toMatchObject({
      orderNo: createdOrder.orderNo,
      status: {
        code: 'paid'
      },
      paymentSummary: {
        paymentMethod: 'bank_transfer',
        paymentStatus: 'success',
        reviewStatus: 'approved',
        reviewRemark: approvedRemark
      },
      latestTransferProofReviewStatus: 'approved',
      latestTransferProofReviewRemark: approvedRemark
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTask = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(pickupTask).toBeNull()

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    const decisionPayload = decisionResponse.json()
    expect(decisionPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        status: 'ready',
        fulfillmentTaskCreated: true,
        fulfillmentTaskId: expect.any(String),
        fulfillmentTaskNo: expect.any(String)
      }
    })

    const confirmedTaskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(confirmedTaskListResponse.statusCode).toBe(200)
    const confirmedTaskListPayload = confirmedTaskListResponse.json()
    expect(confirmedTaskListPayload.code).toBe(0)

    const confirmedPickupTask = Array.isArray(confirmedTaskListPayload.data?.tasks)
      ? confirmedTaskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(confirmedPickupTask).toMatchObject({
      id: decisionPayload.data.fulfillmentTaskId,
      taskNo: decisionPayload.data.fulfillmentTaskNo,
      orderNo: createdOrder.orderNo,
      taskType: 'pickup',
      assigneeId: null,
      status: {
        code: 'pending'
      },
      orderStatus: {
        code: 'ready'
      }
    })
  })

  it('reuses an existing open pickup task when confirming a paid order', async () => {
    const createdOrder = await createPendingOrder()

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'approve against an existing pickup task'
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        remark: 'payment verified before order confirmation'
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        paymentNo: expect.any(String),
        paymentStatus: 'success',
        orderStatus: 'paid',
        fulfillmentTaskCreated: false,
        fulfillmentTaskId: null,
        fulfillmentTaskNo: null
      }
    })

    const existingTask = await prisma.fulfillmentTask.create({
      data: {
        taskNo: `TKPAYMENT${Date.now()}`,
        orderId: createdOrder.id,
        taskType: 'pickup',
        status: 'pending',
        createdById: customerAccountId
      }
    })

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        status: 'ready',
        fulfillmentTaskCreated: false,
        fulfillmentTaskId: existingTask.id,
        fulfillmentTaskNo: existingTask.taskNo
      }
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTasks = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.filter((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        )
      : []

    expect(pickupTasks).toHaveLength(1)
    expect(pickupTasks[0]).toMatchObject({
      id: existingTask.id,
      taskNo: existingTask.taskNo,
      orderNo: createdOrder.orderNo,
      taskType: 'pickup',
      assigneeId: null,
      status: {
        code: 'pending'
      },
      orderStatus: {
        code: 'ready'
      }
    })
  })

  it('confirms inventory before a bank transfer proof is approved', async () => {
    const createdOrder = await createPendingOrder()

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'submit proof but do not approve yet'
      }
    })

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      data: { orderNo: createdOrder.orderNo, action: 'approve', status: 'pending' }
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTask = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(pickupTask).toBeNull()
  })

  it('rejects inventory before a bank transfer proof is reviewed', async () => {
    const createdOrder = await createPendingOrder()

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'submit proof but do not reject order before finance review'
      }
    })

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        reason: '车辆库存不足'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      data: { orderNo: createdOrder.orderNo, action: 'reject', status: 'cancelled' }
    })

    const order = await prisma.order.findUniqueOrThrow({
      where: { id: createdOrder.id }
    })
    expect(order.status).toBe('cancelled')
    expect(order.inventoryDecisionStatus).toBe('rejected')
  })

  it('confirms a balance-paid rental order before creating the pickup task handoff', async () => {
    const createdOrder = await createPendingOrder()

    const paymentResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderId: createdOrder.id,
        paymentMethod: 'balance',
        amount: createdOrder.actualAmount
      }
    })

    expect(paymentResponse.statusCode).toBe(200)
    expect(paymentResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: 'success',
        method: 'balance'
      }
    })

    const preConfirmTaskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(preConfirmTaskListResponse.statusCode).toBe(200)
    const preConfirmTaskListPayload = preConfirmTaskListResponse.json()
    const preConfirmPickupTask = Array.isArray(preConfirmTaskListPayload.data?.tasks)
      ? preConfirmTaskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(preConfirmPickupTask).toBeNull()

    const decisionResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/orders/${createdOrder.orderNo}/decision`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve'
      }
    })

    expect(decisionResponse.statusCode).toBe(200)
    expect(decisionResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: 'ready',
        fulfillmentTaskCreated: true,
        fulfillmentTaskId: expect.any(String),
        fulfillmentTaskNo: expect.any(String)
      }
    })
  })

  it('allows pc admin to reject the latest pending bank transfer proof and move the order back to pending', async () => {
    const createdOrder = await createPendingOrder()
    const rejectedRemark = '到账金额不匹配'

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        assetIds: [await createTransferProofAsset(createdOrder.id)],
        remark: 'reject this proof'
      }
    })

    const pickupTaskBeforeReject = await prisma.fulfillmentTask.create({
      data: {
        taskNo: `TKREJECT${Date.now()}`,
        orderId: createdOrder.id,
        taskType: 'pickup',
        status: 'pending',
        createdById: customerAccountId
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        action: 'reject',
        remark: rejectedRemark
      }
    })

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'reject',
        paymentNo: expect.any(String),
        paymentStatus: 'failed',
        orderStatus: 'pending',
        cancelledFulfillmentTaskCount: 1
      }
    })

    const orderDetailResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/orders/${createdOrder.orderNo}`,
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    })

    expect(orderDetailResponse.statusCode).toBe(200)
    expect(orderDetailResponse.json()).toMatchObject({
      code: 0,
      data: {
        orderNo: createdOrder.orderNo,
        status: {
          code: 'pending'
        },
        paymentSummary: {
          paymentMethod: 'bank_transfer',
          paymentStatus: 'failed',
          reviewStatus: 'rejected',
          reviewRemark: rejectedRemark
        },
        transferProofs: [
          {
            reviewStatus: 'rejected',
            reviewRemark: rejectedRemark,
            reviewedAt: expect.any(String)
          }
        ]
      }
    })

    const orderListResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/orders?page=1&pageSize=50',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(orderListResponse.statusCode).toBe(200)
    const orderListPayload = orderListResponse.json()
    expect(orderListPayload.code).toBe(0)

    const rejectedOrder = Array.isArray(orderListPayload.data?.orders)
      ? orderListPayload.data.orders.find((order: { orderNo?: string }) => order.orderNo === createdOrder.orderNo)
      : null

    expect(rejectedOrder).toMatchObject({
      orderNo: createdOrder.orderNo,
      status: {
        code: 'pending'
      },
      paymentSummary: {
        paymentMethod: 'bank_transfer',
        paymentStatus: 'failed',
        reviewStatus: 'rejected',
        reviewRemark: rejectedRemark
      },
      latestTransferProofReviewStatus: 'rejected',
      latestTransferProofReviewRemark: rejectedRemark
    })

    const taskListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/fulfillment/tasks?taskType=pickup&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(taskListResponse.statusCode).toBe(200)
    const taskListPayload = taskListResponse.json()
    expect(taskListPayload.code).toBe(0)

    const pickupTask = Array.isArray(taskListPayload.data?.tasks)
      ? taskListPayload.data.tasks.find((task: { orderNo?: string; taskType?: string }) =>
          task.orderNo === createdOrder.orderNo && task.taskType === 'pickup'
        ) ?? null
      : null

    expect(pickupTask).toMatchObject({
      id: pickupTaskBeforeReject.id,
      orderNo: createdOrder.orderNo,
      taskType: 'pickup',
      status: {
        code: 'cancelled'
      }
    })
  })
})
