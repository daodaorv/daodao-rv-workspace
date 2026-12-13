import { randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { createHttpError } from '../routes/admin-helpers.js'
import { requireActiveServiceCatalogItem } from './service-catalog.js'
import { requireLegacyHandoffCreation } from './handoff-cutover.js'

export const cooperationBookingSchema = z.object({
  requestId: z.string().uuid(),
  externalOrderNo: z.string().trim().min(1).max(120),
  vehicleId: z.string().trim().min(1).optional(),
  licensePlate: z.string().trim().min(2).max(30).regex(/^[\p{L}\p{N}-]+$/u).transform(value => value.toUpperCase()).optional(),
  disposition: z.enum(['return_to_partner', 'intake_to_store']).optional(),
  storeId: z.string().trim().min(1),
  services: z.array(z.enum(['handover', 'parking'])).min(1).max(2).refine(services => new Set(services).size === services.length, '服务项目不能重复'),
  expectedStartAt: z.string().datetime({ offset: true }),
  expectedEndAt: z.string().datetime({ offset: true }),
  contactName: z.string().trim().min(1).max(60),
  contactPhone: z.string().regex(/^1[3-9]\d{9}$/)
}).strict().superRefine((value, context) => {
  const valid = value.vehicleId
    ? !value.licensePlate && !value.disposition
    : !!value.licensePlate && !!value.disposition
  if (!valid) context.addIssue({ code: 'custom', message: '请选择库内车辆，或填写库外车辆牌照及处置方式' })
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
  actor: { id: string; partnerId: string }
) {
  const { storeId } = body
  const partnerId = actor.partnerId
  await tx.$queryRaw`SELECT id FROM CooperationPartner WHERE id = ${partnerId} FOR UPDATE`
  const binding = await tx.cooperationPartnerAccountBinding.findUnique({
    where: { accountId: actor.id },
    include: {
      account: { select: { status: true } },
      partner: { include: { stores: { select: { storeId: true } } } }
    }
  })
  if (!binding || binding.status !== 'active' || binding.account.status !== 'active' ||
    binding.partnerId !== partnerId || binding.partner.status !== 'active') throw createHttpError(403, '当前账号未绑定有效合作方')
  const partner = binding.partner
  if (partner.storeScopeMode !== 'all_stores' && !partner.stores.some(store => store.storeId === storeId)) {
    throw createHttpError(403, '所选门店超出合作方档案适用范围')
  }
  const store = await tx.store.findFirst({ where: { id: storeId, status: 'active' }, select: { id: true } })
  if (!store) throw createHttpError(400, '请选择有效门店')
  const id = 'cs-' + body.requestId
  await acquireTransactionLock(tx, id)
  const existing = await tx.cooperationServiceOrder.findUnique({ where: { id } })
  const services = [...body.services].sort()
  const vehicleCase = body.vehicleId ? 'in_library' : 'outside_library'
  if (existing) {
    const snapshot = z.object({ vehicleCase: z.string(), disposition: z.string().nullable() }).safeParse(existing.ruleSnapshot)
    const same = snapshot.success && snapshot.data.vehicleCase === vehicleCase && snapshot.data.disposition === (body.disposition ?? null)
      && existing.createdById === actor.id && existing.source === 'partner' && existing.partnerId === partnerId && existing.storeId === storeId
      && (body.vehicleId ? existing.vehicleId === body.vehicleId : existing.licensePlate === body.licensePlate)
      && existing.externalOrderNo === body.externalOrderNo && isDeepStrictEqual(existing.services, services)
      && existing.expectedStartAt.getTime() === Date.parse(body.expectedStartAt) && existing.expectedEndAt?.getTime() === Date.parse(body.expectedEndAt)
      && existing.contactName === body.contactName && existing.contactPhone === body.contactPhone
    if (!same) throw createHttpError(409, '该提交编号已用于其他资料，请刷新核对')
    return existing
  }
  requireLegacyHandoffCreation({storeId, payerPartnerId: partnerId})
  const vehicle = body.vehicleId ? await tx.vehicle.findFirst({ where: { id: body.vehicleId, ...bookingVehicleWhere(storeId) } }) : null
  if (body.vehicleId && !vehicle) throw createHttpError(400, '请选择执行门店车辆库中已登记车牌的车辆')
  if (body.licensePlate && await tx.vehicle.findUnique({ where: { licensePlate: body.licensePlate }, select: { id: true } })) {
    throw createHttpError(400, '该牌照已登记在车辆库，请核对车辆来源')
  }
  if (await tx.cooperationServiceOrder.findFirst({ where: { partnerId, externalOrderNo: body.externalOrderNo } })) {
    throw createHttpError(409, '该合作方的合作商订单号已存在')
  }
  const pricingRule = await tx.cooperationBusinessRule.findFirst({
    where: { businessType: 'temporary', status: 'approved' },
    orderBy: [{ approvedAt: 'desc' }, { id: 'desc' }]
  })
  if (!pricingRule) throw createHttpError(400, '请先批准取还与停车规则')
  const serviceCode = services.includes('handover') ? 'handover' : 'parking'
  const catalogItems = await Promise.all(services.map(code => requireActiveServiceCatalogItem(tx, code)))
  const catalogItem = catalogItems.find(item => item?.serviceCode === serviceCode)
  if (!catalogItem || catalogItems.some(item => item?.category !== 'cooperation')) throw createHttpError(400, '合作服务项目尚未启用')
  const service = await tx.cooperationServiceOrder.create({ data: {
    id, partnerId, storeId, source: 'partner', orderType: 'external',
    externalOrderNo: body.externalOrderNo, vehicleId: vehicle?.id ?? null,
    settlementDirection: 'receivable',
    vehicleName: vehicle?.name ?? '库外车', licensePlate: body.licensePlate ?? vehicle?.licensePlate ?? '', vehicleType: vehicle?.vehicleType ?? 'unknown',
    contactName: body.contactName, contactPhone: body.contactPhone,
    services, expectedStartAt: new Date(body.expectedStartAt), expectedEndAt: new Date(body.expectedEndAt),
    payer: { kind: 'partner', partnerId, name: partner.entityName },
    partnerSnapshot: { name: partner.name, partnerNo: partner.partnerNo, entityName: partner.entityName },
    ruleId: pricingRule.id, ruleSnapshot: { serviceBooking: true, vehicleCase, disposition: body.disposition ?? null, id: pricingRule.id, version: pricingRule.version, config: pricingRule.config },
    serviceCode, serviceCatalogVersion: catalogItem.version, serviceNo: 'CS' + randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase(),
    createdById: actor.id, updatedById: actor.id
  } })
  await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.service.create', actorId: actor.id, targetType: 'cooperation_service', targetId: id, after: { serviceNo: service.serviceNo, partnerId, orderType: 'external', services } } })
  return service
}

export function bookingVehicleWhere(storeId: string): Prisma.VehicleWhereInput {
  return { storeId, status: { not: 'retired' }, licensePlate: { not: null }, NOT: { licensePlate: '' } }
}

export function bookingStatusFilter(status: string): Prisma.StringFilter | string {
  if (status === 'pending') return { in: ['pending', 'confirmed'] }
  if (status === 'in_progress') return { in: ['in_progress', 'pending_intake'] }
  return status
}
