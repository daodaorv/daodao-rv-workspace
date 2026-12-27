import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify'
import { timingSafeEqual } from 'node:crypto'
import { createBusinessHttpError } from '../lib/http-error.js'
import { matchesMediaObjectKey } from '../lib/media-key.js'
import { getAdminAuthorizationContext, hasPlatformStaffPermission } from '../routes/admin-helpers.js'
import { createOssClient, resolveOssConfig } from './oss-config-service.js'
import { mediaTicket, publicPost } from './community-check.js'

const missing = () => createBusinessHttpError(404, '图片不可用')
export function registerCommunityImages(
  app: FastifyInstance,
  viewer: (request: FastifyRequest) => Promise<{ sub: string; userType: string } | null>
) {
  const db = app.prisma
  async function send(reply: FastifyReply, postId: string, assetId: string, allowed: () => Promise<boolean>) {
    reply
      .header('Cache-Control', 'private, no-store, max-age=0')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Vary', 'Authorization')
    if (!(await allowed())) throw missing()
    const ref = await db.fileAssetReference.findFirst({
      where: {
        assetId,
        ownerId: postId,
        ownerType: 'community_post',
        visibility: 'private',
        purpose: 'gallery',
        field: 'images'
      },
      include: { asset: true }
    })
    const config = await resolveOssConfig(db)
    const asset = ref?.asset
    if (
      !asset?.objectKey ||
      asset.storageProvider !== 'oss' ||
      !/^image\/(jpeg|png|webp|gif)$/.test(asset.mimeType) ||
      !matchesMediaObjectKey(
        asset.objectKey,
        { domain: 'community', entityId: postId, visibility: 'private', purpose: 'gallery' },
        config.pathPrefix
      )
    )
      throw missing()
    const client = createOssClient(config)
    if (!client) throw missing()
    const result = await client.get(asset.objectKey)
    if (!(await allowed())) throw missing()
    return reply.type(asset.mimeType).send(Buffer.from(result.content as Uint8Array))
  }
  app.get('/v1/community/images/:postId/:version/:assetId', async (request, reply) => {
    const { postId, version, assetId } = request.params as Record<string, string>
    if (!/^[1-9]\d{0,8}$/.test(version)) throw missing()
    const user = await viewer(request)
    return send(reply, postId, assetId, async () => {
      const post = await db.communityPost.findUnique({ where: { id: postId } })
      if (
        !post ||
        post.checkVersion !== Number(version) ||
        post.mediaStatus !== 'ready' ||
        !Array.isArray(post.images) ||
        !post.images.includes(assetId)
      )
        return false
      if (post.status === publicPost.status && post.checkStatus === publicPost.checkStatus) return true
      if (!user) return false
      if (user.sub === post.authorId) return true
      if (user.userType === 'pc_admin')
        return (
          await getAdminAuthorizationContext(app, request, 'community.posts.review')
        ).permissions.includes('community.posts.review')
      return (
        user.userType === 'staff' &&
        hasPlatformStaffPermission(db, user.sub, 'community.posts.review', request.user)
      )
    })
  })
  app.get('/v1/community/check-image/:id', { logLevel: 'silent' }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const { until, ticket } = request.query as Record<string, string>
    const task = await db.communityCheck.findUnique({ where: { id } })
    if (
      process.env.COMMUNITY_CHECK_ENABLED !== 'true' ||
      !task?.assetId ||
      typeof ticket !== 'string' ||
      !/^[a-f0-9]{64}$/.test(ticket) ||
      typeof until !== 'string' ||
      !/^\d{13}$/.test(until) ||
      Number(until) <= Date.now() ||
      !timingSafeEqual(Buffer.from(ticket), Buffer.from(mediaTicket(task, Number(until))))
    )
      throw missing()
    return send(
      reply,
      task.postId,
      task.assetId,
      async () =>
        Number(until) > Date.now() &&
        !!(await db.communityCheck.count({
          where: { id, state: { in: ['SENDING', 'WAITING'] }, expiresAt: { gt: new Date() } }
        })) &&
        !!(await db.communityPost.count({
          where: {
            id: task.postId,
            status: 'PENDING',
            checkStatus: 'PENDING',
            checkVersion: task.version,
            mediaStatus: 'ready'
          }
        }))
    )
  })
}
