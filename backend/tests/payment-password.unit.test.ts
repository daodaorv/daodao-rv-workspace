import { describe, expect, it } from 'vitest'
import { setPaymentPassword, validatePaymentPassword, verifyPaymentPassword } from '../src/services/payment-password-service.js'

function fakeDb() {
  const rows = new Map<string, any>([['a1', { paymentPasswordHash: null, paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null }]])
  return {
    account: {
      findUnique: async ({ where: { id } }: any) => rows.get(id) ?? null,
      update: async ({ where: { id }, data }: any) => { const next = { ...rows.get(id), ...data }; rows.set(id, next); return { id } }
      ,updateMany: async ({ where: { id, paymentPasswordFailedAttempts }, data }: any) => {
        const row = rows.get(id)
        if (!row || row.paymentPasswordFailedAttempts !== paymentPasswordFailedAttempts) return { count: 0 }
        rows.set(id, { ...row, ...data })
        return { count: 1 }
      }
    },
    rows
  }
}

describe('支付密码服务', () => {
  it('只接受6位数字', () => {
    expect(validatePaymentPassword('123456')).toBe(true)
    expect(validatePaymentPassword('12345')).toBe(false)
    expect(validatePaymentPassword('12345a')).toBe(false)
  })

  it('设置后可校验，连续三次错误后锁定', async () => {
    const db = fakeDb()
    await setPaymentPassword(db as any, 'a1', '123456')
    await expect(verifyPaymentPassword(db as any, 'a1', '000000')).rejects.toThrow('支付密码不正确')
    await expect(verifyPaymentPassword(db as any, 'a1', '000000')).rejects.toThrow('支付密码不正确')
    await expect(verifyPaymentPassword(db as any, 'a1', '000000')).rejects.toThrow('锁定30分钟')
    await expect(verifyPaymentPassword(db as any, 'a1', '123456')).rejects.toThrow('已锁定')
  })
})
