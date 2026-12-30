import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import { expect } from 'vitest'

export async function salesStaff(app: FastifyInstance, codes = ['finance_admin']) {
  const roles = codes.map((code, i) => ({ id: i + 100, code, type: 'admin', name: '销售测试角色' }))
  const staff = await app.prisma.account.create({ data: { phone: `sales-${randomUUID()}`, passwordHash: 'unused', nickname: '销售测试员工', roles, userType: 'staff', staffScope: 'headquarters' } })
  const session = await app.prisma.session.create({ data: { accountId: staff.id, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 3600000) } })
  const authorization = `Bearer ${app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'staff', sessionId: session.id, roles })}`
  return { id: staff.id, authorization, async remove() {
    await app.prisma.session.deleteMany({ where: { accountId: staff.id } })
    await app.prisma.account.delete({ where: { id: staff.id } })
  } }
}

export async function salesFinance(app: FastifyInstance) {
  const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(name).toMatch(/^daodao_test_run_[a-f0-9]{24}$/)
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.json().data.databaseName).toBe(name)
  const cashier = await salesStaff(app)
  const reviewer = await salesStaff(app)
  return {
    payment: cashier.authorization, complete: cashier.authorization, refund: reviewer.authorization,
    async remove() { await cashier.remove(); await reviewer.remove() }
  }
}
