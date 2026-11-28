import { getMallOfficeScope } from '../routes/mall-office-access.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError } from '../routes/admin-helpers.js'
import { validateViewingSlot } from './mall-viewing-slot-service.js'

export async function registerMallAppointmentActions(app: FastifyInstance) {
  for (const action of ['confirm', 'reschedule', 'result', 'cancel'] as const) {
    app.post(`/v1/mall/viewing-appointments/:id/${action}`, { preHandler: [app.authenticate] }, async request => {
      const scope = await getMallOfficeScope(app, request)
      const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
      const parsed = z.object({ expectedVersion: z.coerce.date(), reason: z.string().trim().min(1).max(300), slotId: z.string().min(1).optional(), status: z.enum(['completed', 'no_show']).optional() }).strict().safeParse(request.body)
      if (!parsed.success) throw createHttpError(400, '请填写操作说明并刷新预约版本')
      const body = parsed.data
      if ((action === 'reschedule') !== Boolean(body.slotId) || (action === 'result') !== Boolean(body.status)) throw createHttpError(400, '预约操作参数不匹配')
      const result = await app.prisma.$transaction(async tx => {
        const initial = await tx.vehicleViewingAppointment.findUnique({ where: { id }, select: { storeId: true } })
        if (!initial) throw createHttpError(404, '看车预约不存在')
        if (scope.type === 'store' && (!scope.storeId || initial.storeId !== scope.storeId)) throw createHttpError(403, '不能操作其他门店预约')
        if (!initial.storeId) throw createHttpError(409, '历史预约尚未核验门店，请先核对关联')
        await acquireTransactionLock(tx, `mall-viewing:${initial.storeId}`)
        await tx.$queryRaw`SELECT \`id\` FROM \`VehicleViewingAppointment\` WHERE \`id\` = ${id} FOR UPDATE`
        const appointment = await tx.vehicleViewingAppointment.findUniqueOrThrow({ where: { id } })
        if (appointment.storeId !== initial.storeId) throw createHttpError(409, '预约门店已变化，请刷新后重试')
        if (appointment.updatedAt.getTime() !== body.expectedVersion.getTime()) throw createHttpError(409, '预约已被其他人员修改，请刷新后重试')
        if (!['requested', 'confirmed'].includes(appointment.status)) throw createHttpError(409, '该预约已结束，不允许继续操作')
        let data: { status: string; slotId?: string; startsAt?: Date; endsAt?: Date }
        if (action === 'reschedule') {
          const { store, slot } = await validateViewingSlot(tx, body.slotId!, appointment.listingId)
          if (store.id !== appointment.storeId) throw createHttpError(409, '改期不能变更预约门店')
          const occupied = await tx.vehicleViewingAppointment.count({ where: { id: { not: id }, storeId: store.id, status: { in: ['requested', 'confirmed'] }, startsAt: { lt: slot.endsAt }, endsAt: { gt: slot.startsAt } } })
          if (occupied >= store.mallViewingCapacity) throw createHttpError(409, '新时段预约已满，原预约保持不变')
          data = { status: 'requested', slotId: slot.id, startsAt: slot.startsAt, endsAt: slot.endsAt }
        } else if (action === 'confirm') {
          if (appointment.status !== 'requested' || appointment.startsAt <= new Date()) throw createHttpError(409, '预约已确认或时段已开始，不能再次确认')
          data = { status: 'confirmed' }
        } else if (action === 'result') {
          if (appointment.status !== 'confirmed' || appointment.startsAt > new Date()) throw createHttpError(409, '请先确认预约，且到预约开始时间后登记结果')
          if (body.status === 'no_show' && appointment.endsAt > new Date()) throw createHttpError(409, '预约结束后才能登记未到店')
          data = { status: body.status! }
        } else data = { status: 'cancelled' }
        const updated = await tx.vehicleViewingAppointment.update({ where: { id }, data })
        const snapshot = (item: typeof appointment) => ({ status: item.status, slotId: item.slotId, startsAt: item.startsAt.toISOString(), endsAt: item.endsAt.toISOString() })
        await tx.adminAuditLog.create({ data: { module: 'mall', action: `mall.appointment.${action}`, actorId: request.user.sub, targetType: 'viewing_appointment', targetId: id, reason: body.reason, before: snapshot(appointment), after: snapshot(updated) } })
        return updated
      })
      return success(result)
    })
  }
}
