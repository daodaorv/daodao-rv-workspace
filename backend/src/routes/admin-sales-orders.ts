import type { FastifyInstance } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { resolveActiveCommissionPlan } from '../services/commission-plan-service.js'
import { applyCommissionRefundAdjustment, settleOrderCommission } from '../services/commission-settlement-service.js'
import { recoverInviteRewardForRefund } from '../services/invite-reward-recovery-service.js'
import { resolveDistributionChannel } from '../services/distribution-channel-service.js'
import { resolveResourceAttribution } from '../services/cooperation-attribution-service.js'
import { snapshotVehicleCosts } from '../services/vehicle-cost-service.js'

const businessTypes = ['new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale'] as const
const statuses = ['draft', 'pending_payment', 'paid', 'delivered', 'completed', 'cancelled', 'refunded'] as const
const createSchema = z.object({
  saleMode: z.enum(['stock', 'preorder']).default('stock'), brandModelProfileId: z.string().trim().min(1).optional(), listingId: z.string().trim().min(1).optional(), quoteId: z.string().trim().min(1).optional(), consignmentMandateId: z.string().trim().min(1).optional(),
  businessType: z.enum(businessTypes), buyerAccountId: z.string().trim().optional(), ownerPartyId: z.string().trim().optional(), salesPartyId: z.string().trim().optional(), resourceId: z.string().trim().optional(),
  resourceSnapshot: z.record(z.unknown()).default({}), feeSnapshot: z.array(z.object({ id: z.string().min(1), feeType: z.string().min(1), name: z.string().min(1), amountCents: z.number().int().nonnegative(), excludeFromCommission: z.boolean().default(false) }).strict()).min(1).max(100), attributionSnapshot: z.record(z.unknown()).optional(), supplierSettlementSnapshot: z.union([z.record(z.unknown()), z.array(z.object({ supplierId: z.string().min(1), feeType: z.string().min(1).optional(), quotedCents: z.number().int().positive(), ruleVersion: z.number().int().positive().optional() }).strict())]).optional(), totalAmountCents: z.number().int().nonnegative().max(2147483647)
}).strict()
function parseCreate(value: unknown) {
  const parsed = createSchema.safeParse(value)
  if (!parsed.success) throw createHttpError(400, parsed.error.issues[0]?.message ?? '销售交易订单内容无效')
  return parsed.data
}

async function platformOnly(app: FastifyInstance, request: any) {
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '销售交易订单由平台授权人员管理')
}

export async function registerAdminSalesOrderRoutes(app: FastifyInstance) {
  app.get('/v1/sales-orders', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ businessType: z.enum(businessTypes).optional(), status: z.enum(statuses).optional(), keyword: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query)
    const where: Prisma.SalesTransactionOrderWhereInput = { ...(query.businessType ? { businessType: query.businessType } : {}), ...(query.status ? { status: query.status } : {}), ...(query.keyword ? { OR: [{ orderNo: { contains: query.keyword } }, { resourceId: { contains: query.keyword } }] } : {}) }
    const [items, total] = await Promise.all([app.prisma.salesTransactionOrder.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.salesTransactionOrder.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.get('/v1/sales-orders/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const order = await app.prisma.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
    if (!order) throw createHttpError(404, '销售交易订单不存在')
    return success(order)
  })
  app.post('/v1/sales-orders', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = parseCreate(request.body)
    const order = await app.prisma.$transaction(async tx => {
      const isVehicleSale = ['new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale'].includes(body.businessType)
      let resourceSnapshot: Prisma.InputJsonValue = body.resourceSnapshot as Prisma.InputJsonValue
      if (body.listingId) {
        const listing = await tx.salesListing.findUnique({ where: { id: body.listingId }, include: { currentQuote: true } })
        if (!listing || listing.status !== 'published') throw createHttpError(409, '车源不存在、未上架或已被锁定')
        if (body.businessType === 'consignment_sale' && !body.consignmentMandateId) throw createHttpError(400, '寄售成交必须关联寄售委托')
        if (body.quoteId && (!listing.currentQuote || listing.currentQuote.id !== body.quoteId)) throw createHttpError(409, '报价版本与车源不匹配')
        const locked = await tx.salesListing.updateMany({ where: { id: listing.id, status: 'published' }, data: { status: 'reserved' } })
        if (locked.count !== 1) throw createHttpError(409, '车源刚刚被其他订单锁定，请刷新后重试')
        resourceSnapshot = { ...(body.resourceSnapshot as Record<string, unknown>), listingId: listing.id, listingType: listing.listingType, title: listing.title, quoteId: body.quoteId ?? listing.currentQuote?.id ?? null }
      }
      if (body.saleMode === 'preorder') {
        if (body.businessType !== 'new_vehicle_sale') throw createHttpError(400, '只有新车销售支持车型预售')
        if (body.resourceId) throw createHttpError(400, '车型预售请勿填写车辆编号')
        if (!body.brandModelProfileId) throw createHttpError(400, '请选择预售车型资料')
        const profile = await tx.brandModelProfile.findUnique({ where: { id: body.brandModelProfileId } })
        if (!profile || profile.status !== 'active') throw createHttpError(400, '预售车型不存在或已停用')
        resourceSnapshot = { brandModelProfileId: profile.id, brand: profile.brand, model: profile.model, vehicleType: profile.vehicleType, saleMode: 'preorder' }
      } else if (isVehicleSale) {
        if (!body.resourceId) throw createHttpError(400, '请先从车辆库选择车辆')
        const vehicle = await tx.vehicle.findUnique({ where: { id: body.resourceId }, include: { store: true } })
        if (!vehicle) throw createHttpError(400, '车辆不存在，请先在车辆库完成入库')
        if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes(body.businessType)) throw createHttpError(409, '该车辆未启用对应销售业务形态')
        const costs = await snapshotVehicleCosts(tx, vehicle.id, new Date())
        const costType = body.businessType === 'consignment_sale' ? 'consignment_settlement' : body.businessType
        const applicableCost = costs.records.find(record => record.costType === costType)
        resourceSnapshot = { vehicleId: vehicle.id, vehicleType: vehicle.vehicleType, businessForms: vehicle.businessForms, storeId: vehicle.storeId, storeName: vehicle.store.name, name: vehicle.name, brand: vehicle.brand, model: vehicle.model, licensePlate: vehicle.licensePlate, vin: vehicle.vin,
          costSnapshot: { capturedAt: costs.capturedAt, costType, status: applicableCost ? 'recorded' : 'missing', record: applicableCost ?? null } }
      }
      const suppliedAttribution = body.attributionSnapshot as { channelCode?: unknown; partners?: unknown } | undefined
      const channelCode = typeof suppliedAttribution?.channelCode === 'string' ? suppliedAttribution.channelCode : undefined
      const channel = await resolveDistributionChannel(tx, channelCode)
      if (channelCode && !channel) throw createHttpError(400, '分销渠道码不存在、已停用或未绑定有效分销身份')
      const resourceType = body.resourceId && ['new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale'].includes(body.businessType) ? 'vehicle' : null
      const resourceAttribution = resourceType && body.resourceId ? await resolveResourceAttribution(tx, resourceType, body.resourceId) : null
      const partners = [
        ...(resourceAttribution?.partners ?? []).map(item => ({ partnerId: item.partnerId, relationRole: item.relationRole, basisPoints: item.basisPoints })),
        ...(channel ? [{ partnerId: channel.partnerId, relationRole: 'distributor', basisPoints: channel.basisPoints }] : [])
      ]
      const attributionSnapshot = { source: 'server_resolved', partners, channel: channel ? { id: channel.id, code: channel.code, partnerId: channel.partnerId, basisPoints: channel.basisPoints } : null, resource: resourceAttribution, requested: body.attributionSnapshot ?? null }
      return tx.salesTransactionOrder.create({ data: { ...body, orderNo: `SO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`, resourceSnapshot, feeSnapshot: body.feeSnapshot as Prisma.InputJsonValue, attributionSnapshot: attributionSnapshot as Prisma.InputJsonValue, supplierSettlementSnapshot: body.supplierSettlementSnapshot as Prisma.InputJsonValue | undefined, createdById: request.user.sub } })
    })
    return success(order)
  })
  app.post('/v1/sales-orders/:id/status', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const parsedBody = z.object({ status: z.enum(statuses), message: z.string().trim().min(1).max(300) }).strict().safeParse(request.body)
    if (!parsedBody.success) throw createHttpError(400, parsedBody.error.issues[0]?.message ?? '销售订单状态内容无效')
    const body = parsedBody.data
    const allowed: Record<string, string[]> = { draft: ['pending_payment', 'cancelled'], pending_payment: ['cancelled'], paid: [], delivered: [], completed: [], cancelled: [], refunded: [] }
    const eventOnlyStatuses = new Set(['paid', 'delivered', 'completed', 'refunded'])
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "SalesTransactionOrder" WHERE "id" = ${id} OR "orderNo" = ${id} ORDER BY "id" FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (eventOnlyStatuses.has(body.status)) throw createHttpError(409, `“${body.status}”必须由对应支付、交付或退款业务事件产生，不能通过通用状态接口登记`)
      if (body.status === 'cancelled' && order.paidAmountCents > 0) throw createHttpError(409, '订单已有收款，请先完成退款处理')
      if (!allowed[order.status]?.includes(body.status)) throw createHttpError(409, `销售订单不允许从${order.status}变更为${body.status}`)
      const data: Prisma.SalesTransactionOrderUpdateInput = { status: body.status }
      if (body.status === 'pending_payment' && !order.commissionFrozenAt) {
        const resolved = await resolveActiveCommissionPlan(tx, order.businessType, order.feeSnapshot as Array<{ id: string; feeType: string; name: string; amountCents: number; excludeFromCommission?: boolean }>, 'product_line', order.businessType)
        if (resolved) { data.commissionPlanId = resolved.planId; data.commissionPlanVersion = resolved.planVersion; data.commissionFrozenAt = new Date(); data.feeSnapshot = resolved.feeSnapshot }
      }
      const updatedCount = await tx.salesTransactionOrder.updateMany({ where: { id: order.id, status: order.status }, data })
      if (updatedCount.count !== 1) throw createHttpError(409, '销售订单已被其他操作更新，请刷新后重试')
      const updated = await tx.salesTransactionOrder.findUniqueOrThrow({ where: { id: order.id } })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.status.change', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.message, before: { status: order.status }, after: { status: body.status } } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/sales-orders/:id/payment', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reference: z.string().trim().min(3).max(120), amountCents: z.number().int().positive(), evidence: z.record(z.unknown()).default({}) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "SalesTransactionOrder" WHERE "id" = ${id} OR "orderNo" = ${id} ORDER BY "id" FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (!['pending_payment', 'paid'].includes(order.status)) throw createHttpError(409, '销售订单当前不可登记支付')
      if (order.paidAmountCents + body.amountCents > order.totalAmountCents) throw createHttpError(400, '支付金额超过订单应收金额')
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'payment', reference: body.reference, amountCents: body.amountCents, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '支付流水号已登记') ; throw error }
      const paid = order.paidAmountCents + body.amountCents
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { paidAmountCents: paid, status: paid === order.totalAmountCents ? 'paid' : 'pending_payment' } })
      if (paid === order.totalAmountCents) await settleOrderCommission(tx, { id: order.id, orderNo: order.orderNo, actualAmount: paid, commissionPlanId: order.commissionPlanId, commissionFeeSnapshot: order.feeSnapshot, attributionSnapshot: order.attributionSnapshot }, new Date())
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.payment.record', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reference, after: { amountCents: body.amountCents, paidAmountCents: paid } } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/sales-orders/:id/refund', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reference: z.string().trim().min(3).max(120), amountCents: z.number().int().positive(), evidence: z.record(z.unknown()).default({}) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "SalesTransactionOrder" WHERE "id" = ${id} OR "orderNo" = ${id} ORDER BY "id" FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (!['pending_payment', 'paid', 'delivered', 'completed'].includes(order.status) || order.paidAmountCents <= 0) throw createHttpError(409, '销售订单当前不可登记退款')
      if (order.refundedAmountCents + body.amountCents > order.paidAmountCents) throw createHttpError(400, '退款金额超过已支付金额')
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'refund', reference: body.reference, amountCents: body.amountCents, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '退款流水号已登记'); throw error }
      const refunded = order.refundedAmountCents + body.amountCents
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { refundedAmountCents: refunded, status: refunded === order.paidAmountCents ? 'refunded' : order.status } })
      if (order.commissionPlanId) await applyCommissionRefundAdjustment(tx, order.id, body.reference, body.amountCents, request.user.sub)
      await recoverInviteRewardForRefund(tx, {
        orderType: 'sales',
        orderId: order.id,
        orderNo: order.orderNo,
        refundReference: body.reference,
        refundAmountCents: body.amountCents,
        paidAmountCents: order.paidAmountCents,
        actorId: request.user.sub
      })
      const supplierSettlements = await tx.supplierSettlement.findMany({ where: { sourceType: 'sales_order', sourceId: { startsWith: `${order.id}:` } }, select: { id: true, approvedCents: true } })
      for (const settlement of supplierSettlements) {
        const creditAmount = Math.min(settlement.approvedCents, Math.floor(settlement.approvedCents * body.amountCents / Math.max(order.paidAmountCents, 1)))
        if (creditAmount <= 0) continue
        await tx.supplierSettlementCredit.upsert({
          where: { settlementId_reference: { settlementId: settlement.id, reference: body.reference } },
          create: { settlementId: settlement.id, reference: body.reference, amountCents: creditAmount, reason: '销售订单退款产生的供应商退费调整，待财务复核', createdById: request.user.sub },
          update: {}
        })
      }
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.refund.record', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reference, after: { amountCents: body.amountCents, refundedAmountCents: refunded } } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/sales-orders/:id/delivery', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reference: z.string().trim().min(3).max(120), evidence: z.record(z.unknown()).default({}) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "SalesTransactionOrder" WHERE "id" = ${id} OR "orderNo" = ${id} ORDER BY "id" FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (order.status !== 'paid' || order.paidAmountCents <= order.refundedAmountCents) throw createHttpError(409, '订单必须在已支付且未全额退款后才能登记交付')
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'delivery', reference: body.reference, amountCents: 0, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '交付凭据已登记'); throw error }
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { status: 'delivered' } })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.delivery.record', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reference, after: { status: 'delivered' } } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/sales-orders/:id/complete', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reference: z.string().trim().min(3).max(120), evidence: z.record(z.unknown()).default({}) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "SalesTransactionOrder" WHERE "id" = ${id} OR "orderNo" = ${id} ORDER BY "id" FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (order.status !== 'delivered') throw createHttpError(409, '订单必须先完成交付登记')
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'completion', reference: body.reference, amountCents: 0, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '完成凭据已登记'); throw error }
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { status: 'completed' } })
      const supplierSnapshot = Array.isArray(order.supplierSettlementSnapshot)
        ? order.supplierSettlementSnapshot as Array<{ supplierId?: string; feeType?: string; quotedCents?: number; ruleVersion?: number }>
        : []
      const supplierRows = supplierSnapshot.filter(item => typeof item.supplierId === 'string' && Number.isSafeInteger(item.quotedCents) && (item.quotedCents ?? 0) > 0)
      if (supplierRows.length > 0) {
        await tx.supplierSettlement.createMany({
          skipDuplicates: true,
          data: supplierRows.map(item => ({
            subjectId: item.supplierId!, subjectType: 'supplier', sourceType: 'sales_order', sourceId: `${order.id}:${item.feeType ?? 'supplier_cost'}`, sourceNo: order.orderNo,
            quotedCents: item.quotedCents!, approvedCents: item.quotedCents!, privateCostSnapshot: { businessType: order.businessType, orderId: order.id, feeType: item.feeType ?? 'supplier_cost', quotedCents: item.quotedCents, ruleVersion: item.ruleVersion ?? null }, createdById: request.user.sub
          }))
        })
        if (order.refundedAmountCents > 0) {
          const refunds = await tx.salesTransactionFinancialEvent.findMany({ where: { orderId: order.id, eventType: 'refund' }, select: { reference: true, amountCents: true } })
          const createdSettlements = await tx.supplierSettlement.findMany({ where: { sourceType: 'sales_order', sourceId: { startsWith: `${order.id}:` } }, select: { id: true, approvedCents: true, quotedCents: true } })
          for (const settlement of createdSettlements) {
            const quoted = settlement.quotedCents ?? settlement.approvedCents
            for (const refund of refunds) {
              const creditAmount = Math.min(quoted, Math.floor(quoted * refund.amountCents / Math.max(order.paidAmountCents, 1)))
              if (creditAmount <= 0) continue
              await tx.supplierSettlementCredit.upsert({
                where: { settlementId_reference: { settlementId: settlement.id, reference: refund.reference } },
                create: { settlementId: settlement.id, reference: refund.reference, amountCents: creditAmount, reason: '销售订单历史退款产生的供应商退费调整，待财务复核', createdById: request.user.sub },
                update: {}
              })
            }
          }
        }
      }
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.completion.record', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reference, after: { status: 'completed' } } })
      return updated
    })
    return success(result)
  })
}
