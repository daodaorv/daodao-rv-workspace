import { matchesStaticParkingMediaKey } from '../static-parking-custody.js'
import { requireFinanceAccess } from '../finance/mobile-access.js'
import { mobileAftersaleOrderScope } from '../aftersale/mobile-scope.js'
import { canOperateMobileTask } from '../../services/rental-handoff-scope.js'
import type { FastifyInstance } from 'fastify'
import { findActiveCooperationPartner } from '../../services/cooperation-partner-identity-service.js'
import { z } from 'zod'
import { createOssClient, isOssConfigUsable, resolveOssConfig } from '../../services/oss-config-service.js'
import { readOssAssetContent } from '../../services/media-asset-service.js'
import { ensureAdminActionPermission, ensureAdminStoreScope, ensurePlatformStaffPermission, getAdminDataScope } from '../admin-helpers.js'
import { matchesMediaObjectKey } from '../../lib/media-key.js'
import { vehicleStaffScope } from '../../services/vehicle-staff-scope.js'

function containsAsset(value: unknown, assetId: string): boolean {
  if (value === assetId) return true
  if (Array.isArray(value)) return value.some(item => containsAsset(item, assetId))
  if (value && typeof value === 'object') return Object.values(value).some(item => containsAsset(item, assetId))
  return false
}

function isPrivateReference(reference: { visibility: string }) {
  return reference.visibility === 'private'
}

type MediaReadRequest = {
  user: { sub: string; userType?: string }
}

function isAuthorizationRejection(error: unknown) {
  const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error
    ? Number((error as { statusCode?: unknown }).statusCode)
    : NaN
  return [401, 403, 404].includes(statusCode)
}

function keySegments(objectKey: string, pathPrefix: string) {
  const prefix = pathPrefix.trim().replace(/^\/+|\/+$/g, '')
  const relative = prefix
    ? objectKey.startsWith(`${prefix}/`) ? objectKey.slice(prefix.length + 1) : null
    : objectKey
  return relative ? relative.split('/') : null
}

async function authorizeUnboundPrivateObjectKey(app: FastifyInstance, request: MediaReadRequest, asset: any) {
  const config = await resolveOssConfig(app.prisma)
  const segments = keySegments(asset.objectKey, config.pathPrefix)
  if (!segments || segments.length !== 5 || segments[0] !== 'private' || !segments[4]) return false
  const [, domain, entityId, purpose] = segments

  if (domain === 'users' && entityId === request.user.sub && purpose === 'driver-license') {
    return matchesMediaObjectKey(asset.objectKey, { domain: 'users', entityId, purpose: 'driver-license', visibility: 'private' }, config.pathPrefix)
  }

  if (domain === 'payments' && purpose === 'transfer-proof') {
    const order = await app.prisma.order.findUnique({ where: { id: entityId }, select: { id: true, accountId: true, pickupStoreId: true, pickupStore: { select: { cityId: true } } } })
    if (!order || !matchesMediaObjectKey(asset.objectKey, { domain: 'payments', entityId, purpose: 'transfer-proof', visibility: 'private' }, config.pathPrefix)) return false
    if (order.accountId === request.user.sub) return true
    if (request.user.userType !== 'pc_admin') return false
    await ensureAdminActionPermission(app, request as any, 'payment.review')
    const scope = await getAdminDataScope(app, request as any)
    await ensureAdminStoreScope(app, request as any, scope, { actionCode: 'payment.review', targetType: 'order', targetId: order.id, storeId: order.pickupStoreId, organizationId: order.pickupStore.cityId })
    return true
  }

  if (domain === 'vehicles' && purpose === 'attachment') {
    if (!matchesMediaObjectKey(asset.objectKey, { domain: 'vehicles', entityId, purpose: 'attachment', visibility: 'private' }, config.pathPrefix) || request.user.userType !== 'pc_admin') return false
    const vehicle = await app.prisma.vehicle.findUnique({ where: { id: entityId }, select: { id: true, storeId: true, store: { select: { cityId: true } } } })
    if (!vehicle) return false
    await ensureAdminActionPermission(app, request as any, 'vehicles.manage')
    const scope = await getAdminDataScope(app, request as any)
    await ensureAdminStoreScope(app, request as any, scope, { actionCode: 'vehicles.manage', targetType: 'vehicle', targetId: vehicle.id, storeId: vehicle.storeId, organizationId: vehicle.store.cityId })
    return true
  }

  if (domain === 'fulfillment' && ['evidence', 'attachment', 'video'].includes(purpose)) {
    if (!matchesMediaObjectKey(asset.objectKey, { domain: 'fulfillment', entityId, purpose: purpose as any, visibility: 'private' }, config.pathPrefix)) return false
    const task = await app.prisma.fulfillmentTask.findUnique({ where: { id: entityId }, select: { id: true, assigneeId: true, taskType: true, cooperationServiceId: true, order: { select: { pickupStoreId: true, returnStoreId: true, returnStore: { select: { cityId: true } }, pickupStore: { select: { cityId: true } } } } } })
    if (!task) return false
    if (request.user.userType === 'mobile_admin' && await canOperateMobileTask(app.prisma, request.user.sub, task)) return true
    if (request.user.userType !== 'pc_admin') return false
    await ensureAdminActionPermission(app, request as any, 'fulfillment.dispatch')
    const scope = await getAdminDataScope(app, request as any)
    await ensureAdminStoreScope(app, request as any, scope, { actionCode: 'fulfillment.dispatch', targetType: 'fulfillment_task', targetId: task.id, storeId: (task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId) ?? null, organizationId: (task.taskType === 'return' ? task.order?.returnStore?.cityId : task.order?.pickupStore?.cityId) ?? null })
    return true
  }

  return false
}

/**
 * Resolve an asset's access from each concrete business reference independently.
 * A stale or unauthorized reference must never prevent another valid reference
 * from granting access to the same asset.
 */
export async function authorizePrivateMediaAssetRead(app: FastifyInstance, request: MediaReadRequest, asset: any) {
  const privateReferences = (asset.references ?? []).filter(isPrivateReference)
  const hasBoundPrivateReference = privateReferences.length > 0

  const tryCheck = async (check: () => Promise<boolean>) => {
    try { return await check() } catch (error) {
      if (isAuthorizationRejection(error)) return false
      throw error
    }
  }

  const usersReferenceAccess = await Promise.all(privateReferences.filter((reference: any) => reference.ownerType === 'users' && reference.ownerId === request.user.sub).map((reference: any) => tryCheck(async () => {
    const account = await app.prisma.account.findUnique({ where: { id: request.user.sub }, select: { avatarAssetId: true } })
    if (!account) return false
    const actualField = reference.field === 'avatarAssetId' && account.avatarAssetId === asset.id && reference.purpose === 'avatar'
    if (!actualField) return false
    const config = await resolveOssConfig(app.prisma)
    return matchesMediaObjectKey(asset.objectKey, { domain: 'users', entityId: request.user.sub, purpose: reference.purpose as any, visibility: 'private' }, config.pathPrefix)
  })))

  const allowed = await Promise.all([
    ...usersReferenceAccess,
    ...privateReferences.filter((reference: any) =>
      ['static-parking-record', 'static-parking-record-update'].includes(reference.ownerType)).map((reference: any) => tryCheck(async () => {
      if (request.user.userType !== 'customer' || reference.field !== 'media' || reference.purpose !== 'evidence') return false
      const query = { select: { media: true, vehicle: { select: { application: { select: { id: true, accountId: true } } } } } } as const
      const entry = reference.ownerType === 'static-parking-record'
        ? await app.prisma.staticParkingRecord.findUnique({ where: { id: reference.ownerId }, ...query })
        : await app.prisma.staticParkingRecordUpdate.findUnique({
          where: { id: reference.ownerId }, select: { media: true, record: query }
        })
      if (!entry || !containsAsset(entry.media, asset.id)) return false
      const application = ('record' in entry ? entry.record : entry).vehicle.application
      if (application.accountId !== request.user.sub || asset.kind !== `static-parking-${application.id}`) return false
      const customer = await app.prisma.account.findFirst({
        where: { id: application.accountId, status: 'active', userType: 'customer' }, select: { id: true }
      })
      if (!customer) return false
      const config = await resolveOssConfig(app.prisma)
      return matchesStaticParkingMediaKey(asset.objectKey, application.id, config.pathPrefix)
    })),
    ...privateReferences.filter((reference: any) => reference.ownerType === 'order_incident_report').map((reference: any) => tryCheck(async () => {
      const report = await app.prisma.orderIncidentReport.findUnique({
        where: { id: reference.ownerId },
        select: {
          id: true,
          imageUrls: true,
          order: { select: {
            id: true,
            accountId: true,
            pickupStoreId: true,
            pickupStore: { select: { cityId: true } }
          } }
        }
      })
      const config = await resolveOssConfig(app.prisma)
      const entityId = reference.field === 'assetIds'
        ? report?.order.id
        : reference.field === 'imageAssetIds'
          ? report?.id
          : undefined
      if (!report || !entityId || !containsAsset(report.imageUrls, asset.id) || !matchesMediaObjectKey(asset.objectKey, { domain: 'aftersale', entityId, purpose: 'evidence', visibility: 'private' }, config.pathPrefix)) return false
      if (report.order.accountId === request.user.sub) return true
      if (request.user.userType !== 'pc_admin') return false
      await ensureAdminActionPermission(app, request as any, 'orders.aftersale.view')
      const scope = await getAdminDataScope(app, request as any)
      await ensureAdminStoreScope(app, request as any, scope, {
        actionCode: 'orders.aftersale.view', targetType: 'order', targetId: report.id,
        storeId: report.order.pickupStoreId, organizationId: report.order.pickupStore.cityId
      })
      return true
    })),
    ...privateReferences.filter((reference: any) => reference.ownerType === 'vehicle_operation_record').map((reference: any) => tryCheck(async () => {
      const record = await app.prisma.vehicleOperationRecord.findUnique({
        where: { id: reference.ownerId },
        select: {
          id: true,
          attachments: true,
          vehicle: { select: { id: true, storeId: true, store: { select: { cityId: true } } } }
        }
      })
      const config = await resolveOssConfig(app.prisma)
      if (!record || reference.field !== 'assetIds' || reference.purpose !== 'attachment' || !containsAsset(record.attachments, asset.id) || !matchesMediaObjectKey(asset.objectKey, { domain: 'vehicles', entityId: record.vehicle.id, purpose: 'attachment', visibility: 'private' }, config.pathPrefix)) return false
      if (request.user.userType === 'mobile_admin') {
        const scope = await vehicleStaffScope(app, request)
        return !!await app.prisma.vehicle.findFirst({ where: { id: record.vehicle.id, ...scope.where }, select: { id: true } })
      }
      if (request.user.userType !== 'pc_admin') return false
      await ensureAdminActionPermission(app, request as any, 'vehicles.manage')
      const scope = await getAdminDataScope(app, request as any)
      await ensureAdminStoreScope(app, request as any, scope, {
        actionCode: 'vehicles.manage', targetType: 'vehicle_operation_record', targetId: record.id,
        storeId: record.vehicle.storeId, organizationId: record.vehicle.store.cityId
      })
      return true
    })),
    ...privateReferences.filter((reference: any) => ['order_incident_resolution', 'order_incident_expense', 'order_incident_vendor_settlement'].includes(reference.ownerType)).map((reference: any) => tryCheck(async () => {
      const model: any = reference.ownerType === 'order_incident_resolution'
        ? app.prisma.orderIncidentResolutionLedger
        : reference.ownerType === 'order_incident_expense'
          ? app.prisma.orderIncidentExpenseReview
          : app.prisma.orderIncidentVendorSettlementLedger
      const mobile = request.user.userType === 'mobile_admin'
      if (mobile && reference.ownerType === 'order_incident_resolution') return false
      const orderFilter = mobile ? await mobileAftersaleOrderScope(app, request, 'orders.aftersale.view') : {}
      const entry = await model.findUnique({
        where: { id: reference.ownerId, ...orderFilter },
        select: {
          id: true,
          attachments: true,
          ...(reference.ownerType === 'order_incident_expense' ? { taxValidationAttachments: true } : {}),
          ...(reference.ownerType === 'order_incident_vendor_settlement' ? { paymentProofAttachments: true } : {}),
          order: { select: { accountId: true, pickupStoreId: true, pickupStore: { select: { cityId: true } } } }
        }
      })
      const config = await resolveOssConfig(app.prisma)
      if (!entry || !(containsAsset(entry.attachments, asset.id) || containsAsset(entry.taxValidationAttachments, asset.id) || containsAsset(entry.paymentProofAttachments, asset.id)) || !matchesMediaObjectKey(asset.objectKey, { domain: 'aftersale', entityId: reference.ownerId, purpose: (reference.purpose ?? 'attachment') as any, visibility: 'private' }, config.pathPrefix)) return false
      if (mobile) {
        if (reference.field === 'assetIds') {
          const purpose = reference.ownerType === 'order_incident_expense' ? 'invoice' : 'settlement'
          return reference.purpose === purpose && containsAsset(entry.attachments, asset.id)
        }
        if (reference.field === 'taxValidationAssetIds') return reference.purpose === 'evidence' && containsAsset(entry.taxValidationAttachments, asset.id)
        return reference.field === 'paymentProofAssetIds' && reference.purpose === 'transfer-proof' && containsAsset(entry.paymentProofAttachments, asset.id)
      }
      if (entry.order.accountId === request.user.sub) return true
      if (request.user.userType !== 'pc_admin') return false
      await ensureAdminActionPermission(app, request as any, 'orders.aftersale.view')
      const scope = await getAdminDataScope(app, request as any)
      await ensureAdminStoreScope(app, request as any, scope, {
        actionCode: 'orders.aftersale.view', targetType: reference.ownerType, targetId: entry.id,
        storeId: entry.order.pickupStoreId, organizationId: entry.order.pickupStore.cityId
      })
      return true
    })),
    ...privateReferences.filter((reference: any) => reference.ownerType === 'hosting_owner_car_application').map((reference: any) => tryCheck(async () => {
      const mobile = request.user.userType === 'mobile_admin'
      if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.owner_car.review')
      else if (request.user.userType === 'pc_admin') await ensureAdminActionPermission(app, request as any, 'hosting.owner_car.review')
      else return false
      const application = await app.prisma.hostingOwnerCarApplication.findUnique({ where: { id: reference.ownerId }, select: { id: true, storeId: true, cityId: true, licenseAssetId: true, photoAssetIds: true, assetSnapshot: true } })
      if (!application) return false
      const snapshot = application.assetSnapshot && typeof application.assetSnapshot === 'object' && !Array.isArray(application.assetSnapshot) ? application.assetSnapshot : {}
      const isLicense = reference.field === 'licenseAssetId' && reference.purpose === 'driver-license' && application.licenseAssetId === asset.id
      const isPhoto = reference.field === 'photoAssetIds' && reference.purpose === 'gallery' && Array.isArray(application.photoAssetIds) && application.photoAssetIds.includes(asset.id)
      const isIntakeAsset = reference.purpose === 'signed' && (
        (reference.field === 'contractFileAssetId' && snapshot.contractFileAssetId === asset.id) ||
        (reference.field === 'signatureAssetId' && snapshot.signatureAssetId === asset.id)
      )
      if (!isLicense && !isPhoto && !isIntakeAsset) return false
      const config = await resolveOssConfig(app.prisma)
      let keyMatches = matchesMediaObjectKey(asset.objectKey, { domain: 'hosting', entityId: application.id, purpose: reference.purpose as any, visibility: 'private' }, config.pathPrefix)
      if (reference.field === 'contractFileAssetId' || reference.field === 'signatureAssetId') {
        const taskQuery = (app.prisma.fulfillmentTask as any)?.findFirst
        const task = typeof taskQuery === 'function'
          ? await taskQuery({
            where: { hostingOwnerCarApplicationId: application.id, taskType: 'hosting_verify', status: 'completed' },
            orderBy: [{ completedAt: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }],
            select: { id: true, completionResult: { select: { assetIntake: true } } }
          })
          : null
        const intake = task?.completionResult?.assetIntake
        const intakeAssetId = reference.field === 'contractFileAssetId' ? intake?.contractFileAssetId : intake?.signatureAssetId
        keyMatches = Boolean(task && intakeAssetId === asset.id && matchesMediaObjectKey(asset.objectKey, { domain: 'fulfillment', entityId: task.id, purpose: 'evidence', visibility: 'private' }, config.pathPrefix))
      }
      if (!keyMatches) return false
      if (mobile) return true
      const scope = await getAdminDataScope(app, request as any)
      await ensureAdminStoreScope(app, request as any, scope, { actionCode: 'hosting.owner_car.review', targetType: 'hosting_owner_car_application', targetId: application.id, storeId: application.storeId, organizationId: application.cityId })
      return true
    })),
    ...privateReferences.filter((reference: any) => reference.ownerType === 'fulfillment_task').map((reference: any) => tryCheck(async () => {
      const task = await app.prisma.fulfillmentTask.findUnique({ where: { id: reference.ownerId }, select: {
        id: true, taskType: true,
        assigneeId: true,
        completionResult: { select: { attachments: true, issueReports: true, checklist: true, assetIntake: true } },
        order: { select: { pickupStoreId: true, returnStoreId: true, pickupStore: { select: { cityId: true } }, returnStore: { select: { cityId: true } } } },
        cooperationService: { select: { storeId: true, store: { select: { cityId: true } } } },
        serviceWorkOrder: { select: { storeId: true } }, hostingOwnerCarApplication: { select: { id: true, storeId: true, cityId: true } }
      } })
      const config = await resolveOssConfig(app.prisma)
      if (!task || ![task.completionResult?.attachments, task.completionResult?.issueReports, task.completionResult?.checklist, task.completionResult?.assetIntake].some(value => containsAsset(value, asset.id)) || !matchesMediaObjectKey(asset.objectKey, { domain: 'fulfillment', entityId: reference.ownerId, purpose: (reference.purpose ?? 'attachment') as any, visibility: 'private' }, config.pathPrefix)) return false
      if (request.user.userType === 'mobile_admin' && await canOperateMobileTask(app.prisma, request.user.sub, task)) return true
      if (request.user.userType !== 'pc_admin') return false
      await ensureAdminActionPermission(app, request as any, 'fulfillment.dispatch')
      const scope = await getAdminDataScope(app, request as any)
      const storeId = task.hostingOwnerCarApplication?.storeId ?? task.cooperationService?.storeId ?? task.serviceWorkOrder?.storeId ?? (task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId)
      const organizationId = task.hostingOwnerCarApplication?.cityId ?? task.cooperationService?.store.cityId ?? (task.taskType === 'return' ? task.order?.returnStore?.cityId : task.order?.pickupStore?.cityId) ?? null
      await ensureAdminStoreScope(app, request as any, scope, { actionCode: 'fulfillment.dispatch', targetType: 'fulfillment_task', targetId: task.id, storeId: storeId ?? null, organizationId })
      return true
    })),
    ...privateReferences.filter((reference: any) => reference.ownerType === 'order').map((reference: any) => tryCheck(async () => {
      if (!['driverLicenseFront', 'driverLicenseBack'].includes(reference.field) || reference.purpose !== 'driver-license') return false
      const order = await app.prisma.order.findUnique({ where: { id: reference.ownerId }, select: { accountId: true, pickupStoreId: true, pickupStore: { select: { cityId: true } }, driverLicenseSnapshot: true } })
      if (!order || !order.driverLicenseSnapshot || typeof order.driverLicenseSnapshot !== 'object' || Array.isArray(order.driverLicenseSnapshot)) return false
      const snapshot = order.driverLicenseSnapshot as Record<string, unknown>
      if (snapshot[reference.field === 'driverLicenseFront' ? 'frontAssetId' : 'backAssetId'] !== asset.id) return false
      const config = await resolveOssConfig(app.prisma)
      if (!matchesMediaObjectKey(asset.objectKey, { domain: 'users', entityId: order.accountId, purpose: 'driver-license', visibility: 'private' }, config.pathPrefix)) return false
      if (order.accountId === request.user.sub) return true
      if (request.user.userType !== 'pc_admin' && request.user.userType !== 'mobile_admin') return false
      await ensureAdminActionPermission(app, request as any, 'orders.view')
      const scope = await getAdminDataScope(app, request as any)
      await ensureAdminStoreScope(app, request as any, scope, { actionCode: 'orders.view', targetType: 'order', targetId: reference.ownerId, storeId: order.pickupStoreId, organizationId: order.pickupStore.cityId })
      return true
    })),
    ...privateReferences.filter((reference: any) => reference.ownerType === 'cooperation_procurement_order').map((reference: any) => tryCheck(async () => {
      if (reference.field !== 'completionEvidence' || reference.purpose !== 'completion-evidence') return false
      const order = await app.prisma.cooperationProcurementOrder.findUnique({ where: { id: reference.ownerId }, select: { id: true, partnerId: true, evidenceAssetIds: true } })
      const config = await resolveOssConfig(app.prisma)
      if (!order || !containsAsset(order.evidenceAssetIds, asset.id) || !matchesMediaObjectKey(asset.objectKey, { domain: 'cooperation-procurement-orders', entityId: order.id, purpose: 'completion-evidence', visibility: 'private' }, config.pathPrefix)) return false
      const partner = await findActiveCooperationPartner(app.prisma, request.user.sub)
      if (partner?.id === order.partnerId) return true
      if (request.user.userType !== 'pc_admin') return false
      await ensureAdminActionPermission(app, request as any, 'cooperation.services.manage')
      return true
    }))
  ])

  const contactAccess = allowed.some(Boolean)
  const draftSession = asset.uploadSession
  const draftSegments = draftSession && typeof asset.objectKey === 'string'
    ? keySegments(asset.objectKey, (await resolveOssConfig(app.prisma)).pathPrefix)
    : null
  const unboundDraftAccess = !hasBoundPrivateReference && asset.uploadedBy === request.user.sub && asset.storageProvider === 'oss' && draftSession?.status === 'draft' && draftSession.createdBy === request.user.sub && new Date(draftSession.expiresAt).getTime() > Date.now() && draftSession.visibility === 'private' && draftSegments?.length === 5 && draftSegments[0] === 'private' && draftSegments[1] === 'draft' && draftSegments[2] === draftSession.id && draftSegments[3] === draftSession.purpose
  const unboundBoundKeyAccess = !hasBoundPrivateReference && asset.uploadedBy === request.user.sub && asset.storageProvider === 'oss'
    ? await authorizeUnboundPrivateObjectKey(app, request, asset)
    : false
  return contactAccess || unboundDraftAccess || unboundBoundKeyAccess
}

export async function registerMediaAssetRoutes(app: FastifyInstance) {
  app.get('/v1/media-assets/:id/content', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id }, include: { references: true, uploadSession: { select: { id: true, createdBy: true, status: true, expiresAt: true, purpose: true, visibility: true } } } })
    if (!asset) return reply.status(404).send({ code: 404, message: '媒体资产不存在', data: null })
    if (!await authorizePrivateMediaAssetRead(app, request, asset)) return reply.status(403).send({ code: 403, message: '无权读取该媒体资产', data: null })
    if (asset.storageProvider !== 'oss' || !asset.objectKey) return reply.status(409).send({ code: 409, message: '媒体资产尚未进入 OSS', data: null })
    const config = await resolveOssConfig(app.prisma)
    const client = createOssClient(config)
    if (!client || !isOssConfigUsable(config)) return reply.status(503).send({ code: 503, message: 'OSS 当前不可用', data: null })
    const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: async key => client.get(key) } })
    reply.header('Content-Type', asset.mimeType)
    reply.header('Content-Length', content.byteLength)
    reply.header('Cache-Control', 'private, no-store')
    reply.header('X-Content-Type-Options', 'nosniff')
    return reply.send(content)
  })

}

export function registerPaymentReviewAssetRoute(app: FastifyInstance, mobile = false) {
  app.get('/v1/payments/transfer-proof-assets/:id/content', { preHandler: app.authenticate }, async (request, reply) => {
    if (mobile) await requireFinanceAccess(app, request, true, 'payment.review')
    else await ensureAdminActionPermission(app, request, 'payment.review')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const asset = await app.prisma.fileAsset.findUnique({ where: { id } })
    if (!asset || asset.storageProvider !== 'oss' || !asset.objectKey?.includes('private/payments/')) {
      return reply.status(404).send({ code: 404, message: '转账凭证资产不存在', data: null })
    }
    const orderMatch = asset.objectKey.match(/private\/payments\/([^/]+)\/transfer-proof\//u)
    const orderId = orderMatch?.[1]
    if (!orderId) return reply.status(404).send({ code: 404, message: '转账凭证目录无效', data: null })
    const order = await app.prisma.order.findUnique({ where: { id: orderId }, select: { id: true, orderNo: true, pickupStoreId: true } })
    if (!order) return reply.status(404).send({ code: 404, message: '转账订单不存在', data: null })
    const proofs = await app.prisma.transferProof.findMany({ where: { orderNo: order.orderNo }, select: { assetIds: true } })
    if (!proofs.some(proof => Array.isArray(proof.assetIds) && proof.assetIds.includes(asset.id))) return reply.status(404).send({ code: 404, message: '转账凭证资产未绑定订单', data: null })
    if (!mobile) {
    const scope = await getAdminDataScope(app, request)
    await ensureAdminStoreScope(app, request, scope, { actionCode: 'payment.review', targetType: 'order', targetId: order.id, storeId: order.pickupStoreId, organizationId: null })
    }
    const config = await resolveOssConfig(app.prisma)
    const client = createOssClient(config)
    if (!client || !isOssConfigUsable(config)) return reply.status(503).send({ code: 503, message: 'OSS 当前不可用', data: null })
    const content = await readOssAssetContent({ objectKey: asset.objectKey, storage: { get: async key => client.get(key) } })
    reply.header('Content-Type', asset.mimeType)
    reply.header('Content-Length', content.byteLength)
    reply.header('Cache-Control', 'private, no-store')
    reply.header('X-Content-Type-Options', 'nosniff')
    return reply.send(content)
  })
}
