import type { PrismaClient, Prisma } from '@prisma/client'
import { hashPassword, verifyPassword } from '../lib/auth.js'
import { createBusinessHttpError } from '../lib/http-error.js'

const MAX_ATTEMPTS = 3
const LOCK_MS = 30 * 60 * 1000
const paymentPasswordError = (message: string) => createBusinessHttpError(409, message)

export function validatePaymentPassword(value: string) { return /^\d{6}$/.test(value) }

export async function setPaymentPassword(db: PrismaClient | Prisma.TransactionClient, accountId: string, password: string, oldPassword?: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  const account = await db.account.findUnique({ where: { id: accountId }, select: { paymentPasswordHash: true } })
  if (!account) throw paymentPasswordError('账号不存在')
  if (account.paymentPasswordHash && (!oldPassword || !(await verifyPassword(oldPassword, account.paymentPasswordHash)))) throw paymentPasswordError('原支付密码不正确')
  return resetPaymentPassword(db, accountId, password)
}

export async function resetPaymentPassword(db: PrismaClient | Prisma.TransactionClient, accountId: string, password: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  return db.account.update({ where: { id: accountId }, data: { paymentPasswordHash: await hashPassword(password), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null }, select: { id: true } })
}

export async function verifyPaymentPassword(db: PrismaClient | Prisma.TransactionClient, accountId: string, password: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  for (let attempt = 0; attempt < MAX_ATTEMPTS + 1; attempt++) {
    const account = await db.account.findUnique({
      where: { id: accountId },
      select: { paymentPasswordHash: true, paymentPasswordFailedAttempts: true, paymentPasswordLockedUntil: true }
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
