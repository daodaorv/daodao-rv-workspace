import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerAccountId = ''
let accessToken = ''
let adminToken = ''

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
}

async function cleanupWalletArtifacts(accountId: string) {
  await prisma.$executeRawUnsafe(`DELETE FROM "WalletWithdrawal" WHERE "accountId" = '${accountId}'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM "WalletTransaction" WHERE "accountId" = '${accountId}'`).catch(() => undefined)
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
      remarks: 'payments contract order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        driverLicense: 'DL-PAYMENTS-001'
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

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const account = await prisma.account.findUnique({
    where: { phone: '13800000000' }
  })

  if (!account) {
    throw new Error('seeded customer account missing')
  }

  customerAccountId = account.id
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
        balance: 3540,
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

  it('creates a pending channel payment and exposes status polling data', async () => {
    const createdOrder = await createPendingOrder()

    const createPaymentResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderId: createdOrder.id,
        paymentMethod: 'wechat',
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
        status: 'pending',
        method: 'wechat',
        paymentParams: {
          mockMode: 'status_refresh',
          provider: 'wechat'
        }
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
        status: 'pending',
        method: 'wechat',
        amount: createdOrder.actualAmount
      }
    })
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
        imageUrls: ['http://127.0.0.1:3001/uploads/transfer-proof/test-proof.jpg'],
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
        imageUrls: ['http://127.0.0.1:3001/uploads/transfer-proof/test-proof.jpg'],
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
          code: 'paid'
        },
        paymentSummary: {
          paymentMethod: 'bank_transfer',
          paymentStatus: 'pending',
          proofCount: 1,
          reviewStatus: 'pending'
        },
        transferProofs: [
          {
            imageUrls: ['http://127.0.0.1:3001/uploads/transfer-proof/test-proof.jpg'],
            remark: 'bank transfer submitted from contract test',
            reviewStatus: 'pending'
          }
        ]
      }
    })
  })

  it('moves an approved bank transfer order to ready and auto-creates a pickup task', async () => {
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
        imageUrls: ['http://127.0.0.1:3001/uploads/transfer-proof/test-proof-approve.jpg'],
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
    expect(reviewResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        paymentNo: expect.any(String),
        paymentStatus: 'success',
        orderStatus: 'ready'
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
          code: 'ready'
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
        code: 'ready'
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
        )
      : null

    expect(pickupTask).toMatchObject({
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

  it('reuses an existing open pickup task when approving the latest bank transfer proof', async () => {
    const createdOrder = await createPendingOrder()

    await app.inject({
      method: 'POST',
      url: '/api/v1/payments/transfer-proof',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        imageUrls: ['http://127.0.0.1:3001/uploads/transfer-proof/test-proof-existing-task.jpg'],
        remark: 'approve against an existing pickup task'
      }
    })

    const createTaskResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/fulfillment/tasks',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        taskType: 'pickup'
      }
    })

    expect(createTaskResponse.statusCode).toBe(200)
    const existingTask = createTaskResponse.json().data as {
      id: string
      taskNo: string
    }

    const reviewResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/payments/review',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        action: 'approve',
        remark: 'payment verified with existing pickup task'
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
        orderStatus: 'ready',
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
        imageUrls: ['http://127.0.0.1:3001/uploads/transfer-proof/test-proof-reject.jpg'],
        remark: 'reject this proof'
      }
    })

    const createTaskResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/fulfillment/tasks',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: createdOrder.orderNo,
        taskType: 'pickup'
      }
    })

    expect(createTaskResponse.statusCode).toBe(200)
    const pickupTaskId = createTaskResponse.json().data.id as string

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
        orderStatus: 'pending'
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
      ? taskListPayload.data.tasks.find((task: { id?: string }) => task.id === pickupTaskId)
      : null

    expect(pickupTask).toMatchObject({
      id: pickupTaskId,
      orderNo: createdOrder.orderNo,
      taskType: 'pickup',
      status: {
        code: 'cancelled'
      }
    })
  })
})
