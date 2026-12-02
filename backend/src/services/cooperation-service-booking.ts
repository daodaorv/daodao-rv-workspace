import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { createHttpError } from '../routes/admin-helpers.js'
import { requireActiveServiceCatalogItem } from './service-catalog.js'

export const cooperationBookingSchema = z.object({
  requestId: z.string().uuid(),
  orderType: z.enum(['external', 'platform']),
  orderId: z.string().trim().min(1).optional(),
  externalOrderNo: z.string().trim().min(1).max(120).optional(),
  vehicleId: z.string().trim().min(1),
  storeId: z.string().trim().min(1).optional(),
  ruleId: z.string().min(1).optional(),
  services: z.array(z.enum(['handover', 'parking'])).min(1).max(2).refine(services => new Set(services).size === services.length, '服务项目不能重复'),
  expectedStartAt: z.string().datetime({ offset: true }),
  expectedEndAt: z.string().datetime({ offset: true }),
  contactName: z.string().trim().max(60).default(''),
  contactPhone: z.union([z.literal(''), z.string().regex(/^1[3-9]\d{9}$/)]).default(''),
  remark: z.string().trim().max(1000).default('')
}).strict().superRefine((value, context) => {
  const valid = value.orderType === 'platform'
    ? !!value.orderId && !value.externalOrderNo && !!value.storeId
    : !value.orderId && !!value.externalOrderNo
  if (!valid) context.addIssue({ code: 'custom', message: '请选择平台订单或填写外部订单号，两者只能选一种' })
  if (Date.parse(value.expectedEndAt) < Date.parse(value.expectedStartAt)) context.addIssue({ code: 'custom', message: '还车时间不能早于起租时间' })
})

export function requireCooperationExecution() {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true' || process.env.UNIFIED_ACCEPTANCE_ENABLED !== 'true') {
    throw createHttpError(503, '合作服务执行尚未启用')
  }
}

export async function createCooperationBooking(
  tx: Prisma.TransactionClient,
  body: z.output<typeof cooperationBookingSchema>,
  actor: { id: string; source: 'pc' | 'partner'; storeId?: string; partnerId?: string }
) {
  const id = 'cs-' + body.requestId
  await acquireTransactionLock(tx, id)
  const existing = await tx.cooperationServiceOrder.findUnique({ where: { id } })
  const services = [...body.services].sort()
  if (existing) {
    const same = existing.createdById === actor.id && existing.source === actor.source && (!actor.partnerId || existing.partnerId === actor.partnerId)
      && (!actor.storeId || existing.storeId === actor.storeId) && (!body.storeId || existing.storeId === body.storeId)
      && existing.vehicleId === body.vehicleId && existing.orderType === body.orderType && existing.orderId === (body.orderId ?? null)
      && existing.externalOrderNo === (body.externalOrderNo ?? null) && isDeepStrictEqual(existing.services, services)
      && existing.expectedStartAt.getTime() === Date.parse(body.expectedStartAt) && existing.expectedEndAt?.getTime() === Date.parse(body.expectedEndAt)
      && existing.remark === body.remark && (!body.ruleId || existing.ruleId === body.ruleId)
      && (body.orderType === 'platform' || (existing.contactName === body.contactName && existing.contactPhone === body.contactPhone))
    if (!same) throw createHttpError(409, '该提交编号已用于其他资料，请刷新核对')
    return existing
  }
  const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId } })
  if (!vehicle?.licensePlate) throw createHttpError(400, '请选择车辆库中已登记车牌的车辆')
  if (body.orderType === 'external' && (!vehicle.intakeAt || !['partner', 'agency'].includes(vehicle.sourceType)
    || !vehicle.sourceOwnerId || !['available', 'offline'].includes(vehicle.status))) throw createHttpError(400, '请选择合作方已入库且可用的车辆')
  const storeId = body.storeId ?? vehicle.storeId
  if (body.orderType === 'external' && storeId !== vehicle.storeId) throw createHttpError(400, '请选择车辆所属门店')
  if (actor.storeId && actor.storeId !== storeId) throw createHttpError(403, '无权为该门店录入服务')
  const store = await tx.store.findFirst({ where: { id: storeId, status: 'active' }, select: { ownerPartnerId: true } })
  if (!store) throw createHttpError(400, '请选择有效门店')
  const platformOrder = body.orderType === 'platform'
    ? await tx.order.findUnique({ where: { id: body.orderId! }, select: { id: true, vehicleId: true, pickupStoreId: true, returnStoreId: true, contactName: true, contactPhone: true } })
    : null
  if (body.orderType === 'platform' && (!platformOrder || vehicle.id !== platformOrder.vehicleId
    || ![platformOrder.pickupStoreId, platformOrder.returnStoreId].includes(storeId))) throw createHttpError(400, '平台订单与车辆或服务门店不一致')
  const partnerId = body.orderType === 'external' ? vehicle.sourceOwnerId : store.ownerPartnerId
  if (!partnerId || (actor.partnerId && (partnerId !== actor.partnerId || body.orderType !== 'external' || vehicle.storeId !== storeId))) throw createHttpError(403, '车辆或门店未绑定当前合作方')
  await tx.$queryRaw`SELECT id FROM CooperationPartner WHERE id = ${partnerId} FOR UPDATE`
  const partner = await tx.cooperationPartner.findFirst({ where: { id: partnerId, status: 'active', OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId } } }] } })
  if (!partner) throw createHttpError(400, '请先建立适用于该门店的合作方档案')
  if (body.externalOrderNo && await tx.cooperationServiceOrder.findFirst({ where: { partnerId, externalOrderNo: body.externalOrderNo } })) {
    throw createHttpError(409, '该合作方的外部订单号已存在')
  }
  const pricingRule = await tx.cooperationBusinessRule.findFirst({
    where: { ...(body.ruleId ? { id: body.ruleId } : {}), businessType: 'temporary', status: 'approved' },
    orderBy: [{ approvedAt: 'desc' }, { id: 'desc' }]
  })
  if (!pricingRule) throw createHttpError(400, '请先批准取还与停车规则')
  const serviceCode = services.includes('handover') ? 'handover' : 'parking'
  const catalogItem = await requireActiveServiceCatalogItem(tx, serviceCode)
  if (!catalogItem || catalogItem.category !== 'cooperation') throw createHttpError(400, '合作服务项目尚未启用')
  const service = await tx.cooperationServiceOrder.create({ data: {
    id, partnerId, storeId, source: actor.source, orderType: body.orderType,
    orderId: platformOrder?.id, externalOrderNo: body.externalOrderNo, vehicleId: vehicle.id,
    settlementDirection: 'receivable',
    vehicleName: vehicle.name, licensePlate: vehicle.licensePlate, vehicleType: vehicle.vehicleType,
    contactName: platformOrder?.contactName ?? body.contactName, contactPhone: platformOrder?.contactPhone ?? body.contactPhone,
    services, expectedStartAt: new Date(body.expectedStartAt), expectedEndAt: new Date(body.expectedEndAt),
    payer: { kind: 'partner', partnerId, name: partner.entityName },
    partnerSnapshot: { name: partner.name, partnerNo: partner.partnerNo, entityName: partner.entityName },
    ruleId: pricingRule.id, ruleSnapshot: { serviceBooking: true, requiresStorage: body.orderType === 'external', id: pricingRule.id, version: pricingRule.version, config: pricingRule.config },
    serviceCode, serviceCatalogVersion: catalogItem.version, serviceNo: 'CS' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase(),
    remark: body.remark, createdById: actor.id, updatedById: actor.id
  } })
  await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.service.create', actorId: actor.id, targetType: 'cooperation_service', targetId: id, after: { serviceNo: service.serviceNo, partnerId, orderType: body.orderType, services } } })
  return service
}
