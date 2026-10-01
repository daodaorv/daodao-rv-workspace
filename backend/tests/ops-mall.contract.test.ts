import { describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { createApp } from '../src/app.js'

it('现场人员只读取本人门店的分配预约并登记真实到店结果', async () => {
  const app = await createApp()
  const stores = await app.prisma.store.findMany({ take: 2 })
  const staff = await app.prisma.account.create({ data: { phone: `mall-ops-${randomUUID()}`, nickname: '看车接待', avatar: '', passwordHash: 'unused', userType: 'mobile_admin', adminStoreId: stores[0].id, roles: [] } })
  const listing = await app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '现场预约', storeId: stores[0].id, media: [], publicSnapshot: {}, createdById: staff.id } })
  const lead = await app.prisma.salesLead.create({ data: { accountId: staff.id, assigneeId: staff.id, listingId: listing.id } })
  const appointment = await app.prisma.vehicleViewingAppointment.create({ data: { accountId: staff.id, leadId: lead.id, listingId: listing.id, storeId: stores[0].id, startsAt: new Date(Date.now()-7200000), endsAt: new Date(Date.now()-3600000), contact: {}, status: 'confirmed' } })
  const token = app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'mobile_admin', roles: [] })
  const headers = { authorization: `Bearer ${token}` }
  try {
    const admin = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const adminToken = app.jwt.sign({ sub: admin.id, phone: admin.phone, userType: 'pc_admin', roles: [] })
    const assignees = await app.inject({ method: 'GET', url: `/api/admin/v1/mall/leads/${lead.id}/assignees`, headers: { authorization: `Bearer ${adminToken}` } })
    expect(assignees.statusCode, assignees.body).toBe(200)
    expect(assignees.json().data.map((item: any)=>item.id)).toContain(staff.id)
    const list = await app.inject({ method: 'GET', url: '/api/ops/v1/mall/appointments', headers })
    expect(list.statusCode, list.body).toBe(200)
    expect(list.json().data.items.map((item: any)=>item.id)).toContain(appointment.id)
    await app.prisma.account.update({ where: { id: staff.id }, data: { adminStoreId: stores[1].id } })
    const cross = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/appointments/${appointment.id}/result`, headers, payload: { status: 'completed', expectedVersion: appointment.updatedAt.toISOString(), reason: '到店核验' } })
    expect(cross.statusCode).toBe(404)
    await app.prisma.account.update({ where: { id: staff.id }, data: { adminStoreId: stores[0].id } })
    await app.prisma.salesLead.update({ where: { id: lead.id }, data: { assigneeId: null } })
    expect((await app.inject({ method: 'GET', url: '/api/ops/v1/mall/appointments', headers })).json().data.items).toEqual([])
    await app.prisma.salesLead.update({ where: { id: lead.id }, data: { assigneeId: staff.id } })
    const result = await app.inject({ method: 'POST', url: `/api/ops/v1/mall/appointments/${appointment.id}/result`, headers, payload: { status: 'completed', expectedVersion: appointment.updatedAt.toISOString(), reason: '已完成现场看车' } })
    expect(result.statusCode, result.body).toBe(200)
    expect(result.json().data.status).toBe('completed')
    expect(result.json().data.contact).toBeUndefined()
    expect(result.json().data.accountId).toBeUndefined()
  } finally {
    await app.prisma.vehicleViewingAppointment.delete({ where: { id: appointment.id } })
    await app.prisma.salesLead.delete({ where: { id: lead.id } })
    await app.prisma.salesListing.delete({ where: { id: listing.id } })
    await app.prisma.account.delete({ where: { id: staff.id } })
    await app.close()
  }
})
