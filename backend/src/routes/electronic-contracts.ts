import { readPdfTemplates, buildPdfParameters } from '../services/contract-template-registry.js'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { createHttpError, getAdminAuthorizationContext, ensureAdminStoreScope } from './admin-helpers.js'
import { contractTemplates, templateFields } from '../services/contract-templates.js'
import { contractHash, contractSummary, sendContract, syncContract, archiveRoot } from '../services/electronic-contract-service.js'
import { JunziqianClient, junziqianConfigFromEnv, verifyJunziqianCallback, type JunziqianCallback, type JunziqianSigner } from '../services/junziqian-client.js'

const signerSchema = z.object({ accountId: z.string().min(1), fullName: z.string().trim().min(1).max(50),
  identityType: z.union([z.literal(1), z.literal(11), z.literal(12)]), identityCard: z.string().trim().min(1).max(40),
  mobile: z.string().regex(/^1\d{10}$/).optional(), email: z.string().email().optional(), searchKey: z.string().trim().min(1).max(60) }).strict()
const createSchema = z.object({ businessType: z.enum(['rental', 'hosting', 'new_vehicle_sale', 'used_vehicle_sale', 'consignment']), businessId: z.string().min(1),
  templateId: z.string().trim().min(1).max(120), version: z.number().int().min(1).max(1000), templateVersion: z.number().int().min(1).max(10000),
  fields: z.record(z.string().max(8000)), signers: z.array(signerSchema).min(2).max(6) }).strict()

async function authorized(app: FastifyInstance, req: FastifyRequest, admin: boolean) {
  const { id } = req.params as { id: string }
  const record = await app.prisma.electronicContract.findUnique({ where: { id } })
  if (!record) throw createHttpError(404, '合同不存在')
  if (admin) {
    const auth = await getAdminAuthorizationContext(app, req, 'system.settings.manage')
    await ensureAdminStoreScope(app, req, auth.dataScope, { actionCode: 'system.settings.manage', targetType: 'electronic_contract', targetId: id, storeId: record.storeId })
  } else if (record.accountId !== req.user.sub) throw createHttpError(404, '合同不存在')
  return record
}

export async function registerElectronicContractAdminRoutes(app: FastifyInstance) {
  app.get('/v1/electronic-contracts/templates', { preHandler: [app.authenticate] }, async req => {
    await getAdminAuthorizationContext(app, req, 'system.settings.manage')
    const versions=await readPdfTemplates(app.prisma)
    return success(versions.filter(v=>v.status==='published'&&['rental','hosting','new_vehicle_sale','used_vehicle_sale','consignment'].includes(v.businessType)).map(v=>({...v,fields:templateFields(v.id),format:'pdf',available:true})))
  })
  app.get('/v1/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    const auth = await getAdminAuthorizationContext(app, req, 'system.settings.manage')
    const records = await app.prisma.electronicContract.findMany({ where: auth.dataScope.type === 'platform' ? {} : { storeId: auth.dataScope.storeId || '__none__' }, take: 100, orderBy: { createdAt: 'desc' } })
    return success(records.map(contractSummary))
  })
  app.post('/v1/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    const auth = await getAdminAuthorizationContext(app, req, 'system.settings.manage')
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) throw createHttpError(400, '合同字段或签署方资料不完整')
    const body = parsed.data
    const template = contractTemplates.find(item => item.id === body.templateId)
    if (!template || template.businessType !== body.businessType) throw createHttpError(400, '业务与PDF模板不匹配')
    const published=(await readPdfTemplates(app.prisma)).find(t=>t.id===body.templateId&&t.version===body.templateVersion&&t.status==='published')
    if(!published?.providerTemplateNo)throw createHttpError(409,'请先在合同与协议中心发布并绑定PDF模板')
    let accountId: string; let storeId: string
    let fixedFields: Record<string, string> = {}
    if (body.businessType === 'rental') {
      const order = await app.prisma.order.findUnique({ where: { id: body.businessId }, include: { vehicle: true } })
      if (!order || ['cancelled', 'refunded'].includes(order.status)) throw createHttpError(400, '租赁订单不存在或已取消')
      accountId = order.accountId; storeId = order.pickupStoreId
      const formatRentalTime = (value: Date) => new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
      }).format(value)
      const rentalPeriod = `${formatRentalTime(order.pickupTime)} 至 ${formatRentalTime(order.returnTime)}（北京时间）`
      fixedFields = { orderNo: order.orderNo, payableAmount: (order.actualAmount / 100).toFixed(2), renterName: order.contactName,
        renterIdentity: order.contactIdCard || '', plateNumber: order.vehicle.licensePlate || '', rentalPeriod }
      const customer = body.signers.find(s => s.accountId === accountId)
      if (!order.contactIdCard || customer?.identityCard !== order.contactIdCard || customer.fullName !== order.contactName || customer.mobile !== order.contactPhone) throw createHttpError(400, '签署人须与订单实际承租人一致，请先核验订单联系人')
    } else if (body.businessType === 'hosting') {
      const binding = await app.prisma.hostingVehicleBinding.findUnique({ where: { id: body.businessId }, include: { vehicle: true } })
      if (!binding) throw createHttpError(400, '托管车辆绑定不存在')
      accountId = binding.accountId; storeId = binding.vehicle.storeId
      fixedFields = { vehicleIdentification: `${binding.vehicle.name} / ${binding.plateNumber} / ${binding.vehicle.vin || 'VIN待核验'}` }
      if (!binding.vehicle.vin) throw createHttpError(400, '车辆VIN尚未核验')
    } else if (body.businessType === 'consignment') {
      const mandate = await app.prisma.consignmentMandate.findUnique({ where: { id: body.businessId } })
      if (!mandate || !['authorized', 'vehicle_linked', 'listed', 'sold', 'settlement_pending', 'settled'].includes(mandate.status)) throw createHttpError(400, '寄售委托不存在或尚未完成授权')
      const authorization = mandate.authorization as { evidenceAssetId?: string; signedContractId?: string } | null
      if (!authorization?.evidenceAssetId && !authorization?.signedContractId) throw createHttpError(400, '寄售委托缺少有效授权凭证')
      const vehicle = mandate.vehicleId ? await app.prisma.vehicle.findUnique({ where: { id: mandate.vehicleId } }) : null
      if (!vehicle) throw createHttpError(400, '寄售委托尚未关联真实车辆')
      accountId = mandate.ownerAccountId
      storeId = mandate.storeId || vehicle.storeId
      fixedFields = { vehicleIdentification: `${vehicle.name} / ${vehicle.licensePlate || '车牌待核验'} / ${vehicle.vin || 'VIN待核验'}` }
    } else {
      const order = await app.prisma.salesTransactionOrder.findUnique({ where: { id: body.businessId } })
      if (!order || order.businessType !== body.businessType || ['cancelled', 'refunded'].includes(order.status)) throw createHttpError(400, '销售订单不存在、业务类型不匹配或已取消')
      if (!order.buyerAccountId) throw createHttpError(400, '销售订单缺少买方账号')
      const vehicle = order.vehicleId ? await app.prisma.vehicle.findUnique({ where: { id: order.vehicleId } }) : null
      if (body.businessType === 'used_vehicle_sale' && !vehicle) throw createHttpError(400, '二手车合同必须关联真实车辆')
      const model = order.brandModelProfileId ? await app.prisma.brandModelProfile.findUnique({ where: { id: order.brandModelProfileId } }) : null
      if (!vehicle && body.businessType === 'new_vehicle_sale' && order.saleMode !== 'preorder') throw createHttpError(400, '新车现车合同必须关联真实车辆')
      accountId = order.buyerAccountId
      storeId = vehicle?.storeId || (order.resourceSnapshot as { storeId?: string } | null)?.storeId || ''
      if (!storeId) throw createHttpError(400, '销售订单缺少门店关系')
      fixedFields = { buyerName: (body.signers.find(s => s.accountId === accountId)?.fullName || ''), vehicleIdentification: vehicle ? `${vehicle.name} / ${vehicle.licensePlate || '车牌待核验'} / ${vehicle.vin || 'VIN待核验'}` : `${model?.model || '车型预售'} / 预售车辆待交付` }
    }
    await ensureAdminStoreScope(app, req, auth.dataScope, { actionCode: 'system.settings.manage', targetType: 'contract_business', targetId: body.businessId, storeId })
    if (new Set(body.signers.map(s => s.identityCard)).size !== body.signers.length || new Set(body.signers.map(s => s.accountId)).size !== body.signers.length) throw createHttpError(400, '签署身份不能重复')
    if (!body.signers.some(s => s.accountId === accountId && s.identityType === 1) || body.signers.some(s => s.identityType === 1 ? s.accountId !== accountId : s.accountId !== req.user.sub || !s.email)) throw createHttpError(400, '仅支持业务本人及当前企业经办人；不可指定他人代签')
    const person = body.signers.find(s => s.identityType === 1)!
    const enterprise = body.signers.find(s => s.identityType >= 11)!
    const rental = body.businessType === 'rental'
    const ownerFlow = body.businessType === 'hosting' || body.businessType === 'consignment'
    const buyerFlow = body.businessType === 'new_vehicle_sale' || body.businessType === 'used_vehicle_sale'
    const expectedPersonRole = rental ? '承租方签署处' : ownerFlow ? '委托人签署处' : '买方签署处'
    const expectedEnterpriseRole = rental ? '出租方签署处' : ownerFlow ? '运营方签署处' : '卖方签署处'
    if (body.signers.length !== 2 || person.searchKey !== expectedPersonRole || enterprise.searchKey !== expectedEnterpriseRole) throw createHttpError(400, '签署角色与批准模板不一致')
    const identities: Record<string, string> = rental ? { lessorName: enterprise.fullName, lessorCreditCode: enterprise.identityCard, renterName: person.fullName, renterIdentity: person.identityCard }
      : ownerFlow ? { ownerName: person.fullName, ownerIdentity: person.identityCard, operatorName: enterprise.fullName, operatorIdentity: enterprise.identityCard }
      : { buyerName: person.fullName, buyerIdentity: person.identityCard, sellerName: enterprise.fullName, sellerIdentity: enterprise.identityCard }
    const templateParams = buildPdfParameters(template, {...fixedFields,...identities,businessId:body.businessId,tenantName:fixedFields.renterName||'',tenantIdentity:fixedFields.renterIdentity||'',vehiclePlateNumber:fixedFields.plateNumber||''})
    const pdfPayload = JSON.stringify({ format: 'pdf', templateNo: published.providerTemplateNo, templateVersion:published.version, fileAssetId:published.fileAssetId, fileHash:published.fileHash, templateParams })
    const contentHash = contractHash(pdfPayload + JSON.stringify(body.signers))
    const key = { businessType: body.businessType, businessId: body.businessId, templateId: body.templateId, version: body.version }
    const existing = await app.prisma.electronicContract.findUnique({ where: { businessType_businessId_templateId_version: key } })
    if (existing) {
      if (existing.contentHash !== contentHash) throw createHttpError(409, '同一版本已冻结，修改内容须新建版本')
      return success(contractSummary(existing))
    }
    try {
      const record = await app.prisma.electronicContract.create({ data: { ...key, accountId, storeId, title: template.title, html: pdfPayload, contentHash,
      signers: body.signers as unknown as Prisma.InputJsonValue, createdBy: req.user.sub,
      events: { create: { eventKey: `created:${crypto.randomUUID()}`, kind: `created:${req.user.sub}`, processed: true } } } })
      return success(contractSummary(record))
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw createHttpError(409, '合同版本已创建，请刷新核对')
      throw error
    }
  })
  for (const action of ['send', 'sync'] as const) {
    app.post(`/v1/electronic-contracts/:id/${action}`, { preHandler: [app.authenticate] }, async req => {
      const record = await authorized(app, req, true)
      await app.prisma.electronicContractEvent.create({ data: { contractId: record.id, eventKey: `${action}:${crypto.randomUUID()}`, kind: `${action}:${req.user.sub}`, processed: true } })
      try { return success(await (action === 'send' ? sendContract : syncContract)(app.prisma, record.id)) }
      catch { throw createHttpError(409, action === 'send' ? '暂不能发起：请检查企业认证、签约开关、回调配置及合同状态' : '合同状态同步未完成，请稍后重试') }
    })
  }
  registerContractViews(app, true)
}

function registerContractViews(app: FastifyInstance, admin: boolean) {
  app.get('/v1/electronic-contracts/:id', { preHandler: [app.authenticate] }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    const record = await authorized(app, req, admin)
    let templateParameters:unknown=null
    if(admin){try{templateParameters=JSON.parse(record.html)}catch{/* 历史合同只显示摘要 */}}
    return success({ ...contractSummary(record), format: 'pdf', ...(admin?{templateParameters}:{}) })
  })
  app.post('/v1/electronic-contracts/:id/signing-link', { preHandler: [app.authenticate] }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    const record = await authorized(app, req, admin)
    if (!record.applyNo || !['pending', 'signed'].includes(record.status)) throw createHttpError(409, '合同当前不可签署')
    const signer = (record.signers as unknown as Array<JunziqianSigner & { accountId: string }>).find(s => s.accountId === req.user.sub)
    if (!signer) throw createHttpError(403, '当前账号不是合同签署角色')
    try { return success({ url: await new JunziqianClient(junziqianConfigFromEnv()).signingLink(record.applyNo, signer) }) }
    catch { throw createHttpError(502, '签署链接暂不可用') }
  })
  app.get('/v1/electronic-contracts/:id/file', { preHandler: [app.authenticate] }, async (req, reply) => {
    const record = await authorized(app, req, admin)
    if (record.archiveStatus !== 'archived' || !record.archivePath) throw createHttpError(409, '合同尚未完成归档')
    const requested = path.resolve(record.archivePath)
    if (!requested.startsWith(archiveRoot() + path.sep)) throw createHttpError(409, '归档路径无效')
    const bytes = await readFile(requested)
    if (contractHash(bytes) !== record.archiveHash) throw createHttpError(409, '归档文件校验失败')
    return reply.header('Cache-Control', 'no-store').header('Content-Disposition', `attachment; filename="contract-${record.id}.pdf"`).type('application/pdf').send(bytes)
  })
}

export async function registerElectronicContractUserRoutes(app: FastifyInstance) {
  app.get('/v1/electronic-contracts', { preHandler: [app.authenticate] }, async req => success(
    (await app.prisma.electronicContract.findMany({ where: { accountId: req.user.sub }, take: 100, orderBy: { createdAt: 'desc' } })).map(contractSummary)))
  registerContractViews(app, false)
}

export async function registerElectronicContractCallback(app: FastifyInstance) {
  await app.register(async instance => {
    instance.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 262144 }, (_req, body, done) => done(null, body))
    instance.post('/api/integrations/junziqian/callback', { bodyLimit: 262144 }, async (req, reply) => {
      try {
        if (typeof req.body !== 'string') return reply.code(400).send({ success: false })
        const form = new URLSearchParams(req.body)
        if ([...form.keys()].some(key => form.getAll(key).length !== 1)) return reply.code(400).send({ success: false })
        const fields = Object.fromEntries(form) as JunziqianCallback & Record<string, unknown>
        if (!verifyJunziqianCallback(fields, junziqianConfigFromEnv())) return reply.code(401).send({ success: false })
        if (fields.method !== 'sign.status') return { success: false, msg: '未支持的回调类型' }
        const data = z.object({ applyNo: z.string(), signStatus: z.number().int().min(1).max(4) }).parse(JSON.parse(fields.data))
        const contract = await app.prisma.electronicContract.findUnique({ where: { applyNo: data.applyNo } })
        if (!contract) return { success: false, msg: '合同待关联，请重试' }
        const eventKey = contractHash(`${fields.appkey}:${fields.method}:${fields.data}`)
        await app.prisma.electronicContractEvent.upsert({ where: { eventKey }, create: { eventKey, contractId: contract.id, kind: 'sign.status' }, update: {} })
        return { success: true }
      } catch { return reply.code(400).send({ success: false, msg: '回调未完成' }) }
    })
  })
}

export async function registerElectronicContractOpsRoutes(app: FastifyInstance) {
  app.get('/v1/tasks/:id/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    if (req.user.userType !== 'mobile_admin') throw createHttpError(403, '需要现场员工权限')
    const task = await app.prisma.fulfillmentTask.findFirst({ where: { id: (req.params as { id: string }).id, assigneeId: req.user.sub } })
    if (!task) throw createHttpError(404, '任务不存在或未分配给当前员工')
    if (!task.orderId) return success([])
    const rows = await app.prisma.electronicContract.findMany({ where: { businessType: 'rental', businessId: task.orderId }, orderBy: { version: 'desc' }, take: 20 })
    return success(rows.map(contractSummary))
  })
}
