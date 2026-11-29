import { describe, expect, it } from 'vitest'
import { resetPaymentPassword, setPaymentPassword, validatePaymentPassword, verifyPaymentPassword } from '../src/services/payment-password-service.js'

function fakeDb() {
  const rows = new Map<string, any>([['a1', { paymentPasswordHash: null, paymentPasswordFailedAttempts: 0, paymentPasswordLockedUntil: null }]])
  return {
    account: {
      findUnique: async ({ where: { id } }: any) => rows.get(id) ?? null,
      update: async ({ where: { id }, data }: any) => { const next = { ...rows.get(id), ...data }; rows.set(id, next); return { id } },
      updateMany: async ({ where: { id, ...expected }, data }: any) => {
        const row = rows.get(id)
        if (!row || Object.entries(expected).some(([key, value]) => row[key] !== value)) return { count: 0 }
        rows.set(id, { ...row, ...data })
        return { count: 1 }
      }
    },
    rows
  }
}

describe('支付密码服务', () => {
  it('重置已有支付密码并解除锁定', async () => {
    const db = fakeDb()
    await setPaymentPassword(db as any, 'a1', '123456')
    db.rows.get('a1').paymentPasswordLockedUntil = new Date(Date.now() + 60_000)
    await expect(setPaymentPassword(db as any, 'a1', '654321')).rejects.toThrow('原支付密码不正确')
    await resetPaymentPassword(db as any, 'a1', '654321')
    await expect(verifyPaymentPassword(db as any, 'a1', '654321')).resolves.toBe(true)
    await expect(verifyPaymentPassword(db as any, 'a1', '123456')).rejects.toThrow('支付密码不正确')
  })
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

  it('并发输错三次也会锁定账号', async () => {
    const db = fakeDb()
    await setPaymentPassword(db as any, 'a1', '123456')
    const attempts = await Promise.allSettled(
      Array.from({ length: 3 }, () => verifyPaymentPassword(db as any, 'a1', '000000'))
    )
    expect(attempts.every(result => result.status === 'rejected')).toBe(true)
    await expect(verifyPaymentPassword(db as any, 'a1', '123456')).rejects.toThrow('已锁定')
  })

  it('修改支付密码与付款共用失败计数和锁定状态', async () => {
    const db = fakeDb()
    await setPaymentPassword(db as any, 'a1', '123456')
    await Promise.allSettled(Array.from({ length: 3 }, () => setPaymentPassword(db as any, 'a1', '654321', '000000')))
    await expect(setPaymentPassword(db as any, 'a1', '654321', '123456')).rejects.toThrow('已锁定')
    await expect(verifyPaymentPassword(db as any, 'a1', '123456')).rejects.toThrow('已锁定')
  })

  it('支付密码首次设置和短信重置均拒绝过期的并发写入', async () => {
    const db = fakeDb()
    for (const operation of [setPaymentPassword, resetPaymentPassword]) {
      const results = await Promise.allSettled([
        operation(db as any, 'a1', '111111'),
        operation(db as any, 'a1', '222222')
      ])
      expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
      expect(results.find(result => result.status === 'rejected')).toMatchObject({
        reason: { message: '支付密码更新冲突，请重试' }
      })
    }
  })

})
