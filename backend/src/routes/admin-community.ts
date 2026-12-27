import { imagePaths, publicPost, visibleThread } from '../services/community-check.js'
import { authorizeOpsContent } from './ops-content-permissions.js'
import type { FastifyRequest } from 'fastify'
import { normalizeRichContent } from '../lib/rich-content.js'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser, toIsoString } from './admin-helpers.js'

const POST_TYPES = ['GUIDE', 'EXPERIENCE', 'ACTIVITY', 'QA'] as const
const POST_STATUSES = ['PENDING', 'PUBLISHED', 'REJECTED'] as const
const COMMENT_STATUSES = ['PENDING','PUBLISHED','HIDDEN','REJECTED'] as const
const REPORT_STATUSES = ['pending', 'handled', 'rejected'] as const

const listPostsQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewPostSchema = z.object({
  action: z.literal('reject'),
  remark: z.string().trim().max(300).optional(),
}).strict()

const listCommentsQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewCommentSchema = z.object({
  action: z.literal('hide'),
  reason: z.string().trim().max(300).optional()
})

const listReportsQuerySchema = z.object({
  status: z.string().trim().optional(),
  targetType: z.string().trim().optional(),
  reason: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const handleReportSchema = z.object({
  action: z.enum(['resolve', 'reject', 'hide_comment', 'take_down_post']),
  remark: z.string().trim().max(300).optional()
})

const listTopicsQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  status: z.string().trim().optional()
})

const createTopicSchema = z.object({
  name: z.string().trim().min(1).max(30),
  description: z.string().trim().max(200).optional(),
  sort: z.coerce.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true)
})

const updateTopicSchema = z.object({
  name: z.string().trim().min(1).max(30).optional(),
  description: z.string().trim().max(200).optional(),
  sort: z.coerce.number().int().min(0).max(100000).optional(),
  active: z.boolean().optional()
}).refine((data) => Object.keys(data).length > 0, {
  message: 'at least one community topic field is required'
})

const listRecommendationsQuerySchema = z.object({
  slot: z.string().trim().optional(),
  status: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createRecommendationSchema = z.object({
  slot: z.string().trim().min(1).max(60),
  postId: z.string().trim().min(1),
  title: z.string().trim().max(80).optional(),
  reason: z.string().trim().max(200).optional(),
  sort: z.coerce.number().int().min(0).max(100000).default(0),
  active: z.boolean().default(true),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional()
})

const updateRecommendationSchema = z.object({
  slot: z.string().trim().min(1).max(60).optional(),
  postId: z.string().trim().min(1).optional(),
  title: z.string().trim().max(80).optional(),
  reason: z.string().trim().max(200).optional(),
  sort: z.coerce.number().int().min(0).max(100000).optional(),
  active: z.boolean().optional(),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional()
}).refine((data) => Object.keys(data).length > 0, {
  message: 'at least one community recommendation field is required'
})

type CommunityPostRecord = Prisma.CommunityPostGetPayload<{}>

function pickStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function normalizePostStatus(value: unknown) {
  return typeof value === 'string' && POST_STATUSES.includes(value as (typeof POST_STATUSES)[number])
    ? value
    : 'PENDING'
}

function normalizePostType(value: unknown) {
  return typeof value === 'string' && POST_TYPES.includes(value as (typeof POST_TYPES)[number])
    ? value
    : 'GUIDE'
}

function normalizeCommentStatus(value: unknown) {
  return typeof value === 'string' && COMMENT_STATUSES.includes(value as (typeof COMMENT_STATUSES)[number])
    ? value
    : 'PENDING'
}

function normalizeReportStatus(value: unknown) {
  return typeof value === 'string' && REPORT_STATUSES.includes(value as (typeof REPORT_STATUSES)[number])
    ? value
    : 'pending'
}

function toAuthorPayload(author: { id: string; nickname: string; avatarAsset?: { url: string } | null; phone: string }) {
  return {
    id: author.id,
    nickname: author.nickname,
    avatar: author.avatarAsset?.url ?? '',
    phone: author.phone
  }
}

function assertCanHideComment(comment: { status: string; checkStatus: string; checkVersion: number }) {
  if (comment.status !== 'PUBLISHED' || comment.checkStatus !== 'PASSED' ||
      !Number.isInteger(comment.checkVersion) || comment.checkVersion < 1) {
    throw createHttpError(409, '评论尚未公开或已隐藏')
  }
}

function toCommentPayload(comment: {
  id: string
  postId: string
  authorId: string
  content: string
  status?: string
  checkStatus?: string
  checkVersion?: number
  likeCount: number
  parentId: string | null
  reviewedAt?: Date | null
  reviewReason?: string | null
  createdAt: Date
  author: {
    id: string
    nickname: string
    avatarAsset?: { url: string } | null
    phone: string
  }
}) {
  return {
    id: comment.id,
    postId: comment.postId,
    authorId: comment.authorId,
    author: toAuthorPayload(comment.author),
    content: comment.content,
    status: normalizeCommentStatus(comment.status),checkStatus:comment.checkStatus??'LEGACY',
    checkVersion: comment.checkVersion,
    likeCount: comment.likeCount,
    parentId: comment.parentId,
    reviewedAt: toIsoString(comment.reviewedAt),
    reviewReason: comment.reviewReason ?? '',
    createdAt: comment.createdAt.toISOString()
  }
}

function toCommentModerationPayload(comment: {
  id: string
  postId: string
  authorId: string
  content: string
  status: string
  likeCount: number
  parentId: string | null
  reviewedAt: Date | null
  reviewReason: string | null
  createdAt: Date
  author: {
    id: string
    nickname: string
    avatarAsset?: { url: string } | null
    phone: string
  }
  post: {
    id: string
    title: string
    type: string
    status: string
  }
}) {
  return {
    ...toCommentPayload(comment),
    post: {
      id: comment.post.id,
      title: comment.post.title,
      type: normalizePostType(comment.post.type),
      status: normalizePostStatus(comment.post.status)
    }
  }
}

function toPostPayload(post: CommunityPostRecord & {
  author: {
    id: string
    nickname: string
    avatarAsset?: { url: string } | null
    phone: string
  }
  comments?: Array<{
    id: string
    postId: string
    authorId: string
    content: string
    likeCount: number
    parentId: string | null
    createdAt: Date
    author: {
      id: string
      nickname: string
      avatarAsset?: { url: string } | null
      phone: string
    }
  }>
}) {
  return {
    id: post.id,
    authorId: post.authorId,
    author: toAuthorPayload(post.author),
    type: normalizePostType(post.type),
    status: normalizePostStatus(post.status),
    title: post.title,
    richContent: normalizeRichContent(post.richContent),
    images: imagePaths(post), checkStatus:post.checkStatus,
    tags: pickStringArray(post.tags),
    location: post.location ?? '',
    relatedProduct: post.relatedProduct ?? null,
    viewCount: post.viewCount,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    favoriteCount: post.favoriteCount,
    isFeatured: post.isFeatured,
    mediaStatus: post.mediaStatus ?? 'ready',
    comments: post.comments?.map(toCommentPayload) ?? [],
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString()
  }
}

async function refreshPostCommentCount(app: { prisma: Prisma.TransactionClient }, postId: string) {
  const commentCount = await app.prisma.communityComment.count({
    where: {
      postId,
      ...visibleThread
    }
  })

  return app.prisma.communityPost.update({
    where: { id: postId },
    data: { commentCount },
    select: {
      id: true,
      title: true,
      type: true,
      status: true
    }
  })
}

async function writeCommunityAuditLog(
  app: { prisma: Prisma.TransactionClient },
  request: { user: { sub: string } },
  input: {
    action: string
    targetType: string
    targetId: string
    reason?: string
    before?: unknown
    after?: unknown
    metadata?: unknown
  }
) {
  const actor = await app.prisma.account.findUnique({
    where: { id: request.user.sub },
    select: {
      id: true,
      phone: true,
      nickname: true
    }
  })

  await app.prisma.adminAuditLog.create({
    data: {
      module: 'community',
      action: input.action,
      actorId: actor?.id ?? request.user.sub,
      actorPhone: actor?.phone ?? null,
      actorName: actor?.nickname ?? null,
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason ?? null,
      before: input.before === undefined ? undefined : input.before as Prisma.InputJsonValue,
      after: input.after === undefined ? undefined : input.after as Prisma.InputJsonValue,
      metadata: input.metadata === undefined ? undefined : input.metadata as Prisma.InputJsonValue
    }
  })
}

function toTopicPayload(
  topic: {
    id: string
    name: string
    description: string | null
    sort: number
    active: boolean
    createdAt: Date
    updatedAt: Date
  },
  postCount: number
) {
  return {
    id: topic.id,
    name: topic.name,
    description: topic.description ?? '',
    sort: topic.sort,
    active: topic.active,
    postCount,
    createdAt: toIsoString(topic.createdAt),
    updatedAt: toIsoString(topic.updatedAt)
  }
}

async function buildTopicPostCountMap(app: FastifyInstance, topicNames: string[]) {
  const names = new Set(topicNames)
  const countMap = new Map(topicNames.map((name) => [name, 0]))

  if (names.size === 0) {
    return countMap
  }

  const posts = await app.prisma.communityPost.findMany({
    where: publicPost,
    select: { tags: true }
  })

  for (const post of posts) {
    const uniqueTags = new Set(pickStringArray(post.tags))
    for (const tag of uniqueTags) {
      if (names.has(tag)) {
        countMap.set(tag, (countMap.get(tag) ?? 0) + 1)
      }
    }
  }

  return countMap
}

function toOptionalDate(value: string | null | undefined) {
  if (value === null) {
    return null
  }
  return value ? new Date(value) : undefined
}

function toRecommendationPostPayload(post: {
  id: string
  title: string
  type: string
  status: string
  images: unknown
  tags: unknown
  isFeatured: boolean
} | null | undefined) {
  if (!post) {
    return null
  }

  return {
    id: post.id,
    title: post.title,
    type: normalizePostType(post.type),
    status: normalizePostStatus(post.status),
    images: [],
    tags: pickStringArray(post.tags),
    isFeatured: post.isFeatured
  }
}

function toRecommendationPayload(
  recommendation: {
    id: string
    slot: string
    postId: string
    title: string | null
    reason: string | null
    sort: number
    active: boolean
    startsAt: Date | null
    endsAt: Date | null
    createdAt: Date
    updatedAt: Date
  },
  post?: {
    id: string
    title: string
    type: string
    status: string
    images: unknown
    tags: unknown
    isFeatured: boolean
  } | null
) {
  return {
    id: recommendation.id,
    slot: recommendation.slot,
    postId: recommendation.postId,
    title: recommendation.title ?? '',
    reason: recommendation.reason ?? '',
    sort: recommendation.sort,
    active: recommendation.active,
    startsAt: toIsoString(recommendation.startsAt),
    endsAt: toIsoString(recommendation.endsAt),
    createdAt: toIsoString(recommendation.createdAt),
    updatedAt: toIsoString(recommendation.updatedAt),
    post: toRecommendationPostPayload(post)
  }
}

async function buildRecommendationPostMap(app: FastifyInstance, postIds: string[]) {
  const uniquePostIds = [...new Set(postIds)]
  if (uniquePostIds.length === 0) {
    return new Map<string, {
      id: string
      title: string
      type: string
      status: string
      images: unknown
      tags: unknown
      isFeatured: boolean
    }>()
  }

  const posts = await app.prisma.communityPost.findMany({
    where: { id: { in: uniquePostIds } },
    select: {
      id: true,
      title: true,
      type: true,
      status: true,
      images: true,
      tags: true,
      isFeatured: true
    }
  })

  return new Map(posts.map((post) => [post.id, post]))
}

function toReportPayload(
  report: {
    id: string
    reporterId: string
    targetType: string
    targetId: string
    reason: string
    description: string | null
    status: string
    handledAction: string | null
    handledRemark: string | null
    handledAt: Date | null
    createdAt: Date
    reporter: {
      id: string
      nickname: string
      avatarAsset?: { url: string } | null
      phone: string
    }
    handler?: {
      id: string
      nickname: string
      avatarAsset?: { url: string } | null
      phone: string
    } | null
  },
  target: {
    post?: { id: string; title: string; type: string; status: string } | null
    comment?: { id: string; content: string; status: string } | null
  }
) {
  return {
    id: report.id,
    reporterId: report.reporterId,
    targetType: report.targetType,
    targetId: report.targetId,
    reason: report.reason,
    description: report.description ?? '',
    status: normalizeReportStatus(report.status),
    handledAction: report.handledAction ?? '',
    handledRemark: report.handledRemark ?? '',
    handledAt: toIsoString(report.handledAt),
    reporter: toAuthorPayload(report.reporter),
    handler: report.handler ? toAuthorPayload(report.handler) : null,
    target,
    createdAt: report.createdAt.toISOString()
  }
}

async function buildReportTargetMap(
  app: { prisma: Prisma.TransactionClient },
  reports: Array<{ targetType: string; targetId: string }>
) {
  const postIds = reports.filter((report) => report.targetType === 'post').map((report) => report.targetId)
  const commentIds = reports.filter((report) => report.targetType === 'comment').map((report) => report.targetId)

  const [posts, comments] = await Promise.all([
    postIds.length
      ? app.prisma.communityPost.findMany({
          where: {
            id: {
              in: postIds
            }
          },
          select: {
            id: true,
            title: true,
            type: true,
            status: true
          }
        })
      : Promise.resolve([]),
    commentIds.length
      ? app.prisma.communityComment.findMany({
          where: {
            id: {
              in: commentIds
            }
          },
          select: {
            id: true,
            content: true,
            status: true,
            checkVersion: true,
            checkStatus: true,
            post: {
              select: {
                id: true,
                title: true,
                type: true,
                status: true
              }
            }
          }
        })
      : Promise.resolve([])
  ])

  const postMap = new Map(posts.map((post) => [post.id, post]))
  const commentMap = new Map(comments.map((comment) => [comment.id, comment]))

  return new Map(
    reports.map((report) => {
      if (report.targetType === 'post') {
        const post = postMap.get(report.targetId) ?? null
        return [
          `${report.targetType}:${report.targetId}`,
          {
            post: post
              ? {
                  id: post.id,
                  title: post.title,
                  type: normalizePostType(post.type),
                  status: normalizePostStatus(post.status)
                }
              : null,
            comment: null
          }
        ] as const
      }

      const comment = commentMap.get(report.targetId) ?? null
      return [
        `${report.targetType}:${report.targetId}`,
        {
          comment: comment
            ? {
                id: comment.id,
                content: comment.content,
                checkVersion: comment.checkVersion,
                checkStatus: comment.checkStatus,
                status: normalizeCommentStatus(comment.status)
              }
            : null,
          post: comment?.post
            ? {
                id: comment.post.id,
                title: comment.post.title,
                type: normalizePostType(comment.post.type),
                status: normalizePostStatus(comment.post.status)
              }
            : null
        }
      ] as const
    })
  )
}

function registerCommunityContent(app: FastifyInstance, authorize: (request: FastifyRequest, action: string) => void | Promise<void>) {
  app.get('/v1/community/posts', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'community.posts.review')

    const query = listPostsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : query.status === 'all' ? {} : { status: 'PENDING' }),
      ...(query.type && query.type !== 'all' ? { type: query.type } : {}),
      ...(query.keyword
        ? {
            OR: [
              { title: { contains: query.keyword } },
              { title: { contains: query.keyword } },
              { author: { nickname: { contains: query.keyword } } }
            ]
          }
        : {})
    }

    const [total, posts] = await Promise.all([
      app.prisma.communityPost.count({ where }),
      app.prisma.communityPost.findMany({
        where,
        include: {
          author: {
            select: {
              id: true,
              nickname: true,
              avatarAsset: { select: { url: true } },
              phone: true
            }
          }
        },
        orderBy: [{ status: 'asc' }, { isFeatured: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      posts: posts.map(toPostPayload),
      pagination: {
        current: query.page,
        pageSize: query.pageSize,
        total,
        pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
      }
    })
  })

  app.get('/v1/community/posts/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'community.posts.review')

    const { id } = request.params as { id: string }
    const post = await app.prisma.communityPost.findUnique({
      where: { id },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatarAsset: { select: { url: true } },
            phone: true
          }
        },
        comments: {
          include: {
            author: {
              select: {
                id: true,
                nickname: true,
                avatarAsset: { select: { url: true } },
                phone: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          },
          take: 20
        }
      }
    })

    if (!post) {
      return reply.status(404).send({ code: 404, message: '帖子不存在', data: null })
    }

    return success(toPostPayload(post))
  })

  app.patch('/v1/community/posts/:id/featured',{preHandler:[app.authenticate]},async request=>{
    await authorize(request,'community.posts.review')
    const {id}=request.params as {id:string}
    const {isFeatured}=z.object({isFeatured:z.boolean()}).strict().parse(request.body)
    return app.prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT id FROM CommunityPost WHERE id=${id} FOR UPDATE`
      const existing=await tx.communityPost.findFirst({where:{id,...publicPost}})
      if(!existing) throw createHttpError(409,'仅可设置已通过检测且已公开的帖子')
      const post=await tx.communityPost.update({where:{id},data:{isFeatured},include:{author:{include:{avatarAsset:true}}}})
      await writeCommunityAuditLog({prisma:tx},request,{action:'community.posts.featured',targetType:'community_post',targetId:id,before:{isFeatured:existing.isFeatured},after:{isFeatured}})
      // A featured toggle has no comment snapshot. Do not overwrite a loaded detail.
      const { comments: _comments, ...summary } = toPostPayload(post)
      return success({ post: summary })
    })
  })

  app.patch('/v1/community/posts/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'community.posts.review')

    const { id } = request.params as { id: string }
    const body = reviewPostSchema.parse(request.body)
    return app.prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM CommunityPost WHERE id=${id} FOR UPDATE`
    const existing = await tx.communityPost.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        isFeatured: true,
        mediaStatus: true
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '帖子不存在', data: null })
    }

    const nextStatus='REJECTED'
    const isFeatured=false
    const updated = await tx.communityPost.update({
      where: { id, status:existing.status, isFeatured:existing.isFeatured },
      data: {
        status: nextStatus,
        isFeatured
      },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatarAsset: { select: { url: true } },
            phone: true
          }
        },
        comments: {
          include: {
            author: {
              select: {
                id: true,
                nickname: true,
                avatarAsset: { select: { url: true } },
                phone: true
              }
            }
          },
          orderBy: {
            createdAt: 'desc'
          },
          take: 20
        }
      }
    })
    await tx.adminAuditLog.create({ data: {
      module: 'community', action: 'community.posts.review', actorId: request.user.sub, actorPhone: request.user.phone,
      targetType: 'community_post', targetId: id, reason: body.remark,
      before: { status: existing.status, isFeatured: existing.isFeatured }, after: { status: nextStatus, isFeatured }
    } })

    return success({
      post: toPostPayload(updated),
      action: body.action,
      remark: body.remark ?? null
    })
    })
  })

  app.get('/v1/community/comments', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'community.reports.handle')

    const query = listCommentsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where: Prisma.CommunityCommentWhereInput = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      ...(query.type && query.type !== 'all' ? { post: { type: query.type } } : {}),
      ...(query.keyword
        ? {
            OR: [
              { id: { contains: query.keyword } },
              { content: { contains: query.keyword } },
              { author: { nickname: { contains: query.keyword } } },
              { author: { phone: { contains: query.keyword } } },
              { post: { title: { contains: query.keyword } } }
            ]
          }
        : {})
    }

    const [total, comments] = await Promise.all([
      app.prisma.communityComment.count({ where }),
      app.prisma.communityComment.findMany({
        where,
        include: {
          author: {
            select: {
              id: true,
              nickname: true,
              avatarAsset: { select: { url: true } },
              phone: true
            }
          },
          post: {
            select: {
              id: true,
              title: true,
              type: true,
              status: true
            }
          }
        },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      comments: comments.map(toCommentModerationPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.patch('/v1/community/comments/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request, 'community.reports.handle')

    const { id } = request.params as { id: string }
    const body = reviewCommentSchema.parse(request.body)
    const existing = await app.prisma.communityComment.findUnique({
      where: { id },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatarAsset: { select: { url: true } },
            phone: true
          }
        },
        post: {
          select: {
            id: true,
            title: true,
            type: true,
            status: true
          }
        }
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '评论不存在', data: null })
    }

    return app.prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM CommunityPost WHERE id=${existing.postId} FOR UPDATE`
    const current=await tx.communityComment.findUniqueOrThrow({where:{id}})
    assertCanHideComment(current)
    const updated = await tx.communityComment.update({
      where: { id },
      data: {
        status: 'HIDDEN',
        reviewReason: body.reason ?? null,
        reviewedAt: new Date(),
        reviewedById: request.user.sub
      },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatarAsset: { select: { url: true } },
            phone: true
          }
        },
        post: {
          select: {
            id: true,
            title: true,
            type: true,
            status: true
          }
        }
      }
    })

    await refreshPostCommentCount({prisma:tx}, updated.postId)
    await writeCommunityAuditLog({prisma:tx}, request, {
      action: 'community.comments.hide',
      targetType: 'community_comment',
      targetId: id,
      reason: body.reason,
      before: {
        status: current.status
      },
      after: {
        status: updated.status
      }
    })

    return success({
      comment: toCommentModerationPayload(updated),
      action: body.action,
      reason: body.reason ?? null
    })
    })
  })

  app.get('/v1/community/reports', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'community.reports.handle')

    const query = listReportsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where: Prisma.CommunityReportWhereInput = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
      ...(query.targetType && query.targetType !== 'all' ? { targetType: query.targetType } : {}),
      ...(query.reason && query.reason !== 'all' ? { reason: query.reason } : {}),
      ...(query.keyword
        ? {
            OR: [
              { id: { contains: query.keyword } },
              { targetId: { contains: query.keyword } },
              { reason: { contains: query.keyword } },
              { description: { contains: query.keyword } },
              { reporter: { nickname: { contains: query.keyword } } },
              { reporter: { phone: { contains: query.keyword } } }
            ]
          }
        : {})
    }

    const [total, reports] = await Promise.all([
      app.prisma.communityReport.count({ where }),
      app.prisma.communityReport.findMany({
        where,
        include: {
          reporter: {
            select: {
              id: true,
              nickname: true,
              avatarAsset: { select: { url: true } },
              phone: true
            }
          },
          handler: {
            select: {
              id: true,
              nickname: true,
              avatarAsset: { select: { url: true } },
              phone: true
            }
          }
        },
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])
    const targetMap = await buildReportTargetMap(app, reports)

    return success({
      reports: reports.map((report) =>
        toReportPayload(report, targetMap.get(`${report.targetType}:${report.targetId}`) ?? {})
      ),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.patch('/v1/community/reports/:id/handle', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'community.reports.handle')

    const { id } = request.params as { id: string }
    const body = handleReportSchema.parse(request.body)
    // Locate the edge before starting the transaction. The count must see replies
    // committed while the handler waited for the post lock.
    const existing = await app.prisma.communityReport.findUnique({
      where: { id }, select: { targetType: true, targetId: true, status: true }
    })
    if (!existing) throw createHttpError(404, '举报记录不存在')
    const edge = body.action === 'hide_comment' && existing.targetType === 'comment'
      ? await app.prisma.communityComment.findUnique({
        where: { id: existing.targetId }, select: { postId: true, parentId: true }
      })
      : null

    return app.prisma.$transaction(async transaction => {
      const context = { prisma: transaction }
      const claim = await transaction.communityReport.updateMany({
        where: { id, status: 'pending', targetType: existing.targetType, targetId: existing.targetId },
        data: { handledById: request.user.sub }
      })
      if (!claim.count) throw createHttpError(409, '这条举报已经处理，请刷新列表')

      let targetPost: { id: string; title: string; type: string; status: string } | null = null
      let targetComment: { id: string; content: string; status: string; postId: string; checkStatus: string; checkVersion: number } | null = null

      if (body.action === 'hide_comment') {
        if (existing.targetType !== 'comment') {
          throw createHttpError(409, '被举报的内容不是评论')
        }

        if (!edge) throw createHttpError(404, '评论不存在')
        const [post] = await transaction.$queryRaw<{ id: string }[]>`
          SELECT id FROM CommunityPost WHERE id = ${edge.postId} FOR UPDATE`
        if (!post) throw createHttpError(404, '帖子不存在')
        const lockComment = async (commentId: string) => {
          const [row] = await transaction.$queryRaw<{ parentId: string | null }[]>`
            SELECT parentId FROM CommunityComment WHERE id = ${commentId} AND postId = ${post.id} FOR UPDATE`
          return row
        }
        if (edge.parentId !== null && (await lockComment(edge.parentId))?.parentId !== null) {
          throw createHttpError(409, '上级评论已变更，请刷新列表')
        }
        if ((await lockComment(existing.targetId))?.parentId !== edge.parentId) {
          throw createHttpError(409, '评论归属已变更，请刷新列表')
        }

        const current = await transaction.communityComment.findUniqueOrThrow({ where: { id: existing.targetId } })
        assertCanHideComment(current)
        const comment = await transaction.communityComment.update({
          where: { id: existing.targetId },
          data: {
            status: 'HIDDEN',
            reviewReason: body.remark ?? '举报处理隐藏评论',
            reviewedAt: new Date(),
            reviewedById: request.user.sub
          },
          select: {
            id: true,
            content: true,
            status: true,
            checkStatus: true,
            checkVersion: true,
            postId: true
          }
        })
        targetComment = comment
        targetPost = await refreshPostCommentCount(context, comment.postId)
      }

      if (body.action === 'take_down_post') {
        if (existing.targetType === 'post') {
          targetPost = await transaction.communityPost.update({
            where: { id: existing.targetId },
            data: {
              status: 'REJECTED',
              isFeatured: false
            },
            select: {
              id: true,
              title: true,
              type: true,
              status: true
            }
          })
        } else {
          const comment = await transaction.communityComment.findUnique({
            where: { id: existing.targetId },
            select: {
              id: true,
              content: true,
              status: true,
              checkStatus: true,
              checkVersion: true,
              postId: true
            }
          })
          if (!comment) {
            throw createHttpError(404, '被举报内容不存在')
          }
          targetComment = comment
          targetPost = await transaction.communityPost.update({
            where: { id: comment.postId },
            data: {
              status: 'REJECTED',
              isFeatured: false
            },
            select: {
              id: true,
              title: true,
              type: true,
              status: true
            }
          })
        }
      }

      const nextStatus = body.action === 'reject' ? 'rejected' : 'handled'
      const updated = await transaction.communityReport.update({
        where: { id },
        data: {
          status: nextStatus,
          handledAction: body.action,
          handledRemark: body.remark ?? null,
          handledAt: new Date(),
          handledById: request.user.sub
        },
        include: {
          reporter: {
            select: {
              id: true,
              nickname: true,
              avatarAsset: { select: { url: true } },
              phone: true
            }
          },
          handler: {
            select: {
              id: true,
              nickname: true,
              avatarAsset: { select: { url: true } },
              phone: true
            }
          }
        }
      })
      const targetMap = await buildReportTargetMap(context, [updated])
      const target = targetMap.get(`${updated.targetType}:${updated.targetId}`) ?? {
        comment: targetComment
          ? {
              id: targetComment.id,
              content: targetComment.content,
              checkVersion: targetComment.checkVersion,
              checkStatus: targetComment.checkStatus,
              status: normalizeCommentStatus(targetComment.status)
            }
          : null,
        post: targetPost
          ? {
              id: targetPost.id,
              title: targetPost.title,
              type: normalizePostType(targetPost.type),
              status: normalizePostStatus(targetPost.status)
            }
          : null
      }

      await writeCommunityAuditLog(context, request, {
        action: `community.reports.${body.action}`,
        targetType: 'community_report',
        targetId: id,
        reason: body.remark,
        before: {
          status: existing.status
        },
        after: {
          status: updated.status,
          handledAction: updated.handledAction
        },
        metadata: {
          targetType: existing.targetType,
          targetId: existing.targetId
        }
      })

      return success({
        report: toReportPayload(updated, target),
        target,
        action: body.action
      })
    })
  })

}

export function registerOpsCommunityRoutes(app: FastifyInstance) {
  registerCommunityContent(app, (request, action) => authorizeOpsContent(app, request, action))
  registerCommunityOperations(app, request => authorizeOpsContent(app, request, 'community.operations.manage'))
}

export async function registerAdminCommunityRoutes(app: FastifyInstance) {
  registerCommunityContent(app, request => ensurePcAdminUser(request))
  registerCommunityOperations(app, request => ensurePcAdminUser(request))
}

function registerCommunityOperations(app: FastifyInstance, authorize: (request: FastifyRequest) => void | Promise<void>) {
  app.get('/v1/community/topics', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)

    const query = listTopicsQuerySchema.parse(request.query)
    const where = {
      ...(query.status === 'active' ? { active: true } : {}),
      ...(query.status === 'inactive' ? { active: false } : {}),
      ...(query.keyword
        ? {
            OR: [
              { name: { contains: query.keyword } },
              { description: { contains: query.keyword } }
            ]
          }
        : {})
    }

    const topics = await app.prisma.communityTopic.findMany({
      where,
      orderBy: [{ active: 'desc' }, { sort: 'asc' }, { updatedAt: 'desc' }]
    })
    const postCountMap = await buildTopicPostCountMap(app, topics.map((topic) => topic.name))

    return success({
      topics: topics.map((topic) => toTopicPayload(topic, postCountMap.get(topic.name) ?? 0))
    })
  })

  app.post('/v1/community/topics', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)

    const body = createTopicSchema.parse(request.body)
    const existing = await app.prisma.communityTopic.findUnique({ where: { name: body.name } })
    if (existing) {
      return reply.status(409).send({ code: 409, message: '话题名称已存在', data: null })
    }

    const topic = await app.prisma.communityTopic.create({
      data: body
    })
    const postCountMap = await buildTopicPostCountMap(app, [topic.name])
    await writeCommunityAuditLog(app, request, {
      action: 'community.topic.create',
      targetType: 'community_topic',
      targetId: topic.id,
      reason: body.description,
      after: toTopicPayload(topic, postCountMap.get(topic.name) ?? 0)
    })

    return success(toTopicPayload(topic, postCountMap.get(topic.name) ?? 0))
  })

  app.patch('/v1/community/topics/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)

    const { id } = request.params as { id: string }
    const body = updateTopicSchema.parse(request.body)
    const existing = await app.prisma.communityTopic.findUnique({ where: { id } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: '话题不存在', data: null })
    }

    if (body.name && body.name !== existing.name) {
      const duplicated = await app.prisma.communityTopic.findUnique({ where: { name: body.name } })
      if (duplicated) {
        return reply.status(409).send({ code: 409, message: '话题名称已存在', data: null })
      }
    }

    const topic = await app.prisma.communityTopic.update({
      where: { id },
      data: body
    })
    const postCountMap = await buildTopicPostCountMap(app, [topic.name])
    await writeCommunityAuditLog(app, request, {
      action: 'community.topic.update',
      targetType: 'community_topic',
      targetId: topic.id,
      before: toTopicPayload(existing, postCountMap.get(existing.name) ?? 0),
      after: toTopicPayload(topic, postCountMap.get(topic.name) ?? 0)
    })

    return success(toTopicPayload(topic, postCountMap.get(topic.name) ?? 0))
  })

  app.get('/v1/community/recommendations', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)

    const query = listRecommendationsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.slot && query.slot !== 'all' ? { slot: query.slot } : {}),
      ...(query.status === 'active' ? { active: true } : {}),
      ...(query.status === 'inactive' ? { active: false } : {}),
      ...(query.keyword
        ? {
            OR: [
              { slot: { contains: query.keyword } },
              { title: { contains: query.keyword } },
              { reason: { contains: query.keyword } },
              { postId: { contains: query.keyword } }
            ]
          }
        : {})
    }

    const [total, recommendations] = await Promise.all([
      app.prisma.communityRecommendation.count({ where }),
      app.prisma.communityRecommendation.findMany({
        where,
        orderBy: [{ active: 'desc' }, { sort: 'asc' }, { updatedAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])
    const postMap = await buildRecommendationPostMap(app, recommendations.map((item) => item.postId))

    return success({
      recommendations: recommendations.map((item) => toRecommendationPayload(item, postMap.get(item.postId))),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/community/recommendations', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)

    const body = createRecommendationSchema.parse(request.body)
    const post = await app.prisma.communityPost.findUnique({
      where: { id: body.postId },
      select: {
        id: true,
        title: true,
        type: true,
        status: true,
        images: true,
        tags: true,
        isFeatured: true
      }
    })
    if (!post) {
      return reply.status(404).send({ code: 404, message: '帖子不存在', data: null })
    }

    const duplicated = await app.prisma.communityRecommendation.findUnique({
      where: {
        slot_postId: {
          slot: body.slot,
          postId: body.postId
        }
      }
    })
    if (duplicated) {
      return reply.status(409).send({ code: 409, message: '该推荐位已包含此帖子', data: null })
    }

    const recommendation = await app.prisma.communityRecommendation.create({
      data: {
        slot: body.slot,
        postId: body.postId,
        title: body.title ?? null,
        reason: body.reason ?? null,
        sort: body.sort,
        active: body.active,
        startsAt: toOptionalDate(body.startsAt),
        endsAt: toOptionalDate(body.endsAt)
      }
    })
    const postMap = await buildRecommendationPostMap(app, [recommendation.postId])
    await writeCommunityAuditLog(app, request, {
      action: 'community.recommendation.create',
      targetType: 'community_recommendation',
      targetId: recommendation.id,
      reason: body.reason,
      after: toRecommendationPayload(recommendation, postMap.get(recommendation.postId))
    })

    return success(toRecommendationPayload(recommendation, postMap.get(recommendation.postId)))
  })

  app.patch('/v1/community/recommendations/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)

    const { id } = request.params as { id: string }
    const body = updateRecommendationSchema.parse(request.body)
    const existing = await app.prisma.communityRecommendation.findUnique({ where: { id } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: '推荐记录不存在', data: null })
    }

    if (body.postId) {
      const post = await app.prisma.communityPost.findUnique({ where: { id: body.postId }, select: { id: true } })
      if (!post) {
        return reply.status(404).send({ code: 404, message: '帖子不存在', data: null })
      }
    }

    const recommendation = await app.prisma.communityRecommendation.update({
      where: { id },
      data: {
        ...(body.slot ? { slot: body.slot } : {}),
        ...(body.postId ? { postId: body.postId } : {}),
        ...(body.title !== undefined ? { title: body.title || null } : {}),
        ...(body.reason !== undefined ? { reason: body.reason || null } : {}),
        ...(body.sort !== undefined ? { sort: body.sort } : {}),
        ...(body.active !== undefined ? { active: body.active } : {}),
        ...(body.startsAt !== undefined ? { startsAt: toOptionalDate(body.startsAt) } : {}),
        ...(body.endsAt !== undefined ? { endsAt: toOptionalDate(body.endsAt) } : {})
      }
    })

    const postMap = await buildRecommendationPostMap(app, [recommendation.postId])
    await writeCommunityAuditLog(app, request, {
      action: 'community.recommendation.update',
      targetType: 'community_recommendation',
      targetId: recommendation.id,
      before: toRecommendationPayload(existing),
      after: toRecommendationPayload(recommendation, postMap.get(recommendation.postId))
    })

    return success(toRecommendationPayload(recommendation, postMap.get(recommendation.postId)))
  })

  app.delete('/v1/community/recommendations/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    await authorize(request)

    const { id } = request.params as { id: string }
    const existing = await app.prisma.communityRecommendation.findUnique({ where: { id } })
    if (!existing) {
      return reply.status(404).send({ code: 404, message: '推荐记录不存在', data: null })
    }

    await app.prisma.communityRecommendation.delete({ where: { id } })
    await writeCommunityAuditLog(app, request, {
      action: 'community.recommendation.delete',
      targetType: 'community_recommendation',
      targetId: id,
      before: toRecommendationPayload(existing)
    })

    return success({ id, deleted: true })
  })
}
