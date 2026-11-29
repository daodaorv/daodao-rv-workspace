import type { PrismaClient, Prisma } from '@prisma/client'
import { hashPassword, verifyPassword } from '../lib/auth.js'
import { createBusinessHttpError } from '../lib/http-error.js'

const MAX_ATTEMPTS = 3
const LOCK_MS = 30 * 60 * 1000
const paymentPasswordError = (message: string) => createBusinessHttpError(409, message)

export function validatePaymentPassword(value: string) { return /^\d{6}$/.test(value) }

const passwordState = { paymentPasswordHash: true, paymentPasswordFailedAttempts: true, paymentPasswordLockedUntil: true } as const
type PaymentPasswordDb = PrismaClient | Prisma.TransactionClient

async function replacePaymentPassword(
  db: PaymentPasswordDb,
  accountId: string,
  password: string,
  expected: Prisma.AccountGetPayload<{ select: typeof passwordState }>
) {
  const updated = await db.account.updateMany({
    where: { id: accountId, ...expected },
    data: { paymentPasswordHash: await hashPassword(password), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null }
  })
  if (!updated.count) throw paymentPasswordError('支付密码更新冲突，请重试')
  return { id: accountId }
}

export async function setPaymentPassword(db: PaymentPasswordDb, accountId: string, password: string, oldPassword?: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  const account = await db.account.findUnique({ where: { id: accountId }, select: passwordState })
  if (!account) throw paymentPasswordError('账号不存在')
  if (!account.paymentPasswordHash) return replacePaymentPassword(db, accountId, password, account)
  if (!oldPassword) throw paymentPasswordError('原支付密码不正确')
  await verifyPaymentPassword(db, accountId, oldPassword)
  return replacePaymentPassword(db, accountId, password, {
    paymentPasswordHash: account.paymentPasswordHash,
    paymentPasswordFailedAttempts: 0,
    paymentPasswordLockedUntil: null
  })
}

export async function resetPaymentPassword(db: PaymentPasswordDb, accountId: string, password: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  const account = await db.account.findUnique({ where: { id: accountId }, select: passwordState })
  if (!account) throw paymentPasswordError('账号不存在')
  return replacePaymentPassword(db, accountId, password, account)
}

export async function verifyPaymentPassword(db: PrismaClient | Prisma.TransactionClient, accountId: string, password: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  for (let attempt = 0; attempt < MAX_ATTEMPTS + 1; attempt++) {
    const account = await db.account.findUnique({
      where: { id: accountId },
      select: passwordState
    })
    if (!account?.paymentPasswordHash) throw paymentPasswordError('请先设置支付密码')
    if (account.paymentPasswordLockedUntil && account.paymentPasswordLockedUntil > new Date()) {
      throw paymentPasswordError('支付密码已锁定，请稍后重试或通过短信重置')
    }
    const valid = await verifyPassword(password, account.paymentPasswordHash)
    if (valid && account.paymentPasswordFailedAttempts === 0 && account.paymentPasswordLockedUntil === null) {
      return true
    }
    const failures = valid ? 0 : account.paymentPasswordFailedAttempts + 1
    const lock = failures >= MAX_ATTEMPTS
    const updated = await db.account.updateMany({
      where: { id: accountId, ...account },
      data: {
        paymentPasswordFailedAttempts: lock ? 0 : failures,
        paymentPasswordLockedUntil: lock ? new Date(Date.now() + LOCK_MS) : null
      }
    })
    if (!updated.count) continue
    if (valid) return true
    throw paymentPasswordError(lock ? '支付密码连续错误3次，已锁定30分钟' : '支付密码不正确')
  }
  throw paymentPasswordError('支付密码验证冲突，请重试')
}
