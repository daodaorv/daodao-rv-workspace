import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { randomUUID } from 'node:crypto'

async function login(app: Awaited<ReturnType<typeof createApp>>, phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode, response.body).toBe(200)
  return response.json().data.token as string
}

describe('商城销售线索分配', () => {
  it('具备预约权限的门店人员只能读取本店预约', async () => {
    const app = await createApp()
    const stores = await app.prisma.store.findMany({ take: 2 })
    const roleCode = `viewing-store-${randomUUID()}`
    const role = await app.prisma.adminRolePermission.create({ data: { roleCode, roleName: '看车接待测试', permissions: ['mall.appointments.manage'] } })
    const { passwordHash } = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
    const account = await app.prisma.account.create({ data: { phone: '13900009689', passwordHash, nickname: '看车接待', userType: 'staff', staffScope: 'store', staffStores: { create: { storeId: stores[0].id } }, roles: [{ id: 30, code: roleCode, name: '看车接待测试', type: 'admin' }, { id: 31, code: 'store_operator', name: '门店人员', type: 'admin' }] } })
    const listings = await Promise.all(stores.map(store => app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '预约范围测试', storeId: store.id, createdById: account.id, media: [], publicSnapshot: {} } })))
    const appointments = await Promise.all(listings.map(listing => app.prisma.vehicleViewingAppointment.create({ data: { accountId: account.id, listingId: listing.id, storeId: listing.storeId, startsAt: new Date(), endsAt: new Date(Date.now() + 3600000), contact: {} } })))
    try {
      const token = await login(app, account.phone)
      expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${token}` }, payload: { storeId: stores[0].id } })).statusCode).toBe(200)
      const response = await app.inject({ method: 'GET', url: '/api/admin/v1/mall/viewing-appointments?pageSize=50', headers: { authorization: `Bearer ${token}` } })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data.items.map((item: any) => item.id)).toContain(appointments[0].id)
      expect(response.json().data.items.map((item: any) => item.id)).not.toContain(appointments[1].id)
      await app.prisma.account.update({ where: { id: account.id }, data: { staffStores: { deleteMany: {} } } })
      const unbound = await app.inject({ method: 'GET', url: '/api/admin/v1/mall/viewing-appointments', headers: { authorization: `Bearer ${token}` } })
      expect(unbound.statusCode, unbound.body).toBe(403)
    } finally {
      await app.prisma.vehicleViewingAppointment.deleteMany({ where: { id: { in: appointments.map(item => item.id) } } })
      await app.prisma.salesListing.deleteMany({ where: { id: { in: listings.map(item => item.id) } } })
      await app.prisma.account.delete({ where: { id: account.id } })
      await app.prisma.adminRolePermission.delete({ where: { roleCode: role.roleCode } })
      await app.close()
    }
  })
  it('分配真实负责人并按版本更新阶段，拒绝陈旧写入和非法跳转', async () => {
    const app = await createApp()
    const admin = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const store = await app.prisma.store.findFirstOrThrow()
    const listing = await app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '线索测试车源', storeId: store.id, media: [], publicSnapshot: {}, createdById: admin.id } })
    const lead = await app.prisma.salesLead.create({ data: { accountId: admin.id, listingId: listing.id } })
    const token = await login(app, admin.phone)
    const headers = { authorization: `Bearer ${token}` }
    try {
      const assign = (assigneeId: string) => app.inject({ method: 'POST', url: `/api/admin/v1/mall/leads/${lead.id}/assign`, headers, payload: { assigneeId, expectedVersion: lead.updatedAt.toISOString(), reason: '分配销售接待' } })
      expect((await assign('missing-assignee')).statusCode).toBe(400)
      const assigned = await assign(admin.id)
      expect(assigned.statusCode, assigned.body).toBe(200)
      expect(assigned.json().data.assigneeId).toBe(admin.id)
      const stage = (status: string, expectedVersion: string) => app.inject({ method: 'POST', url: `/api/admin/v1/mall/leads/${lead.id}/stage`, headers, payload: { status, expectedVersion, reason: '客户已联系' } })
      expect((await stage('contacted', new Date(0).toISOString())).statusCode).toBe(409)
      expect((await stage('won', assigned.json().data.updatedAt)).statusCode).toBe(409)
      const contacted = await stage('contacted', assigned.json().data.updatedAt)
      expect(contacted.statusCode, contacted.body).toBe(200)
      expect(await app.prisma.adminAuditLog.count({ where: { targetId: lead.id, module: 'mall' } })).toBe(2)
    } finally {
      await app.prisma.salesLead.delete({ where: { id: lead.id } })
      await app.prisma.salesListing.delete({ where: { id: listing.id } })
      await app.close()
    }
  })
})
