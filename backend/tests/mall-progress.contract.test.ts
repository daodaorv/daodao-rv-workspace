import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'

it('商城三类进度按本人隔离，卖车只返回展示字段，取消不可跨账号', async () => {
  const app = await createApp()
  try {
    const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
    expect(name).toMatch(/^daodao_test_run_[a-f0-9]{24}$/)
    const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
    expect(identity.statusCode).toBe(200)
    expect(identity.json().data.databaseName).toBe(name)
    console.info('商城本人进度写前核名', name)
    const password = 'Passw0rd!'
    const passwordHash = await hashPassword(password)
    const users = []
    for (const phone of ['13800564961', '13800564962']) {
      const account = await app.prisma.account.create({ data: { phone, passwordHash, userType: 'customer', nickname: '商城隔离测试', roles: [] } })
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password } })
      expect(login.statusCode).toBe(200)
      const headers = { authorization: `Bearer ${login.json().data.token}` }
      const accountId = account.id
      const lead = await app.prisma.salesLead.create({ data: { accountId, message: '本人咨询' } })
      const appointment = await app.prisma.vehicleViewingAppointment.create({ data: {
        accountId, leadId: lead.id, listingId: randomUUID(), startsAt: new Date(), endsAt: new Date(Date.now() + 3600000), contact: { phone }
      } })
      const sell = await app.inject({ method: 'POST', url: '/api/v1/mall/sell-applications', headers,
        payload: { brandModelText: '测试车辆', contact: { phone }, vehicleInfo: { description: '非公开资料' } } })
      expect(sell.statusCode).toBe(200)
      users.push({ headers, lead, appointment, application: sell.json().data })
    }
    const base = '/api/v1/mall/me/'
    for (const path of ['leads', 'viewing-appointments', 'sell-applications']) {
      expect((await app.inject({ url: base + path })).statusCode).toBe(401)
    }
    for (const [index, user] of users.entries()) {
      const { headers, lead, appointment, application } = user
      const list = async (path: string) => {
        const response = await app.inject({ url: base + path, headers })
        expect(response.statusCode).toBe(200)
        return response.json().data
      }
      expect(await list('leads')).toEqual([expect.objectContaining({ id: lead.id })])
      expect(await list('viewing-appointments')).toEqual([expect.objectContaining({ id: appointment.id, status: 'requested' })])
      expect(await list('sell-applications')).toEqual([{ id: application.id, status: 'submitted', createdAt: application.createdAt }])
      const other = users[1 - index].appointment.id
      const forbidden = await app.inject({ method: 'POST', url: `${base}viewing-appointments/${other}/cancel`, headers })
      expect(forbidden.statusCode).toBe(404)
      expect((await app.prisma.vehicleViewingAppointment.findUniqueOrThrow({ where: { id: other } })).status).toBe('requested')
    }
    for (const { appointment, headers } of users) {
      for (let i = 0; i < 2; i++) {
        const response = await app.inject({ method: 'POST', url: `${base}viewing-appointments/${appointment.id}/cancel`, headers })
        expect(response.statusCode).toBe(200)
        expect(response.json().data.status).toBe('cancelled')
      }
    }
  } finally { await app.close() }
})
