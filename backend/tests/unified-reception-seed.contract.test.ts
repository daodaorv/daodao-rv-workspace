import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const source = readFileSync(resolve(import.meta.dirname, '../prisma/seed.ts'), 'utf8')

describe('unified reception demo seed boundary', () => {
  it('is development/test only and marks channel fixtures as simulated', () => {
    expect(source).toContain("if (!['development', 'test'].includes(runtime)) return")
    expect(source).toContain("channel: 'wechat_demo'")
    expect(source).toContain("channel: 'alipay_demo'")
    expect(source).toContain("simulated: true")
    expect(source).toContain("orderNo: 'DDRECEPTIONDEMO001'")
    expect(source).toContain("update: { status: 'pending_payment', actualAmount: 0 }")
    expect(source).toContain("status: 'pending_payment', totalAmount: 340000, actualAmount: 0")
    expect(source).toContain('await seedUnifiedReceptionDemo(customer.id, pcAdmin.id)')
  })
})
