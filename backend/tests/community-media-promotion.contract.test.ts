import { setupCommunityIdentity } from './fixtures/community-identity.js'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

import { createApp } from '../src/app.js'
import { assertTestDataMutationAllowed } from '../src/lib/test-data-mutation-guard.js'
import { prisma } from '../src/lib/prisma.js'
import { createOssAssetMover } from '../src/services/media-asset-service.js'
import { processMediaPromotionJob } from '../src/services/media-promotion-service.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

const richText = { schema: 'daodaorv.rich-content' as const, version: 1 as const, nodes: [{ type: 'paragraph' as const, html: '社区持久化媒体契约内容' }], assets: [] }
const TEST_ASSET_KIND = 'test-community-promotion'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
let cleanupIdentity:()=>Promise<void>
let app: Awaited<ReturnType<typeof createApp>>
let accountId = ''
let customerToken = ''
let adminToken = ''
const createdPostIds = new Set<string>()
const createdSessionIds = new Set<string>()

async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

async function createDraft() {
  const sessionId = `test-community-promotion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  createdSessionIds.add(sessionId)
  await prisma.mediaUploadSession.create({ data: { id: sessionId, domain: 'community', purpose: 'gallery', visibility: 'private', createdBy: accountId, expiresAt: new Date(Date.now() + 60 * 60_000) } })
  const sourceKey = `private/draft/${sessionId}/gallery/photo.png`
  await memoryOss.put(sourceKey, PNG, { mime: 'image/png', headers: { 'x-oss-forbid-overwrite': 'true' } })
  const asset = await prisma.fileAsset.create({ data: { kind: TEST_ASSET_KIND, url: '', path: sourceKey, objectKey: sourceKey, filename: 'photo.png', mimeType: 'image/png', size: PNG.length, uploadedBy: accountId, storageProvider: 'oss', mirrorStatus: 'synced', uploadSessionId: sessionId } })
  const body = { type: 'GUIDE', title: '社区持久化媒体契约', richContent: richText, imageAssetIds: [asset.id], uploadSessionId: sessionId, tags: ['媒体契约'], location: '杭州' }
  return { sessionId, assetId: asset.id, sourceKey, body, operationKey: `community-post:${accountId}:${sessionId}` }
}

async function createPost(body: unknown) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/community/posts', headers: { authorization: `Bearer ${customerToken}` }, payload: body as object })
  const id = response.json().data?.id
  if (typeof id === 'string') createdPostIds.add(id)
  return response
}

async function cleanup() {
  memoryOss.clear()
  const jobs = await prisma.mediaPromotionJob.findMany({ where: { actorId: accountId, operationKey: { startsWith: `community-post:${accountId}:test-community-promotion-` } }, select: { ownerId: true } })
  jobs.forEach((job) => createdPostIds.add(job.ownerId))
  await prisma.mediaPromotionJob.deleteMany({ where: { actorId: accountId, operationKey: { startsWith: `community-post:${accountId}:test-community-promotion-` } } })
  const postIds = [...createdPostIds]
  await prisma.fileAssetReference.deleteMany({ where: { ownerType: 'community_post', ownerId: { in: postIds } } })
  await prisma.communityPost.deleteMany({ where: { id: { in: postIds } } })
  await prisma.fileAsset.deleteMany({ where: { kind: TEST_ASSET_KIND, uploadedBy: accountId } })
  await prisma.mediaUploadSession.deleteMany({ where: { id: { in: [...createdSessionIds] }, createdBy: accountId } })
  createdPostIds.clear()
  createdSessionIds.clear()
}

beforeAll(async () => {
  assertTestDataMutationAllowed()
  app = await createApp()
  await app.ready()
  cleanupIdentity=await setupCommunityIdentity()
  const account = await prisma.account.findUnique({ where: { phone: '13800000000' }, select: { id: true } })
  if (!account) throw new Error('seeded community customer missing')
  accountId = account.id
  customerToken = await login('13800000000')
  adminToken = await login('13900000000')
})

beforeEach(async () => { await cleanup() })

afterAll(async () => {
  if (!app) return
  await cleanup()
  await cleanupIdentity?.()
  await app.close()
})

describe('community durable media promotion contract', () => {
  it('retains the post and durable job when OSS promotion fails, then finishes them together', async () => {
    const draft = await createDraft()
    memoryOss.setFailure('put', 'OSS temporarily unavailable')

    const response = await createPost(draft.body)

    expect(response.statusCode).toBe(200)
    const postId = response.json().data.id as string
    expect(response.json()).toMatchObject({ code: 0, data: { id: postId, status: 'PENDING', mediaStatus: 'pending', images: [] } })
    const job = await prisma.mediaPromotionJob.findUniqueOrThrow({ where: { operationKey: draft.operationKey } })
    expect(job).toMatchObject({ ownerType: 'community_post', ownerId: postId, actorId: accountId, status: 'pending', attempts: 1 })
    expect((job as { requestHash?: string | null }).requestHash).toMatch(/^[a-f0-9]{64}$/)
    expect(await prisma.communityPost.findUnique({ where: { id: postId }, select: { mediaOperationKey: true } })).toEqual({ mediaOperationKey: draft.operationKey })
    expect(await prisma.mediaUploadSession.findUnique({ where: { id: draft.sessionId } })).toMatchObject({ status: 'promoting', ownerId: postId })
    expect(await prisma.fileAssetReference.count({ where: { assetId: draft.assetId } })).toBe(0)

    memoryOss.clearFailure()
    await prisma.mediaPromotionJob.update({ where: { id: job.id }, data: { nextAttemptAt: new Date(Date.now() - 1) } })
    await processMediaPromotionJob(prisma, await createOssAssetMover(prisma), job.id)

    const stableKey = `private/community/${postId}/gallery/photo.png`
    const stableUrl = ''
    expect(await prisma.communityPost.findUnique({ where: { id: postId } })).toMatchObject({ images: [draft.assetId], mediaStatus: 'ready' })
    expect(await prisma.fileAsset.findUnique({ where: { id: draft.assetId } })).toMatchObject({ objectKey: stableKey, path: stableKey, url: stableUrl })
    expect(await prisma.mediaUploadSession.findUnique({ where: { id: draft.sessionId } })).toMatchObject({ status: 'bound', ownerType: 'community_post', ownerId: postId })
    expect(await prisma.fileAssetReference.findMany({ where: { assetId: draft.assetId } })).toEqual([expect.objectContaining({ ownerType: 'community_post', ownerId: postId, field: 'images', visibility: 'private', sort: 0 })])
    expect(await prisma.mediaPromotionJob.findUnique({ where: { id: job.id } })).toMatchObject({ status: 'completed' })
    expect(memoryOss.has(draft.sourceKey)).toBe(false)
    expect(memoryOss.has(stableKey)).toBe(true)

    const detail = await app.inject({ method: 'GET', url: `/api/v1/community/posts/${postId}`, headers: { authorization: `Bearer ${customerToken}` } })
    expect(detail.json()).toMatchObject({ data: { mediaStatus: 'ready', images: [`/v1/community/images/${postId}/1/${draft.assetId}`] } })
  })

  it('returns the same post for concurrent or repeated requests and rejects changed parameters', async () => {
    const draft = await createDraft()
    const [first, concurrent] = await Promise.all([createPost(draft.body), createPost(draft.body)])
    expect(first.statusCode).toBe(200)
    expect(concurrent.statusCode).toBe(200)
    const postId = first.json().data.id as string
    expect(concurrent.json().data.id).toBe(postId)
    expect(['pending', 'ready']).toContain(first.json().data.mediaStatus)
    const concurrentJob = await prisma.mediaPromotionJob.findUniqueOrThrow({ where: { operationKey: draft.operationKey } })
    if (concurrentJob.status !== 'completed') await processMediaPromotionJob(prisma, await createOssAssetMover(prisma), concurrentJob.id)
    const repeated = await createPost(draft.body)
    expect(repeated.statusCode).toBe(200)
    expect(repeated.json().data.id).toBe(postId)
    expect(await prisma.mediaPromotionJob.count({ where: { operationKey: draft.operationKey } })).toBe(1)
    expect(await prisma.fileAssetReference.count({ where: { assetId: draft.assetId } })).toBe(1)
    expect(await prisma.communityPost.count({ where: { id: postId } })).toBe(1)

    const changed = await createPost({ ...draft.body, title: '不同的标题' })
    expect(changed.statusCode).toBe(409)
    expect(await prisma.mediaPromotionJob.count({ where: { operationKey: draft.operationKey } })).toBe(1)
    expect(await prisma.communityPost.findUnique({ where: { id: postId } })).toMatchObject({ title: draft.body.title })
  })

  it('blocks approving pending or failed media while permitting rejection but never manual approval', async () => {
    const draft = await createDraft()
    memoryOss.setFailure('put', 'OSS temporarily unavailable')
    const response = await createPost(draft.body)
    expect(response.statusCode).toBe(200)
    const postId = response.json().data.id as string
    const review = (action: 'approve' | 'reject') => app.inject({ method: 'PATCH', url: `/api/admin/v1/community/posts/${postId}/review`, headers: { authorization: `Bearer ${adminToken}` }, payload: { action } })
    expect((await review('approve')).statusCode).toBe(400)
    expect(await prisma.communityPost.findUnique({ where: { id: postId } })).toMatchObject({ status: 'PENDING' })
    expect((await review('reject')).statusCode).toBe(200)

    await prisma.communityPost.update({ where: { id: postId }, data: { mediaStatus: 'failed' } as never })
    expect((await review('approve')).statusCode).toBe(400)

    await prisma.communityPost.update({ where: { id: postId }, data: { mediaStatus: 'ready' } as never })
    expect((await review('approve')).statusCode).toBe(400)
    expect(await prisma.communityPost.findUnique({ where: { id: postId } })).toMatchObject({ status: 'REJECTED' })
  })
})
