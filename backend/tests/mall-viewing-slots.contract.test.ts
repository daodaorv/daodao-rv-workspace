import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { viewingIntervals } from '../src/services/mall-viewing-slot-service.js'
import { randomUUID } from 'node:crypto'

describe('商城门店看车时段', () => {
  it('按北京时间与2小时提前量生成时段，不生成营业结束后的时段', () => {
    const intervals = viewingIntervals('09:00-18:00', new Date('2026-10-01T00:00:00Z'))
    expect(intervals[0].startsAt.toISOString()).toBe('2026-10-01T02:00:00.000Z')
    expect(intervals[0].endsAt.toISOString()).toBe('2026-10-01T03:00:00.000Z')
    expect(intervals.some(slot => slot.startsAt.toISOString() === '2026-10-01T01:00:00.000Z')).toBe(false)
    expect(intervals.some(slot => slot.startsAt.toISOString() === '2026-10-01T10:00:00.000Z')).toBe(false)
    expect(() => viewingIntervals('09:00-09:00')).toThrow('跨日预约')
  })
  it('生成营业时段并按共享容量拒绝并发超额、取消后释放', async () => {
    const app = await createApp()
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const { cityId } = await app.prisma.store.findFirstOrThrow({ select: { cityId: true } })
    const store = await app.prisma.store.create({ data: { id: `viewing-${randomUUID()}`, cityId, name: '看车容量测试门店', address: '测试地址', phone: '13800000000', latitude: 31, longitude: 121, businessHours: '09:00-18:00', mallViewingCapacity: 1, images: [], facilities: [], services: [] } })
    const listing = await app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '时段测试', storeId: store.id, status: 'published', media: [], publicSnapshot: {}, createdById: account.id } })
    const secondListing = await app.prisma.salesListing.create({ data: { listingType: 'new_preorder', title: '同门店第二车源', storeId: store.id, status: 'published', media: [], publicSnapshot: {}, createdById: account.id } })
    try {
      const login = async (phone: string) => {
        const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
        expect(response.statusCode, response.body).toBe(200)
        return { authorization: `Bearer ${response.json().data.token}` }
      }
      const headers = await login('13800000000')
      const staffHeaders = await login(account.phone)
      const response = await app.inject({ method: 'GET', url: `/api/v1/mall/listings/${listing.id}/viewing-slots` })
      expect(response.statusCode, response.body).toBe(200)
      const slots = response.json().data.items
      expect(slots.length).toBeGreaterThan(0)
      for (const slot of slots) {
        expect(Date.parse(slot.endsAt) - Date.parse(slot.startsAt)).toBe(3600000)
        expect(Date.parse(slot.startsAt)).toBeGreaterThanOrEqual(Date.now() + 7200000 - 5000)
        expect(slot.capacity).toBe(1)
      }
      const payload = { listingId: listing.id, slotId: slots[0].id, idempotencyKey: randomUUID(), contact: {} }
      const book = () => app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...payload, idempotencyKey: randomUUID() } })
      const bookings = await Promise.all([book(), book()])
      expect(bookings.map(result => result.statusCode).sort()).toEqual([200, 409])
      const appointment = bookings.find(result => result.statusCode === 200)!.json().data
      expect(appointment.slotId).toBe(slots[0].id)
      const idempotentPayload = { listingId: listing.id, slotId: slots[1].id, idempotencyKey: randomUUID(), contact: { name: '预约客户' } }
      const repeat = () => app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: idempotentPayload })
      const repeated = await Promise.all([repeat(), repeat()])
      expect(repeated.map(result => result.statusCode)).toEqual([200, 200])
      expect(repeated[0].json().data.id).toBe(repeated[1].json().data.id)
      expect(await app.prisma.vehicleViewingAppointment.count({ where: { listingId: listing.id, slotId: slots[1].id } })).toBe(1)
      const changed = await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...idempotentPayload, slotId: slots[2].id } })
      expect(changed.statusCode, changed.body).toBe(409)
      const current = repeated[0].json().data
      const confirm = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/viewing-appointments/${current.id}/confirm`, headers: staffHeaders, payload: { expectedVersion: current.updatedAt, reason: '门店已确认' } })
      expect(confirm.statusCode, confirm.body).toBe(200)
      expect(confirm.json().data.status).toBe('confirmed')
      const move = (slotId: string, expectedVersion: string) => app.inject({ method: 'POST', url: `/api/admin/v1/mall/viewing-appointments/${current.id}/reschedule`, headers: staffHeaders, payload: { slotId, expectedVersion, reason: '客户调整时间' } })
      expect((await move(slots[0].id, confirm.json().data.updatedAt)).statusCode).toBe(409)
      expect((await app.prisma.vehicleViewingAppointment.findUniqueOrThrow({ where: { id: current.id } })).slotId).toBe(slots[1].id)
      expect((await move(slots[2].id, new Date(0).toISOString())).statusCode).toBe(409)
      const moved = await move(slots[2].id, confirm.json().data.updatedAt)
      expect(moved.statusCode, moved.body).toBe(200)
      expect(moved.json().data.slotId).toBe(slots[2].id)
      expect(moved.json().data.status).toBe('requested')
      const early = await app.inject({ method: 'POST', url: `/api/admin/v1/mall/viewing-appointments/${current.id}/result`, headers: staffHeaders, payload: { expectedVersion: moved.json().data.updatedAt, reason: '未到时间不能确认结果', status: 'completed' } })
      expect(early.statusCode, early.body).toBe(409)
      expect(await app.prisma.adminAuditLog.count({ where: { targetId: current.id, targetType: 'viewing_appointment' } })).toBe(2)
      const after = await app.inject({ method: 'GET', url: `/api/v1/mall/listings/${listing.id}/viewing-slots` })
      expect(after.json().data.items.find((item: any) => item.id === slots[0].id).remaining).toBe(0)
      expect((await app.inject({ method: 'POST', url: `/api/v1/mall/me/viewing-appointments/${appointment.id}/cancel`, headers })).statusCode).toBe(200)
      expect((await book()).statusCode).toBe(200)
      const configurationUrl = `/api/admin/v1/stores/${store.id}/configuration`
      const configured = await app.inject({ method: 'PATCH', url: configurationUrl, headers: staffHeaders, payload: { mallViewingCapacity: 2, reason: '两位接待人员' } })
      expect(configured.statusCode, configured.body).toBe(200)
      const sharedCapacity = await Promise.all([listing.id, secondListing.id, secondListing.id].map(listingId => app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { listingId, slotId: slots[3].id, idempotencyKey: randomUUID(), contact: {} } })))
      expect(sharedCapacity.map(result => result.statusCode).sort()).toEqual([200, 200, 409])
      const reduce = await app.inject({ method: 'PATCH', url: configurationUrl, headers: staffHeaders, payload: { mallViewingCapacity: 1, reason: '不能降低已有占用容量' } })
      expect(reduce.statusCode, reduce.body).toBe(409)
      const staleStart = Date.now() + 1800000
      const stale = await app.prisma.mallViewingSlot.create({ data: { storeId: store.id, startsAt: new Date(staleStart), endsAt: new Date(staleStart + 3600000) } })
      expect((await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...payload, slotId: stale.id } })).statusCode).toBe(409)
      expect((await app.inject({ method: 'POST', url: '/api/v1/mall/viewing-appointments', headers, payload: { ...payload, slotId: 'missing-slot' } })).statusCode).toBe(400)
      await app.prisma.mallViewingSlot.delete({ where: { id: stale.id } })
      await app.prisma.store.update({ where: { id: store.id }, data: { businessHours: '未确认营业时间' } })
      expect((await app.inject({ method: 'GET', url: `/api/v1/mall/listings/${listing.id}/viewing-slots` })).statusCode).toBe(409)
    } finally {
      await app.prisma.vehicleViewingAppointment.deleteMany({ where: { listingId: { in: [listing.id, secondListing.id] } } })
      await app.prisma.salesLead.deleteMany({ where: { listingId: { in: [listing.id, secondListing.id] } } })
      await app.prisma.salesListing.deleteMany({ where: { id: { in: [listing.id, secondListing.id] } } })
      await app.prisma.mallViewingSlot.deleteMany({ where: { storeId: store.id } })
      await app.prisma.store.delete({ where: { id: store.id } })
      await app.close()
    }
  })
})
