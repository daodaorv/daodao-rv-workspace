import { describe, expect, it } from 'vitest'
import {
  enqueueMediaPromotionJob,
  processMediaPromotionJob,
  retryMediaPromotionJob
} from '../src/services/media-promotion-service.js'

it('does not clear a newer lease when an expired worker fails', async () => {
  const state: any = {
    id: 'job-race', status: 'pending', attempts: 0,
    nextAttemptAt: new Date(0), plan: [{ assets: [{ sourceKey: 'source', targetKey: 'target', mimeType: 'image/png' }], visibility: 'private' }]
  }
  const prisma = {
    mediaPromotionJob: {
      findUnique: async () => ({ ...state }),
      updateMany: async ({ where, data }: any) => {
        if (where.leaseToken && where.leaseToken !== state.leaseToken) return { count: 0 }
        Object.assign(state, data, data.attempts ? { attempts: state.attempts + 1 } : {})
        return { count: 1 }
      },
      update: async ({ data }: any) => { Object.assign(state, data); return state }
    }
  }
  await expect(processMediaPromotionJob(prisma, { move: async () => {
    state.leaseToken = 'newer-worker'
    state.status = 'processing'
    throw new Error('old worker failed')
  } }, 'job-race')).rejects.toThrow('old worker failed')
  expect(state).toMatchObject({ status: 'processing', leaseToken: 'newer-worker' })
})

it('marks a community post failed after the promotion retry limit', async () => {
  const state: any = {
    id: 'job-community-failed', status: 'pending', ownerType: 'community_post', ownerId: 'post-1',
    attempts: 7, nextAttemptAt: new Date(0), leaseUntil: null, leaseToken: null,
    plan: [{ sessionId: 'session-1', visibility:'private', assets: [{ sourceKey: 'source', targetKey: 'target', mimeType: 'image/png' }] }]
  }
  const post: any = { mediaStatus: 'pending' }
  const prisma = {
    mediaPromotionJob: {
      findUnique: async () => state,
      updateMany: async ({ data }: any) => { Object.assign(state, data, { attempts: state.attempts + 1 }); return { count: 1 } }
    },
    communityPost: {
      updateMany: async ({ data }: any) => { Object.assign(post, data); return { count: 1 } }
    }
  }
  await expect(processMediaPromotionJob(prisma, { move: async () => { throw new Error('permanent OSS failure') } }, state.id))
    .rejects.toThrow('permanent OSS failure')
  expect(post.mediaStatus).toBe('failed')
})

function createSession(id: string, purpose: string, assets: Array<{ id: string; filename: string }>) {
  return {
    id,
    domain: 'hosting',
    purpose,
    visibility: 'private',
    createdBy: 'account-1',
    ownerType: null,
    ownerId: null,
    status: 'draft',
    expiresAt: new Date(Date.now() + 60_000),
    assets: assets.map((asset) => ({
      ...asset,
      mimeType: 'image/png',
      size: 10,
      uploadedBy: 'account-1',
      storageProvider: 'oss',
      objectKey: `private/draft/${id}/${purpose}/${asset.filename}`,
      path: `private/draft/${id}/${purpose}/${asset.filename}`,
      url: `https://media.example/private/draft/${id}/${purpose}/${asset.filename}`,
      uploadSessionId: id
    }))
  }
}

it('enqueues a complete hosting promotion plan and claims every session', async () => {
  const licenseSession = createSession('session-license', 'driver-license', [{ id: 'asset-license', filename: 'license.png' }])
  const photoSession = createSession('session-photos', 'gallery', [
    { id: 'asset-photo-1', filename: 'one.png' },
    { id: 'asset-photo-2', filename: 'two.png' }
  ])
  const sessions = new Map([[licenseSession.id, licenseSession], [photoSession.id, photoSession]])
  let created: any
  const tx = {
    $queryRaw: async () => undefined,
    mediaUploadSession: {
      findUnique: async ({ where }: any) => sessions.get(where.id),
      update: async ({ where, data }: any) => {
        const session = sessions.get(where.id)!
        Object.assign(session, data)
        return session
      }
    },
    mediaPromotionJob: {
      findUnique: async () => null,
      create: async ({ data }: any) => { created = { id: 'job-1', ...data }; return created }
    }
  }

  const result = await enqueueMediaPromotionJob({
    tx,
    operationKey: 'hosting:account-1:session-license:session-photos',
    actorId: 'account-1',
    ownerType: 'hosting_owner_car_application',
    ownerId: 'application-1',
    promotions: [
      { sessionId: licenseSession.id, field: 'licenseAssetId', assetIds: ['asset-license'] },
      { sessionId: photoSession.id, field: 'photoAssetIds', assetIds: ['asset-photo-1', 'asset-photo-2'] }
    ]
  })

  expect(result).toMatchObject({ status: 'pending' })
  expect(result.jobId).toMatch(/^mpj_/)
  expect(licenseSession).toMatchObject({ status: 'promoting', ownerType: 'hosting_owner_car_application', ownerId: 'application-1' })
  expect(photoSession).toMatchObject({ status: 'promoting', ownerType: 'hosting_owner_car_application', ownerId: 'application-1' })
  expect(created.plan).toHaveLength(2)
  expect(created.plan[1].assets).toEqual(expect.arrayContaining([
    expect.objectContaining({ assetId: 'asset-photo-2', sourceKey: 'private/draft/session-photos/gallery/two.png' })
  ]))
})

it('leaves a retryable job when OSS movement fails before finalization', async () => {
  const state: any = {
    id: 'job-1',
    status: 'pending',
    ownerType: 'hosting_owner_car_application',
    ownerId: 'application-1',
    attempts: 0,
    nextAttemptAt: new Date(Date.now() - 1),
    leaseUntil: null,
    plan: [{
      sessionId: 'session-1',
      ownerType: 'hosting_owner_car_application',
      ownerId: 'application-1',
      field: 'licenseAssetId',
      purpose: 'driver-license',
      visibility: 'private',
      assets: [{ assetId: 'asset-1', filename: 'license.png', mimeType: 'image/png', sourceKey: 'private/draft/session-1/driver-license/license.png', targetKey: 'private/hosting/application-1/driver-license/license.png', sourceUrl: 'https://media.example/private/draft/session-1/driver-license/license.png', sort: 0 }]
    }]
  }
  const updates: any[] = []
  const prisma = {
    mediaPromotionJob: {
      findUnique: async () => state,
      updateMany: async ({ data }: any) => { updates.push(data); Object.assign(state, data, { attempts: state.attempts + 1 }); return { count: 1 } },
      update: async ({ data }: any) => { updates.push(data); Object.assign(state, data); return state }
    }
  }

  await expect(processMediaPromotionJob(prisma, { move: async () => { throw new Error('OSS unavailable') } }, 'job-1'))
    .rejects.toThrow('OSS unavailable')
  expect(state.status).toBe('pending')
  expect(state.leaseUntil).toBeNull()
  expect(state.lastError).toBe('OSS unavailable')
  expect(updates.at(-1)).toMatchObject({ status: 'pending' })
})

it('finalizes a retried job idempotently and marks the hosting media ready', async () => {
  const state: any = {
    id: 'job-1',
    status: 'pending',
    ownerType: 'hosting_owner_car_application',
    ownerId: 'application-1',
    attempts: 1,
    nextAttemptAt: new Date(Date.now() - 1),
    leaseUntil: null,
    leaseToken: null,
    plan: [{
      sessionId: 'session-1',
      ownerType: 'hosting_owner_car_application',
      ownerId: 'application-1',
      field: 'licenseAssetId',
      purpose: 'driver-license',
      visibility: 'private',
      assets: [{ assetId: 'asset-1', filename: 'license.png', mimeType: 'image/png', sourceKey: 'private/draft/session-1/driver-license/license.png', targetKey: 'private/hosting/application-1/driver-license/license.png', sourceUrl: 'https://media.example/private/draft/session-1/driver-license/license.png', sort: 0 }]
    }]
  }
  const events: string[] = []
  const session: any = { id: 'session-1', status: 'promoting', ownerType: 'hosting_owner_car_application', ownerId: 'application-1' }
  const prisma = {
    mediaPromotionJob: {
      findUnique: async () => state,
      updateMany: async ({ data }: any) => { Object.assign(state, data, { attempts: state.attempts + 1 }); return { count: 1 } },
      update: async ({ data }: any) => { Object.assign(state, data); events.push(`job:${data.status}`); return state }
    },
    $transaction: async (callback: any) => callback({
      $queryRaw: async () => undefined,
      mediaPromotionJob: { findUnique: async () => state, update: async ({ data }: any) => { Object.assign(state, data); events.push(`job:${data.status}`); return state } },
      fileAsset: { update: async ({ data }: any) => { events.push(`asset:${data.objectKey}`); return data } },
      fileAssetReference: { createMany: async ({ data }: any) => { events.push(`refs:${data.length}`); return { count: data.length } } },
      mediaUploadSession: { findUnique: async () => session, update: async ({ data }: any) => { Object.assign(session, data); events.push(`session:${data.status}`); return session } },
      hostingOwnerCarApplication: { updateMany: async ({ data }: any) => { events.push(`application:${data.mediaStatus}`); return { count: 1 } } }
    })
  }

  await processMediaPromotionJob(prisma, { move: async (source, target) => { events.push(`move:${source}->${target}`) } }, 'job-1')

  expect(state.status).toBe('completed')
  expect(session.status).toBe('bound')
  expect(events).toEqual([
    'move:private/draft/session-1/driver-license/license.png->private/hosting/application-1/driver-license/license.png',
    'asset:private/hosting/application-1/driver-license/license.png',
    'refs:1',
    'session:bound',
    'application:ready',
    'job:completed'
  ])
})

it('rejects a promotion retry when the actor or media plan differs', async () => {
  const existing = {
    id: 'job-existing',
    operationKey: 'hosting:account-1:session-license:session-photos',
    ownerType: 'hosting_owner_car_application',
    ownerId: 'application-1',
    actorId: 'account-1',
    status: 'pending',
    plan: [
      {
        sessionId: 'session-license',
        field: 'licenseAssetId',
        purpose: 'driver-license',
        visibility: 'private',
        assets: [{ assetId: 'asset-license' }]
      },
      {
        sessionId: 'session-photos',
        field: 'photoAssetIds',
        purpose: 'gallery',
        visibility: 'private',
        assets: [{ assetId: 'asset-photo-1' }, { assetId: 'asset-photo-2' }]
      }
    ]
  }
  const tx = {
    mediaPromotionJob: {
      findUnique: async () => existing
    }
  }
  const promotions = [
    { sessionId: 'session-license', field: 'licenseAssetId', purpose: 'driver-license' as const, visibility: 'private' as const, assetIds: ['asset-license'] },
    { sessionId: 'session-photos', field: 'photoAssetIds', purpose: 'gallery' as const, visibility: 'private' as const, assetIds: ['asset-photo-1', 'asset-photo-2'] }
  ]

  await expect(enqueueMediaPromotionJob({
    tx,
    operationKey: existing.operationKey,
    actorId: 'account-2',
    ownerType: existing.ownerType,
    ownerId: existing.ownerId,
    promotions
  })).rejects.toThrow('媒体晋升操作键已绑定不同的操作人')

  await expect(enqueueMediaPromotionJob({
    tx,
    operationKey: existing.operationKey,
    actorId: existing.actorId,
    ownerType: existing.ownerType,
    ownerId: existing.ownerId,
    promotions: [
      promotions[0],
      { ...promotions[1], sessionId: 'session-other', assetIds: ['asset-photo-1', 'asset-photo-2'] }
    ]
  })).rejects.toThrow('媒体晋升操作键已绑定不同的媒体参数')

  await expect(enqueueMediaPromotionJob({
    tx,
    operationKey: existing.operationKey,
    actorId: existing.actorId,
    ownerType: existing.ownerType,
    ownerId: existing.ownerId,
    promotions: [
      promotions[0],
      { ...promotions[1], assetIds: ['asset-photo-1', 'different-asset'] }
    ]
  })).rejects.toThrow('媒体晋升操作键已绑定不同的媒体参数')
})

it('rejects manual retry after the business record has changed', async () => {
  const job: any = {
    id: 'job-stale', operationKey: 'community:operation-1', ownerType: 'community_post', ownerId: 'post-1', actorId: 'author-1',
    status: 'failed', attempts: 8, plan: []
  }
  const tx = {
    $queryRaw: async () => undefined,
    mediaPromotionJob: { findUnique: async () => job },
    communityPost: { findUnique: async () => ({ id: 'post-1', authorId: 'author-1', status: 'PUBLISHED', mediaStatus: 'failed', mediaOperationKey: job.operationKey }) }
  }
  const prisma = { $transaction: async (callback: any) => callback(tx) }
  await expect(retryMediaPromotionJob(prisma, { jobId: job.id, actorId: 'author-1', actorPhone: '13800000000', reason: '已修复存储配置' }))
    .rejects.toThrow('业务记录已变更')
})

it('requeues an intact failed job and writes an audit record', async () => {
  const asset = { id: 'asset-1', uploadSessionId: 'session-1', uploadedBy: 'author-1', storageProvider: 'oss', objectKey: 'private/draft/session-1/gallery/photo.png', references: [] }
  const job: any = {
    id: 'job-retry', operationKey: 'community:operation-2', ownerType: 'community_post', ownerId: 'post-2', actorId: 'author-1',
    status: 'failed', attempts: 8, plan: [{ sessionId: 'session-1', ownerType: 'community_post', ownerId: 'post-2', field: 'images', purpose: 'gallery', visibility: 'private', assets: [{ assetId: asset.id, sourceKey: asset.objectKey, targetKey: 'private/community/post-2/gallery/photo.png', sort: 0 }] }]
  }
  const post: any = { id: 'post-2', authorId: 'author-1', status: 'PENDING', mediaStatus: 'failed', mediaOperationKey: job.operationKey }
  const session: any = { id: 'session-1', status: 'promoting', ownerType: 'community_post', ownerId: 'post-2', createdBy: 'author-1', expiresAt: new Date(Date.now() + 60_000), assets: [asset] }
  const audit: any[] = []
  const tx = {
    $queryRaw: async () => undefined,
    mediaPromotionJob: {
      findUnique: async () => job,
      update: async ({ data }: any) => Object.assign(job, data)
    },
    communityPost: {
      findUnique: async () => post,
      update: async ({ data }: any) => Object.assign(post, data)
    },
    mediaUploadSession: { findUnique: async () => session },
    fileAsset: { findUnique: async () => asset },
    adminAuditLog: { create: async ({ data }: any) => { audit.push(data); return data } }
  }
  const prisma = { $transaction: async (callback: any) => callback(tx) }
  const updated = await retryMediaPromotionJob(prisma, { jobId: job.id, actorId: 'author-1', actorPhone: '13800000000', reason: 'OSS 权限已修复' })
  expect(updated).toMatchObject({ status: 'pending', attempts: 0, lastError: null })
  expect(post.mediaStatus).toBe('pending')
  expect(audit).toHaveLength(1)
  expect(audit[0]).toMatchObject({ action: 'media.promotion.retry', targetId: job.id, reason: 'OSS 权限已修复' })
})
