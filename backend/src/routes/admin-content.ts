import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'

const homeBannerSchema = z.object({
  id: z.string().trim().optional(),
  title: z.string().trim().optional().default(''),
  image: z.string().trim().optional().default(''),
  link: z.string().trim().optional().default(''),
  sort: z.coerce.number().int().min(0).optional()
})

const homeNoticeSchema = z.object({
  id: z.string().trim().optional(),
  content: z.string().trim().optional().default(''),
  link: z.string().trim().optional().default(''),
  sort: z.coerce.number().int().min(0).optional()
})

const homePreviewSchema = z.object({
  banners: z.array(homeBannerSchema).default([]),
  notices: z.array(homeNoticeSchema).default([])
})

const homePublishSchema = homePreviewSchema.extend({
  reason: z.string().trim().min(1).max(200)
})

const homeRollbackSchema = z.object({
  snapshotId: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(1).max(200)
})

type HomeBannerDraft = z.infer<typeof homeBannerSchema>
type HomeNoticeDraft = z.infer<typeof homeNoticeSchema>

type HomeBannerPayload = {
  id: string
  title: string
  image: string
  link: string
  sort: number
}

type HomeNoticePayload = {
  id: string
  content: string
  link: string
  sort: number
}

type HomeContentSnapshot = {
  banners: HomeBannerPayload[]
  notices: HomeNoticePayload[]
}

type HomeContentDifference = {
  targetType: 'banner' | 'notice'
  changeType: 'added' | 'updated' | 'removed'
  targetId: string
  label: string
  before?: HomeBannerPayload | HomeNoticePayload | null
  after?: HomeBannerPayload | HomeNoticePayload | null
}

type HomeContentValidationIssue = {
  targetType: 'banner' | 'notice'
  targetId: string
  field: string
  message: string
}

function makeSnapshotId() {
  return `home_content_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

function makeDraftId(prefix: string, index: number) {
  return `${prefix}_${Date.now()}_${index + 1}`
}

function normalizeBannerDrafts(items: HomeBannerDraft[], options?: { persistIds?: boolean }): HomeBannerPayload[] {
  return items.map((item, index) => ({
    id: item.id?.trim() || (options?.persistIds ? makeDraftId('banner', index) : `draft-banner-${index + 1}`),
    title: item.title.trim(),
    image: item.image.trim(),
    link: item.link.trim(),
    sort: item.sort ?? index
  }))
}

function normalizeNoticeDrafts(items: HomeNoticeDraft[], options?: { persistIds?: boolean }): HomeNoticePayload[] {
  return items.map((item, index) => ({
    id: item.id?.trim() || (options?.persistIds ? makeDraftId('notice', index) : `draft-notice-${index + 1}`),
    content: item.content.trim(),
    link: item.link.trim(),
    sort: item.sort ?? index
  }))
}

function createValidationIssues(snapshot: HomeContentSnapshot): HomeContentValidationIssue[] {
  const issues: HomeContentValidationIssue[] = []

  snapshot.banners.forEach((banner, index) => {
    if (!banner.image) {
      issues.push({
        targetType: 'banner',
        targetId: banner.id,
        field: 'image',
        message: `第 ${index + 1} 条轮播缺少图片地址`
      })
    }
  })

  snapshot.notices.forEach((notice, index) => {
    if (!notice.content) {
      issues.push({
        targetType: 'notice',
        targetId: notice.id,
        field: 'content',
        message: `第 ${index + 1} 条公告缺少文案`
      })
    }
  })

  return issues
}

function comparableBanner(item: HomeBannerPayload) {
  return {
    title: item.title,
    image: item.image,
    link: item.link,
    sort: item.sort
  }
}

function comparableNotice(item: HomeNoticePayload) {
  return {
    content: item.content,
    link: item.link,
    sort: item.sort
  }
}

function buildDifferences(current: HomeContentSnapshot, draft: HomeContentSnapshot): HomeContentDifference[] {
  const differences: HomeContentDifference[] = []
  const currentBanners = new Map(current.banners.map((item) => [item.id, item]))
  const draftBanners = new Map(draft.banners.map((item) => [item.id, item]))
  const currentNotices = new Map(current.notices.map((item) => [item.id, item]))
  const draftNotices = new Map(draft.notices.map((item) => [item.id, item]))

  draft.banners.forEach((banner) => {
    const before = currentBanners.get(banner.id)
    if (!before) {
      differences.push({ targetType: 'banner', changeType: 'added', targetId: banner.id, label: banner.title || banner.image, before: null, after: banner })
      return
    }
    if (JSON.stringify(comparableBanner(before)) !== JSON.stringify(comparableBanner(banner))) {
      differences.push({ targetType: 'banner', changeType: 'updated', targetId: banner.id, label: banner.title || banner.image, before, after: banner })
    }
  })

  current.banners.forEach((banner) => {
    if (!draftBanners.has(banner.id)) {
      differences.push({ targetType: 'banner', changeType: 'removed', targetId: banner.id, label: banner.title || banner.image, before: banner, after: null })
    }
  })

  draft.notices.forEach((notice) => {
    const before = currentNotices.get(notice.id)
    if (!before) {
      differences.push({ targetType: 'notice', changeType: 'added', targetId: notice.id, label: notice.content, before: null, after: notice })
      return
    }
    if (JSON.stringify(comparableNotice(before)) !== JSON.stringify(comparableNotice(notice))) {
      differences.push({ targetType: 'notice', changeType: 'updated', targetId: notice.id, label: notice.content, before, after: notice })
    }
  })

  current.notices.forEach((notice) => {
    if (!draftNotices.has(notice.id)) {
      differences.push({ targetType: 'notice', changeType: 'removed', targetId: notice.id, label: notice.content, before: notice, after: null })
    }
  })

  return differences
}

function buildDiffSummary(differences: HomeContentDifference[]) {
  const summary = {
    bannerAdded: 0,
    bannerUpdated: 0,
    bannerRemoved: 0,
    noticeAdded: 0,
    noticeUpdated: 0,
    noticeRemoved: 0,
    totalChanges: differences.length
  }

  differences.forEach((difference) => {
    const key = `${difference.targetType}${difference.changeType[0].toUpperCase()}${difference.changeType.slice(1)}` as keyof typeof summary
    if (key in summary && key !== 'totalChanges') {
      summary[key] += 1
    }
  })

  return summary
}

function buildImpactScope(estimatedAffectedUsers: number) {
  return {
    channel: 'miniprogram_home',
    affectedUserLabel: '小程序首页访问用户',
    estimatedAffectedUsers,
    apiPaths: ['/api/v1/miniprogram/banners', '/api/v1/miniprogram/notices'],
    adminPath: '/api/admin/v1/content/home/publish'
  }
}

async function readHomeContent(app: FastifyInstance): Promise<HomeContentSnapshot> {
  const [banners, notices] = await Promise.all([
    app.prisma.contentBanner.findMany({
      where: { active: true },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
    }),
    app.prisma.contentNotice.findMany({
      where: { active: true },
      orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
    })
  ])

  return {
    banners: banners.map((item) => ({
      id: item.id,
      title: item.title ?? '',
      image: item.image,
      link: item.link ?? '',
      sort: item.sort
    })),
    notices: notices.map((item) => ({
      id: item.id,
      content: item.content,
      link: item.link ?? '',
      sort: item.sort
    }))
  }
}

async function estimateAffectedUsers(app: FastifyInstance) {
  return app.prisma.account.count({
    where: {
      userType: 'customer',
      status: 'active'
    }
  })
}

async function buildPreview(app: FastifyInstance, draft: HomeContentSnapshot) {
  const [current, estimatedAffectedUsers] = await Promise.all([readHomeContent(app), estimateAffectedUsers(app)])
  const validationIssues = createValidationIssues(draft)
  const differences = buildDifferences(current, draft)
  const diffSummary = buildDiffSummary(differences)

  return {
    status: validationIssues.length > 0 ? 'invalid' : 'valid',
    current,
    draft,
    validationIssues,
    differences,
    diffSummary,
    impactScope: buildImpactScope(estimatedAffectedUsers)
  }
}

async function replaceHomeContent(app: FastifyInstance, snapshot: HomeContentSnapshot) {
  await app.prisma.$transaction(async (tx) => {
    await tx.contentBanner.deleteMany()
    await tx.contentNotice.deleteMany()

    if (snapshot.banners.length > 0) {
      await tx.contentBanner.createMany({
        data: snapshot.banners.map((banner, index) => ({
          id: banner.id,
          title: banner.title || null,
          image: banner.image,
          link: banner.link || null,
          sort: banner.sort ?? index,
          active: true
        }))
      })
    }

    if (snapshot.notices.length > 0) {
      await tx.contentNotice.createMany({
        data: snapshot.notices.map((notice, index) => ({
          id: notice.id,
          content: notice.content,
          link: notice.link || null,
          sort: notice.sort ?? index,
          active: true
        }))
      })
    }
  })

  return readHomeContent(app)
}

function toJson(value: unknown) {
  return value as Prisma.InputJsonValue
}

function parseSnapshot(value: unknown): HomeContentSnapshot | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const source = value as { banners?: unknown; notices?: unknown }
  if (!Array.isArray(source.banners) || !Array.isArray(source.notices)) {
    return null
  }

  return {
    banners: normalizeBannerDrafts(homePreviewSchema.shape.banners.parse(source.banners), { persistIds: true }),
    notices: normalizeNoticeDrafts(homePreviewSchema.shape.notices.parse(source.notices), { persistIds: true })
  }
}

export async function registerAdminContentRoutes(app: FastifyInstance) {
  app.post('/v1/content/home/preview', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = homePreviewSchema.parse(request.body)
    const draft = {
      banners: normalizeBannerDrafts(body.banners),
      notices: normalizeNoticeDrafts(body.notices)
    }

    return success(await buildPreview(app, draft))
  })

  app.post('/v1/content/home/publish', { preHandler: [app.authenticate] }, async (request, reply) => {
    ensurePcAdminUser(request)
    const body = homePublishSchema.parse(request.body)
    const draft = {
      banners: normalizeBannerDrafts(body.banners, { persistIds: true }),
      notices: normalizeNoticeDrafts(body.notices, { persistIds: true })
    }
    const preview = await buildPreview(app, draft)

    if (preview.validationIssues.length > 0) {
      return reply.status(400).send({ code: 400, message: 'home content validation failed', data: preview })
    }

    const snapshotId = makeSnapshotId()
    const before = preview.current
    const after = await replaceHomeContent(app, draft)

    await createAdminAuditLog(app, {
      module: 'content',
      action: 'content.home.publish',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'home_content',
      targetId: snapshotId,
      reason: body.reason,
      before: toJson(before),
      after: toJson(after),
      metadata: toJson({
        diffSummary: preview.diffSummary,
        differences: preview.differences,
        impactScope: preview.impactScope
      })
    })

    return success({
      status: 'published',
      snapshotId,
      ...after,
      diffSummary: preview.diffSummary,
      impactScope: preview.impactScope
    })
  })

  app.post('/v1/content/home/rollback', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = homeRollbackSchema.parse(request.body)
    const publishLog = await app.prisma.adminAuditLog.findFirst({
      where: {
        module: 'content',
        action: 'content.home.publish',
        targetType: 'home_content',
        targetId: body.snapshotId
      },
      orderBy: { createdAt: 'desc' }
    })

    if (!publishLog) {
      throw createHttpError(404, 'home content snapshot not found')
    }

    const rollbackSnapshot = parseSnapshot(publishLog.before)
    if (!rollbackSnapshot) {
      throw createHttpError(400, 'home content snapshot is malformed')
    }

    const before = await readHomeContent(app)
    const after = await replaceHomeContent(app, rollbackSnapshot)
    const estimatedAffectedUsers = await estimateAffectedUsers(app)
    const impactScope = buildImpactScope(estimatedAffectedUsers)

    await createAdminAuditLog(app, {
      module: 'content',
      action: 'content.home.rollback',
      actorId: request.user.sub,
      actorPhone: request.user.phone,
      actorName: request.user.phone,
      targetType: 'home_content',
      targetId: body.snapshotId,
      reason: body.reason,
      before: toJson(before),
      after: toJson(after),
      metadata: toJson({
        sourceSnapshotId: body.snapshotId,
        impactScope
      })
    })

    return success({
      status: 'rolled_back',
      snapshotId: body.snapshotId,
      ...after,
      impactScope
    })
  })
}
