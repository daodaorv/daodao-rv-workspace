import { acquireTransactionLock } from '../../lib/transaction-lock.js'
import { richContentSchema, normalizeRichContent } from '../../lib/rich-content.js'
import { createHash } from 'node:crypto'
import { customAlphabet } from 'nanoid'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { Prisma } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import {
  publicComment,
  publicPost,
  visibleThread,
  checkIdentity,
  queueChecks,
  imagePaths
} from '../../services/community-check.js'
import { registerCommunityImages } from '../../services/community-images.js'
import { createOssAssetMover } from '../../services/media-asset-service.js'
import { enqueueMediaPromotionJob, processMediaPromotionJob } from '../../services/media-promotion-service.js'

const idAlphabet = customAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 10)
const POST_TYPES = ['GUIDE', 'EXPERIENCE', 'ACTIVITY', 'QA'] as const
const POST_STATUSES = ['PENDING', 'PUBLISHED', 'REJECTED'] as const

const booleanQuerySchema = z.preprocess((value) => {
  if (value === true || value === 'true') {
    return true
  }

  if (value === false || value === 'false' || value === undefined) {
    return false
  }

  return value
}, z.boolean())

const listPostsSchema = z.object({
  type: z.enum(POST_TYPES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  featured: booleanQuerySchema.default(false)
})

const createPostSchema = z
  .object({
    type: z.enum(POST_TYPES),
    title: z.string().trim().min(1).max(50),
    richContent: richContentSchema.refine(
      (doc) =>
        !doc.assets.length &&
        doc.nodes.every(
          (node) =>
            node.type === 'text' || ('html' in node && !node.html.replace(/<br\s*\/?>/gi, '').includes('<'))
        ),
      '社区正文仅允许纯文本'
    ),

    imageAssetIds: z.array(z.string().trim().min(1)).max(9).default([]),
    tags: z.array(z.string().trim().min(1).max(20)).max(5).default([]),
    location: z.string().trim().max(60).optional(),
    relatedProduct: z
      .object({
        id: z.string().trim().min(1),
        type: z.enum(['campsite', 'travel', 'rental']),
        name: z.string().trim().min(1)
      })
      .optional(),
    uploadSessionId: z.string().trim().min(1).optional()
  })
  .strict()

const listCommentsSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const createCommentSchema = z.object({
  content: z.string().trim().min(1).max(500),
  replyToId: z.string().trim().min(1).optional(),
  replyToUserId: z.string().trim().min(1).optional()
})

const createReportSchema = z.object({
  targetType: z.enum(['post', 'comment']),
  targetId: z.string().trim().min(1),
  reason: z.string().trim().min(1).max(40),
  description: z.string().trim().max(300).optional()
})

type Viewer = {
  sub: string
  userType: string
}

type CommunityPostWithAuthor = Prisma.CommunityPostGetPayload<{
  include: {
    author: { include: { avatarAsset: true } }
  }
}>

type CommentRecord = Prisma.CommunityCommentGetPayload<{
  include: {
    author: { include: { avatarAsset: true } }
    parent: {
      include: {
        author: { include: { avatarAsset: true } }
      }
    }
  }
}>

function createHttpError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

async function getOptionalViewer(request: FastifyRequest): Promise<Viewer | null> {
  if (!request.headers.authorization) {
    return null
  }

  try {
    await request.server.authenticate(request)
    return request.user
  } catch {
    return null
  }
}

function toStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value.filter((item): item is string => typeof item === 'string')
}

function normalizePostStatus(status: string) {
  return POST_STATUSES.includes(status as (typeof POST_STATUSES)[number]) ? status : 'PENDING'
}

function buildPostPayload(
  post: CommunityPostWithAuthor,
  options?: {
    likedPostIds?: Set<string>
    favoritedPostIds?: Set<string>
  }
) {
  return {
    id: post.id,
    userId: post.authorId,
    userName: post.author.nickname,
    userAvatar: post.author.avatarAsset?.url ?? '',
    type: post.type,
    title: post.title,
    richContent: normalizeRichContent(post.richContent),
    images: imagePaths(post),
    tags: toStringArray(post.tags),
    location: post.location ?? '',
    viewCount: post.viewCount,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    favoriteCount: post.favoriteCount,
    mediaStatus: post.mediaStatus ?? 'ready',
    isLiked: options?.likedPostIds?.has(post.id) ?? false,
    isFavorited: options?.favoritedPostIds?.has(post.id) ?? false,
    checkStatus: post.checkStatus,
    status: post.checkStatus === 'LEGACY' ? 'PENDING' : normalizePostStatus(post.status),
    createdAt: post.createdAt.toISOString()
  }
}

async function buildInteractionSets(viewerId: string | undefined, postIds: string[]) {
  if (!viewerId || postIds.length === 0) {
    return {
      likedPostIds: new Set<string>(),
      favoritedPostIds: new Set<string>()
    }
  }

  const [likes, favorites] = await Promise.all([
    prisma.communityPostLike.findMany({
      where: {
        accountId: viewerId,
        postId: {
          in: postIds
        }
      },
      select: {
        postId: true
      }
    }),
    prisma.communityPostFavorite.findMany({
      where: {
        accountId: viewerId,
        postId: {
          in: postIds
        }
      },
      select: {
        postId: true
      }
    })
  ])

  return {
    likedPostIds: new Set(likes.map((item) => item.postId)),
    favoritedPostIds: new Set(favorites.map((item) => item.postId))
  }
}

async function refreshPostCounters(prisma: Prisma.TransactionClient, postId: string) {
  const [likeCount, favoriteCount, commentCount] = await Promise.all([
    prisma.communityPostLike.count({
      where: { postId }
    }),
    prisma.communityPostFavorite.count({
      where: { postId }
    }),
    prisma.communityComment.count({
      where: { postId, ...visibleThread }
    })
  ])

  return prisma.communityPost.update({
    where: { id: postId },
    data: {
      likeCount,
      favoriteCount,
      commentCount
    },
    include: {
      author: { include: { avatarAsset: true } }
    }
  })
}

function toCommentPayload(comment: CommentRecord, replies: CommentRecord[], liked: Set<string>) {
  return {
    id: comment.id,
    status: comment.status,
    postId: comment.postId,
    userId: comment.authorId,
    userName: comment.author.nickname,
    userAvatar: comment.author.avatarAsset?.url ?? '',
    content: comment.content,
    replyToId: comment.parentId ?? undefined,
    replyToUserId: comment.parent?.authorId ?? undefined,
    replyToUserName: comment.parent?.author.nickname ?? undefined,
    likeCount: comment.likeCount,
    replyCount: replies.length,
    isLiked: liked.has(comment.id),
    createdAt: comment.createdAt.toISOString(),
    replies: replies.map((reply) => ({
      id: reply.id,
      status: reply.status,
      postId: reply.postId,
      userId: reply.authorId,
      userName: reply.author.nickname,
      userAvatar: reply.author.avatarAsset?.url ?? '',
      content: reply.content,
      replyToId: reply.parentId ?? undefined,
      replyToUserId: reply.parent?.authorId ?? undefined,
      replyToUserName: reply.parent?.author.nickname ?? undefined,
      likeCount: reply.likeCount,
      isLiked: liked.has(reply.id),
      createdAt: reply.createdAt.toISOString()
    }))
  }
}

function toCommunityReportPayload(
  report: {
    id: string
    reporterId: string
    targetType: string
    targetId: string
    reason: string
    description: string | null
    status: string
    createdAt: Date
  },
  duplicate = false
) {
  return {
    id: report.id,
    reporterId: report.reporterId,
    targetType: report.targetType,
    targetId: report.targetId,
    reason: report.reason,
    description: report.description ?? '',
    status: report.status,
    duplicate,
    createdAt: report.createdAt.toISOString()
  }
}

async function buildCommentsPayload(
  tx: Prisma.TransactionClient,
  postId: string,
  query: z.infer<typeof listCommentsSchema>,
  viewerId?: string
) {
  const where = { postId, parentId: null, ...publicComment }
  const total = await tx.communityComment.count({ where })
  const skip = (query.page - 1) * query.pageSize
  const pagedTopLevelComments = await tx.communityComment.findMany({
    where,
    skip,
    take: query.pageSize,
    include: {
      author: { include: { avatarAsset: true } },
      parent: {
        include: {
          author: { include: { avatarAsset: true } }
        }
      }
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  })

  const topLevelCommentIds = pagedTopLevelComments.map((item) => item.id)

  const replies = topLevelCommentIds.length
    ? await tx.communityComment.findMany({
        where: {
          postId,
          ...publicComment,
          parentId: {
            in: topLevelCommentIds
          }
        },
        include: {
          author: { include: { avatarAsset: true } },
          parent: {
            include: {
              author: { include: { avatarAsset: true } }
            }
          }
        },
        orderBy: {
          createdAt: 'asc'
        }
      })
    : []

  const ids = [...topLevelCommentIds, ...replies.map((reply) => reply.id)]
  const likes =
    viewerId && ids.length
      ? await tx.communityCommentLike.findMany({
          where: { accountId: viewerId, commentId: { in: ids } },
          select: { commentId: true }
        })
      : []
  const liked = new Set(likes.map((like) => like.commentId))
  return {
    list: pagedTopLevelComments.map((comment) =>
      toCommentPayload(
        comment,
        replies.filter((reply) => reply.parentId === comment.id),
        liked
      )
    ),
    total,
    hasMore: skip + query.pageSize < total
  }
}

async function lockPublishedPost(tx: Prisma.TransactionClient, postId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM CommunityPost WHERE id = ${postId} AND status = 'PUBLISHED' AND checkStatus='PASSED' AND checkVersion>0 AND mediaStatus='ready' FOR UPDATE`
  if (!rows.length) throw createHttpError(404, '帖子不存在或已下架')
}

async function lockComment(tx: Prisma.TransactionClient, postId: string, id: string) {
  const [row] = await tx.$queryRaw<{ parentId: string | null; likeCount: number }[]>`
    SELECT parentId, likeCount FROM CommunityComment
    WHERE id = ${id} AND postId = ${postId} AND status = 'PUBLISHED' AND checkStatus='PASSED' AND checkVersion>0 FOR UPDATE`
  return row
}

async function setCommentLike(postId: string, commentId: string, accountId: string, isLiked: boolean) {
  return prisma.$transaction(async (tx) => {
    await lockPublishedPost(tx, postId)
    // Discover the parent without locking the child first. Recheck the edge under lock.
    const target = await tx.communityComment.findUnique({
      where: { id: commentId },
      select: { postId: true, parentId: true }
    })
    if (!target || target.postId !== postId) throw createHttpError(404, '评论不存在')
    if (target.parentId !== null) {
      const parent = await lockComment(tx, postId, target.parentId)
      if (!parent || parent.parentId !== null) throw createHttpError(404, '评论不可见')
    }
    const row = await lockComment(tx, postId, commentId)
    if (!row || row.parentId !== target.parentId) throw createHttpError(404, '评论不可见')

    const pair = { accountId, commentId }
    if (isLiked) {
      const existing = await tx.communityCommentLike.findUnique({ where: { accountId_commentId: pair } })
      if (existing) return { isLiked, likeCount: row.likeCount }
      await tx.communityCommentLike.create({ data: { ...pair, id: `cl_${idAlphabet()}` } })
    } else {
      const removed = await tx.communityCommentLike.deleteMany({ where: pair })
      if (!removed.count) return { isLiked, likeCount: row.likeCount }
    }
    const updated = await tx.communityComment.update({
      where: { id: commentId },
      data: { likeCount: { increment: isLiked ? 1 : -1 } },
      select: { likeCount: true }
    })
    return { isLiked, likeCount: updated.likeCount }
  })
}

export async function registerCommunityRoutes(app: FastifyInstance) {
  app.addHook('onSend', async (request, reply, payload) => {
    if (request.routeOptions.url?.includes('/v1/community/'))
      reply.header('Cache-Control', 'private, no-store, max-age=0')
    return payload
  })
  registerCommunityImages(app, getOptionalViewer)
  app.get('/v1/community/posts', async (request) => {
    const viewer = await getOptionalViewer(request)
    const query = listPostsSchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize

    const where: Prisma.CommunityPostWhereInput = {
      ...publicPost
    }

    if (query.type) {
      where.type = query.type
    }

    if (query.featured) {
      const now = new Date()
      const activeRecommendations = await prisma.communityRecommendation.findMany({
        where: {
          slot: 'community_featured',
          active: true,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }
          ]
        },
        select: { postId: true }
      })
      where.id = { in: [...new Set(activeRecommendations.map((item) => item.postId))] }
    }

    const [total, posts] = await prisma.$transaction([
      prisma.communityPost.count({ where }),
      prisma.communityPost.findMany({
        where,
        include: {
          author: { include: { avatarAsset: true } }
        },
        orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    const interactionSets = await buildInteractionSets(
      viewer?.sub,
      posts.map((item) => item.id)
    )

    const current = await prisma.communityPost.findMany({
      where: { ...where, id: { in: posts.map((post) => post.id) } },
      select: { id: true }
    })
    const visible = new Set(current.map((post) => post.id))
    return success({
      list: posts
        .filter((post) => visible.has(post.id))
        .map((post) => buildPostPayload(post, interactionSets)),
      total,
      hasMore: skip + query.pageSize < total
    })
  })

  app.get('/v1/community/posts/:id', async (request) => {
    const viewer = await getOptionalViewer(request)
    const { id } = request.params as { id: string }
    const updatedPost = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM CommunityPost WHERE id=${id} FOR UPDATE`
      const post = await tx.communityPost.findFirst({
        where: {
          id,
          OR: [publicPost, ...(viewer ? [{ authorId: viewer.sub, checkVersion: { gt: 0 } }] : [])]
        }
      })
      if (!post) throw createHttpError(404, '帖子不存在或已下架')
      return tx.communityPost.update({
        where: { id },
        data: {
          viewCount: {
            increment: 1
          }
        },
        include: {
          author: { include: { avatarAsset: true } }
        }
      })
    })
    const interactionSets = await buildInteractionSets(viewer?.sub, [updatedPost.id])
    if (
      viewer?.sub !== updatedPost.authorId &&
      !(await prisma.communityPost.count({ where: { id, ...publicPost } }))
    )
      throw createHttpError(404, '帖子不存在或已下架')
    return success(buildPostPayload(updatedPost, interactionSets))
  })

  app.post(
    '/v1/community/posts',
    { preHandler: [app.authenticate], config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (request) => {
      const body = createPostSchema.parse(request.body)
      if (
        (body.imageAssetIds.length && !body.uploadSessionId) ||
        new Set(body.imageAssetIds).size !== body.imageAssetIds.length
      )
        throw createHttpError(400, '社区图片必须使用已上传的媒体资产')
      if (body.uploadSessionId && body.imageAssetIds.length === 0)
        throw createHttpError(400, '社区草稿会话没有可发布的图片')
      const operationKey = body.uploadSessionId
        ? `community-post:${request.user.sub}:${body.uploadSessionId}`
        : null
      const uploadSessionId = body.uploadSessionId
      const requestHash = body.uploadSessionId
        ? createHash('sha256').update(JSON.stringify(body)).digest('hex')
        : null
      const result: { post: CommunityPostWithAuthor; jobId: string | null } = await prisma.$transaction(
        async (tx) => {
          const identity = await checkIdentity(tx, request.user.sub)
          if (operationKey) {
            await acquireTransactionLock(tx, operationKey)
            const existingJob = await tx.mediaPromotionJob.findUnique({ where: { operationKey } })
            if (existingJob) {
              if (existingJob.actorId !== request.user.sub || existingJob.requestHash !== requestHash)
                throw createHttpError(409, '媒体晋升操作键已绑定不同的发布参数')
              const existingPost = await tx.communityPost.findUnique({
                where: { id: existingJob.ownerId },
                include: { author: { include: { avatarAsset: true } } }
              })
              if (!existingPost) throw createHttpError(409, '媒体晋升任务关联的社区帖子不存在')
              return { post: existingPost, jobId: existingJob.id }
            }
          }
          const created = await tx.communityPost.create({
            data: {
              id: `post_${idAlphabet()}`,
              authorId: request.user.sub,
              type: body.type,
              status: 'PENDING',
              checkVersion: 1,
              checkStatus: 'PENDING',
              title: body.title,
              richContent: body.richContent,
              images: [],
              tags: body.tags,
              location: body.location ?? null,
              relatedProduct: body.relatedProduct ?? Prisma.JsonNull,
              isFeatured: false,
              mediaStatus: body.uploadSessionId ? 'pending' : 'ready',
              mediaOperationKey: operationKey
            },
            include: {
              author: { include: { avatarAsset: true } }
            }
          })
          await queueChecks(tx, identity, created.id, null, body.imageAssetIds)
          if (!operationKey || !requestHash) return { post: created, jobId: null }
          const job = await enqueueMediaPromotionJob({
            tx,
            operationKey,
            requestHash,
            actorId: request.user.sub,
            ownerType: 'community_post',
            ownerId: created.id,
            promotions: [
              {
                sessionId: uploadSessionId as string,
                field: 'images',
                purpose: 'gallery',
                visibility: 'private',
                assetIds: body.imageAssetIds
              }
            ]
          })
          return { post: created, jobId: job.jobId }
        }
      )

      if (result.jobId) {
        try {
          const storage = await createOssAssetMover(prisma)
          await processMediaPromotionJob(prisma, storage, result.jobId)
        } catch (error) {
          request.log.warn({ err: error, jobId: result.jobId }, '社区媒体晋升未即时完成，将由持久化任务重试')
        }
        const updatedPost = await prisma.communityPost.findUnique({
          where: { id: result.post.id },
          include: { author: { include: { avatarAsset: true } } }
        })
        return success(buildPostPayload(updatedPost ?? result.post))
      }

      return success(buildPostPayload(result.post))
    }
  )

  app.post('/v1/community/posts/:id/like', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const updatedPost = await prisma.$transaction(async (tx) => {
      await lockPublishedPost(tx, id)
      await tx.communityPostLike.upsert({
        where: {
          accountId_postId: {
            accountId: request.user.sub,
            postId: id
          }
        },
        update: {},
        create: {
          id: `like_${idAlphabet()}`,
          accountId: request.user.sub,
          postId: id
        }
      })

      return refreshPostCounters(tx, id)
    })
    return success({
      isLiked: true,
      likeCount: updatedPost.likeCount
    })
  })

  app.post('/v1/community/posts/:id/unlike', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const updatedPost = await prisma.$transaction(async (tx) => {
      await lockPublishedPost(tx, id)
      await tx.communityPostLike.deleteMany({
        where: {
          accountId: request.user.sub,
          postId: id
        }
      })

      return refreshPostCounters(tx, id)
    })
    return success({
      isLiked: false,
      likeCount: updatedPost.likeCount
    })
  })

  app.post('/v1/community/posts/:id/favorite', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const updatedPost = await prisma.$transaction(async (tx) => {
      await lockPublishedPost(tx, id)
      await tx.communityPostFavorite.upsert({
        where: {
          accountId_postId: {
            accountId: request.user.sub,
            postId: id
          }
        },
        update: {},
        create: {
          id: `favorite_${idAlphabet()}`,
          accountId: request.user.sub,
          postId: id
        }
      })

      return refreshPostCounters(tx, id)
    })
    return success({
      isFavorited: true,
      favoriteCount: updatedPost.favoriteCount
    })
  })

  app.post('/v1/community/posts/:id/unfavorite', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const updatedPost = await prisma.$transaction(async (tx) => {
      await lockPublishedPost(tx, id)
      await tx.communityPostFavorite.deleteMany({
        where: {
          accountId: request.user.sub,
          postId: id
        }
      })

      return refreshPostCounters(tx, id)
    })
    return success({
      isFavorited: false,
      favoriteCount: updatedPost.favoriteCount
    })
  })

  app.get('/v1/community/posts/:id/comments', async (request) => {
    const { id } = request.params as { id: string }
    const viewer = await getOptionalViewer(request)
    const query = listCommentsSchema.parse(request.query)
    return success(
      await prisma.$transaction(
        async (tx) => {
          await lockPublishedPost(tx, id)
          return buildCommentsPayload(tx, id, query, viewer?.sub)
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }
      )
    )
  })

  for (const action of ['like', 'unlike'] as const) {
    app.post(
      `/v1/community/posts/:id/comments/:commentId/${action}`,
      { preHandler: [app.authenticate] },
      async (request) => {
        const { id, commentId } = request.params as { id: string; commentId: string }
        return success(await setCommentLike(id, commentId, request.user.sub, action === 'like'))
      }
    )
  }

  app.post('/v1/community/posts/:id/comments', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const body = createCommentSchema.parse(request.body)
    const comment = await prisma.$transaction(async (tx) => {
      await lockPublishedPost(tx, id)
      if (body.replyToId) {
        const parent = await lockComment(tx, id, body.replyToId)
        if (!parent || parent.parentId !== null) throw createHttpError(400, '只能回复本帖可见的顶层评论')
      }
      const identity = await checkIdentity(tx, request.user.sub)
      const created = await tx.communityComment.create({
        data: {
          id: `comment_${idAlphabet()}`,
          postId: id,
          authorId: request.user.sub,
          parentId: body.replyToId ?? null,
          content: body.content,
          status: 'PENDING',
          checkVersion: 1,
          checkStatus: 'PENDING'
        },
        include: {
          author: { include: { avatarAsset: true } },
          parent: {
            include: {
              author: { include: { avatarAsset: true } }
            }
          }
        }
      })
      await queueChecks(tx, identity, id, created.id, [])
      return created
    })

    return success({
      id: comment.id,
      status: comment.status,
      postId: comment.postId,
      userId: comment.authorId,
      userName: comment.author.nickname,
      userAvatar: comment.author.avatarAsset?.url ?? '',
      content: comment.content,
      replyToId: comment.parentId ?? undefined,
      replyToUserId: comment.parent?.authorId ?? undefined,
      replyToUserName: comment.parent?.author.nickname ?? undefined,
      likeCount: comment.likeCount,
      isLiked: false,
      createdAt: comment.createdAt.toISOString(),
      replies: []
    })
  })

  app.post('/v1/community/reports', { preHandler: [app.authenticate] }, async (request) => {
    const body = createReportSchema.parse(request.body)

    const edge =
      body.targetType === 'comment'
        ? await prisma.communityComment.findUnique({ where: { id: body.targetId } })
        : null
    return prisma.$transaction(async (tx) => {
      await lockPublishedPost(tx, edge?.postId ?? body.targetId)
      if (body.targetType === 'comment') {
        if (
          !edge ||
          (edge.parentId && (await lockComment(tx, edge.postId, edge.parentId))?.parentId !== null) ||
          (await lockComment(tx, edge.postId, edge.id))?.parentId !== edge.parentId
        )
          throw createHttpError(404, '举报对象不可见')
      }
      const existing = await tx.communityReport.findFirst({
        where: {
          reporterId: request.user.sub,
          targetType: body.targetType,
          targetId: body.targetId,
          status: 'pending'
        },
        orderBy: {
          createdAt: 'desc'
        }
      })

      if (existing) {
        return success(toCommunityReportPayload(existing, true))
      }

      const report = await tx.communityReport.create({
        data: {
          reporterId: request.user.sub,
          targetType: body.targetType,
          targetId: body.targetId,
          reason: body.reason,
          description: body.description ?? null,
          status: 'pending'
        }
      })

      return success(toCommunityReportPayload(report))
    })
  })

  app.get('/v1/community/users/:id/profile', async (request) => {
    const viewer = await getOptionalViewer(request)
    const { id } = request.params as { id: string }
    const account = await prisma.account.findUnique({
      where: { id },
      include: { avatarAsset: true }
    })

    if (!account) {
      throw createHttpError(404, '用户不存在')
    }

    const postWhere: Prisma.CommunityPostWhereInput =
      viewer?.sub === id ? { authorId: id, checkVersion: { gt: 0 } } : { authorId: id, ...publicPost }

    const [postCount, followerCount, followingCount, posts, followRecord, likeAggregation] =
      await Promise.all([
        prisma.communityPost.count({
          where: postWhere
        }),
        prisma.communityFollow.count({
          where: { followingId: id }
        }),
        prisma.communityFollow.count({
          where: { followerId: id }
        }),
        prisma.communityPost.findMany({
          where: postWhere,
          include: {
            author: { include: { avatarAsset: true } }
          },
          orderBy: {
            createdAt: 'desc'
          },
          take: 20
        }),
        viewer
          ? prisma.communityFollow.findUnique({
              where: {
                followerId_followingId: {
                  followerId: viewer.sub,
                  followingId: id
                }
              }
            })
          : Promise.resolve(null),
        prisma.communityPost.aggregate({
          where: {
            authorId: id,
            ...publicPost
          },
          _sum: {
            likeCount: true
          }
        })
      ])

    const interactionSets = await buildInteractionSets(
      viewer?.sub,
      posts.map((item) => item.id)
    )

    const current = await prisma.communityPost.findMany({
      where: { ...postWhere, id: { in: posts.map((post) => post.id) } },
      select: { id: true }
    })
    const visible = new Set(current.map((post) => post.id))
    return success({
      id: account.id,
      userName: account.nickname,
      avatar: account.avatarAsset?.url ?? '',
      bio: '',
      postCount,
      followerCount,
      followingCount,
      likeCount: likeAggregation._sum.likeCount ?? 0,
      isFollowing: Boolean(followRecord),
      posts: posts
        .filter((post) => visible.has(post.id))
        .map((post) => buildPostPayload(post, interactionSets))
    })
  })

  app.post('/v1/community/users/:id/follow', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }

    if (id === request.user.sub) {
      throw createHttpError(400, '不能关注自己')
    }

    const account = await prisma.account.findUnique({
      where: { id },
      include: { avatarAsset: true }
    })

    if (!account) {
      throw createHttpError(404, '用户不存在')
    }

    await prisma.communityFollow.upsert({
      where: {
        followerId_followingId: {
          followerId: request.user.sub,
          followingId: id
        }
      },
      update: {},
      create: {
        id: `follow_${idAlphabet()}`,
        followerId: request.user.sub,
        followingId: id
      }
    })

    return success({
      isFollowing: true,
      followerCount: await prisma.communityFollow.count({
        where: { followingId: id }
      })
    })
  })

  app.post('/v1/community/users/:id/unfollow', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const account = await prisma.account.findUnique({
      where: { id },
      include: { avatarAsset: true }
    })

    if (!account) {
      throw createHttpError(404, '用户不存在')
    }

    await prisma.communityFollow.deleteMany({
      where: {
        followerId: request.user.sub,
        followingId: id
      }
    })

    return success({
      isFollowing: false,
      followerCount: await prisma.communityFollow.count({
        where: { followingId: id }
      })
    })
  })
}
