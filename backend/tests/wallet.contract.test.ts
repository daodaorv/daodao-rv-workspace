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
      estimatedArrival: expect.any(String)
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
