import type { FastifyInstance, FastifyRequest } from 'fastify'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { auditSalesConflict, ensureSalesAccess, ensureIndependentOperator } from './sales-access.js'
import { success } from '../lib/response.js'
import { createHttpError } from './admin-helpers.js'
import { persistMultipartUpload, proofMimeTypes } from '../lib/upload-asset.js'
import { resolveActiveCommissionPlan } from '../services/commission-plan-service.js'
import { calculateExcludedFeeSummary, type CommissionFeeItem } from '../services/commission-calculation.js'
import { applyCommissionRefundAdjustment, settleOrderCommission } from '../services/commission-settlement-service.js'
import { recoverInviteRewardForRefund } from '../services/invite-reward-recovery-service.js'
import { resolveDistributionChannel } from '../services/distribution-channel-service.js'
import { resolveResourceAttribution } from '../services/cooperation-attribution-service.js'
import { snapshotVehicleCosts } from '../services/vehicle-cost-service.js'
import { assertVinFreeJson } from '../services/fulfillment-service.js'

const businessTypes = ['new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale'] as const
const statuses = ['draft', 'pending_payment', 'paid', 'delivered', 'completed', 'cancelled', 'refunded'] as const
const stockVehicleSelect = { id: true, name: true, licensePlate: true, store: { select: { name: true } } } as const
const salesReceiptSchema = z.object({ reference: z.string().trim().min(3).max(120), amountCents: z.number().int().positive().max(2147483647), evidence: z.record(z.string(), z.unknown()).default({}) }).strict()
const salesReceipts = ['payment', 'refund'] as const

// 退款只抵可分润收入，不改写订单冻结的收费项和排除项。
function salesCommissionFees(snapshot: Prisma.JsonValue, refundedCents: number) {
  let remaining = refundedCents
  return (snapshot as unknown as CommissionFeeItem[]).map(item => {
    if (item.excludeFromCommission || !remaining) return item
    const deducted = Math.min(remaining, item.amountCents)
    remaining -= deducted
    return { ...item, amountCents: item.amountCents - deducted }
  })
}

const mobileSalesOrderSelect = {
  id: true, orderNo: true, businessType: true, saleMode: true, status: true,
  totalAmountCents: true, paidAmountCents: true, refundedAmountCents: true,
  vehicleId: true, createdAt: true, updatedAt: true
} satisfies Prisma.SalesTransactionOrderSelect
const createSchema = z.object({
  saleMode: z.enum(['stock', 'preorder']).default('stock'), brandModelProfileId: z.string().trim().min(1).optional(), listingId: z.string().trim().min(1).optional(), quoteId: z.string().trim().min(1).optional(), consignmentMandateId: z.string().trim().min(1).optional(),
  businessType: z.enum(businessTypes), buyerAccountId: z.string().trim().optional(), ownerPartyId: z.string().trim().optional(), salesPartyId: z.string().trim().optional(), resourceId: z.string().trim().optional(),
  resourceSnapshot: z.record(z.string(), z.unknown()).default({}), feeSnapshot: z.array(z.object({ id: z.string().min(1), feeType: z.string().min(1), name: z.string().min(1), amountCents: z.number().int().nonnegative(), excludeFromCommission: z.boolean().default(false) }).strict()).min(1).max(100), attributionSnapshot: z.record(z.string(), z.unknown()).optional(), supplierSettlementSnapshot: z.union([z.record(z.string(), z.unknown()), z.array(z.object({ supplierId: z.string().min(1), feeType: z.string().min(1).optional(), quotedCents: z.number().int().positive(), ruleVersion: z.number().int().positive().optional() }).strict())]).optional(), totalAmountCents: z.number().int().nonnegative().max(2147483647)
}).strict()
function parseCreate(value: unknown) {
  const parsed = createSchema.safeParse(value)
  if (!parsed.success) throw createHttpError(400, parsed.error.issues[0]?.message ?? '销售交易订单内容无效')
  assertVinFreeJson(parsed.data)
  return parsed.data
}


export const registerAdminSalesOrderRoutes = (app: FastifyInstance) => registerSalesOrderRoutes(app, false)
export const registerOpsSalesOrderRoutes = (app: FastifyInstance) => registerSalesOrderRoutes(app, true)

function registerSalesOrderRoutes(app: FastifyInstance, mobile: boolean) {
  // PC 由管理端动作钩子统一鉴权，移动端复用同一总部校验和拒绝审计。
  const authorize = (request: FastifyRequest, action = 'sales_orders.manage') => mobile
    ? ensureSalesAccess(app, request, action) : undefined
  if (mobile) {
    app.post('/v1/sales-orders/buyer', { preHandler: [app.authenticate] }, async request => {
      await authorize(request)
      const { phone } = z.object({ phone: z.string().trim().regex(/^1[3-9]\d{9}$/) }).strict().parse(request.body)
      const buyer = await app.prisma.account.findFirst({ where: { phone, status: 'active', userType: 'customer' }, select: { id: true, nickname: true } })
      if (!buyer) throw createHttpError(404, '未找到该手机号对应的在用客户')
      await app.prisma.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.buyer.lookup', actorId: request.user.sub, targetType: 'account', targetId: buyer.id } })
      return success({ id: buyer.id, nickname: buyer.nickname.replace(/1[3-9]\d{9}/g, value => value.slice(0, 3) + '****' + value.slice(-4)), maskedPhone: phone.slice(0, 3) + '****' + phone.slice(-4) })
    })
    app.get('/v1/sales-orders/options', { preHandler: [app.authenticate] }, async request => {
      await authorize(request)
      const { kind, businessType, keyword, page, orderId } = z.object({ kind: z.enum(['vehicle', 'profile', 'listing']), businessType: z.enum(businessTypes).default('new_vehicle_sale'), keyword: z.string().trim().max(80).default(''), page: z.coerce.number().int().min(1).max(1000).default(1), orderId: z.string().trim().min(1).optional() }).parse(request.query)
      const pagination = { skip: (page - 1) * 20, take: 21 }
      const result = (rows: Array<{ id: string; label: string; amountCents?: number; quoteId?: string }>) => success({ items: rows.slice(0, 20), hasMore: rows.length > 20 })
      if (kind === 'listing') {
        const rows = await app.prisma.salesListing.findMany({ ...pagination, where: { status: 'published', title: { contains: keyword }, currentQuote: { is: { status: 'published', OR: [{ validUntil: null }, { validUntil: { gt: new Date() } }] } } }, orderBy: [{ title: 'asc' }, { id: 'asc' }], select: { id: true, title: true, currentQuote: { select: { id: true, amountCents: true } } } })
        return result(rows.map(row => ({ id: row.id, label: row.title, amountCents: row.currentQuote?.amountCents, quoteId: row.currentQuote?.id })))
      }
      if (kind === 'profile') {
        const rows = await app.prisma.brandModelProfile.findMany({ ...pagination, where: { status: 'active', OR: [{ brand: { contains: keyword } }, { model: { contains: keyword } }] }, orderBy: [{ brand: 'asc' }, { model: 'asc' }, { id: 'asc' }], select: { id: true, brand: true, model: true } })
        return result(rows.map(row => ({ id: row.id, label: `${row.brand} ${row.model}` })))
      }
      const preorder = orderId ? await app.prisma.salesTransactionOrder.findFirst({ where: { id: orderId, saleMode: 'preorder', businessType: 'new_vehicle_sale', vehicleId: null, status: { in: ['draft', 'pending_payment', 'paid'] } }, select: { brandModelProfileId: true } }) : null
      if (orderId && !preorder?.brandModelProfileId) throw createHttpError(409, '当前订单不允许关联预售交付车辆')
      const rows = await app.prisma.vehicle.findMany({ ...pagination, where: { status: { not: 'retired' }, businessForms: { array_contains: [preorder ? 'new_vehicle_sale' : businessType] }, ...(preorder?.brandModelProfileId ? { brandModelProfileId: preorder.brandModelProfileId } : {}), OR: [{ name: { contains: keyword } }, { licensePlate: { contains: keyword } }] }, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: stockVehicleSelect })
      return result(rows.map(row => ({ id: row.id, label: [row.name, row.licensePlate, row.store.name].filter(Boolean).join(' · ') })))
    })
  }
  app.get('/v1/sales-orders', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'sales_orders.view')
    const query = z.object({ businessType: z.enum(businessTypes).optional(), status: z.enum(statuses).optional(), keyword: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query)
    const where: Prisma.SalesTransactionOrderWhereInput = { ...(query.businessType ? { businessType: query.businessType } : {}), ...(query.status ? { status: query.status } : {}), ...(query.keyword ? { OR: [{ orderNo: { contains: query.keyword } }, { resourceId: { contains: query.keyword } }] } : {}) }
    const [items, total] = await Promise.all([app.prisma.salesTransactionOrder.findMany({ where, select: mobile ? mobileSalesOrderSelect : undefined, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }), app.prisma.salesTransactionOrder.count({ where })])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
  app.get('/v1/sales-orders/:id', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'sales_orders.view')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const order = await app.prisma.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] }, select: mobile ? mobileSalesOrderSelect : undefined })
    if (!order) throw createHttpError(404, '销售交易订单不存在')
    return success(order)
  })
  app.post('/v1/sales-orders', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const input = mobile ? z.object({ buyerAccountId: z.string().trim().min(1), kind: z.enum(['vehicle', 'profile', 'listing']), selectedId: z.string().trim().min(1), businessType: z.enum(['new_vehicle_sale', 'used_vehicle_sale']).optional(), quoteId: z.string().trim().min(1).optional(), amountCents: z.number().int().positive().max(2147483647), channelCode: z.string().trim().max(120).optional() }).strict().parse(request.body) : null
    const order = await app.prisma.$transaction(async tx => {
      if (input?.kind === 'listing') await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${input.selectedId} FOR UPDATE`
      const listing = input?.kind === 'listing' ? await tx.salesListing.findUnique({ where: { id: input.selectedId }, select: { id: true, vehicleId: true, brandModelProfileId: true, listingType: true, consignmentMandateId: true } }) : null
      if (input?.kind === 'listing' && (!listing || !input.quoteId)) throw createHttpError(409, '车源或报价已变更，请重新选择')
      if (listing && (listing.listingType === 'new_preorder' ? !listing.brandModelProfileId : !listing.vehicleId)) throw createHttpError(409, '车源缺少有效车辆或车型资料')
      if (input?.kind === 'vehicle' && !input.businessType) throw createHttpError(400, '请选择现车销售类型')
      const preorder = input?.kind === 'profile' || listing?.listingType === 'new_preorder'
      const body = parseCreate(input ? {
        buyerAccountId: input.buyerAccountId,
        saleMode: preorder ? 'preorder' : 'stock',
        businessType: listing ? (listing.consignmentMandateId ? 'consignment_sale' : listing.listingType === 'used' ? 'used_vehicle_sale' : 'new_vehicle_sale') : preorder ? 'new_vehicle_sale' : input.businessType,
        brandModelProfileId: preorder ? listing?.brandModelProfileId ?? input.selectedId : undefined,
        resourceId: preorder ? undefined : listing?.vehicleId ?? input.selectedId,
        listingId: listing?.id, quoteId: listing ? input.quoteId : undefined,
        consignmentMandateId: listing?.consignmentMandateId ?? undefined,
        totalAmountCents: input.amountCents,
        feeSnapshot: [{ id: 'sale-total', feeType: 'sale_total', name: '成交价', amountCents: input.amountCents }],
        attributionSnapshot: input.channelCode ? { channelCode: input.channelCode } : undefined
      } : request.body)
      if (!mobile && body.listingId) await tx.$queryRaw`SELECT \`id\` FROM \`SalesListing\` WHERE \`id\` = ${body.listingId} FOR UPDATE`
      if (body.brandModelProfileId) {
        await tx.$queryRaw`SELECT \`id\` FROM \`BrandModelProfile\` WHERE \`id\` = ${body.brandModelProfileId} FOR SHARE`
        const profile = await tx.brandModelProfile.findUnique({ where: { id: body.brandModelProfileId }, select: { id: true } })
        if (!profile) throw createHttpError(400, '品牌车型资料不存在')
      }
      const isVehicleSale = ['new_vehicle_sale', 'used_vehicle_sale', 'consignment_sale'].includes(body.businessType)
      if (isVehicleSale && !body.buyerAccountId) throw createHttpError(400, '销售订单必须选择真实买方账号')
      if (body.buyerAccountId && !await tx.account.findUnique({ where: { id: body.buyerAccountId, ...(mobile ? { status: 'active', userType: 'customer' } : {}) }, select: { id: true } })) throw createHttpError(400, '买方账号不存在或不可用')
      let resourceSnapshot: Prisma.InputJsonValue = body.resourceSnapshot as Prisma.InputJsonValue
      let listingSnapshot: Record<string, unknown> = {}
      let resolvedQuoteId = body.quoteId
      if (body.businessType === 'consignment_sale') {
        if (!body.listingId || !body.consignmentMandateId) throw createHttpError(400, '寄售成交必须关联上架车源及授权委托')
        await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${body.consignmentMandateId} FOR UPDATE`
        const mandate = await tx.consignmentMandate.findUnique({ where: { id: body.consignmentMandateId } })
        if (!mandate || mandate.status !== 'listed' || mandate.vehicleId !== body.resourceId) throw createHttpError(409, '寄售委托状态或车辆关系不满足成交条件')
        if (mandate.ownerAccountId === body.buyerAccountId) throw createHttpError(400, '寄售车主不能同时作为买方创建成交订单')
        const authorization = mandate.authorization as Record<string, unknown>
        if (!authorization.reviewedById || typeof authorization.validUntil !== 'string' || !Number.isFinite(Date.parse(authorization.validUntil)) || Date.parse(authorization.validUntil) <= Date.now()) throw createHttpError(409, '寄售授权已失效，请先复核委托')
        listingSnapshot = { consignmentSnapshot: { mandateId: mandate.id, ownerAccountId: mandate.ownerAccountId, storeId: mandate.storeId, authorization: mandate.authorization, settlement: mandate.settlement, capturedAt: new Date().toISOString() } }
      }
      if (body.listingId) {
        const listing = await tx.salesListing.findUnique({ where: { id: body.listingId }, include: { currentQuote: true } })
        if (!listing || listing.status !== 'published') throw createHttpError(409, '车源不存在、未上架或已被锁定')
        const expectedType = body.saleMode === 'preorder' ? 'new_preorder' : body.businessType === 'new_vehicle_sale' ? 'new_stock' : 'used'
        if (listing.listingType !== expectedType) throw createHttpError(400, '销售业务与车源类型不匹配')
        if (body.saleMode === 'preorder' ? listing.brandModelProfileId !== body.brandModelProfileId : listing.vehicleId !== body.resourceId) throw createHttpError(400, '销售资源与上架车源不匹配')
        if (!listing.currentQuote || listing.currentQuote.status !== 'published' || (listing.currentQuote.validUntil && listing.currentQuote.validUntil <= new Date())) throw createHttpError(409, '车源报价未发布或已过期')
        if (body.totalAmountCents !== listing.currentQuote.amountCents) throw createHttpError(400, '成交金额与当前报价不匹配，请先完成报价审核')
        if (listing.consignmentMandateId !== (body.consignmentMandateId ?? null)) throw createHttpError(400, '销售委托与车源不匹配')
        if (body.businessType === 'consignment_sale' && !body.consignmentMandateId) throw createHttpError(400, '寄售成交必须关联寄售委托')
        if (body.quoteId && (!listing.currentQuote || listing.currentQuote.id !== body.quoteId)) throw createHttpError(409, '报价版本与车源不匹配')
        const locked = await tx.salesListing.updateMany({ where: { id: listing.id, status: 'published' }, data: { status: 'reserved' } })
        if (locked.count !== 1) throw createHttpError(409, '车源刚刚被其他订单锁定，请刷新后重试')
        resolvedQuoteId = listing.currentQuote.id
        listingSnapshot = { ...listingSnapshot, listingId: listing.id, listingType: listing.listingType, title: listing.title, quoteId: resolvedQuoteId, quoteVersion: listing.currentQuote.version, quoteSnapshot: listing.currentQuote.snapshot }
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
        if (mobile && vehicle.status === 'retired') throw createHttpError(409, '已退役车辆不可新建销售订单')
        if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes(body.businessType)) throw createHttpError(409, '该车辆未启用对应销售业务形态')
        const costs = await snapshotVehicleCosts(tx, vehicle.id, new Date())
        const costType = body.businessType === 'consignment_sale' ? 'consignment_settlement' : body.businessType
        const applicableCost = costs.records.find(record => record.costType === costType)
        resourceSnapshot = { vehicleId: vehicle.id, vehicleType: vehicle.vehicleType, businessForms: vehicle.businessForms, storeId: vehicle.storeId, storeName: vehicle.store.name, name: vehicle.name, brand: vehicle.brand, model: vehicle.model, licensePlate: vehicle.licensePlate,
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
      assertVinFreeJson(resourceSnapshot)
      assertVinFreeJson(listingSnapshot)
      assertVinFreeJson(attributionSnapshot)
      const created = await tx.salesTransactionOrder.create({ data: { ...body, quoteId: resolvedQuoteId, vehicleId: body.saleMode === 'stock' ? body.resourceId : null, orderNo: `SO-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()}`, resourceSnapshot: { ...(resourceSnapshot as Record<string, unknown>), ...listingSnapshot } as Prisma.InputJsonValue, feeSnapshot: body.feeSnapshot as Prisma.InputJsonValue, attributionSnapshot: attributionSnapshot as Prisma.InputJsonValue, supplierSettlementSnapshot: body.supplierSettlementSnapshot as Prisma.InputJsonValue | undefined, createdById: request.user.sub }, select: mobile ? mobileSalesOrderSelect : undefined })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.create', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: created.id, after: { orderNo: created.orderNo, businessType: created.businessType, totalAmountCents: created.totalAmountCents } } })
      return created
    })
    return success(order)
  })
  app.post('/v1/sales-orders/:id/status', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const parsedBody = z.object({ status: z.enum(statuses), message: z.string().trim().min(1).max(300), expectedUpdatedAt: z.string().datetime({ offset: true }).optional() }).strict().safeParse(request.body)
    if (!parsedBody.success) throw createHttpError(400, parsedBody.error.issues[0]?.message ?? '销售订单状态内容无效')
    const body = parsedBody.data
    const allowed: Record<string, string[]> = { draft: ['pending_payment', 'cancelled'], pending_payment: ['cancelled'], paid: [], delivered: [], completed: [], cancelled: [], refunded: [] }
    const eventOnlyStatuses = new Set(['paid', 'delivered', 'completed', 'refunded'])
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${id} OR \`orderNo\` = ${id} ORDER BY \`id\` FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (mobile && !body.expectedUpdatedAt) throw createHttpError(400, '请先读取订单最新状态')
      if (body.expectedUpdatedAt && Date.parse(body.expectedUpdatedAt) !== order.updatedAt.getTime()) throw createHttpError(409, '订单状态已更新，请刷新后重试')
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
      if (body.status === 'cancelled') {
        if (order.vehicleId) await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${order.vehicleId} FOR UPDATE`
        const releasedAt = new Date()
        const released = await tx.vehicleSalesReservation.updateMany({ where: { orderId: order.id, status: 'active' }, data: { status: 'released', releasedAt } })
        if (order.listingId) await tx.salesListing.updateMany({ where: { id: order.listingId, status: 'reserved' }, data: { status: 'off_shelf' } })
        if (released.count) await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.vehicle.release', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.message, after: { releasedCount: released.count, releasedAt: releasedAt.toISOString() } } })
      }
      const updated = await tx.salesTransactionOrder.findUniqueOrThrow({ where: { id: order.id }, select: mobile ? mobileSalesOrderSelect : undefined })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.status.change', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.message, before: { status: order.status }, after: { status: body.status } } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/sales-orders/:id/reserve', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const reservation = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const order = await tx.salesTransactionOrder.findUnique({ where: { id } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (!['draft', 'pending_payment', 'paid'].includes(order.status)) throw createHttpError(409, '当前订单不能锁车')
      if (!order.vehicleId) throw createHttpError(409, '请先关联真实交付车辆，车型预售不能占用实车')
      await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${order.vehicleId} FOR UPDATE`
      const existing = await tx.vehicleSalesReservation.findFirst({ where: { vehicleId: order.vehicleId, status: { in: ['active', 'sold'] } } })
      if (existing) {
        if (existing.orderId === order.id) return existing
        throw createHttpError(409, '该车辆已被其他销售订单锁定或成交')
      }
      const result = await tx.vehicleSalesReservation.create({ data: { vehicleId: order.vehicleId, orderId: order.id, listingId: order.listingId, expiresAt: new Date(Date.now() + 86400000) } })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.vehicle.reserve', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, after: { reservationId: result.id, vehicleId: order.vehicleId, expiresAt: result.expiresAt.toISOString() } } })
      return result
    })
    return success(reservation)
  })
  app.post('/v1/sales-orders/:id/vehicle', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ vehicleId: z.string().trim().min(1), reason: z.string().trim().min(1).max(300) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${id} FOR UPDATE`
      const order = await tx.salesTransactionOrder.findUnique({ where: { id } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (order.saleMode !== 'preorder' || order.businessType !== 'new_vehicle_sale' || !['draft', 'pending_payment', 'paid'].includes(order.status)) throw createHttpError(409, '当前订单不允许关联预售交付车辆')
      if (order.vehicleId) {
        if (order.vehicleId === body.vehicleId) return mobile ? tx.salesTransactionOrder.findUniqueOrThrow({ where: { id }, select: mobileSalesOrderSelect }) : order
        throw createHttpError(409, '订单已关联实车，变更车辆需单独审核')
      }
      await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${body.vehicleId} FOR UPDATE`
      const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId }, include: { store: true } })
      if (!vehicle) throw createHttpError(400, '请关联有效的交付车辆')
      if (mobile && vehicle.status === 'retired') throw createHttpError(409, '已退役车辆不可关联预售订单')
      if (!order.brandModelProfileId || vehicle.brandModelProfileId !== order.brandModelProfileId) throw createHttpError(400, '交付车辆与预售车型资料不一致')
      if (!Array.isArray(vehicle.businessForms) || !vehicle.businessForms.includes('new_vehicle_sale')) throw createHttpError(409, '该车辆未启用新车销售业务')
      if (await tx.vehicleSalesReservation.findFirst({ where: { vehicleId: vehicle.id, status: { in: ['active', 'sold'] } }, select: { id: true } })) throw createHttpError(409, '交付车辆已被其他订单占用或成交')
      const original = order.resourceSnapshot as Record<string, unknown>
      assertVinFreeJson(original)
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { vehicleId: vehicle.id, resourceId: vehicle.id, resourceSnapshot: { ...original, preorderSnapshot: original, deliveryVehicle: { vehicleId: vehicle.id, brandModelProfileId: vehicle.brandModelProfileId, licensePlate: vehicle.licensePlate, storeId: vehicle.storeId, storeName: vehicle.store.name, capturedAt: new Date().toISOString() } } as Prisma.InputJsonValue }, select: mobile ? mobileSalesOrderSelect : undefined })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.preorder.vehicle.link', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reason, after: { vehicleId: vehicle.id } } })
      return updated
    })
    return success(result)
  })
  if (mobile) app.get('/v1/sales-orders/:id/financial-events', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'sales_orders.view')
    await authorize(request, 'finance.view')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const { page } = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) }).parse(request.query)
    const order = await app.prisma.salesTransactionOrder.findUnique({ where: { id }, select: { id: true } })
    if (!order) throw createHttpError(404, '销售交易订单不存在')
    const rows = await app.prisma.salesTransactionFinancialEvent.findMany({ where: { orderId: id, eventType: { in: [...salesReceipts] } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 20, take: 21, select: { id: true, eventType: true, reference: true, amountCents: true, createdAt: true } })
    return success({ items: rows.slice(0, 20), page, hasMore: rows.length > 20 })
  })
  app.post('/v1/sales-orders/:id/payment', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'sales_orders.payment')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = salesReceiptSchema.parse(request.body)
    assertVinFreeJson(body.evidence)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${id} OR \`orderNo\` = ${id} ORDER BY \`id\` FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      await ensureIndependentOperator(tx, request, order, 'sales_orders.payment')
      if (await tx.salesTransactionFinancialEvent.findUnique({ where: { orderId_eventType_reference: { orderId: order.id, eventType: 'payment', reference: body.reference } }, select: { id: true } })) throw createHttpError(409, '支付流水号已登记')
      if (!['pending_payment', 'paid'].includes(order.status)) throw createHttpError(409, '销售订单当前不可登记支付')
      if (order.paidAmountCents + body.amountCents > order.totalAmountCents) throw createHttpError(400, '支付金额超过订单应收金额')
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'payment', reference: body.reference, amountCents: body.amountCents, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '支付流水号已登记') ; throw error }
      const paid = order.paidAmountCents + body.amountCents
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { paidAmountCents: paid, status: paid === order.totalAmountCents ? 'paid' : 'pending_payment' }, select: mobile ? mobileSalesOrderSelect : undefined })
      if (paid === order.totalAmountCents && order.commissionPlanId) {
        await settleOrderCommission(tx, {
          id: order.id, orderNo: order.orderNo, actualAmount: paid - order.refundedAmountCents,
          commissionPlanId: order.commissionPlanId, attributionSnapshot: order.attributionSnapshot,
          commissionFeeSnapshot: salesCommissionFees(order.feeSnapshot, order.refundedAmountCents)
        }, new Date())
      }
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.payment.record', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reference, after: { amountCents: body.amountCents, paidAmountCents: paid } } })
      return updated
    }).catch(error => auditSalesConflict(app, request, error))
    return success(result)
  })
  app.post('/v1/sales-orders/:id/refund', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'sales_orders.refund')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = salesReceiptSchema.parse(request.body)
    assertVinFreeJson(body.evidence)
    const linkedOrder = await app.prisma.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] }, select: { id: true, consignmentMandateId: true } })
    if (!linkedOrder) throw createHttpError(404, '销售交易订单不存在')
    const result = await app.prisma.$transaction(async tx => {
      if (linkedOrder.consignmentMandateId) await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${linkedOrder.consignmentMandateId} FOR UPDATE`
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${linkedOrder.id} FOR UPDATE`
      const order = await tx.salesTransactionOrder.findUnique({ where: { id: linkedOrder.id } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      await ensureIndependentOperator(tx, request, order, 'sales_orders.refund')
      if (await tx.salesTransactionFinancialEvent.findUnique({ where: { orderId_eventType_reference: { orderId: order.id, eventType: 'refund', reference: body.reference } }, select: { id: true } })) throw createHttpError(409, '退款流水号已登记')
      if (!['pending_payment', 'paid', 'delivered', 'completed'].includes(order.status) || order.paidAmountCents <= 0) throw createHttpError(409, '销售订单当前不可登记退款')
      if (order.refundedAmountCents + body.amountCents > order.paidAmountCents) throw createHttpError(400, '退款金额超过已支付金额')
      if (order.consignmentMandateId) {
        const mandate = await tx.consignmentMandate.findUnique({ where: { id: order.consignmentMandateId }, select: { id: true, status: true, settlement: true } })
        const settlement = mandate?.settlement as Record<string, unknown> | null
        if (settlement?.status === 'paid_recorded' || mandate?.status === 'settled') throw createHttpError(409, '寄售结算已登记付款，退款需先由财务处理已付款结算')
      }
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'refund', reference: body.reference, amountCents: body.amountCents, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '退款流水号已登记'); throw error }
      const refunded = order.refundedAmountCents + body.amountCents
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { refundedAmountCents: refunded, status: refunded === order.paidAmountCents ? 'refunded' : order.status }, select: mobile ? mobileSalesOrderSelect : undefined })
      if (order.consignmentMandateId) {
        const mandate = await tx.consignmentMandate.findUnique({ where: { id: order.consignmentMandateId }, select: { id: true, status: true, settlement: true } })
        const settlement = mandate?.settlement as Record<string, unknown> | null
        if (mandate && settlement && ['pending_review', 'approved'].includes(String(settlement.status))) {
          const invalidated = { ...settlement, status: 'invalidated', invalidatedById: request.user.sub, invalidatedAt: new Date().toISOString(), invalidationReason: '销售订单退款后需重新计算寄售结算' }
          await tx.consignmentSettlementRevision.update({ where: { mandateId_version: { mandateId: mandate.id, version: Number(settlement.version) } }, data: { status: 'invalidated', snapshot: invalidated as Prisma.InputJsonValue } })
          await tx.consignmentMandate.update({ where: { id: mandate.id }, data: { status: 'sold', settlement: invalidated as Prisma.InputJsonValue } })
        }
      }
      if (order.commissionPlanId && order.paidAmountCents === order.totalAmountCents) {
        const remainingBasisCents = refunded === order.paidAmountCents ? 0
          : calculateExcludedFeeSummary(salesCommissionFees(order.feeSnapshot, refunded)).distributableCents
        await applyCommissionRefundAdjustment(tx, order.id, body.reference, body.amountCents, request.user.sub,
          body.amountCents, { source: 'sale', remainingBasisCents })
      }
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
    }, { isolationLevel: 'ReadCommitted' }).catch(error => auditSalesConflict(app, request, error))
    return success(result)
  })
  app.post('/v1/sales-orders/:id/transfer-evidence', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reference: z.string().trim().min(3).max(120), assetIds: z.array(z.string().trim().min(1)).min(1).max(10), transferredAt: z.coerce.date(), remark: z.string().trim().min(1).max(500) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${id} OR \`orderNo\` = ${id} ORDER BY \`id\` FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (!['used_vehicle_sale', 'consignment_sale'].includes(order.businessType)) throw createHttpError(409, '当前销售类型无需登记过户凭证')
      if (!['paid', 'delivered'].includes(order.status)) throw createHttpError(409, '订单必须已支付后才能登记过户凭证')
      const assets = await tx.fileAsset.findMany({ where: { id: { in: [...new Set(body.assetIds)] }, kind: `mall-transfer-${order.id}`, uploadedBy: request.user.sub, references: { some: { ownerType: 'sales_transaction_order', ownerId: order.id, field: 'transferEvidence', purpose: 'transfer-proof', visibility: 'private' } } }, select: { id: true } })
      if (assets.length !== new Set(body.assetIds).size) throw createHttpError(403, '过户凭证不存在、未受控或不属于当前订单')
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'transfer_evidence', reference: body.reference, amountCents: 0, evidence: { assetIds: body.assetIds, transferredAt: body.transferredAt.toISOString(), remark: body.remark } as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '过户凭证已登记'); throw error }
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.transfer_evidence.record', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reference, after: { assetIds: body.assetIds, transferredAt: body.transferredAt.toISOString() } } })
      return { orderId: order.id, reference: body.reference, assetIds: body.assetIds, transferredAt: body.transferredAt.toISOString() }
    })
    return success(result)
  })
  app.post('/v1/sales-orders/:id/transfer-evidence/upload', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const order = await app.prisma.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] }, select: { id: true, status: true, businessType: true } })
    if (!order) throw createHttpError(404, '销售交易订单不存在')
    if (!['used_vehicle_sale', 'consignment_sale'].includes(order.businessType) || !['paid', 'delivered'].includes(order.status)) throw createHttpError(409, '销售订单当前不允许上传过户凭证')
    const uploaded = await persistMultipartUpload(app, request, `mall-transfer-${order.id}`, { mediaOnly: false, allowedMimeTypes: proofMimeTypes, maxBytes: 15 * 1024 * 1024, mediaDescriptor: { domain: 'mall', entityId: order.id, purpose: 'transfer-proof', visibility: 'private' } })
    await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM SalesTransactionOrder WHERE id = ${order.id} FOR UPDATE`
      await tx.fileAssetReference.create({ data: { assetId: uploaded.id, ownerType: 'sales_transaction_order', ownerId: order.id, field: 'transferEvidence', purpose: 'transfer-proof', visibility: 'private' } })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.transfer_evidence.upload', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, after: { assetId: uploaded.id } } })
    })
    return success({ assetId: uploaded.id, mimeType: uploaded.mimeType })
  })
  app.post('/v1/sales-orders/:id/delivery', { preHandler: [app.authenticate] }, async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reference: z.string().trim().min(3).max(120), evidence: z.record(z.string(), z.unknown()).default({}) }).strict().parse(request.body)
    assertVinFreeJson(body.evidence)
    const linkedOrder = await app.prisma.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] }, select: { id: true, consignmentMandateId: true } })
    if (!linkedOrder) throw createHttpError(404, '销售交易订单不存在')
    const result = await app.prisma.$transaction(async tx => {
      if (linkedOrder.consignmentMandateId) await tx.$queryRaw`SELECT \`id\` FROM \`ConsignmentMandate\` WHERE \`id\` = ${linkedOrder.consignmentMandateId} FOR UPDATE`
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${linkedOrder.id} FOR UPDATE`
      const order = await tx.salesTransactionOrder.findUnique({ where: { id: linkedOrder.id } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      if (order.status !== 'paid' || order.paidAmountCents <= order.refundedAmountCents) throw createHttpError(409, '订单必须在已支付且未全额退款后才能登记交付')
      if (['used_vehicle_sale', 'consignment_sale'].includes(order.businessType)) {
        const transfer = await tx.salesTransactionFinancialEvent.findFirst({ where: { orderId: order.id, eventType: 'transfer_evidence' }, select: { id: true } })
        if (!transfer) throw createHttpError(409, '二手车或寄售订单必须先完成过户凭证复核后才能登记交付')
      }
      if (order.vehicleId) {
        await tx.$queryRaw`SELECT \`id\` FROM \`Vehicle\` WHERE \`id\` = ${order.vehicleId} FOR UPDATE`
        const reservation = await tx.vehicleSalesReservation.findFirst({ where: { vehicleId: order.vehicleId, status: { in: ['active', 'sold'] } } })
        if (reservation && reservation.orderId !== order.id) throw createHttpError(409, '车辆已被其他销售订单占用，不能登记交付')
        if (order.listingId && !reservation) throw createHttpError(409, '请先锁定交付车辆再登记交付')
        if (reservation) await tx.vehicleSalesReservation.update({ where: { id: reservation.id }, data: { status: 'sold' } })
      } else if (order.saleMode === 'preorder') throw createHttpError(409, '预售订单必须先关联真实交付车辆')
      if (order.listingId) await tx.salesListing.updateMany({ where: { id: order.listingId, status: 'reserved' }, data: { status: 'delivered' } })
      if (order.consignmentMandateId) {
        const changed = await tx.consignmentMandate.updateMany({ where: { id: order.consignmentMandateId, status: 'listed', vehicleId: order.vehicleId }, data: { status: 'sold' } })
        if (changed.count !== 1) throw createHttpError(409, '寄售委托状态已变化，请复核后交付')
      }
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'delivery', reference: body.reference, amountCents: 0, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '交付凭据已登记'); throw error }
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { status: 'delivered' }, select: mobile ? mobileSalesOrderSelect : undefined })
      await tx.adminAuditLog.create({ data: { module: 'sales_order', action: 'sales_order.delivery.record', actorId: request.user.sub, targetType: 'sales_transaction_order', targetId: order.id, reason: body.reference, after: { status: 'delivered' } } })
      return updated
    })
    return success(result)
  })
  app.post('/v1/sales-orders/:id/complete', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'sales_orders.complete')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ reference: z.string().trim().min(3).max(120), evidence: z.record(z.string(), z.unknown()).default({}) }).strict().parse(request.body)
    assertVinFreeJson(body.evidence)
    const result = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`SalesTransactionOrder\` WHERE \`id\` = ${id} OR \`orderNo\` = ${id} ORDER BY \`id\` FOR UPDATE`
      const order = await tx.salesTransactionOrder.findFirst({ where: { OR: [{ id }, { orderNo: id }] } })
      if (!order) throw createHttpError(404, '销售交易订单不存在')
      await ensureIndependentOperator(tx, request, order, 'sales_orders.complete')
      if (order.status !== 'delivered') throw createHttpError(409, '订单必须先完成交付登记')
      try { await tx.salesTransactionFinancialEvent.create({ data: { orderId: order.id, eventType: 'completion', reference: body.reference, amountCents: 0, evidence: body.evidence as Prisma.InputJsonValue, createdById: request.user.sub } }) } catch (error) { if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw createHttpError(409, '完成凭据已登记'); throw error }
      const updated = await tx.salesTransactionOrder.update({ where: { id: order.id }, data: { status: 'completed' }, select: mobile ? mobileSalesOrderSelect : undefined })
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
    }).catch(error => auditSalesConflict(app, request, error))
    return success(result)
  })
}
