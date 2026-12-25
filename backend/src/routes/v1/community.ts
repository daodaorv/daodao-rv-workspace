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
import { persistMultipartUpload } from '../../lib/upload-asset.js'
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

const createPostSchema = z.object({
  type: z.enum(POST_TYPES),
  title: z.string().trim().min(1).max(50),
  richContent: richContentSchema,
  images: z.array(z.string().trim().min(1)).max(9).default([]),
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

function isAdminUser(request: { user: { userType: string } }) {
  return request.user.userType === 'pc_admin' || request.user.userType === 'mobile_admin'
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
  return POST_STATUSES.includes(status as (typeof POST_STATUSES)[number]) ? status : 'PUBLISHED'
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
    images: toStringArray(post.images),
    tags: toStringArray(post.tags),
    location: post.location ?? '',
    viewCount: post.viewCount,
    likeCount: post.likeCount,
    commentCount: post.commentCount,
    favoriteCount: post.favoriteCount,
    mediaStatus: post.mediaStatus ?? 'ready',
    isLiked: options?.likedPostIds?.has(post.id) ?? false,
    isFavorited: options?.favoritedPostIds?.has(post.id) ?? false,
    status: normalizePostStatus(post.status),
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

async function findVisiblePost(postId: string, viewer?: Viewer | null) {
  const post = await prisma.communityPost.findUnique({
    where: { id: postId },
    include: {
      author: { include: { avatarAsset: true } }
    }
  })

  if (!post) {
    return null
  }

  if (post.status === 'PUBLISHED') {
    return post
  }

  if (viewer && (viewer.sub === post.authorId || isAdminUser({ user: viewer }))) {
    return post
  }

  return null
}

async function refreshPostCounters(postId: string) {
  const [likeCount, favoriteCount, commentCount] = await Promise.all([
    prisma.communityPostLike.count({
      where: { postId }
    }),
    prisma.communityPostFavorite.count({
      where: { postId }
    }),
    prisma.communityComment.count({
      where: { postId, status: 'PUBLISHED' }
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

function toCommunityReportPayload(report: {
  id: string
  reporterId: string
  targetType: string
  targetId: string
  reason: string
  description: string | null
  status: string
  createdAt: Date
}, duplicate = false) {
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

async function buildCommentsPayload(tx: Prisma.TransactionClient, postId: string, query: z.infer<typeof listCommentsSchema>, viewerId?: string) {
  const where = { postId, parentId: null, status: 'PUBLISHED' }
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
          status: 'PUBLISHED',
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

  const ids = [...topLevelCommentIds, ...replies.map(reply => reply.id)]
  const likes = viewerId && ids.length ? await tx.communityCommentLike.findMany({
    where: { accountId: viewerId, commentId: { in: ids } }, select: { commentId: true }
  }) : []
  const liked = new Set(likes.map(like => like.commentId))
  return {
    list: pagedTopLevelComments.map((comment) =>
      toCommentPayload(
        comment,
        replies.filter((reply) => reply.parentId === comment.id), liked
      )
    ),
    total,
    hasMore: skip + query.pageSize < total
  }
}

async function lockPublishedPost(tx: Prisma.TransactionClient, postId: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM CommunityPost WHERE id = ${postId} AND status = 'PUBLISHED' FOR UPDATE`
  if (!rows.length) throw createHttpError(404, '帖子不存在或已下架')
}

async function lockComment(tx: Prisma.TransactionClient, postId: string, id: string) {
  const [row] = await tx.$queryRaw<{ parentId: string | null; likeCount: number }[]>`
    SELECT parentId, likeCount FROM CommunityComment
    WHERE id = ${id} AND postId = ${postId} AND status = 'PUBLISHED' FOR UPDATE`
  return row
}

async function setCommentLike(postId: string, commentId: string, accountId: string, isLiked: boolean) {
  return prisma.$transaction(async tx => {
    await lockPublishedPost(tx, postId)
    // Discover the parent without locking the child first. Recheck the edge under lock.
    const target = await tx.communityComment.findUnique({ where: { id: commentId }, select: { postId: true, parentId: true } })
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
      where: { id: commentId }, data: { likeCount: { increment: isLiked ? 1 : -1 } }, select: { likeCount: true }
    })
    return { isLiked, likeCount: updated.likeCount }
  })
}

export async function registerCommunityRoutes(app: FastifyInstance) {
  app.get('/v1/community/posts', async (request) => {
    const viewer = await getOptionalViewer(request)
    const query = listPostsSchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize

    const where: Prisma.CommunityPostWhereInput = {
      status: 'PUBLISHED'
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

    const [total, posts] = await Promise.all([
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

    return success({
      list: posts.map((post) => buildPostPayload(post, interactionSets)),
      total,
      hasMore: skip + query.pageSize < total
    })
  })

  app.get('/v1/community/posts/:id', async (request) => {
    const viewer = await getOptionalViewer(request)
    const { id } = request.params as { id: string }
    const post = await findVisiblePost(id, viewer)

    if (!post) {
      throw createHttpError(404, 'post not found')
    }

    const updatedPost = await prisma.communityPost.update({
      where: { id: post.id },
      data: {
        viewCount: {
          increment: 1
        }
      },
      include: {
        author: { include: { avatarAsset: true } }
      }
    })

    const interactionSets = await buildInteractionSets(viewer?.sub, [updatedPost.id])
    return success(buildPostPayload(updatedPost, interactionSets))
  })

  app.post('/v1/community/posts', { preHandler: [app.authenticate] }, async (request) => {
    const body = createPostSchema.parse(request.body)
    if (body.imageAssetIds.length !== body.images.length) throw createHttpError(400, '社区图片必须使用已上传的媒体资产')
    if (body.uploadSessionId && body.imageAssetIds.length === 0) throw createHttpError(400, '社区草稿会话没有可发布的图片')
    const operationKey = body.uploadSessionId ? `community-post:${request.user.sub}:${body.uploadSessionId}` : null
    const uploadSessionId = body.uploadSessionId
    const requestHash = body.uploadSessionId
      ? createHash('sha256').update(JSON.stringify(body)).digest('hex')
      : null
    const result: { post: CommunityPostWithAuthor; jobId: string | null } = await prisma.$transaction(async tx => {
      if (operationKey) {
        await acquireTransactionLock(tx, operationKey)
        const existingJob = await tx.mediaPromotionJob.findUnique({ where: { operationKey } })
        if (existingJob) {
          if (existingJob.actorId !== request.user.sub || existingJob.requestHash !== requestHash) throw createHttpError(409, '媒体晋升操作键已绑定不同的发布参数')
          const existingPost = await tx.communityPost.findUnique({ where: { id: existingJob.ownerId }, include: { author: { include: { avatarAsset: true } } } })
          if (!existingPost) throw createHttpError(409, '媒体晋升任务关联的社区帖子不存在')
          return { post: existingPost, jobId: existingJob.id }
        }
      }
      const assets = body.imageAssetIds.length && !body.uploadSessionId
        ? await tx.fileAsset.findMany({ where: { id: { in: body.imageAssetIds }, uploadedBy: request.user.sub, storageProvider: 'oss', objectKey: { startsWith: 'public/community/' } }, select: { id: true } })
        : []
      if (!body.uploadSessionId && assets.length !== new Set(body.imageAssetIds).size) throw createHttpError(403, '社区图片资源不存在或无权引用')
      const created = await tx.communityPost.create({
      data: {
        id: `post_${idAlphabet()}`,
        authorId: request.user.sub,
        type: body.type,
        status: 'PENDING',
        title: body.title,
        richContent: body.richContent,
        images: body.uploadSessionId ? [] : body.images,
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
      if (body.imageAssetIds.length && !body.uploadSessionId) await tx.fileAssetReference.createMany({ data: body.imageAssetIds.map((assetId, sort) => ({ assetId, ownerType: 'community_post', ownerId: created.id, field: 'images', purpose: 'gallery', sort, visibility: 'public' })), skipDuplicates: true })
      if (!operationKey || !requestHash) return { post: created, jobId: null }
      const job = await enqueueMediaPromotionJob({
        tx,
        operationKey,
        requestHash,
        actorId: request.user.sub,
        ownerType: 'community_post',
        ownerId: created.id,
        promotions: [{ sessionId: uploadSessionId as string, field: 'images', purpose: 'gallery', visibility: 'public', assetIds: body.imageAssetIds }]
      })
      return { post: created, jobId: job.jobId }
    })

    if (result.jobId) {
      try {
        const storage = await createOssAssetMover(prisma)
        await processMediaPromotionJob(prisma, storage, result.jobId)
      } catch (error) {
        request.log.warn({ err: error, jobId: result.jobId }, '社区媒体晋升未即时完成，将由持久化任务重试')
      }
      const updatedPost = await prisma.communityPost.findUnique({ where: { id: result.post.id }, include: { author: { include: { avatarAsset: true } } } })
      return success(buildPostPayload(updatedPost ?? result.post))
    }

    return success(buildPostPayload(result.post))
  })

  app.post('/v1/community/posts/:id/like', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const post = await findVisiblePost(id, request.user)

    if (!post) {
      throw createHttpError(404, 'post not found')
    }

    await prisma.communityPostLike.upsert({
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

    const updatedPost = await refreshPostCounters(id)
    return success({
      isLiked: true,
      likeCount: updatedPost.likeCount
    })
  })

  app.post('/v1/community/posts/:id/unlike', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const post = await findVisiblePost(id, request.user)

    if (!post) {
      throw createHttpError(404, 'post not found')
    }

    await prisma.communityPostLike.deleteMany({
      where: {
        accountId: request.user.sub,
        postId: id
      }
    })

    const updatedPost = await refreshPostCounters(id)
    return success({
      isLiked: false,
      likeCount: updatedPost.likeCount
    })
  })

  app.post('/v1/community/posts/:id/favorite', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const post = await findVisiblePost(id, request.user)

    if (!post) {
      throw createHttpError(404, 'post not found')
    }

    await prisma.communityPostFavorite.upsert({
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

    const updatedPost = await refreshPostCounters(id)
    return success({
      isFavorited: true,
      favoriteCount: updatedPost.favoriteCount
    })
  })

  app.post('/v1/community/posts/:id/unfavorite', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const post = await findVisiblePost(id, request.user)

    if (!post) {
      throw createHttpError(404, 'post not found')
    }

    await prisma.communityPostFavorite.deleteMany({
      where: {
        accountId: request.user.sub,
        postId: id
      }
    })

    const updatedPost = await refreshPostCounters(id)
    return success({
      isFavorited: false,
      favoriteCount: updatedPost.favoriteCount
    })
  })

  app.get('/v1/community/posts/:id/comments', async (request) => {
    const { id } = request.params as { id: string }
    const viewer = await getOptionalViewer(request)
    const query = listCommentsSchema.parse(request.query)
    return success(await prisma.$transaction(async tx => {
      const post = await tx.communityPost.findUnique({ where: { id }, select: { status: true, authorId: true } })
      if (!post || (post.status !== 'PUBLISHED' && viewer?.sub !== post.authorId && !(viewer && isAdminUser({ user: viewer })))) {
        throw createHttpError(404, '帖子不存在')
      }
      return buildCommentsPayload(tx, id, query, viewer?.sub)
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead }))
  })

  for (const action of ['like', 'unlike'] as const) {
    app.post(`/v1/community/posts/:id/comments/:commentId/${action}`, { preHandler: [app.authenticate] }, async request => {
      const { id, commentId } = request.params as { id: string; commentId: string }
      return success(await setCommentLike(id, commentId, request.user.sub, action === 'like'))
    })
  }

  app.post('/v1/community/posts/:id/comments', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }
    const body = createCommentSchema.parse(request.body)
    const comment = await prisma.$transaction(async tx => {
      await lockPublishedPost(tx, id)
      if (body.replyToId) {
        const parent = await lockComment(tx, id, body.replyToId)
        if (!parent || parent.parentId !== null) throw createHttpError(400, '只能回复本帖可见的顶层评论')
      }
      await tx.communityPost.update({ where: { id }, data: { commentCount: { increment: 1 } } })
      return tx.communityComment.create({
        data: {
          id: `comment_${idAlphabet()}`,
          postId: id,
          authorId: request.user.sub,
          parentId: body.replyToId ?? null,
          content: body.content,
          status: 'PUBLISHED'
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
    })

    return success({
      id: comment.id,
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

    if (body.targetType === 'post') {
      const post = await findVisiblePost(body.targetId, request.user)
      if (!post || post.status !== 'PUBLISHED') {
        throw createHttpError(404, 'report target not found')
      }
    } else {
      const comment = await prisma.communityComment.findUnique({
        where: { id: body.targetId },
        include: {
          post: true
        }
      })

      if (!comment || comment.status !== 'PUBLISHED' || comment.post.status !== 'PUBLISHED') {
        throw createHttpError(404, 'report target not found')
      }
    }

    const existing = await prisma.communityReport.findFirst({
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

    const report = await prisma.communityReport.create({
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

  app.get('/v1/community/users/:id/profile', async (request) => {
    const viewer = await getOptionalViewer(request)
    const { id } = request.params as { id: string }
    const account = await prisma.account.findUnique({
      where: { id },
      include: { avatarAsset: true }
    })

    if (!account) {
      throw createHttpError(404, 'user not found')
    }

    const postWhere: Prisma.CommunityPostWhereInput =
      viewer && (viewer.sub === id || isAdminUser({ user: viewer }))
        ? { authorId: id }
        : { authorId: id, status: 'PUBLISHED' }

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
            status: 'PUBLISHED'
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
      posts: posts.map((post) => buildPostPayload(post, interactionSets))
    })
  })

  app.post('/v1/community/users/:id/follow', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = request.params as { id: string }

    if (id === request.user.sub) {
      throw createHttpError(400, 'cannot follow yourself')
    }

    const account = await prisma.account.findUnique({
      where: { id },
      include: { avatarAsset: true }
    })

    if (!account) {
      throw createHttpError(404, 'user not found')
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
      throw createHttpError(404, 'user not found')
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

  app.post('/v1/community/upload/image', { preHandler: [app.authenticate], config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request) => {
    const uploaded = await persistMultipartUpload(app, request, 'community', {
      mediaOnly: true,
      imageOnly: true,
      maxBytes: 20 * 1024 * 1024,
      mediaDescriptor: { domain: 'community', entityId: request.user.sub, purpose: 'gallery', visibility: 'public' }
    })
    return success({
      assetId: uploaded.id,
      url: uploaded.url,
      thumbnail: uploaded.url
    })
  })
}
