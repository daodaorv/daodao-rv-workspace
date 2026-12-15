import { cooperationPhoneRequired, hasMainlandMobile, mainlandMobilePattern } from '../lib/business-phone.js'
import { rentalStaffStore } from '../services/rental-handoff-scope.js'
import { guardParkingEntry } from '../services/handoff-parking-guard.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { parkingQuoteFromSnapshot, isHandoverPair, isParkingOnly, isCooperationBooking, hasHandoverService, hasParkingService, readCooperationVehicleCase, completeCooperationParkingAcceptance, cooperationExecutionReady, cooperationVehicleLockId, frozenHandoverAmount } from '../services/cooperation-parking.js'
import { readExcludedCommissionFees } from '../services/commission-fee-snapshot.js'
import { cooperationBillTotals } from '../services/cooperation-finance.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'
import { BusinessHttpError } from '../lib/http-error.js'

type Audience = 'admin' | 'ops' | 'customer'
function serviceIdFrom(params: unknown) {
  const parsed = z.object({ id: z.string().min(1).max(100) }).safeParse(params)
  if (!parsed.success) throw createHttpError(400, '服务单编号无效')
  return parsed.data
}
function enabled() {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true' || process.env.UNIFIED_ACCEPTANCE_ENABLED !== 'true') throw createHttpError(503, '合作服务执行尚未启用')
}
async function whereFor(app: FastifyInstance, request: FastifyRequest, audience: Audience): Promise<Prisma.CooperationServiceOrderWhereInput> {
  enabled()
  const actor = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { status: true, userType: true, adminStoreId: true, phone: true } })
  if (!actor || actor.status !== 'active' || actor.userType !== request.user.userType) throw createHttpError(403, '账号已停用或身份已变化，请重新登录')
  if (audience === 'admin') {
    const scope = await getAdminDataScope(app, request)
    return scope.type === 'platform' ? {} : { storeId: scope.storeId ?? '__denied__' }
  }
  if (audience === 'ops') {
    if (request.user.userType !== 'staff') throw createHttpError(403, '仅现场员工可操作')
    const storeId = await rentalStaffStore(app.prisma, request.user.sub, request.user.sessionId)
    if (!storeId) throw createHttpError(403, '请选择有权限的办理门店')
    return { assigneeId: request.user.sub, storeId }
  }
  if (request.user.userType !== 'customer') throw createHttpError(403, '请使用被授权的客户账号')
  if (!hasMainlandMobile(actor.phone)) throw createHttpError(403, cooperationPhoneRequired)
  return { signerAccountId: request.user.sub }
}
const include = { bill: true, parking: true, order: { select: { orderNo: true } }, partner: { select: { name: true } }, store: { select: { name: true } }, tasks: { orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }], include: { acceptance: { select: { status: true, version: true } } } }, assignedStaff: { select: { nickname: true } } } satisfies Prisma.CooperationServiceOrderInclude
type Service = Prisma.CooperationServiceOrderGetPayload<{ include: typeof include }>
function payload(service: Service, audience: Audience) {
  const parking = service.parking
  const billingStatus=service.bill?cooperationBillTotals(service.bill).status:'pending_reconciliation'
  return {
    id: service.id, serviceNo: service.serviceNo, status: service.status, version: service.version,
    vehicleName: service.vehicleName, licensePlate: service.licensePlate, storeId: service.storeId,
    storeName: service.store.name, ...readCooperationVehicleCase(service.ruleSnapshot),
    ...(audience !== 'customer' ? { contactName: service.contactName, contactPhone: service.contactPhone } : {}),
    vehicleId: service.vehicleId, externalOrderNo: service.externalOrderNo, platformOrderNo: service.order?.orderNo ?? null,
    partnerName: service.partner.name, services: service.services,
    assigneeName: service.assignedStaff?.nickname ?? null,
    expectedStartAt: service.expectedStartAt, expectedEndAt: service.expectedEndAt,
    serviceMode: hasHandoverService(service.services) ? (hasParkingService(service.services) ? 'combined' : 'handover_pair') : 'parking',
    ...(audience === 'admin' && hasHandoverService(service.services) ? { handover: { amountCents: service.handoverAmountCents, chargedAt: service.handoverChargedAt, unit: 'pickup_return_pair', billingStatus: service.handoverAmountCents === null ? 'awaiting_acceptance' : billingStatus } } : {}),
    tasks: service.tasks.map(task => ({ id: task.id, taskNo: task.taskNo, action: task.taskType, status: task.status, acceptanceStatus: task.acceptance?.status ?? null })),
    parking: parking ? {
      enteredAt: parking.enteredAt, exitedAt: parking.exitedAt,
      ...(audience === 'admin' ? { days: parking.days, amountCents: parking.amountCents, dateDetails: parking.dateDetails, billingStatus: !parking.exitedAt ? 'accruing' : service.status === 'completed' ? billingStatus : 'awaiting_acceptance' } : {})
    } : null
  }
}

export async function registerCooperationParkingRoutes(app: FastifyInstance, audience: Audience) {
  // 独立执行视图避免给现场人员、签署人暴露后台分润或付款主体资料。
  app.get('/v1/cooperation/parking-services', { preHandler: [app.authenticate] }, async request => {
    const scope = await whereFor(app, request, audience)
    const parsed = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1),
      stage: z.enum(['pickup', 'return', 'pending', 'in_progress', 'pending_partner_handover', 'completed']).optional(),
      partnerApplication: z.enum(['true', 'false']).optional() }).safeParse(request.query)
    if (!parsed.success) throw createHttpError(400, '分页参数无效')
    const query = parsed.data
    const pickupCompleted = { taskType: { in: ['cooperation_pickup', 'cooperation_intake'] }, status: 'completed' }
    const stages: Record<NonNullable<typeof query.stage>, Prisma.CooperationServiceOrderWhereInput> = {
      pickup: { status: { in: ['confirmed', 'in_progress'] }, tasks: { none: pickupCompleted } },
      return: { status: 'in_progress', tasks: { some: pickupCompleted } },
      pending: { status: 'confirmed' }, in_progress: { status: { in: ['in_progress', 'pending_intake'] } },
      pending_partner_handover: { status: 'pending_partner_handover' }, completed: { status: 'completed' }
    }
    let visibility = scope
    if (audience === 'ops' && typeof scope.storeId === 'string' && (!query.stage || query.stage === 'in_progress')) {
      const intakeScope = await vehicleStaffScope(app, request).catch(error => {
        if (error instanceof BusinessHttpError && error.statusCode === 403) return null
        throw error
      })
      if (intakeScope) visibility = { OR: [scope, { ...intakeScope.where, storeId: scope.storeId, status: 'pending_intake' }] }
    }
    const where: Prisma.CooperationServiceOrderWhereInput = { AND: [visibility,
      ...(query.partnerApplication === 'true' ? [{ orderType: 'external', OR: ['in_library', 'outside_library'].map(vehicleCase => ({ ruleSnapshot: { path: '$.vehicleCase', equals: vehicleCase } })) }] : []),
      query.stage ? stages[query.stage] : { status: { in: ['confirmed', 'in_progress', 'pending_intake', 'pending_partner_handover', 'completed'] } }] }
    const [items, total] = await Promise.all([app.prisma.cooperationServiceOrder.findMany({ where, include, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * 20, take: 20 }), app.prisma.cooperationServiceOrder.count({ where })])
    return success({ items: items.map(service => {
      if (audience !== 'ops' || service.assigneeId === request.user.sub) return payload(service, audience)
      const { id, serviceNo, status, version, storeId, licensePlate, externalOrderNo } = service
      return { id, serviceNo, status, version, storeId, licensePlate, externalOrderNo, storeName: service.store.name,
        ...readCooperationVehicleCase(service.ruleSnapshot), services: service.services }
    }), total, page: query.page, pageSize: 20 })
  })
  app.get('/v1/cooperation/parking-services/:id', { preHandler: [app.authenticate] }, async request => {
    const scope = await whereFor(app, request, audience)
    const { id } = serviceIdFrom(request.params)
    const service = await app.prisma.cooperationServiceOrder.findFirst({ where: { AND: [scope, { id }] }, include })
    if (!service) throw createHttpError(404, '服务单不存在')
    return success(payload(service, audience))
  })
  if (audience === 'admin') {
    for (const mode of ['parking', 'handover'] as const) app.post(`/v1/cooperation/services/:id/confirm-${mode}`, { preHandler: [app.authenticate] }, async request => {
      const scope = await whereFor(app, request, audience)
      const { id } = serviceIdFrom(request.params)
      const parsed = z.object({ expectedVersion: z.number().int().positive(), signerPhone: z.string().regex(mainlandMobilePattern), assigneePhone: z.string().regex(mainlandMobilePattern), authorizationRef: z.string().trim().min(5).max(500), checkedAuthorization: z.literal(true) }).strict().safeParse(request.body)
      if (!parsed.success) throw createHttpError(400, '请核验授权材料，填写签署人、现场员工手机号和授权档案编号/保管位置')
      return success(await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\` = ${id} FOR UPDATE`
        const service = await tx.cooperationServiceOrder.findFirst({ where: { AND: [scope, { id }] } })
        if (!service) throw createHttpError(404, '服务单不存在')
        if (service.status !== 'pending' || service.version !== parsed.data.expectedVersion) throw createHttpError(409, '预约已更新，请刷新核对')
        if (!(mode === 'parking' ? isParkingOnly(service.services) : isHandoverPair(service.services) || (isCooperationBooking(service.ruleSnapshot) && hasHandoverService(service.services)))) throw createHttpError(409, '请选择与服务项目对应的确认方式')
        await tx.$queryRaw`SELECT \`id\` FROM \`CooperationPartner\` WHERE \`id\` = ${service.partnerId} FOR UPDATE`
        if (!await tx.cooperationPartner.findFirst({ where: { id: service.partnerId, status: 'active', OR: [{ storeScopeMode: 'all_stores' }, { stores: { some: { storeId: service.storeId } } }] } })) throw createHttpError(409, '合作方已暂停或不再适用该门店，不能确认新业务')
        const signer = await tx.account.findFirst({ where: { phone: parsed.data.signerPhone, userType: 'customer', status: 'active' } })
        const staff = await tx.account.findFirst({ where: { phone: parsed.data.assigneePhone, userType: 'staff', staffScope: 'store', status: 'active', staffStores: { some: { storeId: service.storeId } } } })
        if (!signer || !staff) {
          throw createHttpError(400, '签署人或现场员工账号不可用，或员工不属于该门店')
        }
        const saved = await tx.cooperationServiceOrder.update({ where: { id }, data: { status: 'confirmed', signerAccountId: signer.id, assigneeId: staff.id, authorizationRef: parsed.data.authorizationRef, confirmedAt: new Date(), confirmedById: request.user.sub, updatedById: request.user.sub, version: { increment: 1 } }, include })
        if (service.workOrderId) await tx.serviceWorkOrder.update({ where: { id: service.workOrderId }, data: { status: 'published', assigneeId: staff.id } })
        await tx.adminAuditLog.create({ data: { module: 'cooperation', action: `cooperation.${mode}.confirm`, actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, reason: parsed.data.authorizationRef, after: { signerAccountId: signer.id, assigneeId: staff.id, version: saved.version, checkedAuthorization: true } } })
        return payload(saved, audience)
      }))
    })
  }
  if (audience === 'customer') return
  app.post('/v1/cooperation/parking-services/:id/handover-actions', { preHandler: [app.authenticate] }, async request => {
    const scope = await whereFor(app, request, audience)
    const { id } = serviceIdFrom(request.params)
    const parsed = z.object({ requestId: z.string().uuid(), expectedVersion: z.number().int().positive(), action: z.enum(['pickup','return']), confirmedOnSite: z.literal(true) }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请从服务单确认现场取还车动作，不接受费用或代签字段')
    const body = parsed.data
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const service = await tx.cooperationServiceOrder.findFirst({ where: { AND: [scope, { id }] }, include })
      if (!service) throw createHttpError(404, '服务单不存在')
      if (!isHandoverPair(service.services) && !(isCooperationBooking(service.ruleSnapshot) && hasHandoverService(service.services))) throw createHttpError(409, '此动作仅适用于一组取还车服务')
      const type = 'cooperation_' + body.action
      const previous = service.tasks.find(task => task.taskType === type)
      if (previous?.id === `cht-${id}-${body.requestId}` && previous.createdById === request.user.sub) return payload(service, audience)
      if (previous || service.version !== body.expectedVersion || !service.signerAccountId || !service.assigneeId) throw createHttpError(409, '服务或节点已更新，请刷新核对，不能重复开单')
      if (body.action === 'pickup' ? service.status !== 'confirmed' : service.status !== 'in_progress' || !service.tasks.some(task => task.taskType === 'cooperation_pickup' && task.status === 'completed')) throw createHttpError(409, '请按顺序执行；取车双方确认完成后才能开始还车验收')
      const now = new Date()
      if (body.action === 'return' && isCooperationBooking(service.ruleSnapshot) && hasParkingService(service.services)
        && !service.parking) throw createHttpError(409, '请先记录停车实际入场')
      if (body.action === 'return' && isCooperationBooking(service.ruleSnapshot) && service.expectedEndAt && now < service.expectedEndAt) throw createHttpError(409, '租期结束后才能开始回收验车')
      if (body.action === 'pickup') await reserveCooperationVehicleForExecution(tx, service, now)
      const task = await tx.fulfillmentTask.create({ data: { id: `cht-${id}-${body.requestId}`, taskNo: 'CHT' + randomUUID().replaceAll('-', '').slice(0,18).toUpperCase(), cooperationServiceId: id, taskType: type, status: 'in_progress', assigneeId: service.assigneeId, createdById: request.user.sub, dueAt: now, acceptedAt: now, startedAt: now } })
      await tx.fulfillmentTaskLog.create({ data: { taskId: task.id, action: 'cooperation_handover_' + body.action, operatorId: request.user.sub, metadata: { serviceId: id, requestId: body.requestId, occurredAt: now.toISOString() } } })
      const saved = await tx.cooperationServiceOrder.update({ where: { id }, data: { status: 'in_progress', version: { increment: 1 }, updatedById: request.user.sub }, include })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.handover.' + body.action, actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, after: { taskId: task.id, version: saved.version } } })
      return payload(saved, audience)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }))
  })
  app.post('/v1/cooperation/parking-services/:id/movements', { preHandler: [app.authenticate] }, async request => {
    const scope = await whereFor(app, request, audience)
    const { id } = serviceIdFrom(request.params)
    const parsed = z.object({ requestId: z.string().uuid(), expectedVersion: z.number().int().positive(), action: z.enum(['entry', 'exit']), confirmedPhysicalMovement: z.literal(true) }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请从服务单确认实际进出场；不接受预计时间或费用')
    const body = parsed.data
    try {
      return success(await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`CooperationServiceOrder\` WHERE \`id\` = ${id} FOR UPDATE`
        const service = await tx.cooperationServiceOrder.findFirst({ where: { AND: [scope, { id }] }, include })
        if (!service) throw createHttpError(404, '服务单不存在')
        const combined = isCooperationBooking(service.ruleSnapshot) && hasHandoverService(service.services) && hasParkingService(service.services)
        if (!isParkingOnly(service.services) && !combined) throw createHttpError(409, '该单没有可执行的停车项目')
        const parking = service.parking
        const priorRequest = body.action === 'entry' ? parking?.entryRequestId : parking?.exitRequestId
        const priorActor = body.action === 'entry' ? parking?.enteredById : parking?.exitedById
        if (priorRequest === body.requestId && priorActor === request.user.sub) return payload(service, audience)
        if (service.version !== body.expectedVersion || !service.signerAccountId || !service.assigneeId) throw createHttpError(409, '服务单或执行授权已变化，请刷新')
        const now = new Date()
        const taskType = body.action === 'entry' ? 'cooperation_intake' : 'cooperation_exit'
        if (body.action === 'entry') {
          if ((combined ? service.status !== 'in_progress' : service.status !== 'confirmed') || parking) throw createHttpError(409, '此服务单不能重复入场')
          if (!combined) await reserveCooperationVehicleForExecution(tx, service, now)
          if (process.env.HANDOFF_SERVICES_ENABLED === 'true') await guardParkingEntry(tx, service.licensePlate, 'cooperation')
          await acquireTransactionLock(tx, 'cooperation-parking:' + service.licensePlate)
          if (await tx.cooperationParkingInterval.findFirst({ where: { licensePlate: service.licensePlate, exitedAt: null } })) throw createHttpError(409, '该车牌存在未关闭的在场记录，请核验车辆与已有业务，不得重复开单计费')
        } else {
          if (service.status !== 'in_progress' || !parking || parking.exitedAt) throw createHttpError(409, '没有可结束的在场记录')
          if (now < parking.enteredAt) throw createHttpError(409, '系统时间早于实际入场，请联系管理员核查')
        }
        const task = combined
          ? service.tasks.find(item => item.taskType === (body.action === 'entry' ? 'cooperation_pickup' : 'cooperation_return'))
          : await tx.fulfillmentTask.create({ data: { id: 'cpt-' + body.requestId, taskNo: 'CPT' + randomUUID().replaceAll('-', '').slice(0, 18).toUpperCase(), cooperationServiceId: id, taskType, status: 'in_progress', assigneeId: service.assigneeId, createdById: request.user.sub, dueAt: now, acceptedAt: now, startedAt: now } })
        if (!task) throw createHttpError(409, '请先启动当前交接节点再记录实际进出场')
        if (body.action === 'entry') {
          await tx.cooperationParkingInterval.create({ data: { id: 'cpi-' + body.requestId, serviceId: id, licensePlate: service.licensePlate, storeId: service.storeId, enteredAt: now, entryRequestId: body.requestId, entryTaskId: task.id, enteredById: request.user.sub } })
        } else {
          const quote = parkingQuoteFromSnapshot(service.ruleSnapshot, parking!.enteredAt, now)
          if (quote.status !== 'settled') throw createHttpError(409, '停车区间尚未结束')
          await tx.cooperationParkingInterval.update({ where: { id: parking!.id }, data: { exitedAt: now, exitRequestId: body.requestId, exitTaskId: task.id, exitedById: request.user.sub, days: quote.days, amountCents: quote.amountCents, dateDetails: quote.dateDetails as unknown as Prisma.InputJsonValue } })
        }
        await tx.fulfillmentTaskLog.create({ data: { taskId: task.id, action: 'cooperation_physical_' + body.action, operatorId: request.user.sub, metadata: { serviceId: id, occurredAt: now.toISOString(), requestId: body.requestId, acceptanceRequired: true } } })
        await tx.cooperationServiceOrder.update({ where: { id }, data: { status: 'in_progress', version: { increment: 1 }, updatedById: request.user.sub } })
        if (combined && body.action === 'exit') await completeCooperationParkingAcceptance(tx, id, request.user.sub)
        const saved = await tx.cooperationServiceOrder.findUniqueOrThrow({ where: { id }, include })
        await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.parking.' + body.action, actorId: request.user.sub, targetType: 'cooperation_service', targetId: id, after: { taskId: task.id, occurredAt: now.toISOString(), version: saved.version } } })
        return payload(saved, audience)
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }))
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '进出场记录或提交编号冲突，请刷新核对，不能重复计费')
      throw error
    }
  })
  if (audience === 'ops') app.get('/v1/cooperation/store-reconciliation', { preHandler: [app.authenticate] }, async request => {
    const scope = await whereFor(app, request, audience)
    if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '分润与结算尚未启用')
    const storeId = typeof scope.storeId === 'string' ? scope.storeId : null
    if (!storeId) throw createHttpError(403, '当前账号未绑定办理门店')
    const query = z.object({ page: z.coerce.number().int().positive().max(100000).default(1) }).parse(request.query)
    const skip = (query.page - 1) * 20
    const [orders, services] = await Promise.all([
      app.prisma.order.findMany({ where: { pickupStoreId: storeId, status: { in: ['paid', 'confirmed', 'ready', 'in_use', 'completed', 'settled'] } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip, take: 21,
        select: { id: true, orderNo: true, status: true, actualAmount: true, commissionFeeSnapshot: true, attributionSnapshot: true, vehicle: { select: { name: true } } } }),
      app.prisma.cooperationServiceOrder.findMany({ where: { storeId, status: 'completed' },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], skip, take: 21,
        select: { id: true, serviceNo: true, vehicleName: true, handoverAmountCents: true, parking: { select: { amountCents: true } } } })
    ])
    const allocations = await app.prisma.commissionAllocation.findMany({
      where: { partyRole: 'store', orderId: { in: orders.slice(0, 20).map(order => order.id) } },
      select: { orderId: true, amountCents: true, adjustmentCents: true }
    })
    const basisRows = await app.prisma.commissionAllocation.findMany({
      where: { orderId: { in: orders.slice(0, 20).map(order => order.id) } },
      distinct: ['orderId'], orderBy: { id: 'asc' },
      select: { orderId: true, basisCents: true, feeSnapshot: true }
    })
    const basisByOrder = new Map(basisRows.map(row => [row.orderId, row]))
    const byOrder = new Map<string, number>()
    for (const row of allocations) byOrder.set(row.orderId, (byOrder.get(row.orderId) ?? 0) + row.amountCents - row.adjustmentCents)
    return success({ page: query.page, hasMore: orders.length > 20 || services.length > 20,
      orders: orders.slice(0, 20).map(order => {
        const row = byOrder.get(order.id)
        const marker = z.object({ rentalCommissionPostedAt: z.string().min(1) }).safeParse(order.attributionSnapshot)
        const isPosted = ['completed', 'settled'].includes(order.status) && marker.success
        const basis = isPosted ? basisByOrder.get(order.id) : undefined
        const excluded = readExcludedCommissionFees(basis?.feeSnapshot ?? order.commissionFeeSnapshot)
        return { id: order.id, orderNo: order.orderNo, vehicleName: order.vehicle.name,
          basisCents: basis?.basisCents ?? Math.max(0, order.actualAmount - excluded.reduce((sum, fee) => sum + fee.amountCents, 0)),
          storeFeeCents: excluded.filter(fee => fee.id === 'store_service_fee' || fee.feeType === 'store_service_fee').reduce((sum, fee) => sum + fee.amountCents, 0),
          posted: isPosted,
          ...(row !== undefined && isPosted ? { remainingShareCents: row } : {})
        }
      }),
      services: services.slice(0, 20)
    })
  })
  if (audience === 'ops') app.post('/v1/cooperation/parking-services/:id/partner-handover', { preHandler: [app.authenticate] }, async request => {
    const scope = await whereFor(app, request, audience)
    const { id } = serviceIdFrom(request.params)
    const parsed = z.object({
      expectedVersion: z.number().int().positive(), confirmedPhysicalHandover: z.literal(true)
    }).strict().safeParse(request.body)
    if (!parsed.success) throw createHttpError(400, '请确认车辆实际交回合作商')
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM CooperationServiceOrder WHERE id = ${id} FOR UPDATE`
      const service = await tx.cooperationServiceOrder.findFirst({ where: { AND: [scope, { id }] }, include })
      if (!service) throw createHttpError(404, '服务单不存在')
      if (service.status !== 'pending_partner_handover' || service.version !== parsed.data.expectedVersion ||
        readCooperationVehicleCase(service.ruleSnapshot).disposition !== 'return_to_partner' || service.vehicleId || !cooperationExecutionReady(service)) {
        throw createHttpError(409, '请先完成服务并刷新待交接服务单')
      }
      const saved = await tx.cooperationServiceOrder.update({ where: { id }, data: {
        status: 'completed', version: { increment: 1 }, updatedById: request.user.sub,
        ...(hasHandoverService(service.services) ? {
          handoverAmountCents: frozenHandoverAmount(service.ruleSnapshot), handoverChargedAt: new Date()
        } : {})
      }, include })
      await tx.adminAuditLog.create({ data: { module: 'cooperation', action: 'cooperation.partner_handover', actorId: request.user.sub,
        targetType: 'cooperation_service', targetId: id, after: { version: saved.version, confirmedPhysicalHandover: true } } })
      return payload(saved, audience)
    }))
  })

}

async function reserveCooperationVehicleForExecution(tx: Prisma.TransactionClient, service: Service, now: Date) {
  if (readCooperationVehicleCase(service.ruleSnapshot).vehicleCase !== 'in_library' || !service.vehicleId) return
  const vehicleId = service.vehicleId
  await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${vehicleId} FOR UPDATE`
  const vehicle = await tx.vehicle.findUnique({ where: { id: vehicleId } })
  if (!vehicle || vehicle.storeId !== service.storeId || vehicle.licensePlate !== service.licensePlate
    || !['available', 'offline'].includes(vehicle.status)) throw createHttpError(409, '车辆的归属或可用状态已变化，请核对车辆库')
  const until = service.expectedEndAt && service.expectedEndAt > now ? service.expectedEndAt : now
  const [otherService, rentalOrder, vehicleLock] = await Promise.all([
    tx.cooperationServiceOrder.findFirst({ where: { id: { not: service.id }, vehicleId, status: { in: ['in_progress'] } } }),
    tx.order.findFirst({ where: { vehicleId, status: { in: ['paid', 'confirmed', 'ready', 'in_use'] }, pickupTime: { lte: until }, returnTime: { gte: now } } }),
    tx.vehicleLock.findFirst({ where: { vehicleId, releasedAt: null, expiresAt: { gt: now }, startDate: { lte: until }, endDate: { gte: now } } })
  ])
  if (otherService || rentalOrder || vehicleLock) throw createHttpError(409, '车辆在该时段已有服务、租赁订单或档期锁定')
  if (until > now) {
    await tx.vehicleLock.create({ data: {
      id: cooperationVehicleLockId(service.id), vehicleId, accountId: service.assigneeId!, startDate: now,
      endDate: until, expiresAt: until, lockType: 'cooperation_service', reason: '合作服务执行档期占用'
    } })
  }
}
