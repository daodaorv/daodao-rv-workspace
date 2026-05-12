import { createHash, createHmac } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerId = ''
let invitedCustomerId = ''
let orderId = ''

const ORDER_NO = 'ADMIN_FINANCE_ORDER'
const INVITE_REWARD_SOURCE = 'finance_settlement_fixture'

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

async function cleanupFinanceFixture() {
  const order = await prisma.order.findUnique({
    where: { orderNo: ORDER_NO },
    select: { id: true }
  })

  await prisma.adminAuditLog.deleteMany({
    where: {
      targetType: {
        in: [
          'order_guarantee_ledger',
          'invite_reward_ledger',
          'channel_callback_job',
          'reconciliation_file'
        ]
      }
    }
  }).catch(() => undefined)
  await prisma.channelCallbackJob.deleteMany({
    where: {
      externalEventId: {
        startsWith: 'DDR54-'
      }
    }
  }).catch(() => undefined)
  await prisma.reconciliationFile.deleteMany({
    where: {
      fileName: {
        startsWith: 'DDR54-'
      }
    }
  }).catch(() => undefined)
  await prisma.financialPostingLedger.deleteMany({
    where: {
      orderNo: ORDER_NO
    }
  }).catch(() => undefined)
  await prisma.walletTransaction.deleteMany({
    where: {
      relatedType: 'invite_reward_ledger',
      relatedId: {
        in: (
          await prisma.inviteRewardLedger.findMany({
            where: { rewardSource: { startsWith: INVITE_REWARD_SOURCE } },
            select: { id: true }
          })
        ).map((ledger) => ledger.id)
      }
    }
  }).catch(() => undefined)
  await prisma.inviteRewardLedger.deleteMany({
    where: { rewardSource: { startsWith: INVITE_REWARD_SOURCE } }
  }).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM "OrderGuaranteeLedger" WHERE "orderNo" = '${ORDER_NO}'`).catch(() => undefined)
  await prisma
    .$executeRawUnsafe(
      `DELETE FROM "WalletTransaction" WHERE "relatedType" = 'payment_refund' AND "relatedId" IN (SELECT "id" FROM "PaymentRefund" WHERE "orderNo" = '${ORDER_NO}')`
    )
    .catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM "PaymentRefund" WHERE "orderNo" = '${ORDER_NO}'`).catch(() => undefined)

  await prisma.walletTransaction.deleteMany({
    where: {
      relatedId: {
        in: [ORDER_NO, order?.id ?? '']
      }
    }
  })

  if (!order) {
    return
  }

  await prisma.transferProof.deleteMany({
    where: { orderNo: ORDER_NO }
  })
  await prisma.payment.deleteMany({
    where: { orderId: order.id }
  })
  await prisma.orderStatusLog.deleteMany({
    where: { orderId: order.id }
  })
  await prisma.order.delete({
    where: { id: order.id }
  })

  await prisma.account.update({
    where: { id: customerId },
    data: { balance: 500000 }
  }).catch(() => undefined)
}

async function createFinanceFixture() {
  await cleanupFinanceFixture()

  await prisma.account.update({
    where: { id: customerId },
    data: { balance: 500000 }
  })

  const order = await prisma.order.create({
    data: {
      orderNo: ORDER_NO,
      accountId: customerId,
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: new Date('2026-05-20T10:00:00.000Z'),
      returnTime: new Date('2026-05-22T10:00:00.000Z'),
      status: 'paid',
      totalAmount: 240000,
      actualAmount: 240000,
      insuranceType: 'basic',
      remarks: 'admin finance fixture',
      contactName: 'Admin Finance User',
      contactPhone: '13800000000',
      contactIdCard: '330102199001011234',
      contactDriverLicense: 'DL-ADMIN-FINANCE'
    }
  })

  await prisma.payment.create({
    data: {
      paymentNo: 'PMADMIN001',
      orderId: order.id,
      orderNo: ORDER_NO,
      paymentMethod: 'balance',
      amount: 240000,
      status: 'success',
      paidAt: new Date('2026-05-20T10:05:00.000Z')
    }
  })

  await prisma.walletTransaction.create({
    data: {
      accountId: customerId,
      type: 'EXPENSE',
      source: 'ORDER_PAYMENT',
      status: 'success',
      amount: 240000,
      balanceAfter: 260000,
      description: 'admin finance fixture order payment',
      relatedType: 'order',
      relatedId: order.id
    }
  })

  orderId = order.id
}

function canonicalPayloadText(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalPayloadText(item)).join(',')}]`
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entryValue]) => typeof entryValue !== 'undefined')
    .sort(([left], [right]) => left.localeCompare(right))

  return `{${entries.map(([key, entryValue]) => `${JSON.stringify(key)}:${canonicalPayloadText(entryValue)}`).join(',')}}`
}

function signMockCallback(payload: Record<string, unknown>) {
  return createHash('sha256').update(canonicalPayloadText(payload)).digest('hex')
}

function signProductionCallback(payload: Record<string, unknown>, secret: string) {
  return createHmac('sha256', secret).update(canonicalPayloadText(payload)).digest('hex')
}

async function createInviteRewardFixture(input?: {
  source?: string
  rewardStatus?: string
  rewardType?: string
  rewardAmount?: number
  riskStatus?: string
}) {
  const source = input?.source ?? INVITE_REWARD_SOURCE


  await prisma.walletTransaction.deleteMany({
    where: {
      relatedType: 'invite_reward_ledger',
      relatedId: {
        in: (
          await prisma.inviteRewardLedger.findMany({
            where: { rewardSource: source },
            select: { id: true }
          })
        ).map((ledger) => ledger.id)
      }
    }
  })
  await prisma.inviteRewardLedger.deleteMany({
    where: {
      rewardSource: source
    }
  })

  return prisma.inviteRewardLedger.create({
    data: {
      inviterAccountId: customerId,
      invitedAccountId: invitedCustomerId,
      rewardAmount: input?.rewardAmount ?? 1500,
      rewardStatus: input?.rewardStatus ?? 'pending',
      rewardSource: source,
      rewardType: input?.rewardType ?? 'cash',
      riskStatus: input?.riskStatus ?? 'clear',
      settledAt: null
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const [customer, invitedCustomer] = await Promise.all([
    prisma.account.findUnique({
      where: { phone: '13800000000' }
    }),
    prisma.account.findUnique({
      where: { phone: '13600000000' }
    })
  ])

  if (!customer || !invitedCustomer) {
    throw new Error('seeded customer missing')
  }

  customerId = customer.id
  invitedCustomerId = invitedCustomer.id
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await createFinanceFixture()
})

afterEach(async () => {
  await cleanupFinanceFixture()
})

afterAll(async () => {
  await cleanupFinanceFixture()
  await app.close()
})

describe('admin finance contract', () => {
  it('settles pending cash invite rewards into inviter wallet ledgers', async () => {
    const reward = await createInviteRewardFixture()
    const accountBefore = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/invite-rewards?status=pending&source=${INVITE_REWARD_SOURCE}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        rewards: expect.arrayContaining([
          expect.objectContaining({
            id: reward.id,
            inviterAccountId: customerId,
            invitedAccountId: invitedCustomerId,
            rewardAmount: 15,
            rewardStatus: 'pending',
            rewardSource: INVITE_REWARD_SOURCE,
            rewardType: 'cash',
            riskStatus: 'clear',
            walletTransaction: null,
            inviter: expect.objectContaining({
              id: customerId,
              phone: '13800000000'
            }),
            invited: expect.objectContaining({
              id: invitedCustomerId,
              phone: '13600000000'
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const settleResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/invite-rewards/${reward.id}/settle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'finance settlement verified'
      }
    })

    expect(settleResponse.statusCode).toBe(200)
    expect(settleResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: reward.id,
        rewardStatus: 'granted',
        rewardAmount: 15,
        settledAt: expect.any(String),
        walletTransaction: expect.objectContaining({
          type: 'INCOME',
          source: 'INVITE_REWARD',
          status: 'success',
          amount: 15,
          relatedType: 'invite_reward_ledger',
          relatedId: reward.id
        })
      })
    })

    const accountAfter = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })
    expect(accountAfter.balance).toBe(accountBefore.balance + reward.rewardAmount)

    const walletResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/wallet/transactions?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${await login('13800000000')}`
      }
    })

    expect(walletResponse.statusCode).toBe(200)
    expect(walletResponse.json()).toMatchObject({
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            source: 'INVITE_REWARD',
            amount: 15,
            relatedType: 'invite_reward_ledger',
            relatedId: reward.id
          })
        ])
      }
    })

    const exportResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export?from=2026-01-01&to=2026-12-31',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(exportResponse.statusCode).toBe(200)
    expect(exportResponse.json()).toMatchObject({
      data: {
        rows: expect.arrayContaining([
          expect.objectContaining({
            category: 'wallet_transaction',
            source: 'INVITE_REWARD',
            relatedType: 'invite_reward_ledger',
            relatedId: reward.id
          })
        ])
      }
    })

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/invite-rewards/${reward.id}/settle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'duplicate settlement'
      }
    })

    expect(duplicateResponse.statusCode).toBe(409)

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'finance',
        action: 'finance.invite_reward.settle',
        targetType: 'invite_reward_ledger',
        targetId: reward.id
      }
    })
    expect(auditCount).toBe(1)
  })

  it('rejects invite rewards that are not finance-settleable', async () => {
    const couponReward = await createInviteRewardFixture({
      source: `${INVITE_REWARD_SOURCE}_coupon`,
      rewardType: 'coupon',
      rewardAmount: 0
    })

    const response = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/invite-rewards/${couponReward.id}/settle`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'coupon cannot be cash-settled'
      }
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({
      code: 409,
      data: null
    })
  })

  it('lists payment orders with account and order summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/payments?status=success&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        payments: expect.arrayContaining([
          expect.objectContaining({
            paymentNo: 'PMADMIN001',
            orderNo: ORDER_NO,
            orderId,
            paymentMethod: 'balance',
            status: 'success',
            amount: 2400,
            customer: expect.objectContaining({
              id: customerId,
              phone: '13800000000'
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('returns payment detail with refund and wallet traceability', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/payments/PMADMIN001',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        payment: expect.objectContaining({
          paymentNo: 'PMADMIN001',
          orderNo: ORDER_NO,
          amount: 2400,
          status: 'success'
        }),
        order: expect.objectContaining({
          orderNo: ORDER_NO,
          status: 'paid'
        }),
        customer: expect.objectContaining({
          id: customerId,
          phone: '13800000000'
        }),
        walletTransactions: expect.arrayContaining([
          expect.objectContaining({
            source: 'ORDER_PAYMENT',
            relatedId: orderId
          })
        ]),
        refunds: []
      }
    })
  })

  it('creates and approves a refund with wallet refund ledger writeback', async () => {
    const accountBefore = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })

    const createRefundResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 100,
        reason: 'customer negotiated refund'
      }
    })

    expect(createRefundResponse.statusCode).toBe(200)
    expect(createRefundResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        refundNo: expect.any(String),
        paymentNo: 'PMADMIN001',
        orderNo: ORDER_NO,
        amount: 100,
        status: 'pending',
        reason: 'customer negotiated refund'
      })
    })

    const refundId = createRefundResponse.json().data.id as string

    const pendingRefundsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/refunds?status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(pendingRefundsResponse.statusCode).toBe(200)
    expect(pendingRefundsResponse.json()).toMatchObject({
      data: {
        refunds: expect.arrayContaining([
          expect.objectContaining({
            id: refundId,
            refundNo: createRefundResponse.json().data.refundNo,
            status: 'pending'
          })
        ])
      }
    })

    const approveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/refunds/${refundId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'finance approved'
      }
    })

    expect(approveResponse.statusCode).toBe(200)
    expect(approveResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: refundId,
        action: 'approve',
        status: 'succeeded',
        orderStatus: 'refunded',
        walletTransaction: expect.objectContaining({
          type: 'INCOME',
          source: 'REFUND',
          amount: 100,
          relatedType: 'payment_refund',
          relatedId: refundId
        })
      })
    })

    const accountAfter = await prisma.account.findUniqueOrThrow({
      where: { id: customerId },
      select: { balance: true }
    })

    expect(accountAfter.balance).toBe(accountBefore.balance + 10000)

    const walletResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/wallet/transactions?page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${await login('13800000000')}`
      }
    })

    expect(walletResponse.statusCode).toBe(200)
    expect(walletResponse.json()).toMatchObject({
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            source: 'REFUND',
            amount: 100,
            relatedType: 'payment_refund',
            relatedId: refundId
          })
        ])
      }
    })
  })

  it('rejects refund amounts above the remaining refundable payment amount', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 2500,
        reason: 'too much'
      }
    })

    expect(response.statusCode).toBe(409)
    expect(response.json()).toMatchObject({
      code: 409,
      data: null
    })
  })

  it('exports reconciliation rows for payments, refunds, and wallet transactions', async () => {
    const createRefundResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/refunds',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        paymentNo: 'PMADMIN001',
        amount: 88,
        reason: 'export fixture'
      }
    })

    expect(createRefundResponse.statusCode).toBe(200)

    const refundId = createRefundResponse.json().data.id as string
    const approveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/refunds/${refundId}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'include in export'
      }
    })

    expect(approveResponse.statusCode).toBe(200)

    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/export?from=2026-01-01&to=2026-12-31',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        summary: expect.objectContaining({
          paymentCount: expect.any(Number),
          refundCount: expect.any(Number),
          walletTransactionCount: expect.any(Number),
          paymentAmount: expect.any(Number),
          refundAmount: expect.any(Number)
        }),
        rows: expect.arrayContaining([
          expect.objectContaining({
            category: 'payment',
            paymentNo: 'PMADMIN001',
            orderNo: ORDER_NO,
            businessCategory: 'rental_payment',
            glAccountCode: '6001',
            glAccountName: expect.any(String),
            ledger: expect.objectContaining({
              postingNo: expect.any(String),
              sourceType: 'payment',
              businessCategory: 'rental_payment'
            })
          }),
          expect.objectContaining({
            category: 'refund',
            refundId,
            orderNo: ORDER_NO,
            businessCategory: 'payment_refund',
            glAccountCode: '6001-REFUND'
          }),
          expect.objectContaining({
            category: 'wallet_transaction',
            source: 'REFUND',
            relatedId: refundId
          })
        ]),
        file: expect.objectContaining({
          id: expect.any(String),
          fileName: expect.stringContaining('DDR54-reconciliation'),
          checksum: expect.any(String),
          sizeBytes: expect.any(Number),
          rowCount: expect.any(Number),
          downloadUrl: expect.stringContaining('/api/admin/v1/finance/reconciliation/files/')
        }),
        csvText: expect.stringContaining('PMADMIN001')
      }
    })
    const fileId = response.json().data.file.id as string
    const filesResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/finance/reconciliation/files?status=ready&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(filesResponse.statusCode).toBe(200)
    expect(filesResponse.json()).toMatchObject({
      code: 0,
      data: {
        files: expect.arrayContaining([
          expect.objectContaining({
            id: fileId,
            status: 'ready',
            checksum: response.json().data.file.checksum,
            rowCount: response.json().data.file.rowCount
          })
        ])
      }
    })

    const downloadResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/reconciliation/files/${fileId}/download`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(downloadResponse.statusCode).toBe(200)
    expect(downloadResponse.json()).toMatchObject({
      code: 0,
      data: {
        file: expect.objectContaining({
          id: fileId,
          checksum: response.json().data.file.checksum
        }),
        content: expect.stringContaining('PMADMIN001')
      }
    })
  })

  it('lists wallet transactions globally with account filters', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/wallet-transactions?accountId=${encodeURIComponent(customerId)}&type=EXPENSE&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        transactions: expect.arrayContaining([
          expect.objectContaining({
            accountId: customerId,
            type: 'EXPENSE',
            source: 'ORDER_PAYMENT',
            status: 'success',
            amount: 2400,
            relatedType: 'order',
            relatedId: orderId,
            account: expect.objectContaining({
              phone: '13800000000'
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })
  })

  it('creates and lists rental and violation guarantee ledgers with audit trace', async () => {
    const rentalResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'rental_deposit',
        amount: 3000,
        reason: 'rental deposit freeze'
      }
    })

    expect(rentalResponse.statusCode).toBe(200)
    expect(rentalResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        guaranteeNo: expect.any(String),
        orderNo: ORDER_NO,
        orderId,
        accountId: customerId,
        guaranteeType: 'rental_deposit',
        status: 'frozen',
        amount: 3000,
        frozenAmount: 3000,
        deductedAmount: 0,
        releasedAmount: 0,
        reason: 'rental deposit freeze'
      })
    })

    const violationResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'violation_deposit',
        amount: 1200,
        reason: 'traffic violation guarantee'
      }
    })

    expect(violationResponse.statusCode).toBe(200)

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/finance/guarantees?guaranteeType=rental_deposit&orderNo=${encodeURIComponent(ORDER_NO)}&page=1&pageSize=20`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        guarantees: expect.arrayContaining([
          expect.objectContaining({
            id: rentalResponse.json().data.id,
            guaranteeNo: rentalResponse.json().data.guaranteeNo,
            orderNo: ORDER_NO,
            guaranteeType: 'rental_deposit',
            customer: expect.objectContaining({
              phone: '13800000000'
            }),
            order: expect.objectContaining({
              orderNo: ORDER_NO
            })
          })
        ]),
        pagination: expect.any(Object)
      }
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'finance',
        action: 'finance.guarantee.create',
        targetType: 'order_guarantee_ledger',
        targetId: rentalResponse.json().data.id
      }
    })

    expect(auditCount).toBe(1)
  })

  it('releases and deducts guarantee balances with audit trace', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'violation_deposit',
        amount: 2000,
        reason: 'violation deposit freeze'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const guaranteeId = createResponse.json().data.id as string

    const deductResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'deduct',
        amount: 300,
        remark: 'traffic ticket'
      }
    })

    expect(deductResponse.statusCode).toBe(200)
    expect(deductResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: guaranteeId,
        action: 'deduct',
        status: 'partially_deducted',
        amount: 2000,
        frozenAmount: 1700,
        deductedAmount: 300,
        releasedAmount: 0,
        operationRemark: 'traffic ticket'
      })
    })

    const releaseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'release',
        amount: 1700,
        remark: 'remaining guarantee released'
      }
    })

    expect(releaseResponse.statusCode).toBe(200)
    expect(releaseResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: guaranteeId,
        action: 'release',
        status: 'deducted',
        frozenAmount: 0,
        deductedAmount: 300,
        releasedAmount: 1700,
        operationRemark: 'remaining guarantee released'
      })
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'finance',
        action: {
          in: ['finance.guarantee.deduct', 'finance.guarantee.release']
        },
        targetType: 'order_guarantee_ledger',
        targetId: guaranteeId
      }
    })

    expect(auditCount).toBe(2)
  })

  it('rejects guarantee actions above frozen balance and on closed ledgers', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/guarantees',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        orderNo: ORDER_NO,
        guaranteeType: 'rental_deposit',
        amount: 500,
        reason: 'small rental deposit'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    const guaranteeId = createResponse.json().data.id as string

    const excessiveResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'deduct',
        amount: 501,
        remark: 'too much'
      }
    })

    expect(excessiveResponse.statusCode).toBe(409)
    expect(excessiveResponse.json()).toMatchObject({
      code: 409,
      data: null
    })

    const releaseResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'release',
        amount: 500,
        remark: 'release all'
      }
    })

    expect(releaseResponse.statusCode).toBe(200)
    expect(releaseResponse.json().data.status).toBe('released')

    const closedResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/finance/guarantees/${guaranteeId}/action`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'deduct',
        amount: 1,
        remark: 'closed'
      }
    })

    expect(closedResponse.statusCode).toBe(409)
    expect(closedResponse.json()).toMatchObject({
      code: 409,
      data: null
    })
  })
  it('rejects production channel callbacks when the channel secret is not configured', async () => {
    const payload = {
      eventId: 'DDR54-PROD-MISSING-SECRET',
      orderNo: ORDER_NO,
      amount: 240000
    }
    const previousSecret = process.env.FINANCE_PAYMENT_CALLBACK_SECRET
    const previousGenericSecret = process.env.FINANCE_CHANNEL_CALLBACK_SECRET
    delete process.env.FINANCE_PAYMENT_CALLBACK_SECRET
    delete process.env.FINANCE_CHANNEL_CALLBACK_SECRET

    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/channel-callback-jobs/verify',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'payment',
        businessType: 'payment_success',
        mode: 'production',
        externalEventId: 'DDR54-PROD-MISSING-SECRET',
        payload,
        headers: {
          'x-channel-signature': signProductionCallback(payload, 'not-configured')
        },
        maxRetries: 2
      }
    })

    if (previousSecret === undefined) {
      delete process.env.FINANCE_PAYMENT_CALLBACK_SECRET
    } else {
      process.env.FINANCE_PAYMENT_CALLBACK_SECRET = previousSecret
    }
    if (previousGenericSecret === undefined) {
      delete process.env.FINANCE_CHANNEL_CALLBACK_SECRET
    } else {
      process.env.FINANCE_CHANNEL_CALLBACK_SECRET = previousGenericSecret
    }

    expect(response.statusCode).toBe(503)
    expect(response.json()).toMatchObject({
      code: 503,
      message: expect.stringContaining('secret is not configured'),
      data: expect.objectContaining({
        channel: 'payment',
        mode: 'production',
        externalEventId: 'DDR54-PROD-MISSING-SECRET',
        signatureStatus: 'failed',
        processingStatus: 'retry_scheduled',
        failureReason: expect.stringContaining('secret is not configured'),
        retryCount: 1,
        nextRetryAt: expect.any(String)
      })
    })
  })

  it('defaults channel callbacks without explicit mode to production verification', async () => {
    const payload = {
      eventId: 'DDR54-PROD-DEFAULT-MODE',
      orderNo: ORDER_NO,
      amount: 240000
    }
    const previousPaymentSecret = process.env.FINANCE_PAYMENT_CALLBACK_SECRET
    const previousGenericSecret = process.env.FINANCE_CHANNEL_CALLBACK_SECRET
    delete process.env.FINANCE_PAYMENT_CALLBACK_SECRET
    delete process.env.FINANCE_CHANNEL_CALLBACK_SECRET

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/admin/v1/finance/channel-callback-jobs/verify',
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          channel: 'payment',
          businessType: 'payment_success',
          externalEventId: 'DDR54-PROD-DEFAULT-MODE',
          payload,
          headers: {
            'x-channel-signature': signProductionCallback(payload, 'not-configured')
          }
        }
      })

      expect(response.statusCode).toBe(503)
      expect(response.json()).toMatchObject({
        code: 503,
        message: expect.stringContaining('secret is not configured'),
        data: expect.objectContaining({
          channel: 'payment',
          mode: 'production',
          externalEventId: 'DDR54-PROD-DEFAULT-MODE',
          signatureStatus: 'failed',
          processingStatus: 'retry_scheduled',
          failureReason: expect.stringContaining('secret is not configured')
        })
      })
    } finally {
      if (previousPaymentSecret === undefined) {
        delete process.env.FINANCE_PAYMENT_CALLBACK_SECRET
      } else {
        process.env.FINANCE_PAYMENT_CALLBACK_SECRET = previousPaymentSecret
      }
      if (previousGenericSecret === undefined) {
        delete process.env.FINANCE_CHANNEL_CALLBACK_SECRET
      } else {
        process.env.FINANCE_CHANNEL_CALLBACK_SECRET = previousGenericSecret
      }
    }
  })

  it('accepts production signatures built from canonical payload key order', async () => {
    const secret = 'DDR54-CANONICAL-PROD-SECRET'
    const signedPayload = {
      eventId: 'DDR54-PROD-CANONICAL-PAYLOAD',
      details: {
        orderNo: ORDER_NO,
        amount: 240000
      },
      lines: [
        {
          sku: 'rent',
          amount: 240000
        }
      ]
    }
    const callbackPayload = {
      lines: [
        {
          amount: 240000,
          sku: 'rent'
        }
      ],
      details: {
        amount: 240000,
        orderNo: ORDER_NO
      },
      eventId: 'DDR54-PROD-CANONICAL-PAYLOAD'
    }
    const previousSecret = process.env.FINANCE_PAYMENT_CALLBACK_SECRET
    process.env.FINANCE_PAYMENT_CALLBACK_SECRET = secret

    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/admin/v1/finance/channel-callback-jobs/verify',
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          channel: 'payment',
          businessType: 'payment_success',
          mode: 'production',
          externalEventId: 'DDR54-PROD-CANONICAL-PAYLOAD',
          payload: callbackPayload,
          headers: {
            'x-channel-signature': signProductionCallback(signedPayload, secret)
          }
        }
      })

      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({
        code: 0,
        data: expect.objectContaining({
          channel: 'payment',
          mode: 'production',
          externalEventId: 'DDR54-PROD-CANONICAL-PAYLOAD',
          signatureStatus: 'verified',
          processingStatus: 'processed',
          verification: expect.objectContaining({
            ok: true,
            mode: 'production'
          })
        })
      })
    } finally {
      if (previousSecret === undefined) {
        delete process.env.FINANCE_PAYMENT_CALLBACK_SECRET
      } else {
        process.env.FINANCE_PAYMENT_CALLBACK_SECRET = previousSecret
      }
    }
  })

  it('accepts local mock channel callback signatures and records audit trace', async () => {
    const payload = {
      eventId: 'DDR54-MOCK-PAYMENT-SUCCESS',
      orderNo: ORDER_NO,
      paymentNo: 'PMADMIN001',
      amount: 240000
    }
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/channel-callback-jobs/verify',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'payment',
        businessType: 'payment_success',
        mode: 'mock',
        externalEventId: 'DDR54-MOCK-PAYMENT-SUCCESS',
        payload,
        headers: {
          'x-channel-signature': signMockCallback(payload)
        }
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        channel: 'payment',
        mode: 'mock',
        externalEventId: 'DDR54-MOCK-PAYMENT-SUCCESS',
        signatureStatus: 'verified',
        processingStatus: 'processed',
        retryCount: 0,
        verifiedAt: expect.any(String),
        processedAt: expect.any(String),
        verification: expect.objectContaining({
          ok: true,
          mode: 'mock'
        })
      })
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'finance',
        action: 'finance.channel_callback.verify',
        targetType: 'channel_callback_job',
        targetId: response.json().data.id
      }
    })
    expect(auditCount).toBe(1)
  })

  it('tracks callback failure retries and final failed state through retry endpoint', async () => {
    const payload = {
      eventId: 'DDR54-BANK-FAILED-SIGNATURE',
      orderNo: ORDER_NO,
      amount: 240000
    }
    const verifyResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/finance/channel-callback-jobs/verify',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        channel: 'bank',
        businessType: 'settlement_notice',
        mode: 'mock',
        externalEventId: 'DDR54-BANK-FAILED-SIGNATURE',
        payload,
        headers: {
          'x-channel-signature': 'bad-signature'
        },
        maxRetries: 2
      }
    })

    expect(verifyResponse.statusCode).toBe(200)
    expect(verifyResponse.json()).toMatchObject({
      data: expect.objectContaining({
        signatureStatus: 'failed',
        processingStatus: 'retry_scheduled',
        failureReason: 'mock signature mismatch',
        retryCount: 1,
        maxRetries: 2,
        nextRetryAt: expect.any(String),
        finalFailedAt: null
      })
    })

    const jobId = verifyResponse.json().data.id as string
    const retryResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/finance/channel-callback-jobs/${jobId}/retry`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        reason: 'signature still invalid after channel replay'
      }
    })

    expect(retryResponse.statusCode).toBe(200)
    expect(retryResponse.json()).toMatchObject({
      code: 0,
      data: expect.objectContaining({
        id: jobId,
        retryCount: 2,
        maxRetries: 2,
        processingStatus: 'failed',
        failureReason: 'signature still invalid after channel replay',
        nextRetryAt: null,
        finalFailedAt: expect.any(String)
      })
    })

    const auditCount = await prisma.adminAuditLog.count({
      where: {
        module: 'finance',
        action: {
          in: ['finance.channel_callback.reject', 'finance.channel_callback.final_fail']
        },
        targetType: 'channel_callback_job',
        targetId: jobId
      }
    })
    expect(auditCount).toBe(2)
  })
})
