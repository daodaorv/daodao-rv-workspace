import type { CommunityCheck, Prisma, PrismaClient } from '@prisma/client'
import { createHmac } from 'node:crypto'
import { createBusinessHttpError } from '../lib/http-error.js'
import { richContentPlainText } from '../lib/rich-content.js'
import { getSystemSettingPayload } from './system-settings-service.js'
import { openCredential } from './reception-settings.js'
import { secureKey } from './wechat-secure-message.js'
import { accessToken } from './wechat-customer-channel.js'

export const publicComment = { status: 'PUBLISHED', checkStatus: 'PASSED', checkVersion: { gt: 0 } }
export const publicPost = { ...publicComment, mediaStatus: 'ready' }
export const visibleThread = {
  ...publicComment,
  OR: [{ parentId: null }, { parent: { ...publicComment, parentId: null } }]
}
export function imagePaths(post: { id: string; images: unknown; checkVersion: number; mediaStatus: string }) {
  if (!post.checkVersion || post.mediaStatus !== 'ready' || !Array.isArray(post.images)) return []
  return post.images
    .filter((id) => typeof id === 'string' && /^[\w-]+$/.test(id))
    .map((id) => `/v1/community/images/${post.id}/${post.checkVersion}/${id}`)
}
export async function checkIdentity(tx: Prisma.TransactionClient, accountId: string) {
  const { config } = await getSystemSettingPayload(tx, 'wechat')
  if (!config.appId) throw createBusinessHttpError(503, '社区内容检测尚未配置')
  const identity = await tx.customerIdentity.findFirst({
    where: {
      accountId,
      channel: 'wechat',
      metadata: { path: '$.appId', equals: config.appId },
      externalId: { not: '' }
    },
    orderBy: { updatedAt: 'desc' }
  })
  if (!identity?.externalId.trim()) throw createBusinessHttpError(403, '请先绑定当前小程序微信账号')
  const channels = await tx.receptionChannelAccount.findMany({
    where: { channel: 'wechat', mode: 'native', enabled: true, appId: config.appId },
    take: 2
  })
  const channel = channels.length === 1 ? channels[0] : null
  return {
    appId: config.appId,
    identityId: identity.id,
    channelId: channel?.id ?? '',
    channelVersion: channel?.version ?? 0
  }
}
export async function queueChecks(
  tx: Prisma.TransactionClient,
  identity: Awaited<ReturnType<typeof checkIdentity>>,
  postId: string,
  commentId: string | null,
  assets: string[]
) {
  const expiresAt = new Date(Date.now() + 15 * 60_000)
  await tx.communityCheck.createMany({
    data: [null, ...assets].map((assetId) => ({
      ...identity,
      postId,
      commentId,
      assetId,
      version: 1,
      expiresAt
    }))
  })
}
export function mediaTicket(task: CommunityCheck, until: number) {
  const key = secureKey(task.appId)
  if (!key) throw new Error('未启用安全模式')
  return createHmac('sha256', key)
    .update(JSON.stringify(['community', task.id, task.assetId, task.version, until]))
    .digest('hex')
}
async function credentials(tx: Prisma.TransactionClient, task: CommunityCheck, authorId: string) {
  if (process.env.COMMUNITY_CHECK_ENABLED !== 'true') return null
  const origin = new URL(process.env.COMMUNITY_CHECK_ORIGIN ?? '')
  if (
    origin.protocol !== 'https:' ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  )
    return null
  const { config } = await getSystemSettingPayload(tx, 'wechat')
  const channel = await tx.receptionChannelAccount.findUnique({ where: { id: task.channelId } })
  const identity = await tx.customerIdentity.findFirst({
    where: {
      id: task.identityId,
      accountId: authorId,
      channel: 'wechat',
      metadata: { path: '$.appId', equals: task.appId }
    }
  })
  if (
    config.appId !== task.appId ||
    !config.appSecret ||
    !channel?.enabled ||
    channel.appId !== task.appId ||
    channel.version !== task.channelVersion ||
    channel.channel !== 'wechat' ||
    channel.mode !== 'native' ||
    !channel.encryptedToken ||
    !channel.callbackVerifiedAt ||
    !identity?.externalId.trim() ||
    !secureKey(task.appId)
  )
    return null
  if (!openCredential(channel.encryptedToken, channel.id + ':token')) return null
  return { openid: identity.externalId, secret: config.appSecret, origin: origin.origin }
}
type Decision = 'PASSED' | 'REJECTED' | 'REVIEW'
function decision(data: { errcode?: unknown; result?: { suggest?: unknown } }): Decision {
  if (data.errcode !== 0) return 'REVIEW'
  return data.result?.suggest === 'pass' ? 'PASSED' : data.result?.suggest === 'risky' ? 'REJECTED' : 'REVIEW'
}
async function settle(db: PrismaClient, task: CommunityCheck, result: Decision) {
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM CommunityPost WHERE id=${task.postId} FOR UPDATE`
    const post = await tx.communityPost.findUnique({ where: { id: task.postId } })
    const comment = task.commentId
      ? await tx.communityComment.findUnique({ where: { id: task.commentId } })
      : null
    const target = task.commentId ? comment : post
    let state: Decision = result
    if (
      !post ||
      !target ||
      (comment && comment.postId !== task.postId) ||
      target.checkVersion !== task.version ||
      target.status !== 'PENDING' ||
      target.checkStatus !== 'PENDING' ||
      task.expiresAt <= new Date() ||
      post.mediaStatus !== 'ready'
    )
      state = 'REVIEW'
    if (state === 'PASSED' && target && !(await credentials(tx, task, target.authorId).catch(() => null)))
      state = 'REVIEW'
    if (
      comment &&
      (!(await tx.communityPost.count({ where: { id: task.postId, ...publicPost } })) ||
        (comment.parentId &&
          !(await tx.communityComment.count({
            where: { id: comment.parentId, postId: task.postId, parentId: null, ...publicComment }
          }))))
    )
      state = 'REVIEW'
    const changed = await tx.communityCheck.updateMany({
      where: { id: task.id, state: task.state, version: task.version },
      data: { state }
    })
    if (!changed.count || !target || !post) return
    const where = { id: target.id, checkVersion: task.version, status: 'PENDING', checkStatus: 'PENDING' }
    const group = { postId: task.postId, commentId: task.commentId, version: task.version }
    if (state === 'PASSED') {
      const rows = await tx.communityCheck.findMany({ where: group })
      if (rows.some((row) => row.state !== 'PASSED')) return
      const assets = comment ? [] : post.images
      if (
        !Array.isArray(assets) ||
        rows.length !== assets.length + 1 ||
        !rows.some((row) => !row.assetId) ||
        assets.some((id) => !rows.some((row) => row.assetId === id)) ||
        task.expiresAt <= new Date()
      )
        state = 'REVIEW'
    }
    if (state !== 'PASSED')
      await tx.communityCheck.updateMany({
        where: { ...group, state: { in: ['QUEUED', 'SENDING', 'WAITING'] } },
        data: { state: 'CANCELLED' }
      })
    const data = {
      checkStatus: state,
      status: state === 'PASSED' ? 'PUBLISHED' : state === 'REJECTED' ? 'REJECTED' : 'PENDING'
    }
    if (comment) {
      const updated = await tx.communityComment.updateMany({ where, data })
      if (updated.count && state === 'PASSED')
        await tx.communityPost.update({ where: { id: post.id }, data: { commentCount: { increment: 1 } } })
    } else await tx.communityPost.updateMany({ where, data })
  })
}
export async function receiveMediaResult(
  db: PrismaClient,
  channel: { id: string; appId: string; version: number },
  event: Record<string, unknown>
) {
  if (
    event.MsgType !== 'event' ||
    event.Event !== 'wxa_media_check' ||
    typeof event.trace_id !== 'string' ||
    !event.trace_id
  )
    return
  const task = await db.communityCheck.findUnique({ where: { traceId: event.trace_id } })
  if (
    !task?.assetId ||
    task.traceId !== event.trace_id ||
    task.state !== 'WAITING' ||
    task.channelId !== channel.id ||
    task.channelVersion !== channel.version ||
    task.appId !== channel.appId ||
    (event.appid !== undefined && event.appid !== task.appId)
  )
    return
  await settle(db, task, decision(event))
}
// Keep the existing UTF-16 limit and never separate a surrogate pair.
function* textSegments(content: string) {
  if (!content) throw new Error('待检文本为空')
  let segment = ''
  for (const point of content) {
    if (segment.length + point.length > 2500) {
      yield segment
      segment = ''
    }
    segment += point
  }
  yield segment
}
async function dispatch(db: PrismaClient, task: CommunityCheck) {
  const post = await db.communityPost.findUnique({ where: { id: task.postId } })
  const comment = task.commentId
    ? await db.communityComment.findUnique({ where: { id: task.commentId } })
    : null
  const target = task.commentId ? comment : post
  if (
    !post ||
    !target ||
    (comment && comment.postId !== task.postId) ||
    target.status !== 'PENDING' ||
    target.checkVersion !== task.version ||
    target.checkStatus !== 'PENDING' ||
    post.mediaStatus === 'failed' ||
    task.expiresAt <= new Date()
  )
    return settle(db, task, 'REVIEW')
  if (post.mediaStatus !== 'ready') {
    await db.communityCheck.updateMany({
      where: { id: task.id, state: 'QUEUED' },
      data: { updatedAt: new Date() }
    })
    return
  }
  if (
    !(
      await db.communityCheck.updateMany({
        where: { id: task.id, state: 'QUEUED' },
        data: { state: 'SENDING' }
      })
    ).count
  )
    return
  const claimed = { ...task, state: 'SENDING' }
  try {
    const auth = await credentials(db, task, target.authorId)
    if (!auth) throw new Error('检测配置不可用')
    const token = await accessToken({
      appId: task.appId,
      secret: auth.secret,
      cacheKey: `community:${task.appId}:${task.channelVersion}`
    })
    const path = task.assetId ? 'media_check_async' : 'msg_sec_check'
    const payload: Record<string, unknown> = { version: 2, scene: comment ? 2 : 3, openid: auth.openid }
    const send = async (body: Record<string, unknown>) => {
      const remaining = task.expiresAt.getTime() - Date.now()
      if (remaining <= 0) throw new Error('检测已超时')
      const response = await fetch(
        `https://api.weixin.qq.com/wxa/${path}?access_token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(Math.min(8000, remaining)),
          redirect: 'error'
        }
      )
      if (!response.ok) throw new Error('检测请求失败')
      return (await response.json()) as { errcode: number; trace_id?: string; result?: { suggest: string } }
    }
    if (task.assetId) {
      const until = Math.min(Date.now() + 120_000, task.expiresAt.getTime())
      payload.media_url = `${auth.origin}/api/v1/community/check-image/${task.id}?until=${until}&ticket=${mediaTicket(task, until)}`
      payload.media_type = 2
    } else {
      const content =
        comment?.content ??
        [
          post.title,
          richContentPlainText(post.richContent),
          post.location,
          ...(Array.isArray(post.tags) ? post.tags : []),
          post.relatedProduct ? JSON.stringify(post.relatedProduct) : ''
        ]
          .filter(Boolean)
          .join('\n')
      for (const segment of textSegments(content)) {
        const result = decision(await send({ ...payload, content: segment }))
        if (result !== 'PASSED') return await settle(db, claimed, result)
      }
      return await settle(db, claimed, 'PASSED')
    }
    const data = await send(payload)
    if (data.errcode !== 0 || typeof data.trace_id !== 'string' || !data.trace_id.trim())
      throw new Error('图片未受理')
    await db.communityCheck.updateMany({
      where: { id: task.id, state: 'SENDING' },
      data: { state: 'WAITING', traceId: data.trace_id }
    })
  } catch {
    await settle(db, claimed, 'REVIEW')
  }
}
export async function runChecks(db: PrismaClient) {
  const expired = await db.communityCheck.findMany({
    where: { state: { in: ['SENDING', 'WAITING', 'QUEUED'] }, expiresAt: { lte: new Date() } },
    take: 100
  })
  for (const task of expired) await settle(db, task, 'REVIEW')
  const jobs = await db.communityCheck.findMany({
    where: { state: 'QUEUED' },
    orderBy: { updatedAt: 'asc' },
    take: 25
  })
  for (const task of jobs) await dispatch(db, task)
}
