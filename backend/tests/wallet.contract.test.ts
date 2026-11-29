import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import bcrypt from 'bcryptjs'

let app: Awaited<ReturnType<typeof createApp>>
let customerAccountId = ''
let accessToken = ''
let adminToken = ''

const WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT = '确认通过提现审核'
const WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT = '确认驳回提现审核'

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

async function cleanupWalletArtifacts(accountId: string) {
  await prisma.walletFundingMovement.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.walletFundingLot.deleteMany({ where: { accountId } }).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletFreezeLedger\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletWithdrawal\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
  await prisma.$executeRawUnsafe(`DELETE FROM \`WalletTransaction\` WHERE \`accountId\` = '${accountId}'`).catch(() => undefined)
}

async function resetWalletBalance(accountId: string, balance = 500000) {
  await prisma.account.update({
    where: { id: accountId },
    data: { balance }
  })
  if (balance > 0) {
    const lot = await prisma.walletFundingLot.create({ data: { accountId, fundingType: 'commission', sourceType: 'wallet_contract_fixture', sourceId: `fixture-${Date.now()}-${Math.random()}`, originalAmount: balance, remainingAmount: balance, refundableAmount: 0, withdrawableAmount: balance, status: 'active' } })
    await prisma.walletFundingMovement.create({ data: { accountId, lotId: lot.id, movementType: 'credit', amount: balance, relatedType: 'wallet_contract_fixture', relatedId: lot.id, description: '钱包合同测试可提现分润' } })
  }
}

async function createWithdrawal(amount = 100) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/wallet/withdraw',
    headers: {
      authorization: `Bearer ${accessToken}`
    },
    payload: {
      amount,
      accountType: 'wechat',
      accountInfo: 'wechat-13800000000',
      paymentPassword: '123456'
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    message: 'success',
    data: {
      id: expect.any(String),
      withdrawalNo: expect.any(String),
      amount,
      accountType: 'wechat',
      accountInfo: 'wechat-13800000000',
      status: 'pending',
      estimatedArrival: '请以实际到账为准'
    }
  })

  return response.json().data as {
    id: string
    withdrawalNo: string
    amount: number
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
  await cleanupWalletArtifacts(customerAccountId)
  await resetWalletBalance(customerAccountId)
  await prisma.account.update({ where: { id: customerAccountId }, data: { paymentPasswordHash: await bcrypt.hash('123456', 4), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null } })
})

afterAll(async () => {
  await cleanupWalletArtifacts(customerAccountId)
  await app.close()
})

describe('wallet contract', () => {
  it('returns an empty personal wallet history and ignores other accounts in the query', async () => {
    const other = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const transaction = await prisma.walletTransaction.create({ data: {
      accountId: other.id, type: 'INCOME', source: 'RECHARGE_ADMIN', status: 'success',
      amount: 100, balanceAfter: 100, description: '独立账号流水'
    } })
    try {
      const response = await app.inject({ method: 'GET', url: `/api/v1/wallet/transactions?accountId=${other.id}`,
        headers: { authorization: `Bearer ${accessToken}` } })
      expect(response.statusCode).toBe(200)
      expect(response.json().data).toMatchObject({ list: [], total: 0, hasMore: false })
    } finally {
      await prisma.walletTransaction.delete({ where: { id: transaction.id } })
    }
  })

  it('serializes competing requests against the same withdrawable balance', async () => {
    const request = () => app.inject({ method: 'POST', url: '/api/v1/wallet/withdraw',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { amount: 3000, paymentPassword: '123456', accountInfo: '提现并发测试', accountType: 'wechat' } })
    const results = await Promise.all([request(), request()])
    expect(results.map(result => result.statusCode).sort()).toEqual([200, 400])
    expect(results.find(result => result.statusCode === 200)?.json().data.status).toBe('pending')
    expect(await prisma.walletWithdrawal.count({ where: { accountId: customerAccountId } })).toBe(1)
    expect((await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId } })).balance).toBe(200000)
  })

  it('rejects a missing or incorrect payment password before creating a withdrawal or freezing funds', async () => {
    const payload = { amount: 100, accountType: 'wechat', accountInfo: 'wechat-13800000000' }
    const headers = { authorization: `Bearer ${accessToken}` }
    const where = { accountId: customerAccountId }
    const lots = await prisma.walletFundingLot.findMany({ where })
    const movements = await prisma.walletFundingMovement.findMany({ where })
    for (const body of [payload, { ...payload, paymentPassword: '654321' }]) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/wallet/withdraw', headers, payload: body })
      if ('paymentPassword' in body) {
        expect(response.statusCode).toBe(404)
        expect(response.json().message).toContain('支付密码不正确')
      } else {
        expect(response.statusCode).toBe(400)
      }
    }
    expect(await prisma.walletWithdrawal.count({ where })).toBe(0)
    expect(await prisma.walletFreezeLedger.count({ where })).toBe(0)
    expect(await prisma.walletTransaction.count({ where })).toBe(0)
    expect(await prisma.walletFundingLot.findMany({ where })).toEqual(lots)
    expect(await prisma.walletFundingMovement.findMany({ where })).toEqual(movements)
    expect((await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId } })).balance).toBe(500000)
  })

  it('rejects a missing or incorrect payment password without reserving a recharge refund', async () => {
    const payment = await prisma.businessOnlinePayment.create({ data: {
      paymentNo: `TEST-RECHARGE-REFUND-${crypto.randomUUID()}`, businessType: 'wallet', businessId: customerAccountId,
      accountId: customerAccountId, amount: 1000, provider: 'wechat', status: 'success', paidAt: new Date()
    } })
    try {
      const lot = await prisma.walletFundingLot.create({ data: {
        accountId: customerAccountId, fundingType: 'recharge_principal', sourceType: 'wallet_recharge', sourceId: payment.id,
        originalAmount: 1000, remainingAmount: 1000, refundableAmount: 1000, withdrawableAmount: 0, status: 'active'
      } })
      const headers = { authorization: `Bearer ${accessToken}`, 'idempotency-key': `password-gate-${payment.id}` }
      const payload = { paymentNo: payment.paymentNo, amount: 10, reason: '测试退款密码拦截' }
      for (const body of [payload, { ...payload, paymentPassword: '654321' }]) {
        const response = await app.inject({ method: 'POST', url: '/api/v1/business-payments/refunds', headers, payload: body })
        expect(response.statusCode).toBe(400)
        if ('paymentPassword' in body) expect(response.json().message).toContain('支付密码不正确')
      }
      expect(await prisma.businessOnlineRefund.count({ where: { paymentId: payment.id } })).toBe(0)
      expect(await prisma.walletFreezeLedger.count({ where: { accountId: customerAccountId } })).toBe(0)
      expect(await prisma.walletFundingLot.findUniqueOrThrow({ where: { id: lot.id } })).toEqual(lot)
      expect(await prisma.walletFundingMovement.count({ where: { lotId: lot.id } })).toBe(0)
      expect(await prisma.walletTransaction.count({ where: { accountId: customerAccountId } })).toBe(0)
      expect((await prisma.account.findUniqueOrThrow({ where: { id: customerAccountId } })).balance).toBe(500000)

      const accepted = await app.inject({ method: 'POST', url: '/api/v1/business-payments/refunds', headers, payload: { ...payload, paymentPassword: '123456' } })
      expect(accepted.statusCode).toBe(200)
      expect(await prisma.businessOnlineRefund.findMany({ where: { paymentId: payment.id } })).toMatchObject([
        { provider: 'wechat', amount: 1000, status: 'PENDING_REVIEW' }
      ])
    } finally {
      await prisma.businessOnlineRefund.deleteMany({ where: { paymentId: payment.id } })
      await prisma.businessOnlinePayment.delete({ where: { id: payment.id } })
    }
  })

  it('creates a pending withdrawal and reflects frozen amount in wallet summary', async () => {
    await createWithdrawal(100)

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
        balance: 4900,
        frozenAmount: 100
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
            source: 'WITHDRAWAL',
            amount: 100,
            status: 'pending'
          })
        ],
        total: 1
      }
    })
  })

  it('includes manual wallet freezes in summary and blocks withdrawals above available balance', async () => {
    await prisma.$executeRawUnsafe(`
      INSERT INTO \`WalletFreezeLedger\` (
        \`id\`, \`freezeNo\`, \`accountId\`, \`freezeType\`, \`status\`, \`amount\`, \`remainingAmount\`,
        \`reason\`, \`operatedById\`, \`createdAt\`, \`updatedAt\`
      ) VALUES (
        'wallet_contract_manual_freeze', 'WFCONTRACT001', '${customerAccountId}', 'risk_review', 'active',
        490000, 490000, 'contract manual freeze', '${customerAccountId}', NOW(3), NOW(3)
      )
    `)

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
      data: {
        balance: 5000,
        manualFrozenAmount: 4900,
        availableBalance: 100,
        frozenAmount: 4900
      }
    })

    const withdrawalResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/wallet/withdraw',
      headers: {
        authorization: `Bearer ${accessToken}`
      },
      payload: {
        amount: 200,
        accountType: 'wechat',
        accountInfo: 'wechat-13800000000'
      }
    })

    expect(withdrawalResponse.statusCode).toBe(400)
    expect(withdrawalResponse.json()).toMatchObject({
      code: 400,
      data: null
    })
  })

  it('allows pc admin to approve a pending withdrawal and reload it from approved list', async () => {
    const withdrawal = await createWithdrawal(100)
    const approveRemark = 'wallet approve review'

    const pendingListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(pendingListResponse.statusCode).toBe(200)
    expect(pendingListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        withdrawals: [
          expect.objectContaining({
            id: withdrawal.id,
            withdrawalNo: withdrawal.withdrawalNo,
            amount: 100,
            status: 'pending',
            accountType: 'wechat',
            accountInfo: 'wechat-13800000000'
          })
        ]
      }
    })

    const reviewResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/wallet/withdrawals/${withdrawal.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: approveRemark,
        secondConfirmText: WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
      }
    })

    const reviewPayload = reviewResponse.json()

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: withdrawal.id,
        withdrawalNo: withdrawal.withdrawalNo,
        action: 'approve',
        status: 'approved',
        reviewRemark: approveRemark
      }
    })

    const approvedListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/wallet/withdrawals?status=approved&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(approvedListResponse.statusCode).toBe(200)
    expect(approvedListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        withdrawals: [
          expect.objectContaining({
            id: withdrawal.id,
            withdrawalNo: withdrawal.withdrawalNo,
            status: 'approved',
            reviewRemark: reviewPayload.data.reviewRemark,
            reviewedAt: expect.any(String)
          })
        ]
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
        balance: 4900,
        frozenAmount: 0
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        action: 'wallet.withdrawal.approve',
        targetType: 'wallet_withdrawal',
        targetId: withdrawal.id
      },
      orderBy: {
        createdAt: 'desc'
      }
    })

    expect(auditLog).toMatchObject({
      module: 'wallet',
      reason: approveRemark
    })
    expect(auditLog?.before).toMatchObject({
      status: 'pending',
      withdrawalNo: withdrawal.withdrawalNo
    })
    expect(auditLog?.after).toMatchObject({
      status: 'approved',
      withdrawalNo: withdrawal.withdrawalNo
    })
    expect(auditLog?.metadata).toMatchObject({
      withdrawalNo: withdrawal.withdrawalNo,
      action: 'approve',
      highRiskSecondConfirm: true,
      secondConfirmText: WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT
    })
  })

  it('allows pc admin to reject a pending withdrawal and reload it from rejected list', async () => {
    const withdrawal = await createWithdrawal(100)
    const rejectRemark = 'wallet reject review'

    const reviewResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/wallet/withdrawals/${withdrawal.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'reject',
        remark: rejectRemark,
        secondConfirmText: WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
      }
    })

    const reviewPayload = reviewResponse.json()

    expect(reviewResponse.statusCode).toBe(200)
    expect(reviewPayload).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        id: withdrawal.id,
        withdrawalNo: withdrawal.withdrawalNo,
        action: 'reject',
        status: 'rejected',
        reviewRemark: rejectRemark,
        restoredAmount: 100
      }
    })

    const rejectedListResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/wallet/withdrawals?status=rejected&page=1&pageSize=20',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(rejectedListResponse.statusCode).toBe(200)
    expect(rejectedListResponse.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
        withdrawals: [
          expect.objectContaining({
            id: withdrawal.id,
            withdrawalNo: withdrawal.withdrawalNo,
            status: 'rejected',
            reviewRemark: reviewPayload.data.reviewRemark,
            reviewedAt: expect.any(String)
          })
        ]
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
        balance: 5000,
        frozenAmount: 0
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
        list: expect.arrayContaining([
          expect.objectContaining({
            type: 'EXPENSE',
            source: 'WITHDRAWAL',
            amount: 100,
            status: 'rejected'
          }),
          expect.objectContaining({
            type: 'INCOME',
            source: 'REFUND',
            amount: 100,
            status: 'success'
          })
        ])
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        action: 'wallet.withdrawal.reject',
        targetType: 'wallet_withdrawal',
        targetId: withdrawal.id
      },
      orderBy: {
        createdAt: 'desc'
      }
    })

    expect(auditLog).toMatchObject({
      module: 'wallet',
      reason: rejectRemark
    })
    expect(auditLog?.before).toMatchObject({
      status: 'pending',
      withdrawalNo: withdrawal.withdrawalNo
    })
    expect(auditLog?.after).toMatchObject({
      status: 'rejected',
      withdrawalNo: withdrawal.withdrawalNo
    })
    expect(auditLog?.metadata).toMatchObject({
      withdrawalNo: withdrawal.withdrawalNo,
      action: 'reject',
      highRiskSecondConfirm: true,
      secondConfirmText: WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT
    })
  })

  it('rejects wallet withdrawal review before mutation when second confirmation text mismatches', async () => {
    const withdrawal = await createWithdrawal(100)

    const reviewResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/wallet/withdrawals/${withdrawal.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'wrong second confirm',
        secondConfirmText: '确认提现'
      }
    })

    expect(reviewResponse.statusCode).toBe(400)
    expect(reviewResponse.json()).toMatchObject({
      code: 400,
      message: 'wallet withdrawal second confirmation mismatch',
      data: null
    })

    const storedWithdrawal = await prisma.walletWithdrawal.findUniqueOrThrow({
      where: { id: withdrawal.id }
    })
    expect(storedWithdrawal.status).toBe('pending')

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
      data: {
        balance: 4900,
        frozenAmount: 100
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        targetType: 'wallet_withdrawal',
        targetId: withdrawal.id
      }
    })
    expect(auditLog).toBeNull()
  })
})
