import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError as error } from '../lib/http-error.js'
import { recordEvent } from './enterprise-guarantee-events.js'

const observation = 30 * 86400000
export const requestKey = z.string().trim().min(8).max(100)
const date = z.string().datetime({ offset: true })
export const evidenceSchema = z
  .object({
    idempotencyKey: requestKey,
    guaranteeType: z.enum(['vehicle', 'traffic']),
    recordNo: z.string().trim().min(1).max(160),
    checkedAt: date,
    disputesClosed: z.boolean(),
    returnedAt: date.optional()
  })
  .strict()
const returnStore = { select: { returnStoreId: true } } as const

// Planned pickup times are not proof of handover. Use the latest recorded departure.
const orderEvidence = {
  select: {
    createdAt: true,
    returnStoreId: true,
    status: true,
    cancellationSettlement: { select: { id: true } },
    fulfillmentTasks: {
      where: { taskType: { in: ['pickup', 'return'] } },
      select: { taskType: true, completedAt: true }
    },
    statusLogs: {
      where: { status: { in: ['in_use', 'completed', 'settled_pending_payment'] } },
      select: { status: true, createdAt: true }
    },
    handoffServiceOrder: {
      select: {
        lines: {
          where: { revision: { trigger: 'pickup' }, status: 'completed' },
          select: { completedAt: true }
        }
      }
    }
  }
} satisfies Prisma.OrderDefaultArgs

function earliestReturn(sub: {
  createdAt: Date
  order: Prisma.OrderGetPayload<typeof orderEvidence> | null
}) {
  const order = sub.order
  if (!order) return +sub.createdAt
  let lower = Math.max(+sub.createdAt, +order.createdAt)
  for (const task of order.fulfillmentTasks)
    if (task.taskType === 'pickup' && task.completedAt) lower = Math.max(lower, +task.completedAt)
  for (const log of order.statusLogs) if (log.status === 'in_use') lower = Math.max(lower, +log.createdAt)
  for (const line of order.handoffServiceOrder?.lines ?? [])
    if (line.completedAt) lower = Math.max(lower, +line.completedAt)
  return lower
}

export async function saveEvidence(
  db: PrismaClient,
  actor: { id: string; storeId: string },
  id: string,
  input: z.infer<typeof evidenceSchema>
) {
  const sub = await db.enterpriseRentalSubOrder.findUnique({
    where: { id },
    select: {
      masterOrderId: true,
      order: returnStore,
      masterOrder: { select: { enterpriseRequest: returnStore } }
    }
  })
  if (!sub || (sub.order ?? sub.masterOrder.enterpriseRequest)?.returnStoreId !== actor.storeId)
    throw error(404, '本店无此子单')
  return recordEvent(
    db,
    sub.masterOrderId,
    actor,
    { ...input, action: 'evidence', target: id },
    { subOrderId: id },
    async (tx) => {
      const current = await tx.enterpriseRentalSubOrder.findUnique({
        where: { id },
        include: { order: orderEvidence, masterOrder: { select: { enterpriseRequest: returnStore } } }
      })
      if (
        !current ||
        current.masterOrderId !== sub.masterOrderId ||
        (current.order ?? current.masterOrder.enterpriseRequest)?.returnStoreId !== actor.storeId
      )
        throw error(404, '本店无此子单')
      if (current.status !== 'fulfilled') throw error(409, '仅已履约子单可登记凭证')
      const pool = await tx.enterpriseGuaranteeLedger.findUnique({
        where: { poolKey: `${sub.masterOrderId}:${input.guaranteeType}` }
      })
      if (!pool || pool.version < 1) throw error(409, '该类保证金不存在或需人工核对')
      if (pool.status === 'settled')
        return { id, manualReview: true, message: '保证金已结清，迟报转人工处理' }
      if (!['held', 'partially_deducted'].includes(pool.status)) throw error(409, '该保证金尚未交款')
      const returned = input.returnedAt ? new Date(input.returnedAt) : current.actualReturnedAt
      const checked = new Date(input.checkedAt)
      if (
        !returned ||
        +returned < earliestReturn(current) ||
        returned > checked ||
        checked.getTime() > Date.now() ||
        (current.actualReturnedAt && +returned !== +current.actualReturnedAt)
      )
        throw error(409, '请核对实际还车及查验时间，已登记还车时间不可改写')
      if (input.guaranteeType === 'traffic' && +checked < +returned + observation)
        throw error(409, '官方交管终查须在实际还车满三十日后进行')
      // recordEvent holds the master lock. Read and compare only after acquiring it.
      const previous = input.guaranteeType === 'vehicle' ? current.vehicleEvidence : current.trafficEvidence
      if (previous !== null && !(+checked > Date.parse(String((previous as Prisma.JsonObject).checkedAt))))
        throw error(409, '查验时间须晚于本池已登记的凭证，请核对后重新提交')
      const evidence = {
        recordNo: input.recordNo,
        checkedAt: checked.toISOString(),
        disputesClosed: input.disputesClosed,
        storeId: actor.storeId,
        actorId: actor.id
      }
      await tx.enterpriseRentalSubOrder.update({
        where: { id },
        data: {
          actualReturnedAt: returned,
          ...(input.guaranteeType === 'vehicle'
            ? { vehicleEvidence: evidence }
            : { trafficEvidence: evidence })
        }
      })
      await tx.enterpriseGuaranteeLedger.update({
        where: { id: pool.id },
        data: { version: { increment: 1 } }
      })
      return { id, guaranteeType: input.guaranteeType, manualReview: false }
    }
  )
}

export async function settlementBlockers(tx: Prisma.TransactionClient, masterOrderId: string, type: string) {
  const subs = await tx.enterpriseRentalSubOrder.findMany({
    where: { masterOrderId },
    select: {
      createdAt: true,
      subOrderNo: true,
      status: true,
      actualReturnedAt: true,
      vehicleEvidence: true,
      trafficEvidence: true,
      masterOrder: { select: { enterpriseRequest: returnStore } },
      order: orderEvidence
    }
  })
  if (!subs.length) return ['缺少子单记录']
  const reasons: string[] = []
  for (const sub of subs) {
    const order = sub.order
    if (
      sub.status === 'cancelled' &&
      order?.status === 'cancelled' &&
      order.cancellationSettlement &&
      !order.fulfillmentTasks.length &&
      !order.statusLogs.length &&
      !order.handoffServiceOrder?.lines.length &&
      !sub.actualReturnedAt &&
      !sub.vehicleEvidence &&
      !sub.trafficEvidence
    )
      continue
    const record = (
      type === 'vehicle' ? sub.vehicleEvidence : sub.trafficEvidence
    ) as Prisma.JsonObject | null
    const store = (order ?? sub.masterOrder.enterpriseRequest)?.returnStoreId
    const due = Number(sub.actualReturnedAt) + (type === 'traffic' ? observation : 0)
    const checked = Date.parse(String(record?.checkedAt))
    let reason = ''
    if (sub.status !== 'fulfilled' || !sub.actualReturnedAt) reason = '缺少实际还车或完整免验证据'
    else if (+sub.actualReturnedAt < earliestReturn(sub)) reason = '实际还车早于建单或交车记录，请人工核对'
    else if (due > Date.now()) reason = '实际还车未满三十日'
    else if (
      !record?.recordNo ||
      !record.actorId ||
      !store ||
      record.storeId !== store ||
      !(checked >= due && checked <= Date.now())
    )
      reason = type === 'vehicle' ? '缺少验车记录' : '缺少官方交管终查记录'
    else if (record.disputesClosed !== true) reason = '争议尚未结案'
    if (reason) reasons.push(`${sub.subOrderNo}：${reason}`)
  }
  return reasons
}
