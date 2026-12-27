import { canOperateMobileTask } from '../services/rental-handoff-scope.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { guaranteeAmountFromSnapshot } from '../services/rental-guarantee-service.js'
import { lockRentalOrder } from '../services/rental-payment-progression-service.js'
import { readPdfTemplates, buildPdfParameters, canUsePublishedContractTemplate } from '../services/contract-template-registry.js'
import { z } from 'zod'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { createHttpError, getAdminAuthorizationContext, ensureAdminStoreScope, ensurePlatformStaffPermission } from './admin-helpers.js'
import { contractTemplates, templateFields } from '../services/contract-templates.js'
import { contractHash, contractSummary, readContractArchiveContent, sendContract, syncContract } from '../services/electronic-contract-service.js'
import { JunziqianClient, junziqianConfigFromEnv, verifyJunziqianCallback, type JunziqianCallback, type JunziqianSigner } from '../services/junziqian-client.js'

const signerSchema = z.object({ accountId: z.string().min(1), fullName: z.string().trim().min(1).max(50),
  identityType: z.union([z.literal(1), z.literal(11), z.literal(12)]), identityCard: z.string().trim().min(1).max(40),
  mobile: z.string().regex(/^1\d{10}$/).optional(), email: z.string().email().optional(), searchKey: z.string().trim().min(1).max(60) }).strict()
const createSchema = z.object({ businessType: z.enum(['rental', 'hosting', 'new_vehicle_sale', 'used_vehicle_sale', 'consignment']), businessId: z.string().min(1),
  templateId: z.string().trim().min(1).max(120), version: z.number().int().min(1).max(1000), templateVersion: z.number().int().min(1).max(10000),
  fields: z.record(z.string(), z.string().max(8000)), signers: z.array(signerSchema).min(2).max(6) }).strict()

const rentalLessor = { fullName: '深圳市叨叨网络科技有限公司', creditCode: '91440300MA5GU5657U' }

function rentalGuaranteeFields(snapshot: Prisma.JsonValue | null) {
  const vehicle = guaranteeAmountFromSnapshot(snapshot, 'rental_deposit')
  const violation = guaranteeAmountFromSnapshot(snapshot, 'violation_deposit')
  if (vehicle === null || violation === null) throw createHttpError(409, '订单保证金快照不完整，请先核查订单')
  return { vehicleDepositAmount: (vehicle / 100).toFixed(2), violationDepositAmount: (violation / 100).toFixed(2) }
}

function rentalTenantIdentity(order: { contactName: string; contactDriverLicense: string | null; driverLicenseSnapshot: Prisma.JsonValue | null }) {
  const snapshot = order.driverLicenseSnapshot
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot) || typeof snapshot.name !== 'string' || typeof snapshot.licenseNo !== 'string' || typeof snapshot.verifiedAt !== 'string') {
    throw createHttpError(409, '订单缺少服务端驾驶证识别记录，请先核查驾驶证资料')
  }
  const number = snapshot.licenseNo.trim().toUpperCase()
  if (snapshot.name.trim() !== order.contactName.trim() || order.contactDriverLicense?.trim().toUpperCase() !== number) {
    throw createHttpError(409, '驾驶证识别姓名或证号与承租人不一致，请先核查')
  }
  if (!/^\d{17}[\dX]$/.test(number)) throw createHttpError(409, '当前签署平台不支持该驾驶证号格式，请联系管理员核查证件')
  return number
}

async function contractOfficeContext(app: FastifyInstance, req: FastifyRequest, mobile: boolean) {
  if (!mobile) return getAdminAuthorizationContext(app, req, 'system.settings.manage')
  await ensurePlatformStaffPermission(app, req, 'system.settings.manage')
  return { dataScope: { type: 'platform' as const, storeId: null, organizationId: null } }
}

async function authorized(app: FastifyInstance, req: FastifyRequest, admin: boolean, mobile = false) {
  const { id } = req.params as { id: string }
  const record = await app.prisma.electronicContract.findUnique({ where: { id } })
  if (!record) throw createHttpError(404, '合同不存在')
  if (admin) {
    const auth = await contractOfficeContext(app, req, mobile)
    await ensureAdminStoreScope(app, req, auth.dataScope, { actionCode: 'system.settings.manage', targetType: 'electronic_contract', targetId: id, storeId: record.storeId })
  } else if (record.accountId !== req.user.sub) throw createHttpError(404, '合同不存在')
  return record
}

export async function registerElectronicContractAdminRoutes(app: FastifyInstance, mobile = false) {
  app.get('/v1/electronic-contracts/templates', { preHandler: [app.authenticate] }, async req => {
    await contractOfficeContext(app, req, mobile)
    const versions=await readPdfTemplates(app.prisma)
    return success(versions.filter(v=>canUsePublishedContractTemplate(v)&&['rental','hosting','new_vehicle_sale','used_vehicle_sale','consignment'].includes(v.businessType)).map(v=>({...v,fields:templateFields(v.id),format:'pdf',available:true})))
  })
  app.get('/v1/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    const auth = await contractOfficeContext(app, req, mobile)
    const records = await app.prisma.electronicContract.findMany({ where: auth.dataScope.type === 'platform' ? {} : { storeId: auth.dataScope.storeId || '__none__' }, take: 100, orderBy: { createdAt: 'desc' } })
    return success(records.map(contractSummary))
  })
  app.post('/v1/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    const auth = await contractOfficeContext(app, req, mobile)
    const parsed = createSchema.safeParse(req.body)
    if (!parsed.success) throw createHttpError(400, '合同字段或签署方资料不完整')
    const body = parsed.data
    const template = contractTemplates.find(item => item.id === body.templateId)
    if (!template || template.businessType !== body.businessType) throw createHttpError(400, '业务与PDF模板不匹配')
    const published=(await readPdfTemplates(app.prisma)).find(t=>t.id===body.templateId&&t.version===body.templateVersion&&t.status==='published')
    if(!published||!canUsePublishedContractTemplate(published))throw createHttpError(409,'请先在合同与协议中心发布符合审定要求且已绑定的PDF模板')
    let accountId: string; let storeId: string
    let rentalVersion: number | undefined
    let fixedFields: Record<string, string> = {}
    if (body.businessType === 'rental') {
      const order = await app.prisma.order.findUnique({ where: { id: body.businessId }, include: { vehicle: true } })
      if (!order || ['cancelled', 'refunded'].includes(order.status)) throw createHttpError(400, '租赁订单不存在或已取消')
      rentalVersion = order.pricingVersion
      accountId = order.accountId; storeId = order.pickupStoreId
      const formatRentalTime = (value: Date) => new Intl.DateTimeFormat('zh-CN', {
        timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
      }).format(value)
      const rentalPeriod = `${formatRentalTime(order.pickupTime)} 至 ${formatRentalTime(order.returnTime)}（北京时间）`
      fixedFields = { orderNo: order.orderNo, payableAmount: (order.actualAmount / 100).toFixed(2), renterName: order.contactName,
        renterIdentity: rentalTenantIdentity(order), plateNumber: order.vehicle.licensePlate || '', rentalPeriod,
        ...rentalGuaranteeFields(order.pricingSnapshot) }
      const customer = body.signers.find(s => s.accountId === accountId)
      if (customer?.identityCard !== fixedFields.renterIdentity || customer.fullName !== order.contactName || customer.mobile !== order.contactPhone) throw createHttpError(400, '签署人须与订单实际承租人一致，请先核验订单联系人')
    } else if (body.businessType === 'hosting') {
      const binding = await app.prisma.hostingVehicleBinding.findUnique({ where: { id: body.businessId }, include: { vehicle: true } })
      if (!binding) throw createHttpError(400, '托管车辆绑定不存在')
      accountId = binding.accountId; storeId = binding.vehicle.storeId
      fixedFields = { vehicleIdentification: `${binding.vehicle.name} / ${binding.plateNumber}` }
    } else if (body.businessType === 'consignment') {
      const mandate = await app.prisma.consignmentMandate.findUnique({ where: { id: body.businessId } })
      if (!mandate || !['pending_authorization', 'authorized', 'vehicle_linked', 'listed', 'sold', 'settlement_pending', 'settled'].includes(mandate.status)) throw createHttpError(400, '寄售委托不存在或尚未进入授权阶段')
      const vehicle = mandate.vehicleId ? await app.prisma.vehicle.findUnique({ where: { id: mandate.vehicleId } }) : null
      if (!vehicle) throw createHttpError(400, '寄售委托尚未关联真实车辆')
      accountId = mandate.ownerAccountId
      storeId = mandate.storeId || vehicle.storeId
      fixedFields = { vehicleIdentification: `${vehicle.name} / ${vehicle.licensePlate || '车牌待核验'}` }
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
      fixedFields = { buyerName: (body.signers.find(s => s.accountId === accountId)?.fullName || ''), vehicleIdentification: vehicle ? `${vehicle.name} / ${vehicle.licensePlate || '车牌待核验'}` : `${model?.model || '车型预售'} / 预售车辆待交付` }
    }
    await ensureAdminStoreScope(app, req, auth.dataScope, { actionCode: 'system.settings.manage', targetType: 'contract_business', targetId: body.businessId, storeId })
    if (new Set(body.signers.map(s => s.identityCard)).size !== body.signers.length || new Set(body.signers.map(s => s.accountId)).size !== body.signers.length) throw createHttpError(400, '签署身份不能重复')
    if (!body.signers.some(s => s.accountId === accountId && s.identityType === 1) || body.signers.some(s => s.identityType === 1 ? s.accountId !== accountId : s.accountId !== req.user.sub || !s.email)) throw createHttpError(400, '仅支持业务本人及当前企业经办人；不可指定他人代签')
    const person = body.signers.find(s => s.identityType === 1)!
    const enterprise = body.signers.find(s => s.identityType >= 11)!
    const rental = body.businessType === 'rental'
    if (rental && (enterprise.fullName !== rentalLessor.fullName || enterprise.identityCard !== rentalLessor.creditCode)) {
      throw createHttpError(400, '出租方签署身份必须与平台公司一致')
    }
    const ownerFlow = body.businessType === 'hosting' || body.businessType === 'consignment'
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
      const record = await app.prisma.$transaction(async tx => {
        if (rentalVersion !== undefined) {
          const current = await lockRentalOrder(tx, body.businessId)
          if (current.pricingVersion !== rentalVersion || ['cancelled', 'refunded'].includes(current.status)) throw createHttpError(409, '订单车辆或价格已变化，请刷新后重新准备合同')
        }
        return tx.electronicContract.create({ data: { ...key, accountId, storeId, title: template.title, html: pdfPayload, contentHash,
          signers: body.signers as unknown as Prisma.InputJsonValue, createdBy: req.user.sub,
          events: { create: { eventKey: `created:${crypto.randomUUID()}`, kind: `created:${req.user.sub}`, processed: true } } } })
      })
      return success(contractSummary(record))
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') throw createHttpError(409, '合同版本已创建，请刷新核对')
      throw error
    }
  })
  for (const action of ['send', 'sync'] as const) {
    app.post(`/v1/electronic-contracts/:id/${action}`, { preHandler: [app.authenticate] }, async req => {
      const record = await authorized(app, req, true, mobile)
      await app.prisma.electronicContractEvent.create({ data: { contractId: record.id, eventKey: `${action}:${crypto.randomUUID()}`, kind: `${action}:${req.user.sub}`, processed: true } })
      try { return success(await (action === 'send' ? sendContract : syncContract)(app.prisma, record.id)) }
      catch { throw createHttpError(409, action === 'send' ? '暂不能发起：请检查企业认证、签约开关、回调配置及合同状态' : '合同状态同步未完成，请稍后重试') }
    })
  }
  registerContractViews(app, true, mobile)
}

const customerContractTypes = ['rental', 'rental_incident', 'hosting']

function registerContractViews(app: FastifyInstance, admin: boolean, mobile = false) {
  app.get('/v1/electronic-contracts/:id', { preHandler: [app.authenticate] }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    const record = await authorized(app, req, admin, mobile)
    let templateParameters:unknown=null
    if(admin){try{templateParameters=JSON.parse(record.html)}catch{/* 历史合同只显示摘要 */}}
    return success({ ...contractSummary(record), format: 'pdf', ...(admin?{templateParameters}:{}) })
  })
  app.post('/v1/electronic-contracts/:id/signing-link', { preHandler: [app.authenticate] }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    const record = await authorized(app, req, admin, mobile)
    if (!admin && !customerContractTypes.includes(record.businessType)) throw createHttpError(403, '该业务暂不支持小程序签署')
    if (!record.applyNo || !['pending', 'signed'].includes(record.status)) throw createHttpError(409, '合同当前不可签署')
    const signer = (record.signers as unknown as Array<JunziqianSigner & { accountId: string }>).find(s => s.accountId === req.user.sub)
    if (!signer) throw createHttpError(403, '当前账号不是合同签署角色')
    try { return success({ url: await new JunziqianClient(junziqianConfigFromEnv()).signingLink(record.applyNo, signer) }) }
    catch { throw createHttpError(502, '签署链接暂不可用') }
  })
  app.get('/v1/electronic-contracts/:id/file', { preHandler: [app.authenticate] }, async (req, reply) => {
    const record = await authorized(app, req, admin, mobile)
    if (record.archiveStatus !== 'archived' || !record.archiveAssetId) throw createHttpError(409, '合同尚未完成归档')
    const asset = await app.prisma.fileAsset.findFirst({ where: {
      id: record.archiveAssetId,
      storageProvider: 'oss',
      objectKey: { not: null },
      references: { some: { ownerType: 'electronic-contract', ownerId: record.id, field: 'archive', purpose: 'signed', visibility: 'private' } }
    } })
    if (!asset) throw createHttpError(409, '合同归档资产不存在')
    let bytes: Buffer
    try { bytes = await readContractArchiveContent(app.prisma, asset) }
    catch { throw createHttpError(503, '合同归档暂时不可读取') }
    if (contractHash(bytes) !== record.archiveHash) throw createHttpError(409, '归档文件校验失败')
    return reply.header('Cache-Control', 'no-store').header('Content-Disposition', `attachment; filename="contract-${record.id}.pdf"`).type('application/pdf').send(bytes)
  })
}

export async function registerElectronicContractUserRoutes(app: FastifyInstance) {
  app.get('/v1/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    const { orderId } = z.object({ orderId: z.string().trim().min(1).optional() }).parse(req.query)
    const accountId = req.user.sub
    const resolutions = orderId ? await app.prisma.orderIncidentResolutionLedger.findMany({ where: { orderId, accountId }, select: { id: true } }) : []
    const where: Prisma.ElectronicContractWhereInput = { accountId, businessType: { in: customerContractTypes }, ...(orderId ? { OR: [
      { businessType: 'rental', businessId: orderId },
      { businessType: 'rental_incident', businessId: { in: resolutions.map(row => row.id) } }
    ] } : {}) }
    return success((await app.prisma.electronicContract.findMany({ where, take: 100, orderBy: { createdAt: 'desc' } })).map(contractSummary))
  })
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
  const lessorName = '深圳市叨叨网络科技有限公司'
  const lessorCreditCode = '91440300MA5GU5657U'
  const taskCreateSchema = z.object({ send: z.boolean().default(true) }).strict()

  app.post('/v1/tasks/:id/incident-agreement', { preHandler: [app.authenticate] }, async req => {
    if (req.user.userType !== 'staff') throw createHttpError(403, '需要现场员工权限')
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const body = taskCreateSchema.parse(req.body)
    const template = contractTemplates.find(item => item.id === 'rental-incident-pdf-v1')!
    const published = (await readPdfTemplates(app.prisma)).filter(item => item.id === template.id && item.businessType === template.businessType && canUsePublishedContractTemplate(item)).sort((a,b) => b.version-a.version)[0]
    const email = process.env.JUNZIQIAN_ORGANIZATION_EMAIL?.trim()
    const record = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM FulfillmentTask WHERE id = ${id} FOR UPDATE`
      const task = await tx.fulfillmentTask.findFirst({ where: { id, assigneeId: req.user.sub } })
      if (!task || !task.orderId) throw createHttpError(404, '任务不存在或未分配给当前员工')
      if (!['pending', 'accepted', 'in_progress'].includes(task.status)) throw createHttpError(409, '当前任务不可发起异常协议')
      const lookup = await tx.orderIncidentResolutionLedger.findFirst({ where: { orderId: task.orderId, incident: { followUpTaskId: id } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } })
      if (!lookup) throw createHttpError(409, '请先完成异常处理决定')
      await tx.$queryRaw`SELECT id FROM OrderIncidentResolutionLedger WHERE id = ${lookup.id} FOR UPDATE`
      const decision = await tx.orderIncidentResolutionLedger.findUniqueOrThrow({ where: lookup, include: { order: { include: { vehicle: true } } } })
      const order = decision.order
      if (decision.status !== 'confirmed' || decision.agreementSignedAt || !['in_use', 'suspended'].includes(order.status)) throw createHttpError(409, '当前订单或处理决定不可发起异常协议')
      if (await tx.orderIncidentTopUp.count({ where: { resolutionId: decision.id } })) throw createHttpError(409, '异常结算已执行，不可重新发起协议')
      if (!published) throw createHttpError(409, '请先发布已完成法务审定的异常协议模板')
      if (!email || !z.string().email().safeParse(email).success) throw createHttpError(409, '合同企业签署邮箱尚未配置')
      if (!/^1\d{10}$/.test(order.contactPhone)) throw createHttpError(409, '请先核验承租人联系方式')
      const tenantIdentity = rentalTenantIdentity(order)
      const signers = [
        { accountId: order.accountId, fullName: order.contactName, identityType: 1, identityCard: tenantIdentity, mobile: order.contactPhone, searchKey: '承租方签署处' },
        { accountId: req.user.sub, fullName: lessorName, identityType: 11, identityCard: lessorCreditCode, email, searchKey: '出租方签署处' }
      ]
      const responsibilities: Record<string, string> = { customer: '客户责任', platform: '平台责任', vehicle_owner: '车主责任', third_party: '第三方责任', shared: '共同责任' }
      const responsibility = responsibilities[decision.responsibility]
      if (!responsibility) throw createHttpError(409, '请先确认异常责任')
      const cap = decision.approvedClaimAmount > 0 ? decision.approvedClaimAmount : decision.claimAmount
      if (decision.deductGuaranteeAmount > cap) throw createHttpError(409, '结算金额超过责任上限')
      const templateParams = buildPdfParameters(template, { lessorName, lessorCreditCode, orderNo: order.orderNo, tenantName: order.contactName, tenantIdentity, vehiclePlateNumber: order.vehicle.licensePlate || '', resolutionNo: decision.resolutionNo, responsibility, responsibilityLimitAmount: (cap / 100).toFixed(2), settlementAmount: (decision.deductGuaranteeAmount / 100).toFixed(2), resolution: decision.resolution })
      const html = JSON.stringify({ format: 'pdf', templateNo: published.providerTemplateNo, templateVersion: published.version, fileAssetId: published.fileAssetId, fileHash: published.fileHash, templateParams })
      const prior = await tx.electronicContract.findFirst({ where: { businessType: 'rental_incident', businessId: decision.id }, orderBy: { version: 'desc' } })
      if (prior && !['refused', 'voided'].includes(prior.status)) return prior
      return tx.electronicContract.create({ data: { businessType: 'rental_incident', businessId: decision.id, accountId: order.accountId, storeId: order.pickupStoreId, templateId: template.id, version: (prior?.version ?? 0) + 1, title: template.title, html, contentHash: contractHash(html + JSON.stringify(signers)), signers, createdBy: req.user.sub } })
    })
    return success(body.send ? await sendContract(app.prisma, record.id) : contractSummary(record))
  })

  app.post('/v1/tasks/:id/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    if (req.user.userType !== 'staff') throw createHttpError(403, '需要现场员工权限')
    const task = await app.prisma.fulfillmentTask.findFirst({ where: { id: (req.params as { id: string }).id }, include: { order: { include: { vehicle: true } } } })
    if (!task || !task.order || !await canOperateMobileTask(app.prisma, req.user.sub, task, req.user.sessionId)) throw createHttpError(404, '未找到可办理合同的现场记录')
    if (task.order.cancellationRequestStatus === 'pending') throw createHttpError(409, '取消申请待审核，暂不能发起租赁合同')
    if (!['pending', 'accepted', 'in_progress'].includes(task.status) || task.order.status !== 'ready') throw createHttpError(409, '当前任务或订单状态不能发起租赁合同')
    if (task.taskType !== 'pickup') throw createHttpError(409, '只有取车任务可以发起租赁主合同')
    const body = taskCreateSchema.parse(req.body)
    const published = (await readPdfTemplates(app.prisma))
      .filter(item => item.businessType === 'rental' && canUsePublishedContractTemplate(item) && contractTemplates.some(def => def.id === item.id && def.businessType === 'rental'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.version - a.version)[0]
    if (!published) throw createHttpError(409, '请先发布并绑定已完成法务审定的租赁合同PDF模板')
    const template = contractTemplates.find(item => item.id === published.id)!
    const order = task.order
    const configuredEmail = process.env.JUNZIQIAN_ORGANIZATION_EMAIL?.trim()
    if (!configuredEmail || !z.string().email().safeParse(configuredEmail).success) throw createHttpError(409, '合同企业签署邮箱尚未配置')
    if (!order.contactName.trim() || !/^1\d{10}$/.test(order.contactPhone)) throw createHttpError(409, '请先核验并完善订单承租人身份资料')
    const tenantIdentity = rentalTenantIdentity(order)
    const signers = [
      { accountId: order.accountId, fullName: order.contactName, identityType: 1 as const, identityCard: tenantIdentity, mobile: order.contactPhone, searchKey: '承租方签署处' },
      { accountId: req.user.sub, fullName: lessorName, identityType: 11 as const, identityCard: lessorCreditCode, email: configuredEmail, searchKey: '出租方签署处' }
    ]
    const customer = signers.find(signer => signer.accountId === order.accountId)
    const formatTime = (value: Date) => new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(value)
    if (!customer || customer.identityCard !== tenantIdentity || customer.fullName !== order.contactName || customer.mobile !== order.contactPhone) throw createHttpError(400, '签署人须与订单实际承租人一致，请先核验订单联系人')
    const enterprise = signers.find(signer => signer.identityType >= 11)
    if (!enterprise || enterprise.accountId !== req.user.sub || enterprise.searchKey !== '出租方签署处' || customer.searchKey !== '承租方签署处' || !enterprise.email) throw createHttpError(400, '合同签署角色或现场经办人资料不完整')
    const fixed = { orderNo: order.orderNo, payableAmount: (order.actualAmount / 100).toFixed(2), renterName: order.contactName, renterIdentity: tenantIdentity, plateNumber: order.vehicle.licensePlate || '', rentalPeriod: `${formatTime(order.pickupTime)} 至 ${formatTime(order.returnTime)}（北京时间）`, ...rentalGuaranteeFields(order.pricingSnapshot) }
    const templateParams = buildPdfParameters(template, { ...fixed, lessorName: enterprise.fullName, lessorCreditCode: enterprise.identityCard, tenantName: fixed.renterName, tenantIdentity: fixed.renterIdentity, vehiclePlateNumber: fixed.plateNumber, businessId: order.id })
    const pdfPayload = JSON.stringify({ format: 'pdf', templateNo: published.providerTemplateNo, templateVersion: published.version, fileAssetId: published.fileAssetId, fileHash: published.fileHash, templateParams })
    const contentHash = contractHash(pdfPayload + JSON.stringify(signers))
    const record = await app.prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, 'rental-contract:' + order.id)
      const current = await lockRentalOrder(tx, order.id)
      if (current.status !== 'ready' || current.pricingVersion !== order.pricingVersion || current.vehicleId !== order.vehicleId) throw createHttpError(409, '订单状态、车辆或价格已变化，请刷新任务')
      if (current.cancellationRequestStatus === 'pending') throw createHttpError(409, '取消申请待审核，暂不能发起租赁合同')
      const currentTask = await tx.fulfillmentTask.findUnique({ where: { id: task.id }, include: { order: true } })
      if (!currentTask || !await canOperateMobileTask(tx, req.user.sub, currentTask, req.user.sessionId) || currentTask.taskType !== 'pickup' || !['pending', 'accepted', 'in_progress'].includes(currentTask.status)) {
        throw createHttpError(409, '任务已更新，请刷新后重新发起合同')
      }
      const prior = await tx.electronicContract.findFirst({ where: { businessType: 'rental', businessId: order.id }, orderBy: [{ createdAt: 'desc' }, { version: 'desc' }] })
      if (prior && !['refused', 'voided', 'superseded'].includes(prior.status)) return prior
      const key = { businessType: 'rental', businessId: order.id, templateId: published.id, version: (prior?.version ?? 0) + 1 }
      return tx.electronicContract.create({ data: { ...key, accountId: order.accountId, storeId: order.pickupStoreId, title: template.title, html: pdfPayload, contentHash, signers: signers as unknown as Prisma.InputJsonValue, createdBy: req.user.sub, events: { create: { eventKey: 'created:' + crypto.randomUUID(), kind: 'created:' + req.user.sub, processed: true } } } })
    })
    return success(body.send ? await sendContract(app.prisma, record.id) : contractSummary(record))
  })

  app.get('/v1/tasks/:id/electronic-contracts', { preHandler: [app.authenticate] }, async req => {
    if (req.user.userType !== 'staff') throw createHttpError(403, '需要现场员工权限')
    const task = await app.prisma.fulfillmentTask.findFirst({ where: { id: (req.params as { id: string }).id }, include: { order: true } })
    if (!task || !await canOperateMobileTask(app.prisma, req.user.sub, task, req.user.sessionId)) throw createHttpError(404, '未找到可查看的现场记录')
    if (!task.orderId) return success([])
    const resolutions = await app.prisma.orderIncidentResolutionLedger.findMany({
      where: { orderId: task.orderId, incident: { followUpTaskId: task.id } }, select: { id: true }
    })
    const rows = await app.prisma.electronicContract.findMany({
      where: { OR: [
        { businessType: 'rental', businessId: task.orderId },
        { businessType: 'rental_incident', businessId: { in: resolutions.map(resolution => resolution.id) } }
      ] },
      orderBy: [{ createdAt: 'desc' }, { version: 'desc' }], take: 20
    })
    return success(rows.map(contractSummary))
  })
}
