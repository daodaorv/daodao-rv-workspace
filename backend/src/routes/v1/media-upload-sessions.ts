import { authorizeOpsContent } from '../ops-content-permissions.js'
import { vehicleStaffScope } from '../../services/vehicle-staff-scope.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { getAdminAuthorizationContext } from '../admin-helpers.js'
import { z } from 'zod'
import { ok } from '../../lib/api-response.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { isMediaPurposeAllowed, MEDIA_DOMAINS, MEDIA_PURPOSES, MEDIA_VISIBILITIES } from '../../lib/media-contract.js'
import { getMediaSessionAssetCountError, getMediaSessionBytesError, getMediaSessionQuota } from '../../lib/media-session-quota.js'
import { persistMultipartUpload } from '../../lib/upload-asset.js'

const createSchema = z.object({
  domain: z.enum(MEDIA_DOMAINS),
  purpose: z.enum(MEDIA_PURPOSES),
  visibility: z.enum(MEDIA_VISIBILITIES).default('public'),
  ttlMinutes: z.number().int().min(5).max(24 * 60).default(60),
  ownerType: z.string().trim().min(1).max(80).optional(),
  ownerId: z.string().trim().min(1).max(120).optional(),
  entity: z.object({ type: z.string().trim().min(1).max(80), id: z.string().trim().min(1).max(120) }).optional()
}).superRefine((value, context) => {
  const ownerType = value.ownerType ?? value.entity?.type
  const ownerId = value.ownerId ?? value.entity?.id
  if (Boolean(ownerType) !== Boolean(ownerId)) context.addIssue({ code: z.ZodIssueCode.custom, message: '业务实体类型和编号必须同时提供', path: ['entity'] })
})

const CUSTOMER_DRAFT_DOMAINS = new Set(['community', 'ratings', 'hosting'])
const ADMIN_DRAFT_DOMAINS = new Set(['vehicle-models', 'vehicles', 'campsites', 'tours', 'stores', 'content-pages', 'help', 'rental-rules', 'value-fees'])
const PRIVATE_DIRECT_DOMAINS = new Set(['users', 'vehicle-documents', 'finance', 'payments', 'fulfillment', 'service-work-orders', 'vehicle-acceptance', 'static-parking', 'aftersale', 'contracts'])
const SESSION_ENTITY_DOMAINS: Record<string, string> = {
  value_fee: 'value-fees', community_post: 'community', rating: 'ratings', vehicle_model: 'vehicle-models', vehicle: 'vehicles',
  campsite: 'campsites', tour: 'tours', store: 'stores', content_page: 'content-pages', help_article: 'help',
  rental_rule: 'rental-rules', special_offer: 'special-offers', media_asset: 'media-library', hosting_owner_car_application: 'hosting'
}

export async function registerMediaUploadSessionRoutes(app: FastifyInstance) {
  async function authorizeFeeDraft(request: FastifyRequest) {
    const { permissions } = await getAdminAuthorizationContext(app, request)
    if (!permissions.some(code => code === 'value-fees.create' || code === 'value-fees.update')) {
      throw createBusinessHttpError(403, '没有增值费用编辑权限')
    }
  }
  app.post('/v1/media-upload-sessions', { preHandler: app.authenticate }, async (request, reply) => {
    const body = createSchema.parse(request.body)
    if(body.domain==='community' && (body.visibility!=='private'||body.purpose!=='gallery'||body.ownerType||body.entity)) throw createBusinessHttpError(400,'社区图片须使用私有草稿会话')
    const isHostingDraft = body.domain === 'hosting'
    if (PRIVATE_DIRECT_DOMAINS.has(body.domain) || (body.visibility === 'private' && !isHostingDraft && body.domain!=='community')) {
      return reply.status(403).send({ code: 403, message: '该私有业务媒体必须由具体业务接口创建上传会话', data: null })
    }
    if (!isMediaPurposeAllowed(body.domain, body.purpose)) {
      return reply.status(400).send({ code: 400, message: '当前业务域不支持该媒体用途', data: null })
    }
    const allowedDomains = request.user.userType === 'pc_admin'
      ? new Set([...ADMIN_DRAFT_DOMAINS, 'hosting'])
      : CUSTOMER_DRAFT_DOMAINS
    let permitted = allowedDomains.has(body.domain)
    if (body.domain === 'value-fees' && !body.ownerId && !body.entity && ['detail', 'video'].includes(body.purpose)) {
      await authorizeFeeDraft(request)
      permitted = true
    }
    if (request.user.userType === 'staff' && ['vehicles', 'vehicle-models'].includes(body.domain) && ['detail', 'video', 'gallery'].includes(body.purpose)) {
      const scope = await vehicleStaffScope(app, request)
      permitted = body.domain === 'vehicle-models' ? scope.scopeType === 'platform' : !body.ownerId && !body.entity
    }
    if (body.domain === 'help' && ['detail', 'video'].includes(body.purpose)) {
      await authorizeOpsContent(app, request, 'content.help_articles.manage')
      permitted = true
    }
    if (!permitted) return reply.status(403).send({ code: 403, message: '当前账号不能创建该业务媒体上传会话', data: null })
    const ownerType = body.ownerType ?? body.entity?.type
    const ownerId = body.ownerId ?? body.entity?.id
    if (ownerType && SESSION_ENTITY_DOMAINS[ownerType] !== body.domain) return reply.status(400).send({ code: 400, message: '业务域与实体类型不匹配', data: null })
    const activeSessionCount = typeof (app.prisma.mediaUploadSession as any).count === 'function'
      ? await (app.prisma.mediaUploadSession as any).count({ where: { createdBy: request.user.sub, status: 'draft', expiresAt: { gt: new Date() } } })
      : 0
    if (activeSessionCount >= 20) return reply.status(429).send({ code: 429, message: '上传会话数量已达上限，请稍后再试', data: null })
    const expiresAt = new Date(Date.now() + body.ttlMinutes * 60_000)
    const session = await app.prisma.mediaUploadSession.create({
      data: {
        domain: body.domain,
        purpose: body.purpose,
        visibility: body.visibility,
        createdBy: request.user.sub,
        ...(ownerType && ownerId ? { ownerType, ownerId } : {}),
        expiresAt
      }
    })
    return ok({ sessionId: session.id, expiresAt: session.expiresAt.toISOString(), status: session.status })
  })

  app.post('/v1/media-upload-sessions/:id/assets', { preHandler: app.authenticate }, async (request, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const session = await app.prisma.mediaUploadSession.findUnique({ where: { id } })
    if (!session || session.createdBy !== request.user.sub) return reply.status(404).send({ code: 404, message: '上传会话不存在', data: null })
    if(session.domain==='community' && (session.visibility!=='private'||session.purpose!=='gallery')) throw createBusinessHttpError(403,'社区图片须使用私有草稿会话')
    if (session.domain === 'value-fees') await authorizeFeeDraft(request)
    if (session.domain === 'help') await authorizeOpsContent(app, request, 'content.help_articles.manage')
    if (session.domain === 'vehicles' && request.user.userType === 'staff') await vehicleStaffScope(app, request)
    if (session.domain === 'vehicle-models' && request.user.userType === 'staff' && (await vehicleStaffScope(app, request)).scopeType !== 'platform') {
      return reply.status(403).send({ code: 403, message: '只有平台车辆管理员可以上传品牌资料', data: null })
    }
    if (session.status !== 'draft' || session.expiresAt.getTime() <= Date.now()) return reply.status(400).send({ code: 400, message: '上传会话已过期', data: null })
    const currentAssetCount = typeof (app.prisma.fileAsset as any).count === 'function'
      ? await (app.prisma.fileAsset as any).count({ where: { uploadSessionId: session.id } })
      : 0
    const quota = getMediaSessionQuota({ domain: session.domain, purpose: session.purpose })
    const assetCountError = getMediaSessionAssetCountError(currentAssetCount + 1, quota)
    if (assetCountError) return reply.status(413).send({ code: 413, message: assetCountError, data: null })
    const currentBytes = Number((await (app.prisma.fileAsset as any).aggregate({
      where: { uploadSessionId: session.id },
      _sum: { size: true }
    }))?._sum?.size ?? 0)
    const uploaded = await persistMultipartUpload(app, request, `draft-${session.id}`, {
      mediaOnly: true,
      maxBytes: 100 * 1024 * 1024,
      imageOnly: session.purpose !== 'video',
      validateFile: ({ buffer }) => {
        const totalBytesError = getMediaSessionBytesError(currentBytes + buffer.length, quota)
        if (totalBytesError) throw createBusinessHttpError(413, totalBytesError)
      },
      mediaDescriptor: {
        domain: session.domain as typeof MEDIA_DOMAINS[number],
        entityId: session.id,
        purpose: session.purpose as typeof MEDIA_PURPOSES[number],
        visibility: session.visibility as typeof MEDIA_VISIBILITIES[number],
        draftSessionId: session.id
      }
    })
    if (session.purpose === 'video' && !uploaded.mimeType.startsWith('video/')) {
      await uploaded.cleanup?.()
      return reply.status(400).send({ code: 400, message: '视频用途仅支持 MP4 或 MOV 视频', data: null })
    }
    if (session.domain === 'community') return ok({ assetId: uploaded.id, sessionId: session.id })
    return ok({ assetId: uploaded.id, url: uploaded.url, sessionId: session.id })
  })

  app.post('/v1/media-upload-sessions/:id/bind', { preHandler: app.authenticate }, async (_request, reply) => {
    return reply.status(404).send({ code: 404, message: '媒体绑定必须在具体业务保存事务中完成', data: null })
  })
}
