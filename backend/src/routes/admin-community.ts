import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, toIsoString } from './admin-helpers.js'

const POST_TYPES = ['GUIDE', 'EXPERIENCE', 'ACTIVITY', 'QA'] as const
const POST_STATUSES = ['PENDING', 'PUBLISHED', 'REJECTED'] as const
const COMMENT_STATUSES = ['PUBLISHED', 'HIDDEN'] as const
const REPORT_STATUSES = ['pending', 'handled', 'rejected'] as const

const listPostsQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewPostSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().max(300).optional(),
  isFeatured: z.boolean().optional()
})

const listCommentsQuerySchema = z.object({
  status: z.string().trim().optional(),
  type: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewCommentSchema = z.object({
  action: z.enum(['hide', 'restore']),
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
    : 'PUBLISHED'
}

function normalizeReportStatus(value: unknown) {
  return typeof value === 'string' && REPORT_STATUSES.includes(value as (typeof REPORT_STATUSES)[number])
    ? value
    : 'pending'
}

function ensurePcAdmin(request: { user: { userType: string } }, reply: FastifyReply) {
  if (request.user.userType !== 'pc_admin') {
    reply.status(403).send({ code: 403, message: 'pc admin permission required', data: null })
    return false
  }

  return true
}

function toAuthorPayload(author: { id: string; nickname: string; avatar: string; phone: string }) {
  return {
    id: author.id,
    nickname: author.nickname,
    avatar: author.avatar,
    phone: author.phone
  }
}

function toCommentPayload(comment: {
  id: string
  postId: string
  authorId: string
  content: string
  status?: string
  likeCount: number
  parentId: string | null
  reviewedAt?: Date | null
  reviewReason?: string | null
  createdAt: Date
  author: {
    id: string
    nickname: string
    avatar: string
    phone: string
  }
}) {
  return {
    id: comment.id,
    postId: comment.postId,
    authorId: comment.authorId,
    author: toAuthorPayload(comment.author),
    content: comment.content,
    status: normalizeCommentStatus(comment.status),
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
    avatar: string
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
    avatar: string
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
      avatar: string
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
    content: post.content,
    images: pickStringArray(post.images),
    tags: pickStringArray(post.tags),
    location: post.location ?? '',
    relatedProduct: post.relatedProduct ?? null,
    viewCount: post.viewCount,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    favoriteCount: post.favoriteCount,
    isFeatured: post.isFeatured,
    comments: post.comments?.map(toCommentPayload) ?? [],
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString()
  }
}

async function refreshPostCommentCount(app: FastifyInstance, postId: string) {
  const commentCount = await app.prisma.communityComment.count({
    where: {
      postId,
      status: 'PUBLISHED'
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
  app: FastifyInstance,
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
      avatar: string
      phone: string
    }
    handler?: {
      id: string
      nickname: string
      avatar: string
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
  app: FastifyInstance,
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

export async function registerAdminCommunityRoutes(app: FastifyInstance) {
  app.get('/v1/community/posts', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!ensurePcAdmin(request, reply)) {
      return
    }

    const query = listPostsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const where = {
      ...(query.status && query.status !== 'all' ? { status: query.status } : query.status === 'all' ? {} : { status: 'PENDING' }),
      ...(query.type && query.type !== 'all' ? { type: query.type } : {}),
      ...(query.keyword
        ? {
            OR: [
              { title: { contains: query.keyword } },
              { content: { contains: query.keyword } },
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
              avatar: true,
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
    if (!ensurePcAdmin(request, reply)) {
      return
    }

    const { id } = request.params as { id: string }
    const post = await app.prisma.communityPost.findUnique({
      where: { id },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatar: true,
            phone: true
          }
        },
        comments: {
          include: {
            author: {
              select: {
                id: true,
                nickname: true,
                avatar: true,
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
      return reply.status(404).send({ code: 404, message: 'community post not found', data: null })
    }

    return success(toPostPayload(post))
  })

  app.patch('/v1/community/posts/:id/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!ensurePcAdmin(request, reply)) {
      return
    }

    const { id } = request.params as { id: string }
    const body = reviewPostSchema.parse(request.body)
    const existing = await app.prisma.communityPost.findUnique({
      where: { id },
      select: {
        id: true
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'community post not found', data: null })
    }

    const nextStatus = body.action === 'approve' ? 'PUBLISHED' : 'REJECTED'
    const updated = await app.prisma.communityPost.update({
      where: { id },
      data: {
        status: nextStatus,
        isFeatured: nextStatus === 'PUBLISHED' ? Boolean(body.isFeatured) : false
      },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatar: true,
            phone: true
          }
        },
        comments: {
          include: {
            author: {
              select: {
                id: true,
                nickname: true,
                avatar: true,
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

    return success({
      post: toPostPayload(updated),
      action: body.action,
      remark: body.remark ?? null
    })
  })

  app.get('/v1/community/comments', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!ensurePcAdmin(request, reply)) {
      return
    }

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
              avatar: true,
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
    if (!ensurePcAdmin(request, reply)) {
      return
    }

    const { id } = request.params as { id: string }
    const body = reviewCommentSchema.parse(request.body)
    const existing = await app.prisma.communityComment.findUnique({
      where: { id },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatar: true,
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
      return reply.status(404).send({ code: 404, message: 'community comment not found', data: null })
    }

    const nextStatus = body.action === 'hide' ? 'HIDDEN' : 'PUBLISHED'
    const updated = await app.prisma.communityComment.update({
      where: { id },
      data: {
        status: nextStatus,
        reviewReason: body.reason ?? null,
        reviewedAt: new Date(),
        reviewedById: request.user.sub
      },
      include: {
        author: {
          select: {
            id: true,
            nickname: true,
            avatar: true,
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

    await refreshPostCommentCount(app, updated.postId)
    await writeCommunityAuditLog(app, request, {
      action: body.action === 'hide' ? 'community.comments.hide' : 'community.comments.restore',
      targetType: 'community_comment',
      targetId: id,
      reason: body.reason,
      before: {
        status: existing.status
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

  app.get('/v1/community/reports', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!ensurePcAdmin(request, reply)) {
      return
    }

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
              avatar: true,
              phone: true
            }
          },
          handler: {
            select: {
              id: true,
              nickname: true,
              avatar: true,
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

  app.patch('/v1/community/reports/:id/handle', { preHandler: [app.authenticate] }, async (request, reply) => {
    if (!ensurePcAdmin(request, reply)) {
      return
    }

    const { id } = request.params as { id: string }
    const body = handleReportSchema.parse(request.body)
    const existing = await app.prisma.communityReport.findUnique({
      where: { id },
      include: {
        reporter: {
          select: {
            id: true,
            nickname: true,
            avatar: true,
            phone: true
          }
        },
        handler: {
          select: {
            id: true,
            nickname: true,
            avatar: true,
            phone: true
          }
        }
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: 'community report not found', data: null })
    }

    let targetPost: { id: string; title: string; type: string; status: string } | null = null
    let targetComment: { id: string; content: string; status: string; postId: string } | null = null

    if (body.action === 'hide_comment') {
      if (existing.targetType !== 'comment') {
        return reply.status(409).send({ code: 409, message: 'report target is not a comment', data: null })
      }

      const comment = await app.prisma.communityComment.update({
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
          postId: true
        }
      })
      targetComment = comment
      targetPost = await refreshPostCommentCount(app, comment.postId)
    }

    if (body.action === 'take_down_post') {
      if (existing.targetType === 'post') {
        targetPost = await app.prisma.communityPost.update({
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
        const comment = await app.prisma.communityComment.findUnique({
          where: { id: existing.targetId },
          select: {
            id: true,
            content: true,
            status: true,
            postId: true
          }
        })
        if (!comment) {
          return reply.status(404).send({ code: 404, message: 'community report target not found', data: null })
        }
        targetComment = comment
        targetPost = await app.prisma.communityPost.update({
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
    const updated = await app.prisma.communityReport.update({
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
            avatar: true,
            phone: true
          }
        },
        handler: {
          select: {
            id: true,
            nickname: true,
            avatar: true,
            phone: true
          }
        }
      }
    })
    const targetMap = await buildReportTargetMap(app, [updated])
    const target = targetMap.get(`${updated.targetType}:${updated.targetId}`) ?? {
      comment: targetComment
        ? {
            id: targetComment.id,
            content: targetComment.content,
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

    await writeCommunityAuditLog(app, request, {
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
}
