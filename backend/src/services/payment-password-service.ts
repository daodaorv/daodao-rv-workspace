import type { PrismaClient, Prisma } from '@prisma/client'
import { hashPassword, verifyPassword } from '../lib/auth.js'

const MAX_ATTEMPTS = 3
const LOCK_MS = 30 * 60 * 1000
const paymentPasswordError = (message: string) => Object.assign(new Error(message), { statusCode: 409 })

export function validatePaymentPassword(value: string) { return /^\d{6}$/.test(value) }

export async function setPaymentPassword(db: PrismaClient | Prisma.TransactionClient, accountId: string, password: string, oldPassword?: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  const account = await db.account.findUnique({ where: { id: accountId }, select: { paymentPasswordHash: true } })
  if (!account) throw paymentPasswordError('账号不存在')
  if (account.paymentPasswordHash && (!oldPassword || !(await verifyPassword(oldPassword, account.paymentPasswordHash)))) throw paymentPasswordError('原支付密码不正确')
  return db.account.update({ where: { id: accountId }, data: { paymentPasswordHash: await hashPassword(password), paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null }, select: { id: true } })
}

export async function verifyPaymentPassword(db: PrismaClient | Prisma.TransactionClient, accountId: string, password: string) {
  if (!validatePaymentPassword(password)) throw paymentPasswordError('支付密码必须为6位数字')
  const account = await db.account.findUnique({ where: { id: accountId }, select: { paymentPasswordHash: true, paymentPasswordFailedAttempts: true, paymentPasswordLockedUntil: true } })
  if (!account?.paymentPasswordHash) throw paymentPasswordError('请先设置支付密码')
  if (account.paymentPasswordLockedUntil && account.paymentPasswordLockedUntil > new Date()) throw paymentPasswordError('支付密码已锁定，请稍后重试或通过短信重置')
  if (await verifyPassword(password, account.paymentPasswordHash)) { if (account.paymentPasswordFailedAttempts) await db.account.update({ where: { id: accountId }, data: { paymentPasswordFailedAttempts: 0 } }); return true }
  const attempts = account.paymentPasswordFailedAttempts + 1
  const updated = await db.account.updateMany({ where: { id: accountId, paymentPasswordFailedAttempts: account.paymentPasswordFailedAttempts }, data: { paymentPasswordFailedAttempts: attempts >= MAX_ATTEMPTS ? 0 : attempts, paymentPasswordLockedUntil: attempts >= MAX_ATTEMPTS ? new Date(Date.now() + LOCK_MS) : null } })
  if (updated.count === 0) throw paymentPasswordError('支付密码验证冲突，请重试')
  throw paymentPasswordError(attempts >= MAX_ATTEMPTS ? '支付密码连续错误3次，已锁定30分钟' : '支付密码不正确')
}
