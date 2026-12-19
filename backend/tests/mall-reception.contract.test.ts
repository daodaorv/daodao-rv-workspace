import { issueTestCustomerToken } from './helpers/customer-session.js'
import { expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'

it('concurrent mall inquiries reuse one bound customer identity and preserve independent reception and sales stages', async () => {
  const app = await createApp()
  const identity = await app.inject({method:'GET',url:'/ready/identity',headers:{'x-isolated-test-token':process.env.ISOLATED_TEST_TOKEN}})
  const target = new URL(process.env.DATABASE_URL!).pathname.slice(1)
  expect(target).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(target)
  const account = await app.prisma.account.create({ data: { phone: `mall-customer-${randomUUID()}`, passwordHash: 'unused', nickname: '商城接待测试', userType: 'customer', roles: [] } })
  const token = await issueTestCustomerToken(app, account.id)
  try {
    const submit = () => app.inject({ method: 'POST', url: '/api/v1/mall/leads', headers: { authorization: `Bearer ${token}` }, payload: { message: '咨询新车车型预售' } })
    const responses = await Promise.all([submit(), submit()])
    expect(responses.map(item => item.statusCode)).toEqual([200, 200])
    const identities = await app.prisma.customerIdentity.findMany({ where: { accountId: account.id } })
    expect(identities).toHaveLength(1)
    const leads = await app.prisma.salesLead.findMany({ where: { accountId: account.id }, include: { inquiry: { include: { conversation: true } } } })
    expect(leads).toHaveLength(2)
    for (const lead of leads) {
      expect(lead.customerIdentityId).toBe(identities[0].id)
      expect(lead.status).toBe('new')
      expect(lead.inquiry?.status).toBe('collecting')
      expect(lead.inquiry?.type).toBe('vehicle_sale')
      expect(lead.inquiry?.conversation.customerIdentityId).toBe(identities[0].id)
    }
    expect(responses[0].json().data.customerIdentityId).toBeUndefined()
    await app.prisma.customerIdentity.update({ where: { id: identities[0].id }, data: { channel: 'manual', externalId: `confirmed-identity-${account.id}` } })
    const subsequent = await submit()
    expect(subsequent.statusCode).toBe(200)
    expect(await app.prisma.customerIdentity.count({ where: { accountId: account.id } })).toBe(2)
    const next = await app.prisma.salesLead.findUniqueOrThrow({ where: { id: subsequent.json().data.id },include:{customerIdentity:true,inquiry:{include:{conversation:true}}} })
    expect(next.customerIdentity?.channel).toBe('account')
    expect(next.inquiry?.conversation).toMatchObject({source:'mall',replyMode:'internal'})
  } finally {
    await app.prisma.salesLead.deleteMany({ where: { accountId: account.id } })
    await app.prisma.conversation.deleteMany({ where: { customerIdentity: { accountId: account.id } } })
    await app.prisma.customerIdentity.deleteMany({ where: { accountId: account.id } })
    await app.prisma.account.delete({ where: { id: account.id } })
    await app.close()
  }
})
