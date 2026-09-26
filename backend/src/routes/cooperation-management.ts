import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'
import { cooperationRuleSchema, partnerInputSchema, partnerTransitions } from '../services/cooperation-rules.js'

async function platformOnly(app: FastifyInstance, request: FastifyRequest) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '合作业务尚未完成上线验收')
  const scope = await getAdminDataScope(app, request)
  if (scope.type !== 'platform') throw createHttpError(403, '合作方主体与计费规则由平台授权人员管理')
}
async function validateStores(app: FastifyInstance, ids: string[]) {
  if (await app.prisma.store.count({ where: { id: { in: ids } } }) !== ids.length) throw createHttpError(400, '所选门店不存在')
}
function payload(record: { stores: Array<{ storeId: string }>; [key: string]: unknown }) {
  const { stores, ...rest } = record
  return { ...rest, storeIds: stores.map(item => item.storeId) }
}
function settlementAccountPayload<T extends { accountNumber: string }>(account: T) {
  const { accountNumber, ...rest } = account
  return { ...rest, accountNumber: accountNumber.length > 4 ? `${'*'.repeat(Math.max(0, accountNumber.length - 4))}${accountNumber.slice(-4)}` : accountNumber }
}

export async function registerCooperationManagementRoutes(app: FastifyInstance) {
  const roleSchema = z.enum(['supplier','distributor','vehicle_source','operator','store','guide','route_supplier','service_provider'])
  const resourceSchema = z.object({ resourceType: z.enum(['vehicle','campsite','tour','guide','route','store','service']), resourceId: z.string().trim().min(1), relationRole: z.string().trim().min(1).max(60), basisPoints: z.number().int().min(0).max(10000).nullable().optional(), effectiveFrom: z.string().datetime({ offset: true }).nullable().optional(), effectiveTo: z.string().datetime({ offset: true }).nullable().optional() }).strict()
  const supplierProductSchema = z.object({
    code: z.string().trim().min(2).max(80),
    name: z.string().trim().min(2).max(160),
    serviceType: z.string().trim().min(1).max(60),
    businessType: z.enum(['tour', 'campsite', 'vehicle', 'service']),
    pricingUnit: z.enum(['per_person', 'per_child', 'per_day', 'per_group', 'fixed']),
    adultCostCents: z.number().int().min(0).default(0),
    childCostCents: z.number().int().min(0).default(0),
    fixedCostCents: z.number().int().min(0).default(0),
    settlementMethod: z.string().trim().min(1).max(40).default('offline_bank_transfer'),
    assetIds: z.array(z.string().trim().min(1)).max(50).default([]),
    status: z.enum(['active', 'inactive']).default('active'),
    effectiveFrom: z.string().datetime({ offset: true }).nullable().optional(),
    effectiveTo: z.string().datetime({ offset: true }).nullable().optional()
  }).strict()
  const supplierProductPatchSchema = supplierProductSchema.partial()
  app.get('/v1/cooperation/partners/:id/supplier-products', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const query = z.object({ keyword: z.string().trim().max(120).default(''), status: z.enum(['active', 'inactive', 'all']).default('active') }).parse(request.query)
    return success(await app.prisma.cooperationSupplierProduct.findMany({
      where: { partnerId: id, ...(query.status === 'all' ? {} : { status: query.status }), ...(query.keyword ? { OR: [{ name: { contains: query.keyword } }, { code: { contains: query.keyword } }] } : {}) },
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }]
    }))
  })
  app.post('/v1/cooperation/partners/:id/supplier-products', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = supplierProductSchema.parse(request.body)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { id: true, status: true } })
    if (!partner || !['active', 'pending'].includes(partner.status)) throw createHttpError(404, '合作方不存在或尚未生效')
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom) > new Date(body.effectiveTo)) throw createHttpError(400, '供应产品生效时间不能晚于失效时间')
    return success(await app.prisma.cooperationSupplierProduct.create({ data: { ...body, partnerId: id, assetIds: body.assetIds as Prisma.InputJsonValue, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null } }))
  })
  app.patch('/v1/cooperation/partners/:id/supplier-products/:productId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, productId } = z.object({ id: z.string().min(1), productId: z.string().min(1) }).parse(request.params)
    const body = supplierProductPatchSchema.parse(request.body)
    const current = await app.prisma.cooperationSupplierProduct.findFirst({ where: { id: productId, partnerId: id } })
    if (!current) throw createHttpError(404, '供应产品不存在')
    const effectiveFrom = body.effectiveFrom === undefined ? current.effectiveFrom : body.effectiveFrom ? new Date(body.effectiveFrom) : null
    const effectiveTo = body.effectiveTo === undefined ? current.effectiveTo : body.effectiveTo ? new Date(body.effectiveTo) : null
    if (effectiveFrom && effectiveTo && effectiveFrom > effectiveTo) throw createHttpError(400, '供应产品生效时间不能晚于失效时间')
    return success(await app.prisma.cooperationSupplierProduct.update({ where: { id: productId }, data: { ...body, ...(body.assetIds ? { assetIds: body.assetIds as Prisma.InputJsonValue } : {}), effectiveFrom, effectiveTo } }))
  })
  app.get('/v1/cooperation/directories', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ resourceType: z.enum(['guide', 'route']), keyword: z.string().trim().max(120).default('') }).parse(request.query)
    if (query.resourceType === 'guide') {
      return success(await app.prisma.guideDirectory.findMany({ where: { status: 'active', ...(query.keyword ? { OR: [{ name: { contains: query.keyword } }, { guideNo: { contains: query.keyword } }] } : {}) }, orderBy: { name: 'asc' }, take: 100 }))
    }
    return success(await app.prisma.routeDirectory.findMany({ where: { status: 'active', ...(query.keyword ? { OR: [{ name: { contains: query.keyword } }, { routeNo: { contains: query.keyword } }, { departure: { contains: query.keyword } }, { destination: { contains: query.keyword } }] } : {}) }, orderBy: { name: 'asc' }, take: 100 }))
  })
  app.post('/v1/cooperation/directories', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const body = z.discriminatedUnion('resourceType', [
      z.object({ resourceType: z.literal('guide'), guideNo: z.string().trim().min(2).max(80), name: z.string().trim().min(2).max(120), phone: z.string().trim().max(30).nullable().optional(), remark: z.string().trim().max(500).default('') }).strict(),
      z.object({ resourceType: z.literal('route'), routeNo: z.string().trim().min(2).max(80), name: z.string().trim().min(2).max(120), departure: z.string().trim().min(1).max(80), destination: z.string().trim().min(1).max(80), remark: z.string().trim().max(500).default('') }).strict()
    ]).parse(request.body)
    if (body.resourceType === 'guide') {
      const { resourceType: _resourceType, ...data } = body
      return success(await app.prisma.guideDirectory.create({ data: { ...data, createdById: request.user.sub } }))
    }
    const { resourceType: _resourceType, ...data } = body
    return success(await app.prisma.routeDirectory.create({ data: { ...data, createdById: request.user.sub } }))
  })
  app.get('/v1/cooperation/partners/:id/profile', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, include: { stores: true, roles: { where: { status: 'active' } }, settlementAccounts: { where: { status: 'active' } }, resourceBindings: { where: { status: 'active' }, orderBy: { createdAt: 'desc' } } } })
    if (!partner) throw createHttpError(404, '合作方不存在')
    return success({ ...payload(partner), accountId: partner.accountId, roles: partner.roles, settlementAccounts: partner.settlementAccounts.map(({ accountNumber, ...account }) => ({ ...account, accountNumber: accountNumber.length > 4 ? `${'*'.repeat(Math.max(0, accountNumber.length - 4))}${accountNumber.slice(-4)}` : accountNumber })), resourceBindings: partner.resourceBindings })
  })
  app.post('/v1/cooperation/partners/:id/account', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ accountId: z.string().trim().min(1).nullable() }).strict().parse(request.body)
    if (body.accountId) {
      const account = await app.prisma.account.findUnique({ where: { id: body.accountId }, select: { id: true, status: true, userType: true } })
      if (!account || account.status !== 'active') throw createHttpError(400, '只能绑定有效账号')
      const existing = await app.prisma.cooperationPartner.findFirst({ where: { accountId: body.accountId, id: { not: id } }, select: { partnerNo: true } })
      if (existing) throw createHttpError(409, '该账号已绑定其他合作方')
    }
    return success(await app.prisma.cooperationPartner.update({ where: { id }, data: { accountId: body.accountId } }))
  })
  app.get('/v1/cooperation/partners/:id/channel-codes', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    return success(await app.prisma.distributionChannelCode.findMany({ where: { partnerId: id }, orderBy: { createdAt: 'desc' } }))
  })
  app.post('/v1/cooperation/partners/:id/channel-codes', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ code: z.string().trim().min(3).max(80), basisPoints: z.number().int().min(0).max(10000) }).strict().parse(request.body)
    const partner = await app.prisma.cooperationPartner.findFirst({ where: { id, status: 'active', roles: { some: { status: 'active', role: { in: ['distributor', 'store'] } } } }, select: { id: true } })
    if (!partner) throw createHttpError(400, '渠道主体必须是有效分销商或合作门店')
    return success(await app.prisma.distributionChannelCode.create({ data: { ...body, partnerId: id, createdById: request.user.sub } }))
  })
  app.post('/v1/cooperation/partners/:id/roles', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ role: roleSchema, config: z.record(z.unknown()).optional() }).strict().parse(request.body)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { id: true, status: true } })
    if (!partner || partner.status === 'terminated') throw createHttpError(404, '合作方不存在或已终止')
    return success(await app.prisma.cooperationPartnerRole.upsert({ where: { partnerId_role: { partnerId: id, role: body.role } }, create: { partnerId: id, role: body.role, config: (body.config ?? {}) as Prisma.InputJsonValue }, update: { status: 'active', config: (body.config ?? {}) as Prisma.InputJsonValue } }))
  })
  app.delete('/v1/cooperation/partners/:id/roles/:role', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, role } = z.object({ id: z.string().min(1), role: roleSchema }).parse(request.params)
    await app.prisma.cooperationPartnerRole.updateMany({ where: { partnerId: id, role }, data: { status: 'inactive' } })
    return success({ updated: true })
  })
  app.get('/v1/cooperation/partners/:id/settlement-accounts', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const items = await app.prisma.cooperationSettlementAccount.findMany({ where: { partnerId: id, status: 'active' }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] })
    return success({ items: items.map(settlementAccountPayload) })
  })
  app.post('/v1/cooperation/partners/:id/settlement-accounts', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = z.object({ accountType: z.enum(['bank','wechat','alipay']), accountName: z.string().trim().min(2).max(120), accountNumber: z.string().trim().min(4).max(120), bankName: z.string().trim().max(120).optional(), isDefault: z.boolean().default(false) }).strict().parse(request.body)
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { status: true } })
    if (!partner || !['active', 'pending'].includes(partner.status)) throw createHttpError(404, '合作方不存在或尚未生效')
    const saved = await app.prisma.$transaction(async tx => { if (body.isDefault) await tx.cooperationSettlementAccount.updateMany({ where: { partnerId: id, status: 'active' }, data: { isDefault: false } }); return tx.cooperationSettlementAccount.create({ data: { ...body, partnerId: id } }) })
    return success(settlementAccountPayload(saved))
  })
  app.put('/v1/cooperation/partners/:id/settlement-accounts/:accountId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, accountId } = z.object({ id: z.string().min(1), accountId: z.string().min(1) }).parse(request.params)
    const body = z.object({ accountType: z.enum(['bank','wechat','alipay']), accountName: z.string().trim().min(2).max(120), accountNumber: z.string().trim().min(4).max(120), bankName: z.string().trim().max(120).optional(), isDefault: z.boolean() }).strict().parse(request.body)
    const saved = await app.prisma.$transaction(async tx => {
      const current = await tx.cooperationSettlementAccount.findFirst({ where: { id: accountId, partnerId: id, status: 'active' } })
      if (!current) throw createHttpError(404, '结算账户不存在或已停用')
      if (body.isDefault) await tx.cooperationSettlementAccount.updateMany({ where: { partnerId: id, status: 'active', id: { not: accountId } }, data: { isDefault: false } })
      return tx.cooperationSettlementAccount.update({ where: { id: accountId }, data: body })
    })
    return success(settlementAccountPayload(saved))
  })
  app.delete('/v1/cooperation/partners/:id/settlement-accounts/:accountId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, accountId } = z.object({ id: z.string().min(1), accountId: z.string().min(1) }).parse(request.params)
    const current = await app.prisma.cooperationSettlementAccount.findFirst({ where: { id: accountId, partnerId: id, status: 'active' } })
    if (!current) throw createHttpError(404, '结算账户不存在或已停用')
    await app.prisma.cooperationSettlementAccount.update({ where: { id: accountId }, data: { status: 'inactive', isDefault: false } })
    return success({ updated: true })
  })
  app.post('/v1/cooperation/partners/:id/resources', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const body = resourceSchema.parse(request.body)
    if (body.effectiveFrom && body.effectiveTo && new Date(body.effectiveFrom).getTime() > new Date(body.effectiveTo).getTime()) throw createHttpError(400, '资源关系生效时间不能晚于失效时间')
    const partner = await app.prisma.cooperationPartner.findUnique({ where: { id }, select: { status: true, roles: { where: { status: 'active' }, select: { role: true } } } })
    if (!partner || partner.status === 'terminated') throw createHttpError(404, '合作方不存在或已终止')
    const roles = new Set(partner.roles.map(item => item.role))
    const allowedByRole: Record<string, string[]> = {
      vehicle_source: ['vehicle'], operator: ['vehicle'], store: ['store'], service_provider: ['service'],
      guide: ['guide'], route_supplier: ['route'], supplier: ['vehicle', 'campsite', 'tour', 'guide', 'route', 'service', 'store'],
      distributor: ['vehicle', 'campsite', 'tour', 'store']
    }
    if (!roles.has(body.relationRole) || !(allowedByRole[body.relationRole] ?? []).includes(body.resourceType)) throw createHttpError(400, '关联身份必须已登记且支持所选资源类型')
    const resourceExists = body.resourceType === 'vehicle' ? await app.prisma.vehicle.count({ where: { id: body.resourceId } }) : body.resourceType === 'campsite' ? await app.prisma.campsite.count({ where: { id: body.resourceId } }) : body.resourceType === 'tour' ? await app.prisma.tour.count({ where: { id: body.resourceId } }) : body.resourceType === 'store' ? await app.prisma.store.count({ where: { id: body.resourceId } }) : body.resourceType === 'service' ? await app.prisma.serviceWorkOrder.count({ where: { id: body.resourceId } }) : body.resourceType === 'guide' ? await app.prisma.guideDirectory.count({ where: { id: body.resourceId, status: 'active' } }) : await app.prisma.routeDirectory.count({ where: { id: body.resourceId, status: 'active' } })
    if (!resourceExists) throw createHttpError(400, '关联资源不存在')
    return success(await app.prisma.cooperationResourceBinding.upsert({ where: { partnerId_resourceType_resourceId_relationRole: { partnerId: id, resourceType: body.resourceType, resourceId: body.resourceId, relationRole: body.relationRole } }, create: { partnerId: id, resourceType: body.resourceType, resourceId: body.resourceId, relationRole: body.relationRole, basisPoints: body.basisPoints ?? null, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null }, update: { status: 'active', basisPoints: body.basisPoints ?? null, effectiveFrom: body.effectiveFrom ? new Date(body.effectiveFrom) : null, effectiveTo: body.effectiveTo ? new Date(body.effectiveTo) : null } }))
  })
  app.delete('/v1/cooperation/partners/:id/resources/:bindingId', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const { id, bindingId } = z.object({ id: z.string().min(1), bindingId: z.string().min(1) }).parse(request.params)
    await app.prisma.cooperationResourceBinding.updateMany({ where: { id: bindingId, partnerId: id }, data: { status: 'inactive' } })
    return success({ updated: true })
  })
  app.get('/v1/cooperation/rules/parties', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const query=z.object({keyword:z.string().trim().max(120).default('')}).parse(request.query)
    return success({items:await app.prisma.cooperationPartner.findMany({where:{status:'active',...(query.keyword?{OR:[{name:{contains:query.keyword}},{partnerNo:{contains:query.keyword}}]}:{})},select:{id:true,name:true,partnerNo:true,roles:{where:{status:'active'},select:{role:true}}},take:50,orderBy:{name:'asc'}}).then(items => items.map(item => ({ ...item, roles: item.roles.map(role => role.role) })))})
  })
  app.get('/v1/cooperation/partners', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const query = z.object({ keyword: z.string().trim().max(120).default(''), status: z.enum(['draft','pending','active','rejected','paused','terminated']).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }).parse(request.query)
    const where: Prisma.CooperationPartnerWhereInput = { ...(query.status ? {status:query.status} : {}), ...(query.keyword ? { OR: [{name:{contains:query.keyword}},{partnerNo:{contains:query.keyword}},{contactPhone:{contains:query.keyword}}] } : {}) }
    const [rows,total]=await Promise.all([app.prisma.cooperationPartner.findMany({where,include:{stores:true},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(query.page-1)*query.pageSize,take:query.pageSize}),app.prisma.cooperationPartner.count({where})])
    return success({ items:rows.map(payload),total,page:query.page,pageSize:query.pageSize })
  })
  app.post('/v1/cooperation/partners', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app, request)
    const parsed=partnerInputSchema.extend({requestId:z.string().uuid()}).safeParse(request.body)
    if(!parsed.success)throw createHttpError(400,'请完整填写合作方主体、联系人与适用门店')
    const {storeIds,requestId,...data}=parsed.data
    await validateStores(app,storeIds)
    const saved=await app.prisma.$transaction(async tx=>{
      const id='cp-'+requestId
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${id}))::text`
      const existing=await tx.cooperationPartner.findUnique({where:{id},include:{stores:true}})
      if(existing){
        const same=existing.createdById===request.user.sub&&Object.entries(data).every(([key,value])=>existing[key as keyof typeof data]===value)&&isDeepStrictEqual(existing.stores.map(s=>s.storeId).sort(),[...storeIds].sort())
        if(!same)throw createHttpError(409,'该提交编号已用于其他资料，请刷新核对')
        return existing
      }
      const record=await tx.cooperationPartner.create({data:{id,...data,partnerNo:'CP'+randomUUID().replaceAll('-','').slice(0,16).toUpperCase(),createdById:request.user.sub,updatedById:request.user.sub,stores:{create:storeIds.map(storeId=>({storeId}))}},include:{stores:true}})
      await tx.distributionChannelCode.create({ data: { code: `P-${record.partnerNo}`, partnerId: record.id, basisPoints: 0, status: 'active', createdById: request.user.sub } })
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.partner.create',actorId:request.user.sub,targetType:'cooperation_partner',targetId:record.id,after:payload(record) as Prisma.InputJsonValue}})
      return record
    })
    return success(payload(saved))
  })
  app.put('/v1/cooperation/partners/:id', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const {id}=z.object({id:z.string().min(1)}).parse(request.params)
    const parsed=partnerInputSchema.extend({expectedVersion:z.number().int().positive()}).safeParse(request.body)
    if(!parsed.success)throw createHttpError(400,'合作方资料或版本无效')
    const {storeIds,expectedVersion,...data}=parsed.data
    await validateStores(app,storeIds)
    return success(payload(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "CooperationPartner" WHERE "id" = ${id} FOR UPDATE`
      const record=await tx.cooperationPartner.findUnique({where:{id},include:{stores:true}})
      if(!record)throw createHttpError(404,'合作方不存在')
      if(record.version!==expectedVersion)throw createHttpError(409,'合作方资料已更新，请刷新后重试')
      if(!['draft','rejected'].includes(record.status))throw createHttpError(409,'仅草稿或驳回资料可编辑，已生效主体不得直接改写')
      await tx.cooperationPartnerStore.deleteMany({where:{partnerId:id}})
      const saved=await tx.cooperationPartner.update({where:{id},data:{...data,version:{increment:1},updatedById:request.user.sub,stores:{create:storeIds.map(storeId=>({storeId}))}},include:{stores:true}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.partner.update',actorId:request.user.sub,targetType:'cooperation_partner',targetId:id,before:payload(record) as Prisma.InputJsonValue,after:payload(saved) as Prisma.InputJsonValue}})
      return saved
    })))
  })
  app.post('/v1/cooperation/partners/:id/status', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const {id}=z.object({id:z.string().min(1)}).parse(request.params)
    const body=z.object({expectedVersion:z.number().int().positive(),status:z.enum(['pending','active','rejected','paused','terminated']),reason:z.string().trim().min(5).max(1000)}).strict().safeParse(request.body)
    if(!body.success)throw createHttpError(400,'请指定状态、版本并说明至少5字的原因')
    return success(payload(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "CooperationPartner" WHERE "id" = ${id} FOR UPDATE`
      const record=await tx.cooperationPartner.findUnique({where:{id},include:{stores:true}})
      if(!record)throw createHttpError(404,'合作方不存在')
      if(record.version!==body.data.expectedVersion||!partnerTransitions[record.status]?.includes(body.data.status))throw createHttpError(409,'合作方状态或版本已变化，不允许本次转换')
      const saved=await tx.cooperationPartner.update({where:{id},data:{status:body.data.status,version:{increment:1},updatedById:request.user.sub},include:{stores:true}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.partner.status',actorId:request.user.sub,targetType:'cooperation_partner',targetId:id,reason:body.data.reason,before:{status:record.status,version:record.version},after:{status:saved.status,version:saved.version}}})
      return saved
    })))
  })
  app.get('/v1/cooperation/rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const query=z.object({businessType:z.enum(['temporary','managed','consignment']).optional(),page:z.coerce.number().int().min(1).default(1)}).parse(request.query)
    const where={businessType:query.businessType}
    const [items,total]=await Promise.all([app.prisma.cooperationBusinessRule.findMany({where,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(query.page-1)*30,take:30}),app.prisma.cooperationBusinessRule.count({where})])
    return success({items,total,page:query.page,pageSize:30})
  })
  app.post('/v1/cooperation/rules', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const body=z.object({name:z.string().trim().min(2).max(120),config:cooperationRuleSchema}).strict().safeParse(request.body)
    if(!body.success)throw createHttpError(400,body.error.issues.map(issue=>issue.message).join('；'))
    const {name,config}=body.data
    const partnerIds=config.revenueShare.map(p=>p.partyId).filter(id=>id!=='platform')
    const parties=await app.prisma.cooperationPartner.findMany({where:{id:{in:partnerIds},status:'active'},select:{id:true,name:true,entityName:true}})
    if(parties.length!==partnerIds.length)throw createHttpError(400,'分润主体须为平台或有效合作方')
    const configSnapshot={...config,partySnapshots:config.revenueShare.map(p=>p.partyId==='platform'?{partyId:'platform',name:'平台',entityName:'平台'}:{partyId:p.partyId,name:parties.find(party=>party.id===p.partyId)!.name,entityName:parties.find(party=>party.id===p.partyId)!.entityName})}
    return success(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${'cooperation-rule:'+config.businessType}))::text`
      const latest=await tx.cooperationBusinessRule.findFirst({where:{businessType:config.businessType},orderBy:{version:'desc'}})
      if(latest?.status==='draft'&&latest.createdById===request.user.sub&&latest.name===name&&isDeepStrictEqual(latest.config,configSnapshot))return latest
      const saved=await tx.cooperationBusinessRule.create({data:{name,businessType:config.businessType,version:(latest?.version??0)+1,config:configSnapshot as Prisma.InputJsonValue,createdById:request.user.sub}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.rule.create',actorId:request.user.sub,targetType:'cooperation_rule',targetId:saved.id,after:{businessType:saved.businessType,version:saved.version,config}}})
      return saved
    }))
  })
  app.post('/v1/cooperation/rules/:id/approve', { preHandler: [app.authenticate] }, async request => {
    await platformOnly(app,request)
    const {id}=z.object({id:z.string().min(1)}).parse(request.params)
    const body=z.object({reason:z.string().trim().min(5).max(1000)}).strict().safeParse(request.body)
    if(!body.success)throw createHttpError(400,'请说明批准原因，至少5字')
    return success(await app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT "id" FROM "CooperationBusinessRule" WHERE "id" = ${id} FOR UPDATE`
      const rule=await tx.cooperationBusinessRule.findUnique({where:{id}})
      if(!rule)throw createHttpError(404,'规则版本不存在')
      if(rule.status==='approved')return rule
      const config=rule.config as {revenueShare:Array<{partyId:string}>}
      const ids=config.revenueShare.map(p=>p.partyId).filter(id=>id!=='platform').sort()
      for(const partnerId of ids)await tx.$queryRaw`SELECT "id" FROM "CooperationPartner" WHERE "id" = ${partnerId} FOR UPDATE`
      if(await tx.cooperationPartner.count({where:{id:{in:ids},status:'active'}})!==ids.length)throw createHttpError(409,'分润主体已暂停或终止，请建立更正规则')
      const saved=await tx.cooperationBusinessRule.update({where:{id},data:{status:'approved',approvedAt:new Date(),approvedById:request.user.sub}})
      await tx.adminAuditLog.create({data:{module:'cooperation',action:'cooperation.rule.approve',actorId:request.user.sub,targetType:'cooperation_rule',targetId:id,reason:body.data.reason,after:{version:saved.version,status:saved.status}}})
      return saved
    }))
  })
}
