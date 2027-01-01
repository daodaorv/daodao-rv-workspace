import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { resolveGalleryAssets } from '../services/gallery-media-references.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { success } from '../lib/response.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { buildPagination, ensureAdminActionPermission, ensurePlatformStaffPermission } from './admin-helpers.js'
import { createAdminAuditLog } from './admin-system.js'
import type { MediaPurpose } from '../lib/media-contract.js'

const contentBlockTypes = [
  'banner',
  'notice',
  'visual_hero',
  'feature_card',
  'empty_state',
  'poster_template',
  'vehicle_recommendation',
  'activity_entry',
  'campsite_recommendation',
  'article_list',
  'customer_service'
] as const
const contentPageStatuses = ['draft', 'published', 'offline', 'archived'] as const

type ContentBlockType = typeof contentBlockTypes[number]
type ContentPageStatus = typeof contentPageStatuses[number]
type RawClient = {
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T>
}
type ContentPageRow = {
  key: string
  title: string
  channel: string
  description: string | null
  status: string
  publishedVersionNo: number | null
  publishedAt: Date | null
  createdById: string | null
  updatedById: string | null
  createdAt: Date
  updatedAt: Date
}
type ContentPageBlockRow = {
  pageKey: string
  blockId: string
  type: string
  title: string
  sort: number
  enabled: boolean
  config: unknown
  createdAt: Date
  updatedAt: Date
}
type ContentPageVersionRow = {
  id: string
  pageKey: string
  versionNo: number
  status: string
  sourceVersionNo: number | null
  snapshot: unknown
  remark: string | null
  createdById: string | null
  createdAt: Date
}
type NormalizedContentBlock = {
  id: string
  type: ContentBlockType
  title: string
  sort: number
  enabled: boolean
  config: Record<string, unknown>
}
type ContentValidationError = {
  blockId: string
  field: string
  message: string
}
type ManagedContentPageDefinition = {
  key: string
  title: string
  channel: string
  description: string
  blocks: Array<{
    id: string
    type: ContentBlockType
    title: string
    sort: number
    enabled: boolean
    config: Record<string, unknown>
  }>
}

const managedContentPageDefinitions: ManagedContentPageDefinition[] = [
  {
    key: 'home',
    title: '首页装修',
    channel: 'miniprogram',
    description: '首页 Banner 与公告统一管理',
    blocks: [
      {
        id: 'home-banner-1',
        type: 'banner',
        title: '首页 Banner 1',
        sort: 0,
        enabled: true,
        config: {
          image: '/static/logo.png',
          link: '/pages/business/special-offer/list',
          title: '首页主视觉'
        }
      },
      {
        id: 'home-banner-2',
        type: 'banner',
        title: '首页 Banner 2',
        sort: 1,
        enabled: true,
        config: {
          image: '/static/场景推荐2.jpg',
          link: '/pages/business/membership/index',
          title: 'PLUS 会员'
        }
      },
      {
        id: 'home-notice-1',
        type: 'notice',
        title: '首页公告 1',
        sort: 20,
        enabled: true,
        config: {
          content: '新用户完成实名和驾照认证后，可领取首单优惠券。',
          link: '/pages/business/coupon-mall/index'
        }
      }
    ]
  },
  {
    key: 'coupon_mall',
    title: '优惠券商城装修',
    channel: 'miniprogram',
    description: '优惠券商城顶部轮播统一管理',
    blocks: [
      {
        id: 'coupon-banner-1',
        type: 'banner',
        title: '优惠券商城 Banner 1',
        sort: 0,
        enabled: true,
        config: {
          image: '/static/c1.png',
          link: '/pages/business/coupon-mall/index',
          title: '优惠券商城轮播 1'
        }
      },
      {
        id: 'coupon-banner-2',
        type: 'banner',
        title: '优惠券商城 Banner 2',
        sort: 1,
        enabled: true,
        config: {
          image: '/static/c2.png',
          link: '/pages/business/coupon-mall/index',
          title: '优惠券商城轮播 2'
        }
      },
      {
        id: 'coupon-banner-3',
        type: 'banner',
        title: '优惠券商城 Banner 3',
        sort: 2,
        enabled: true,
        config: {
          image: '/static/c3.png',
          link: '/pages/business/coupon-mall/index',
          title: '优惠券商城轮播 3'
        }
      }
    ]
  },
  {
    key: 'membership',
    title: '会员视觉配置',
    channel: 'miniprogram',
    description: '会员页背景图与视觉文案统一管理',
    blocks: [
      {
        id: 'membership-hero',
        type: 'visual_hero',
        title: 'PLUS 会员背景',
        sort: 0,
        enabled: true,
        config: {
          image: '/static/images/member-plus-bg.png',
          title: 'PLUS 会员',
          subtitle: '房车出行专属权益'
        }
      }
    ]
  },
  {
    key: 'community',
    title: '社区业务入口配置',
    channel: 'miniprogram',
    description: '社区页营地与旅游入口卡片背景统一管理',
    blocks: [
      {
        id: 'community-card-campsite',
        type: 'feature_card',
        title: '营地预订入口',
        sort: 0,
        enabled: true,
        config: {
          key: 'campsite',
          title: '营地预订',
          subtitle: '精选全国 200+ 优质营地',
          image: '/static/images/campsite-1.jpg',
          link: '/pages/business/campsite/list'
        }
      },
      {
        id: 'community-card-tour',
        type: 'feature_card',
        title: '房车旅游入口',
        sort: 1,
        enabled: true,
        config: {
          key: 'tour',
          title: '房车旅游',
          subtitle: '跟团自驾 · 深度体验',
          image: '/static/场景推荐2.jpg',
          link: '/pages/business/tour/list'
        }
      }
    ]
  },
  {
    key: 'hosting',
    title: '托管中心装修',
    channel: 'miniprogram',
    description: '托管中心公告与空状态资源统一管理',
    blocks: [
      {
        id: 'hosting-notice-1',
        type: 'notice',
        title: '托管公告 1',
        sort: 0,
        enabled: true,
        config: {
          content: '托管车辆享受平台统保方案，降低运营期保险成本。'
        }
      },
      {
        id: 'hosting-notice-2',
        type: 'notice',
        title: '托管公告 2',
        sort: 1,
        enabled: true,
        config: {
          content: '淡季补贴与收益活动会在这里第一时间同步。'
        }
      },
      {
        id: 'hosting-empty-state',
        type: 'empty_state',
        title: '托管空状态',
        sort: 20,
        enabled: true,
        config: {
          image: '/static/images/empty-vehicle.png',
          title: '您还没有托管车辆',
          subtitle: '完成自有车托管审核后，这里会展示真实托管车辆',
          buttonText: '立即托管',
          link: '/pages/hosting-sub/old-car/index'
        }
      }
    ]
  },
  {
    key: 'promotion_center',
    title: '推广海报模板',
    channel: 'miniprogram',
    description: '推广中心海报底图与文案统一管理',
    blocks: [
      {
        id: 'promotion-poster-template',
        type: 'poster_template',
        title: '推广海报底图',
        sort: 0,
        enabled: true,
        config: {
          image: '/static/share/invite-bg.jpg',
          title: '邀请好友，共享优惠',
          subtitle: '注册即送新人专享券'
        }
      }
    ]
  }
]
const managedContentPageOrder = new Map(managedContentPageDefinitions.map((page, index) => [page.key, index]))

const pageKeySchema = z.string().trim().min(1).max(80).regex(/^[a-z0-9_-]+$/)
const listPagesQuerySchema = z.object({
  channel: z.string().trim().optional(),
  status: z.enum(contentPageStatuses).optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})
const createPageSchema = z.object({
  key: pageKeySchema,
  title: z.string().trim().min(1).max(80),
  channel: z.string().trim().min(1).max(40).default('miniprogram'),
  description: z.string().trim().max(300).optional()
})
const contentBlockSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  type: z.enum(contentBlockTypes),
  title: z.string().trim().max(80).optional(),
  sort: z.coerce.number().int().min(0).max(999).default(0),
  enabled: z.boolean().default(true),
  config: z.record(z.string(), z.unknown()).default({})
})
const saveDraftSchema = z.object({
  blocks: z.array(contentBlockSchema).max(30),
  action: z.enum(['save_draft', 'publish']).optional(),
  remark: z.string().trim().max(200).optional()
})
const publishPageSchema = z.object({ remark: z.string().trim().max(200).optional() })
const rollbackPageSchema = z.object({
  versionNo: z.coerce.number().int().min(1),
  remark: z.string().trim().max(200).optional()
})
const pageStateChangeSchema = z.object({ remark: z.string().trim().max(200).optional() })
const previewQuerySchema = z.object({ versionNo: z.coerce.number().int().min(1).optional() })
const contentAssetUploadQuerySchema = z.object({
  pageKey: pageKeySchema,
  purpose: z.enum(['cover', 'gallery', 'detail', 'video']).default('gallery')
})

function createId(prefix: string) {
  return `${prefix}_${randomUUID().replaceAll('-', '')}`
}
function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
function normalizeOptionalString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}
function normalizeNullableString(value: string | null | undefined) {
  const normalized = normalizeOptionalString(value)
  return normalized || null
}
function cloneConfigRecord(value: Record<string, unknown>) {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>
}
function normalizePageStatus(value: string): ContentPageStatus {
  return contentPageStatuses.includes(value as ContentPageStatus) ? value as ContentPageStatus : 'draft'
}
function toIsoString(value?: Date | null) {
  return value ? value.toISOString() : null
}
function toBlockPayload(block: ContentPageBlockRow | NormalizedContentBlock) {
  if ('blockId' in block) {
    return {
      id: block.blockId,
      type: block.type,
      title: block.title,
      sort: block.sort,
      enabled: block.enabled,
      config: toRecord(block.config),
      createdAt: toIsoString(block.createdAt),
      updatedAt: toIsoString(block.updatedAt)
    }
  }
  return {
    id: block.id,
    type: block.type,
    title: block.title,
    sort: block.sort,
    enabled: block.enabled,
    config: block.config
  }
}
function toVersionPayload(version: ContentPageVersionRow) {
  return {
    id: version.id,
    pageKey: version.pageKey,
    versionNo: version.versionNo,
    status: version.status,
    sourceVersionNo: version.sourceVersionNo,
    remark: version.remark ?? '',
    createdById: version.createdById ?? null,
    createdAt: version.createdAt.toISOString()
  }
}
function toPagePayload(
  page: ContentPageRow,
  blocks: Array<ContentPageBlockRow | NormalizedContentBlock> = [],
  versions: ContentPageVersionRow[] = []
) {
  return {
    key: page.key,
    title: page.title,
    channel: page.channel,
    description: page.description ?? '',
    status: normalizePageStatus(page.status),
    publishedVersionNo: page.publishedVersionNo,
    publishedAt: toIsoString(page.publishedAt),
    createdById: page.createdById ?? null,
    updatedById: page.updatedById ?? null,
    createdAt: page.createdAt.toISOString(),
    updatedAt: page.updatedAt.toISOString(),
    blocks: blocks.map(toBlockPayload),
    versions: versions.map(toVersionPayload)
  }
}
function normalizeContentBlock(input: unknown): NormalizedContentBlock {
  const parsed = contentBlockSchema.parse(input)
  const config = { ...parsed.config }
  delete config.enabled
  return {
    id: parsed.id || createId('content_block'),
    type: parsed.type,
    title: parsed.title ?? '',
    sort: parsed.sort,
    enabled: parsed.enabled,
    config
  }
}
function getSnapshotBlocks(snapshot: unknown): NormalizedContentBlock[] {
  const source = toRecord(snapshot)
  const blocks = Array.isArray(source.blocks) ? source.blocks : []
  return blocks.map((block) => normalizeContentBlock(block))
}
function buildSnapshot(page: ContentPageRow, blocks: Array<NormalizedContentBlock | ContentPageBlockRow>) {
  return {
    page: {
      key: page.key,
      title: page.title,
      channel: page.channel,
      description: page.description ?? '',
      status: 'published'
    },
    blocks: blocks.map((block) => {
      const payload = toBlockPayload(block)
      return {
        id: payload.id,
        type: payload.type,
        title: payload.title,
        sort: payload.sort,
        enabled: payload.enabled,
        config: payload.config
      }
    })
  }
}
function isValidJumpPath(value: string) {
  return value.startsWith('/') || value.startsWith('https://') || value.startsWith('http://') || value.startsWith('miniapp://')
}
function validateContentBlocks(blocks: NormalizedContentBlock[], now = new Date()): ContentValidationError[] {
  const errors: ContentValidationError[] = []
  const enabledBlocks = blocks.filter((block) => block.enabled)
  if (enabledBlocks.length === 0) {
    errors.push({ blockId: 'page', field: 'blocks', message: '至少需要一个启用区块' })
  }
  for (const block of enabledBlocks) {
    const link = normalizeOptionalString(block.config.link)
    if (link && !isValidJumpPath(link)) {
      errors.push({ blockId: block.id, field: 'config.link', message: '跳转路径无效' })
    }
    const image = normalizeOptionalString(block.config.image)
    const imageAssetId = normalizeOptionalString(block.config.imageAssetId)
    // New uploaded content media must carry the server-issued asset id. Shipped
    // /static assets remain valid because they are part of the application bundle.
    if (image && !image.startsWith('/static/') && !imageAssetId) {
      errors.push({ blockId: block.id, field: 'config.imageAssetId', message: '媒体必须引用已上传的资源 assetId' })
    }
    if (block.type === 'banner' && !image) {
      errors.push({ blockId: block.id, field: 'config.image', message: 'banner 图片不能为空' })
    }
    if (block.type === 'notice' && !normalizeOptionalString(block.config.content)) {
      errors.push({ blockId: block.id, field: 'config.content', message: '公告内容不能为空' })
    }
    if (
      ['visual_hero', 'feature_card', 'empty_state', 'poster_template'].includes(block.type) &&
      !image
    ) {
      errors.push({ blockId: block.id, field: 'config.image', message: '图片不能为空' })
    }
    if (block.type === 'activity_entry') {
      const activityId = normalizeOptionalString(block.config.activityId)
      const activityStatus = normalizeOptionalString(block.config.activityStatus || block.config.status)
      const endsAt = normalizeOptionalString(block.config.endsAt)
      if (!activityId) {
        errors.push({ blockId: block.id, field: 'config.activityId', message: '活动入口必须引用活动' })
      }
      if (activityStatus === 'expired') {
        errors.push({ blockId: block.id, field: 'config.activityStatus', message: '不能发布已过期活动引用' })
      }
      if (endsAt) {
        const endDate = new Date(endsAt)
        if (!Number.isNaN(endDate.getTime()) && endDate.getTime() < now.getTime()) {
          errors.push({ blockId: block.id, field: 'config.endsAt', message: '不能发布已过期活动引用' })
        }
      }
    }
  }
  return errors
}
function sendValidationError(reply: FastifyReply, errors: ContentValidationError[]) {
  return reply.status(400).send({
    code: 400,
    message: 'content decoration validation failed',
    data: { errors, validation: { ok: false, errors } }
  })
}
function sortPagesByManagedOrder(pages: ContentPageRow[]) {
  return [...pages].sort((left, right) => {
    const leftOrder = managedContentPageOrder.get(left.key) ?? Number.MAX_SAFE_INTEGER
    const rightOrder = managedContentPageOrder.get(right.key) ?? Number.MAX_SAFE_INTEGER
    if (leftOrder !== rightOrder) return leftOrder - rightOrder
    return right.updatedAt.getTime() - left.updatedAt.getTime()
  })
}
async function writeContentAuditLog(app: FastifyInstance, request: FastifyRequest, input: {
  action: string
  targetId: string
  reason?: string | null
  before?: unknown
  after?: unknown
  metadata?: unknown
}) {
  await createAdminAuditLog(app, {
    actorId: request.user.sub,
    actorPhone: request.user.phone ?? null,
    actorName: request.user.phone ?? null,
    module: 'content',
    action: input.action,
    targetType: 'content_page',
    targetId: input.targetId,
    reason: input.reason ?? null,
    before: input.before === undefined ? undefined : input.before as Prisma.InputJsonValue,
    after: input.after === undefined ? undefined : input.after as Prisma.InputJsonValue,
    metadata: input.metadata === undefined ? undefined : input.metadata as Prisma.InputJsonValue
  })
}
export async function ensureContentDecorationTables(app: FastifyInstance) {
  await ensureManagedContentPagesData(app)
}

async function findPage(client: RawClient, pageKey: string) {
  const rows = await client.$queryRawUnsafe<ContentPageRow[]>(
    "SELECT `key`, `title`, `channel`, `description`, `status`, `publishedVersionNo`, `publishedAt`, `createdById`, `updatedById`, `createdAt`, `updatedAt`\n       FROM `ContentPage` WHERE `key` = ? LIMIT 1", pageKey
  )
  return rows[0] ?? null
}
async function findPageBlocks(client: RawClient, pageKey: string) {
  const rows = await client.$queryRawUnsafe<ContentPageBlockRow[]>(
    "SELECT `pageKey`, `blockId`, `type`, `title`, `sort`, `enabled`, `config`, `createdAt`, `updatedAt`\n       FROM `ContentPageBlock` WHERE `pageKey` = ? ORDER BY `sort` ASC, `createdAt` ASC", pageKey
  )
  return rows.map(row => ({ ...row, enabled: Boolean(row.enabled) }))
}
async function findPageVersions(client: RawClient, pageKey: string) {
  return client.$queryRawUnsafe<ContentPageVersionRow[]>(
    "SELECT `id`, `pageKey`, `versionNo`, `status`, `sourceVersionNo`, `snapshot`, `remark`, `createdById`, `createdAt`\n       FROM `ContentPageVersion` WHERE `pageKey` = ? ORDER BY `versionNo` DESC", pageKey
  )
}
async function findPageVersion(client: RawClient, pageKey: string, versionNo: number) {
  const rows = await client.$queryRawUnsafe<ContentPageVersionRow[]>(
    "SELECT `id`, `pageKey`, `versionNo`, `status`, `sourceVersionNo`, `snapshot`, `remark`, `createdById`, `createdAt`\n       FROM `ContentPageVersion` WHERE `pageKey` = ? AND `versionNo` = ? LIMIT 1", pageKey, versionNo
  )
  return rows[0] ?? null
}
async function getNextVersionNo(client: RawClient, pageKey: string) {
  const rows = await client.$queryRawUnsafe<Array<{ nextVersionNo: number }>>(
    "SELECT COALESCE(MAX(`versionNo`), 0) + 1 AS `nextVersionNo` FROM `ContentPageVersion` WHERE `pageKey` = ?", pageKey
  )
  return Number(rows[0]?.nextVersionNo ?? 1)
}
async function checkBlockMedia(client: Prisma.TransactionClient, blocks: Array<NormalizedContentBlock | ContentPageBlockRow>) {
  const images = blocks.map(block => toRecord(block.config)).filter(config => typeof config.image === 'string' && !config.image.startsWith('/static/'))
  if (!images.length) return
  const assets = await resolveGalleryAssets(client, images.map(config => String(config.image)))
  const byUrl = new Map(assets.map(asset => [asset.url, asset.id]))
  for (const image of images) {
    const assetId = byUrl.get(String(image.image))
    if (assetId && image.imageAssetId !== assetId) throw createBusinessHttpError(409, '图片地址与素材不符，请重新选择')
  }
}
async function replaceDraftBlocks(client: Prisma.TransactionClient, pageKey: string, blocks: NormalizedContentBlock[]) {
  await checkBlockMedia(client, blocks)
  await client.$executeRawUnsafe("DELETE FROM `ContentPageBlock` WHERE `pageKey` = ?", pageKey)
  for (const block of blocks) {
    await client.$executeRawUnsafe(
      "INSERT INTO `ContentPageBlock` (`pageKey`, `blockId`, `type`, `title`, `sort`, `enabled`, `config`, `createdAt`, `updatedAt`)\n       VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))", pageKey, block.id, block.type, block.title, block.sort, block.enabled, JSON.stringify(block.config)
    )
  }
}
async function saveDraftBlocks(app: FastifyInstance, pageKey: string, blocks: NormalizedContentBlock[], actorId: string) {
  await app.prisma.$transaction(async (transaction) => {
    await replaceDraftBlocks(transaction, pageKey, blocks)
    await transaction.$executeRawUnsafe(
      "UPDATE `ContentPage` SET `status` = ?, `updatedById` = ?, `updatedAt` = CURRENT_TIMESTAMP(3) WHERE `key` = ?", 'draft', actorId, pageKey
    )
  })
}
async function publishBlocks(app: FastifyInstance, page: ContentPageRow, blocks: Array<NormalizedContentBlock | ContentPageBlockRow>, input: {
  actorId: string
  remark?: string | null
  sourceVersionNo?: number | null
}) {
  return app.prisma.$transaction(async (transaction) => {
    await checkBlockMedia(transaction, blocks)
    const nextVersionNo = await getNextVersionNo(transaction, page.key)
    const versionId = createId('content_version')
    const publicationId = createId('content_publication')
    const snapshot = buildSnapshot(page, blocks)
    await transaction.$executeRawUnsafe(
      "UPDATE `ContentPageVersion` SET `status` = ? WHERE `pageKey` = ? AND `status` = ?", 'archived', page.key, 'published'
    )
    await transaction.$executeRawUnsafe(
      "INSERT INTO `ContentPageVersion` (`id`, `pageKey`, `versionNo`, `status`, `sourceVersionNo`, `snapshot`, `remark`, `createdById`, `createdAt`)\n       VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3))", versionId, page.key, nextVersionNo, 'published', input.sourceVersionNo ?? null, JSON.stringify(snapshot), normalizeNullableString(input.remark), input.actorId
    )
    await transaction.$executeRawUnsafe(
      "UPDATE `ContentPage` SET `status` = ?, `publishedVersionNo` = ?, `publishedAt` = CURRENT_TIMESTAMP(3),\n         `updatedById` = ?, `updatedAt` = CURRENT_TIMESTAMP(3) WHERE `key` = ?", 'published', nextVersionNo, input.actorId, page.key
    )
    await transaction.$executeRawUnsafe(
      "INSERT INTO `ContentPagePublication` (`id`, `pageKey`, `versionId`, `versionNo`, `status`, `publishedById`, `publishedAt`, `metadata`)\n       VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3), ?)\n       ON DUPLICATE KEY UPDATE\n         `versionId` = VALUES(`versionId`), `versionNo` = VALUES(`versionNo`), `status` = VALUES(`status`),\n         `publishedById` = VALUES(`publishedById`), `publishedAt` = VALUES(`publishedAt`), `metadata` = VALUES(`metadata`)", publicationId, page.key, versionId, nextVersionNo, 'published', input.actorId, JSON.stringify({ sourceVersionNo: input.sourceVersionNo ?? null })
    )
    const updatedPage = await findPage(transaction, page.key)
    if (!updatedPage) throw new Error('content page not found after publish')
    const versions = await findPageVersions(transaction, page.key)
    return toPagePayload(updatedPage, blocks, versions)
  })
}
async function ensureManagedContentPagesData(app: FastifyInstance) {
  for (const page of managedContentPageDefinitions) {
    await app.prisma.$executeRawUnsafe(
      "INSERT INTO `ContentPage` (`key`, `title`, `channel`, `description`, `status`, `createdAt`, `updatedAt`)\n       VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))\n       ON DUPLICATE KEY UPDATE `key` = `key`", page.key, page.title, page.channel, normalizeNullableString(page.description), 'draft'
    )
    const existingBlocks = await findPageBlocks(app.prisma, page.key)
    if (existingBlocks.length > 0 || page.blocks.length === 0) {
      continue
    }
    const blocks = page.blocks.map((block) =>
      normalizeContentBlock({
        ...block,
        config: cloneConfigRecord(block.config)
      })
    )
    await app.prisma.$transaction(async (transaction) => {
      await replaceDraftBlocks(transaction, page.key, blocks)
    })
  }
}
async function loadPagePayload(app: FastifyInstance, pageKey: string) {
  const page = await findPage(app.prisma, pageKey)
  if (!page) return null
  const [blocks, versions] = await Promise.all([findPageBlocks(app.prisma, pageKey), findPageVersions(app.prisma, pageKey)])
  return toPagePayload(page, blocks, versions)
}
export async function getPublishedContentPagePayload(app: FastifyInstance, pageKey: string) {
  await ensureContentDecorationTables(app)
  const page = await findPage(app.prisma, pageKey)
  if (!page) return null
  if (page.status === 'offline' || page.status === 'archived') return null
  if (page.publishedVersionNo) {
    const version = await findPageVersion(app.prisma, pageKey, page.publishedVersionNo)
    if (!version) return null
    const snapshot = toRecord(version.snapshot)
    const snapshotPage = toRecord(snapshot.page)
    const blocks = getSnapshotBlocks(version.snapshot)
    return {
      pageKey: page.key,
      title: normalizeOptionalString(snapshotPage.title) || page.title,
      channel: normalizeOptionalString(snapshotPage.channel) || page.channel,
      description: (normalizeOptionalString(snapshotPage.description) || page.description) ?? '',
      status: 'published',
      versionNo: version.versionNo,
      publishedAt: toIsoString(page.publishedAt),
      blocks: blocks.map(toBlockPayload)
    }
  }
  const blocks = await findPageBlocks(app.prisma, pageKey)
  return {
    pageKey: page.key,
    title: page.title,
    channel: page.channel,
    description: page.description ?? '',
    status: 'draft',
    versionNo: 0,
    publishedAt: toIsoString(page.updatedAt),
    blocks: blocks.map(toBlockPayload)
  }
}

export async function registerAdminContentRoutes(app: FastifyInstance) {
  await registerContentManagementRoutes(app, false)
}

export async function registerOpsContentRoutes(app: FastifyInstance) {
  await app.register(async scoped => {
    scoped.addHook('preHandler', scoped.authenticate)
    scoped.addHook('preHandler', async request => {
      await ensurePlatformStaffPermission(scoped, request, 'content.page_decoration.manage')
    })
    await registerContentManagementRoutes(scoped, true)
  })
}

async function registerContentManagementRoutes(app: FastifyInstance, staff: boolean) {
  app.post('/v1/content/assets/upload', { preHandler: [app.authenticate], config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request) => {
    if (!staff) await ensureAdminActionPermission(app, request, 'content.page_decoration.manage')
    await ensureContentDecorationTables(app)
    const query = contentAssetUploadQuerySchema.parse(request.query)
    const page = await findPage(app.prisma, query.pageKey)
    if (!page) throw createBusinessHttpError(404, '装修页面不存在')
    const uploaded = await persistMultipartUpload(app, request, 'content-pages', {
      allowLibrarySelection: true,
      archive: { domain: 'content-pages', ownerId: query.pageKey, title: page.title },
      mediaOnly: true,
      maxBytes: 50 * 1024 * 1024,
      mediaDescriptor: {
        domain: 'content-pages',
        entityId: query.pageKey,
        purpose: query.purpose as MediaPurpose,
        visibility: 'public'
      }
    })
    return success({
      assetId: uploaded.id ?? null,
      url: uploaded.url,
      publicPath: uploaded.publicPath
    })
  })

  app.get('/v1/content/pages', async (request) => {
    await ensureContentDecorationTables(app)
    const query = listPagesQuerySchema.parse(request.query)
    const clauses: string[] = []
    const values: unknown[] = []
    if (query.channel) {
      values.push(query.channel)
      clauses.push('`channel` = ?')
    }
    if (query.status) {
      values.push(query.status)
      clauses.push('`status` = ?')
    }
    if (query.keyword) {
      values.push(`%${query.keyword}%`, `%${query.keyword}%`)
      clauses.push('(LOWER(`key`) LIKE LOWER(?) OR LOWER(`title`) LIKE LOWER(?))')
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : ''
    const countRows = await app.prisma.$queryRawUnsafe<Array<{ total: bigint }>>(
      `SELECT COUNT(*) AS \`total\` FROM \`ContentPage\` ${whereSql}`,
      ...values
    )
    const total = Number(countRows[0]?.total ?? 0)
    const skip = (query.page - 1) * query.pageSize
    const pages = await app.prisma.$queryRawUnsafe<ContentPageRow[]>(
      `SELECT \`key\`, \`title\`, \`channel\`, \`description\`, \`status\`, \`publishedVersionNo\`, \`publishedAt\`, \`createdById\`, \`updatedById\`, \`createdAt\`, \`updatedAt\`
         FROM \`ContentPage\` ${whereSql} ORDER BY \`updatedAt\` DESC, \`createdAt\` DESC LIMIT ? OFFSET ?`,
      ...values,
      query.pageSize,
      skip
    )
    return success({
      pages: sortPagesByManagedOrder(pages).map((page) => toPagePayload(page)),
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })

  app.post('/v1/content/pages', async (request) => {
    await ensureContentDecorationTables(app)
    const body = createPageSchema.parse(request.body)
    const actorId = request.user.sub
    await app.prisma.$executeRawUnsafe(
      "INSERT INTO `ContentPage` (`key`, `title`, `channel`, `description`, `status`, `createdById`, `updatedById`, `createdAt`, `updatedAt`)\n       VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3))\n       ON DUPLICATE KEY UPDATE `title` = VALUES(`title`), `channel` = VALUES(`channel`),\n         `description` = VALUES(`description`), `updatedById` = VALUES(`updatedById`), `updatedAt` = CURRENT_TIMESTAMP(3)", body.key, body.title, body.channel, normalizeNullableString(body.description), 'draft', actorId, actorId
    )
    const payload = await loadPagePayload(app, body.key)
    await writeContentAuditLog(app, request, {
      action: 'content.page.upsert',
      targetId: body.key,
      after: payload,
      metadata: { channel: body.channel }
    })
    return success(payload)
  })

  app.get('/v1/content/pages/:key', async (request, reply) => {
    await ensureContentDecorationTables(app)
    const pageKey = pageKeySchema.parse((request.params as { key: string }).key)
    const payload = await loadPagePayload(app, pageKey)
    if (!payload) return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    return success(payload)
  })

  const saveDraftHandler = async (request: FastifyRequest, reply: FastifyReply) => {
    await ensureContentDecorationTables(app)
    const pageKey = pageKeySchema.parse((request.params as { key: string }).key)
    const body = saveDraftSchema.parse(request.body)
    const page = await findPage(app.prisma, pageKey)
    if (!page) return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    const normalizedBlocks = body.blocks.map(normalizeContentBlock)
    if (body.action === 'publish') {
      const errors = validateContentBlocks(normalizedBlocks)
      if (errors.length > 0) return sendValidationError(reply, errors)
      await saveDraftBlocks(app, pageKey, normalizedBlocks, request.user.sub)
      const publishedPayload = await publishBlocks(app, page, normalizedBlocks, { actorId: request.user.sub, remark: body.remark })
      await writeContentAuditLog(app, request, {
        action: 'content.page.publish',
        targetId: pageKey,
        reason: body.remark,
        after: publishedPayload,
        metadata: { blockCount: normalizedBlocks.length }
      })
      return success(publishedPayload)
    }
    await saveDraftBlocks(app, pageKey, normalizedBlocks, request.user.sub)
    const payload = await loadPagePayload(app, pageKey)
    await writeContentAuditLog(app, request, {
      action: 'content.page.draft.save',
      targetId: pageKey,
      reason: body.remark,
      after: payload,
      metadata: { blockCount: normalizedBlocks.length }
    })
    return success(payload)
  }

  app.put('/v1/content/pages/:key/draft', saveDraftHandler)

  app.get('/v1/content/pages/:key/preview', async (request, reply) => {
    await ensureContentDecorationTables(app)
    const pageKey = pageKeySchema.parse((request.params as { key: string }).key)
    const query = previewQuerySchema.parse(request.query)
    const page = await findPage(app.prisma, pageKey)
    if (!page) return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    if (query.versionNo) {
      const version = await findPageVersion(app.prisma, pageKey, query.versionNo)
      if (!version) return reply.status(404).send({ code: 404, message: 'content page version not found', data: null })
      const blocks = getSnapshotBlocks(version.snapshot)
      const errors = validateContentBlocks(blocks)
      return success({ pageKey, source: 'version', versionNo: version.versionNo, validation: { ok: errors.length === 0, errors }, blocks: blocks.map(toBlockPayload) })
    }
    const blocks = await findPageBlocks(app.prisma, pageKey)
    const normalizedBlocks = blocks.map((block) => normalizeContentBlock(toBlockPayload(block)))
    const errors = validateContentBlocks(normalizedBlocks)
    return success({ pageKey, source: 'draft', validation: { ok: errors.length === 0, errors }, blocks: blocks.map(toBlockPayload) })
  })

  app.post('/v1/content/pages/:key/publish', async (request, reply) => {
    await ensureContentDecorationTables(app)
    const pageKey = pageKeySchema.parse((request.params as { key: string }).key)
    const body = publishPageSchema.parse(request.body ?? {})
    const page = await findPage(app.prisma, pageKey)
    if (!page) return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    const blocks = await findPageBlocks(app.prisma, pageKey)
    const normalizedBlocks = blocks.map((block) => normalizeContentBlock(toBlockPayload(block)))
    const errors = validateContentBlocks(normalizedBlocks)
    if (errors.length > 0) return sendValidationError(reply, errors)
    const payload = await publishBlocks(app, page, normalizedBlocks, { actorId: request.user.sub, remark: body.remark })
    await writeContentAuditLog(app, request, {
      action: 'content.page.publish',
      targetId: pageKey,
      reason: body.remark,
      after: payload,
      metadata: { blockCount: normalizedBlocks.length }
    })
    return success(payload)
  })
  app.post('/v1/content/pages/:key/rollback', async (request, reply) => {
    await ensureContentDecorationTables(app)
    const pageKey = pageKeySchema.parse((request.params as { key: string }).key)
    const body = rollbackPageSchema.parse(request.body)
    const page = await findPage(app.prisma, pageKey)
    if (!page) return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    const sourceVersion = await findPageVersion(app.prisma, pageKey, body.versionNo)
    if (!sourceVersion) return reply.status(404).send({ code: 404, message: 'content page version not found', data: null })
    const blocks = getSnapshotBlocks(sourceVersion.snapshot)
    const errors = validateContentBlocks(blocks)
    if (errors.length > 0) return sendValidationError(reply, errors)
    await app.prisma.$transaction(async (transaction) => {
      await replaceDraftBlocks(transaction, pageKey, blocks)
    })
    const payload = await publishBlocks(app, page, blocks, {
      actorId: request.user.sub,
      remark: body.remark,
      sourceVersionNo: sourceVersion.versionNo
    })
    await writeContentAuditLog(app, request, {
      action: 'content.page.rollback',
      targetId: pageKey,
      reason: body.remark,
      before: toVersionPayload(sourceVersion),
      after: payload,
      metadata: { sourceVersionNo: sourceVersion.versionNo }
    })
    return success(payload)
  })

  app.post('/v1/content/pages/:key/offline', async (request, reply) => {
    await ensureContentDecorationTables(app)
    const pageKey = pageKeySchema.parse((request.params as { key: string }).key)
    const body = pageStateChangeSchema.parse(request.body ?? {})
    const before = await loadPagePayload(app, pageKey)
    if (!before) return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    await app.prisma.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe(
        "UPDATE `ContentPage` SET `status` = ?, `updatedById` = ?, `updatedAt` = CURRENT_TIMESTAMP(3) WHERE `key` = ?", 'offline', request.user.sub, pageKey
      )
      await transaction.$executeRawUnsafe(
        "UPDATE `ContentPagePublication` SET `status` = ?, `publishedById` = ?, `publishedAt` = CURRENT_TIMESTAMP(3) WHERE `pageKey` = ?", 'offline', request.user.sub, pageKey
      )
    })
    const payload = await loadPagePayload(app, pageKey)
    await writeContentAuditLog(app, request, {
      action: 'content.page.offline',
      targetId: pageKey,
      reason: body.remark,
      before,
      after: payload
    })
    return success(payload)
  })

  app.post('/v1/content/pages/:key/archive', async (request, reply) => {
    await ensureContentDecorationTables(app)
    const pageKey = pageKeySchema.parse((request.params as { key: string }).key)
    const body = pageStateChangeSchema.parse(request.body ?? {})
    const before = await loadPagePayload(app, pageKey)
    if (!before) return reply.status(404).send({ code: 404, message: 'content page not found', data: null })
    await app.prisma.$transaction(async (transaction) => {
      await transaction.$executeRawUnsafe(
        "UPDATE `ContentPage` SET `status` = ?, `updatedById` = ?, `updatedAt` = CURRENT_TIMESTAMP(3) WHERE `key` = ?", 'archived', request.user.sub, pageKey
      )
      await transaction.$executeRawUnsafe(
        "UPDATE `ContentPagePublication` SET `status` = ?, `publishedById` = ?, `publishedAt` = CURRENT_TIMESTAMP(3) WHERE `pageKey` = ?", 'archived', request.user.sub, pageKey
      )
    })
    const payload = await loadPagePayload(app, pageKey)
    await writeContentAuditLog(app, request, {
      action: 'content.page.archive',
      targetId: pageKey,
      reason: body.remark,
      before,
      after: payload
    })
    return success(payload)
  })
}
