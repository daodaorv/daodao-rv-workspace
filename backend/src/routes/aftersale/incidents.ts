import { createHash } from 'node:crypto';
import { customAlphabet } from "nanoid";
import type { FastifyInstance } from "fastify";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { buildPagination, centsToYuan, createHttpError, ensurePcAdminUser, toIsoString } from ".././admin-helpers.js";
import { createAdminAuditLog } from ".././admin-system.js";
import { ensureUnifiedServiceWorkOrder } from "../../services/service-work-order-service.js";
import { persistMultipartUpload } from '../../lib/upload-asset.js'
import { requireAftersaleStore } from './mobile-scope.js'
import { getMobileAftersaleReadScope } from './mobile-scope.js'
import { type IncidentWithRelations, toOperationRecordPayload, toCustomerSummary, toVehicleSummary, toStoreSummary, toOrderSummary, incidentInclude, normalizeStringArray, findIncidentOrThrow, parseOptionalDate, yuanToCents, bindAftersalePrivateAssets } from './shared.js'

const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const incidentReportNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const listIncidentsQuerySchema = z.object({
  incidentId: z.string().trim().optional(),
  orderId: z.string().trim().optional(),
  status: z.string().trim().optional(),
  reportType: z.string().trim().optional(),
  reportNo: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const incidentReportTypes = ['accident', 'breakdown', 'rescue', 'violation', 'dispute'] as const

type IncidentReportType = typeof incidentReportTypes[number]

const incidentReportTypeText: Record<IncidentReportType, string> = {
  accident: '事故',
  breakdown: '故障',
  rescue: '救援',
  violation: '违章',
  dispute: '争议'
}

const adminIncidentOrderStatuses = ['paid', 'confirmed', 'ready', 'in_use', 'completed'] as const

const createIncidentReportSchema = z.object({
  requestId: z.string().uuid().optional(),
  orderIdOrOrderNo: z.string().trim().min(1),
  reportType: z.enum(incidentReportTypes),
  description: z.string().trim().min(1).max(1000),
  imageAssetIds: z.array(z.string().trim()).default([]),
  contactPhone: z.string().trim().regex(/^1[3-9]\d{9}$/).optional(),
  location: z.object({
    address: z.string().trim().max(120).optional(),
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional()
  }).optional(),
  status: z.enum(['reported', 'processing']).default('reported')
})

const updateIncidentStatusSchema = z.object({
  status: z.enum(['reported', 'processing', 'resolved', 'closed', 'rejected']),
  remark: z.string().trim().max(200).optional(),
  createTask: z.boolean().optional(),
  taskType: z.enum(['incident_followup', 'repair', 'cleaning', 'maintenance', 'inspection']).optional(),
  assigneeId: z.string().trim().min(1).optional(),
  dueAt: z.string().trim().min(1).optional(),
  vehicleStatus: z.enum(['available', 'locked', 'maintenance', 'offline', 'in_use', 'cleaning']).optional(),
  operationRecord: z.object({
    recordType: z.enum(['maintenance', 'cleaning', 'accident', 'inspection']),
    title: z.string().trim().min(1).max(120),
    status: z.string().trim().min(1).max(40).default('pending'),
    occurredAt: z.string().trim().optional(),
    cost: z.coerce.number().min(0).default(0),
    mileage: z.coerce.number().int().min(0).optional(),
    handlerName: z.string().trim().max(80).optional(),
    description: z.string().trim().max(1000).optional(),
    attachments: z.array(z.string().trim()).default([])
  }).optional()
})

type IncidentHandlingTemplate = {
  code: string
  label: string
  taskType: 'incident_followup' | 'repair' | 'cleaning' | 'maintenance' | 'inspection'
  vehicleStatus: 'available' | 'locked' | 'maintenance' | 'offline' | 'in_use' | 'cleaning'
  remark: string
  operationRecord: {
    recordType: 'maintenance' | 'cleaning' | 'accident' | 'inspection'
    title: string
    status: 'pending'
    description: string
  }
}

type IncidentSummaryCountMap = Record<string, number>

type IncidentResolutionSummaryPayload = {
  total: number
  statusCounts: IncidentSummaryCountMap
  claimStatusCounts: IncidentSummaryCountMap
  claimAmount: number
  approvedClaimAmount: number
  compensationAmount: number
  deductGuaranteeAmount: number
}

type IncidentExpenseSummaryPayload = {
  total: number
  statusCounts: IncidentSummaryCountMap
  amount: number
  approvedAmount: number
  taxAmount: number
}

type IncidentVendorSettlementSummaryPayload = {
  total: number
  statusCounts: IncidentSummaryCountMap
  payableAmount: number
  paidAmount: number
  taxAmount: number
}

type IncidentAftersaleSummaryPayload = {
  resolutionSummary: IncidentResolutionSummaryPayload
  expenseSummary: IncidentExpenseSummaryPayload
  vendorSettlementSummary: IncidentVendorSettlementSummaryPayload
}

function generateTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

function generateIncidentReportNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `IR${y}${m}${d}${incidentReportNoAlphabet()}`
}

function getIncidentReportTypeText(reportType: string) {
  return incidentReportTypeText[reportType as IncidentReportType] ?? '异常'
}

function createEmptyIncidentAftersaleSummary(): IncidentAftersaleSummaryPayload {
  return {
    resolutionSummary: {
      total: 0,
      statusCounts: {},
      claimStatusCounts: {},
      claimAmount: 0,
      approvedClaimAmount: 0,
      compensationAmount: 0,
      deductGuaranteeAmount: 0
    },
    expenseSummary: {
      total: 0,
      statusCounts: {},
      amount: 0,
      approvedAmount: 0,
      taxAmount: 0
    },
    vendorSettlementSummary: {
      total: 0,
      statusCounts: {},
      payableAmount: 0,
      paidAmount: 0,
      taxAmount: 0
    }
  }
}

function incrementSummaryCount(counts: IncidentSummaryCountMap, key: string) {
  counts[key] = (counts[key] ?? 0) + 1
}

function getIncidentSummary(summaryMap: Map<string, IncidentAftersaleSummaryPayload>, incidentId: string) {
  let summary = summaryMap.get(incidentId)
  if (!summary) {
    summary = createEmptyIncidentAftersaleSummary()
    summaryMap.set(incidentId, summary)
  }
  return summary
}

async function buildIncidentAftersaleSummaryMap(app: FastifyInstance, incidentIds: string[]) {
  const summaryMap = new Map<string, IncidentAftersaleSummaryPayload>(
    incidentIds.map((incidentId) => [incidentId, createEmptyIncidentAftersaleSummary()])
  )

  if (incidentIds.length === 0) {
    return summaryMap
  }

  const [resolutions, expenses, settlements] = await Promise.all([
    app.prisma.orderIncidentResolutionLedger.findMany({
      where: {
        incidentId: {
          in: incidentIds
        }
      },
      select: {
        incidentId: true,
        status: true,
        claimStatus: true,
        claimAmount: true,
        approvedClaimAmount: true,
        compensationAmount: true,
        deductGuaranteeAmount: true
      }
    }),
    app.prisma.orderIncidentExpenseReview.findMany({
      where: {
        incidentId: {
          in: incidentIds
        }
      },
      select: {
        incidentId: true,
        status: true,
        amount: true,
        taxAmount: true
      }
    }),
    app.prisma.orderIncidentVendorSettlementLedger.findMany({
      where: {
        incidentId: {
          in: incidentIds
        }
      },
      select: {
        incidentId: true,
        status: true,
        payableAmount: true,
        paidAmount: true,
        taxAmount: true
      }
    })
  ])

  for (const resolution of resolutions) {
    const summary = getIncidentSummary(summaryMap, resolution.incidentId).resolutionSummary
    summary.total += 1
    incrementSummaryCount(summary.statusCounts, resolution.status)
    incrementSummaryCount(summary.claimStatusCounts, resolution.claimStatus)
    summary.claimAmount += centsToYuan(resolution.claimAmount)
    summary.approvedClaimAmount += centsToYuan(resolution.approvedClaimAmount)
    summary.compensationAmount += centsToYuan(resolution.compensationAmount)
    summary.deductGuaranteeAmount += centsToYuan(resolution.deductGuaranteeAmount)
  }

  for (const expense of expenses) {
    const summary = getIncidentSummary(summaryMap, expense.incidentId).expenseSummary
    summary.total += 1
    incrementSummaryCount(summary.statusCounts, expense.status)
    summary.amount += centsToYuan(expense.amount)
    if (expense.status === 'approved') {
      summary.approvedAmount += centsToYuan(expense.amount)
    }
    summary.taxAmount += centsToYuan(expense.taxAmount)
  }

  for (const settlement of settlements) {
    const summary = getIncidentSummary(summaryMap, settlement.incidentId).vendorSettlementSummary
    summary.total += 1
    incrementSummaryCount(summary.statusCounts, settlement.status)
    summary.payableAmount += centsToYuan(settlement.payableAmount)
    summary.paidAmount += centsToYuan(settlement.paidAmount ?? 0)
    summary.taxAmount += centsToYuan(settlement.taxAmount)
  }

  return summaryMap
}

function toFollowUpTaskPayload(task: IncidentWithRelations['followUpTask']) {
  if (!task) {
    return null
  }

  return {
    id: task.id,
    taskNo: task.taskNo,
    orderId: task.orderId,
    taskType: task.taskType,
    status: task.status,
    assigneeId: task.assigneeId,
    dueAt: toIsoString(task.dueAt),
    createdAt: task.createdAt.toISOString()
  }
}

function buildIncidentHandlingTemplate(
  incident: Pick<IncidentWithRelations, 'reportNo'>,
  template: Omit<IncidentHandlingTemplate, 'remark' | 'operationRecord'> & {
    operationRecord: Omit<IncidentHandlingTemplate['operationRecord'], 'title' | 'status'>
  }
): IncidentHandlingTemplate {
  const title = `${incident.reportNo} ${template.label}`

  return {
    ...template,
    remark: title,
    operationRecord: {
      ...template.operationRecord,
      title,
      status: 'pending'
    }
  }
}

function buildIncidentHandlingTemplates(
  incident: Pick<IncidentWithRelations, 'reportNo' | 'reportType'>
): IncidentHandlingTemplate[] {
  const reportType = incident.reportType.trim()

  if (reportType === 'accident') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'accident_assessment',
        label: '事故勘察处理',
        taskType: 'inspection',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'accident',
          description: '核实事故地点、损伤范围、责任初判和现场照片'
        }
      }),
      buildIncidentHandlingTemplate(incident, {
        code: 'accident_repair',
        label: '事故维修处理',
        taskType: 'repair',
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'accident',
          description: '记录事故维修项目、费用预估、维修进度和验收材料'
        }
      })
    ]
  }

  if (reportType === 'breakdown' || reportType === 'fault') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'breakdown_repair',
        label: '故障维修处理',
        taskType: 'repair',
        vehicleStatus: 'maintenance',
        operationRecord: {
          recordType: 'maintenance',
          description: '排查车辆故障原因、维修方案、费用预估和交付时间'
        }
      })
    ]
  }

  if (reportType === 'rescue') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'rescue_followup',
        label: '救援跟进处理',
        taskType: 'incident_followup',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'inspection',
          description: '确认救援位置、服务方、到场时间、拖车或临时处置结果'
        }
      })
    ]
  }

  if (reportType === 'violation') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'violation_followup',
        label: '违章核查处理',
        taskType: 'incident_followup',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'inspection',
          description: '核对违章时间、地点、驾驶人和处理材料'
        }
      })
    ]
  }

  if (reportType === 'dispute') {
    return [
      buildIncidentHandlingTemplate(incident, {
        code: 'dispute_followup',
        label: '争议协商处理',
        taskType: 'incident_followup',
        vehicleStatus: 'locked',
        operationRecord: {
          recordType: 'inspection',
          description: '梳理争议事实、客户诉求、责任判断和协商记录'
        }
      })
    ]
  }

  return [
    buildIncidentHandlingTemplate(incident, {
      code: 'incident_followup',
      label: '异常跟进处理',
      taskType: 'incident_followup',
      vehicleStatus: 'locked',
      operationRecord: {
        recordType: 'inspection',
        description: '补充异常事实、现场材料、责任判断和后续处理建议'
      }
    })
  ]
}

function toIncidentPayload(incident: IncidentWithRelations, summary?: IncidentAftersaleSummaryPayload) {
  const payload = {
    id: incident.id,
    reportNo: incident.reportNo,
    orderId: incident.orderId,
    orderNo: incident.order.orderNo,
    reportType: incident.reportType,
    description: incident.description,
    imageAssetIds: Array.isArray(incident.imageUrls) ? incident.imageUrls : [],
    contactPhone: incident.contactPhone,
    location: {
      address: incident.address,
      latitude: incident.latitude,
      longitude: incident.longitude
    },
    status: incident.status,
    handlingTemplates: buildIncidentHandlingTemplates(incident),
    followUpTask: toFollowUpTaskPayload(incident.followUpTask),
    serviceWorkOrders: incident.serviceWorkOrders.map(workOrder => ({ id: workOrder.id, workOrderNo: workOrder.workOrderNo, serviceCode: workOrder.serviceCode, status: workOrder.status, sourceNo: workOrder.sourceNo })),
    operationRecord: toOperationRecordPayload(incident.operationRecord),
    customer: toCustomerSummary(incident.order),
    vehicle: toVehicleSummary(incident.order),
    pickupStore: toStoreSummary(incident.order.pickupStore),
    returnStore: toStoreSummary(incident.order.returnStore),
    order: toOrderSummary(incident.order),
    createdAt: incident.createdAt.toISOString(),
    updatedAt: incident.updatedAt.toISOString()
  }

  return summary
    ? {
        ...payload,
        resolutionSummary: summary.resolutionSummary,
        expenseSummary: summary.expenseSummary,
        vendorSettlementSummary: summary.vendorSettlementSummary
      }
    : payload
}

export function registerAftersaleGetV1OrdersIncidentsRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/orders/incidents', { preHandler: [app.authenticate] }, async (request) => {
    const mobileStore = mobile ? await getMobileAftersaleReadScope(app, request) : null
    if (!mobile) ensurePcAdminUser(request)
    const query = listIncidentsQuerySchema.parse(request.query)
    const where: Prisma.OrderIncidentReportWhereInput = mobileStore ? {
      order: { OR: [{ pickupStore: mobileStore }, { returnStore: mobileStore }] }
    } : {}
    if (query.incidentId) {
      where.id = query.incidentId
    }
    if (query.status) {
      where.status = query.status
    }
    if (query.reportType) {
      where.reportType = query.reportType
    }
    if (query.orderId) {
      where.orderId = query.orderId
    }
    if (query.reportNo) {
      where.reportNo = query.reportNo
    }
    const skip = (query.page - 1) * query.pageSize

    const [total, incidents] = await Promise.all([
      app.prisma.orderIncidentReport.count({ where }),
      app.prisma.orderIncidentReport.findMany({
        where,
        include: incidentInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    const summaryMap = mobile ? null : await buildIncidentAftersaleSummaryMap(
      app,
      incidents.map((incident) => incident.id)
    )

    return success({
      incidents: incidents.map(incident => mobile ? {
        id: incident.id, reportNo: incident.reportNo, orderId: incident.orderId,
        orderNo: incident.order.orderNo, reportType: incident.reportType, status: incident.status,
        createdAt: incident.createdAt.toISOString()
      } : toIncidentPayload(incident, summaryMap?.get(incident.id))),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerAftersalePostV1OrdersIncidentsRoute(app: FastifyInstance, mobile = false) {
  app.post('/v1/orders/incidents', { preHandler: [app.authenticate] }, async (request) => {
    if (!mobile) ensurePcAdminUser(request)
    const storeId = mobile ? await requireAftersaleStore(app, request, 'orders.aftersale.incidents.handle') : null
    const body = createIncidentReportSchema.parse(request.body)
    if (mobile && (body.imageAssetIds.length || body.status !== 'reported')) throw createHttpError(400, '请先提交异常，再上传现场证据')
    const order = await app.prisma.order.findFirst({
      where: {
        OR: [
          { id: body.orderIdOrOrderNo },
          { orderNo: body.orderIdOrOrderNo }
        ]
      },
      include: {
        account: {
          select: {
            id: true,
            nickname: true,
            phone: true
          }
        },
        vehicle: true,
        pickupStore: true,
        returnStore: true
      }
    })

    if (!order || (storeId && storeId !== order.pickupStoreId && storeId !== order.returnStoreId)) {
      throw createHttpError(404, '未找到可办理的订单')
    }

    const imageAssetIds = normalizeStringArray(body.imageAssetIds) ?? []
    const address = body.location?.address || order.pickupStore.address || order.returnStore.address
    const incidentId = mobile && body.requestId
      ? 'mi_' + createHash('sha256').update(JSON.stringify([request.user.sub, order.id, body.requestId])).digest('hex')
      : undefined
    const payloadHash = incidentId ? createHash('sha256').update(JSON.stringify(body)).digest('hex') : undefined

    const created = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${order.id} FOR UPDATE`
      const latestOrder = await tx.order.findUnique({ where: { id: order.id }, select: { status: true, pickupStoreId: true, returnStoreId: true } })
      if (!latestOrder || (storeId && storeId !== latestOrder.pickupStoreId && storeId !== latestOrder.returnStoreId)) throw createHttpError(404, '未找到可办理的订单')
      if (incidentId) {
        const previous = await tx.orderIncidentReport.findUnique({ where: { id: incidentId }, include: incidentInclude })
        if (previous) {
          const audit = await tx.adminAuditLog.findFirst({ where: { action: 'orders.incident.create', targetType: 'order_incident_report', targetId: incidentId }, select: { metadata: true } })
          const metadata = audit?.metadata
          if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata) || metadata.payloadHash !== payloadHash) {
            throw createHttpError(409, '该请求已用于其他上报内容，请先核对原异常单')
          }
          return previous
        }
      }
      if (!adminIncidentOrderStatuses.includes(latestOrder.status as typeof adminIncidentOrderStatuses[number])) throw createHttpError(409, '当前订单状态不可新建异常单')
      const incident = await tx.orderIncidentReport.create({
        data: {
          ...(incidentId ? { id: incidentId } : {}),
          orderId: order.id,
          reportNo: generateIncidentReportNo(),
          reportType: body.reportType,
          description: body.description,
          imageUrls: imageAssetIds,
          contactPhone: body.contactPhone ?? order.contactPhone,
          address,
          latitude: body.location?.latitude ?? null,
          longitude: body.location?.longitude ?? null,
          status: body.status
        },
        include: incidentInclude
      })

      await bindAftersalePrivateAssets(tx, imageAssetIds, 'order_incident_report', incident.id, 'imageAssetIds', 'evidence')

      await tx.orderStatusLog.create({
        data: {
          orderId: order.id,
          status: latestOrder.status,
          message: `运营新建${getIncidentReportTypeText(body.reportType)}异常单 ${incident.reportNo}`
        }
      })

      await createAdminAuditLog({ prisma: tx }, {
        module: 'orders',
        action: 'orders.incident.create',
        actorId: request.user.sub,
        targetType: 'order_incident_report',
        targetId: incident.id,
        reason: body.description,
        after: {
          id: incident.id,
          reportNo: incident.reportNo,
          orderId: incident.orderId,
          orderNo: order.orderNo,
          reportType: incident.reportType,
          status: incident.status,
          contactPhone: incident.contactPhone,
          location: {
            address: incident.address,
            latitude: incident.latitude,
            longitude: incident.longitude
          }
        } as Prisma.InputJsonValue,
        metadata: {
          source: mobile ? 'mobile_admin' : 'admin_console',
          reportNo: incident.reportNo,
          orderId: incident.orderId,
          orderNo: order.orderNo,
          reportType: incident.reportType,
          ...(payloadHash ? { payloadHash } : {})
        } as Prisma.InputJsonValue
      })
      return incident
    })

    return success(mobile ? { id: created.id, reportNo: created.reportNo, status: created.status } : toIncidentPayload(created))
  })

  app.post('/v1/orders/incidents/:id/assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    if (!mobile) ensurePcAdminUser(request)
    const storeId = mobile ? await requireAftersaleStore(app, request, 'orders.aftersale.incidents.handle') : null
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const query = z.object({ purpose: z.enum(['evidence', 'attachment']).default('evidence') }).parse(request.query)
    if (mobile && query.purpose !== 'evidence') throw createHttpError(400, '现场仅可上传异常证据')
    const incident = await app.prisma.orderIncidentReport.findFirst({ where: { id, ...(storeId ? { order: { OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }] } } : {}) }, select: { id: true } })
    if (!incident) throw createHttpError(404, 'incident not found')
    return success(await persistMultipartUpload(app, request, `aftersale-incident-${id}`, {
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: { domain: 'aftersale', entityId: id, purpose: query.purpose, visibility: 'private' }
    }))
  })

  app.post('/v1/orders/incidents/:id/assets', { preHandler: [app.authenticate] }, async (request) => {
    if (!mobile) ensurePcAdminUser(request)
    const storeId = mobile ? await requireAftersaleStore(app, request, 'orders.aftersale.incidents.handle') : null
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ assetIds: z.array(z.string().trim()).max(20) }).parse(request.body)
    const incident = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM \`OrderIncidentReport\` WHERE id = ${id} FOR UPDATE`
      const existing = await tx.orderIncidentReport.findFirst({ where: { id, ...(storeId ? { order: { OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }] } } : {}) }, select: { id: true, imageUrls: true } })
      if (!existing) throw createHttpError(404, 'incident not found')
      const priorIds = Array.isArray(existing.imageUrls) ? existing.imageUrls.filter((value): value is string => typeof value === 'string') : []
      const combinedIds = mobile ? [...new Set([...priorIds, ...body.assetIds])] : body.assetIds
      if (combinedIds.length > 20) throw createHttpError(400, '最多上传20份现场证据')
      const assetIds = await bindAftersalePrivateAssets(tx, combinedIds, 'order_incident_report', id, 'imageAssetIds', 'evidence')
      return tx.orderIncidentReport.update({ where: { id }, data: { imageUrls: assetIds }, include: incidentInclude })
    })
    return success(mobile ? { id: incident.id, status: incident.status } : toIncidentPayload(incident))
  })
}

export function registerAftersalePatchV1OrdersIncidentsByIdStatusRoute(app: FastifyInstance) {


  app.patch('/v1/orders/incidents/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateIncidentStatusSchema.parse(request.body)
    const incident = await findIncidentOrThrow(app, id)
    const dueAt = parseOptionalDate(body.dueAt, 'dueAt')
    const occurredAt = parseOptionalDate(body.operationRecord?.occurredAt, 'occurredAt') ?? new Date()
    const taskType = body.taskType ?? 'incident_followup'

    const result = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM \`OrderIncidentReport\` WHERE id = ${id} FOR UPDATE`
      const current = await tx.orderIncidentReport.findUnique({ where: { id }, select: { status: true } })
      if (!current) throw createHttpError(404, 'incident report not found')
      if (!updateIncidentStatusSchema.shape.status.safeParse(current.status).success) {
        throw createHttpError(409, '异常单状态待核查，无法变更')
      }
      if (current.status === 'closed' || current.status === 'rejected') {
        throw createHttpError(409, '异常单已关闭或已驳回，无法变更状态')
      }
      if (current.status === body.status) throw createHttpError(409, 'incident status is unchanged')
      const task =
        body.createTask === true
          ? await tx.fulfillmentTask.create({
              data: {
                taskNo: generateTaskNo(),
                orderId: incident.orderId,
                taskType,
                status: 'pending',
                dueAt,
                assigneeId: body.assigneeId ?? null,
                createdById: request.user.sub,
                lastNote: body.remark ?? null
              }
            })
          : null

      if (task) {
        const [parent] = await tx.$queryRaw<Array<{vehicleId:string;orderNo:string}>>`SELECT vehicleId, orderNo FROM \`Order\` WHERE id = ${incident.orderId} FOR UPDATE`
        if (!parent) throw createHttpError(409, '关联租车订单已变化')
        const workOrder = await ensureUnifiedServiceWorkOrder(tx, {
          serviceCode: taskType,
          sourceType: 'order_incident_report',
          sourceId: incident.id,
          sourceNo: incident.reportNo,
          incidentReportId: incident.id,
          vehicleId: parent.vehicleId,
          createdById: request.user.sub,
          status: 'published',
          requirementSnapshot: { incidentId: incident.id, taskType, remark: body.remark ?? null }
        })
        if (taskType !== 'incident_followup') {
          if (workOrder.serviceCode !== taskType || workOrder.vehicleId !== parent.vehicleId || ['cancelled','completed'].includes(workOrder.status)) throw createHttpError(409,'已有工单与本次任务不匹配')
          await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${parent.vehicleId} FOR UPDATE`
          const existing = await tx.vehicleLock.findFirst({where:{vehicleId:parent.vehicleId,orderNo:workOrder.workOrderNo,lockType:'maintenance',releasedAt:null}})
          if (!existing) {
            const startDate = new Date(), endDate = new Date('9999-12-31T00:00:00Z')
            const otherLock = await tx.vehicleLock.findFirst({where:{vehicleId:parent.vehicleId,releasedAt:null,expiresAt:{gt:startDate},endDate:{gt:startDate},OR:[{orderNo:null},{orderNo:{not:parent.orderNo}},{lockType:{not:'customer_order'}}]},select:{id:true}})
            const otherOrder = await tx.order.findFirst({where:{vehicleId:parent.vehicleId,id:{not:incident.orderId},status:{notIn:['completed','refunded','cancelled']},returnTime:{gt:startDate}},select:{id:true}})
            if (otherOrder || otherLock) throw createHttpError(409,'车辆已有其他占用，请先调整冲突档期')
            await tx.vehicleLock.create({data:{vehicleId:parent.vehicleId,accountId:request.user.sub,orderNo:workOrder.workOrderNo,lockType:'maintenance',startDate,endDate,expiresAt:endDate}})
          }
        }
        await tx.fulfillmentTask.update({ where: { id: task.id }, data: { serviceWorkOrderId: workOrder.id } })
      }

      const operationRecord = body.operationRecord
        ? await tx.vehicleOperationRecord.create({
            data: {
              vehicleId: incident.order.vehicleId,
              recordType: body.operationRecord.recordType,
              title: body.operationRecord.title,
              status: body.operationRecord.status,
              occurredAt,
              costCents: yuanToCents(body.operationRecord.cost),
              mileage: body.operationRecord.mileage,
              handlerName: body.operationRecord.handlerName,
              description: body.operationRecord.description,
              attachments: normalizeStringArray(body.operationRecord.attachments) ?? [],
              createdById: request.user.sub
            }
          })
        : null

      if (operationRecord && body.operationRecord) {
        const attachmentIds = await bindAftersalePrivateAssets(
          tx,
          body.operationRecord.attachments,
          'vehicle_operation_record',
          operationRecord.id,
          'attachments',
          'evidence'
        )
        if (attachmentIds.length) {
          await tx.vehicleOperationRecord.update({ where: { id: operationRecord.id }, data: { attachments: attachmentIds } })
        }
      }

      if (body.vehicleStatus) {
        await tx.vehicle.update({
          where: { id: incident.order.vehicleId },
          data: { status: body.vehicleStatus }
        })
      }

      const updatedIncident = await tx.orderIncidentReport.update({
        where: { id },
        data: {
          status: body.status,
          ...(task ? { followUpTaskId: task.id } : {}),
          ...(operationRecord ? { operationRecordId: operationRecord.id } : {})
        },
        include: incidentInclude
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: incident.orderId,
          status: incident.order.status,
          message: `Incident ${incident.reportNo} marked ${body.status}${body.remark ? `: ${body.remark}` : ''}`
        }
      })

      if (task) {
        await tx.fulfillmentTaskLog.create({
          data: {
            taskId: task.id,
            action: 'created',
            status: 'pending',
            note: body.remark ?? `created from incident ${incident.reportNo}`,
            operatorId: request.user.sub
          }
        })
      }

      return {
        incident: updatedIncident,
        previousStatus: current.status,
        task,
        operationRecord
      }
    }, { isolationLevel:'ReadCommitted' })

    await createAdminAuditLog(app, {
      module: 'orders',
      action: 'orders.incident.status.update',
      actorId: request.user.sub,
      targetType: 'order_incident_report',
      targetId: id,
      reason: body.remark,
      before: {
        status: result.previousStatus
      } as Prisma.InputJsonValue,
      after: {
        status: result.incident.status
      } as Prisma.InputJsonValue,
      metadata: {
        reportNo: incident.reportNo,
        orderId: incident.orderId,
        orderNo: incident.order.orderNo,
        createdTaskId: result.task?.id ?? null,
        taskType: result.task?.taskType ?? null,
        assigneeId: result.task?.assigneeId ?? null,
        operationRecordId: result.operationRecord?.id ?? null,
        vehicleId: incident.order.vehicleId,
        vehicleStatus: body.vehicleStatus ?? null,
        vehicleStatusBefore: incident.order.vehicle.status
      } as Prisma.InputJsonValue
    })

    return success({
      ...toIncidentPayload(result.incident),
      remark: body.remark ?? null,
      followUpTask: toFollowUpTaskPayload(result.incident.followUpTask),
      operationRecord: toOperationRecordPayload(result.incident.operationRecord)
    })
  })
}
