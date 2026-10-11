import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createMemoryOssClient, type MemoryOssClient } from './fixtures/memory-oss.js'
import { moveOssObject, type OssMediaMover } from '../src/services/media-asset-service.js'
import { enqueueMediaPromotionJob, processMediaPromotionJob } from '../src/services/media-promotion-service.js'
import { prisma } from '../src/lib/prisma.js'

const TEST_PREFIX = `media-promotion-contract-${Date.now()}`
const TEST_OWNER_TYPE = 'hosting_owner_car_application'
const TEST_PNG = Buffer.from('contract-media-fixture')

let accountId = ''
const createdApplications: string[] = []
const createdJobs: string[] = []
const createdSessions: string[] = []
const createdAssets: string[] = []

function noSuchKeyClient(client: MemoryOssClient) {
  return {
    get: async (key: string) => {
      try {
        return await client.get(key)
      } catch (error) {
        ;(error as { code?: string }).code = 'NoSuchKey'
        throw error
      }
    },
    put: client.put.bind(client),
    delete: client.delete.bind(client)
  }
}

function createMover(client: MemoryOssClient): OssMediaMover {
  const oss = noSuchKeyClient(client)
  return {
    move: (sourceKey, targetKey, options) => moveOssObject(oss, sourceKey, targetKey, options),
    delete: async key => { await client.delete(key) }
  }
}

async function createFixture() {
  const suffix = `${TEST_PREFIX}-${Math.random().toString(36).slice(2, 8)}`
  const applicationId = `${suffix}-application`
  const licenseSessionId = `${suffix}-license-session`
  const photoSessionId = `${suffix}-photo-session`
  const licenseAssetId = `${suffix}-license-asset`
  const photoAssetOneId = `${suffix}-photo-one-asset`
  const photoAssetTwoId = `${suffix}-photo-two-asset`
  const operationKey = `${suffix}-operation`
  const client = createMemoryOssClient({ mediaBaseUrl: 'https://media.test' })

  await prisma.mediaUploadSession.createMany({
    data: [
      { id: licenseSessionId, domain: 'hosting', purpose: 'driver-license', visibility: 'private', createdBy: accountId, expiresAt: new Date(Date.now() + 60 * 60_000) },
      { id: photoSessionId, domain: 'hosting', purpose: 'gallery', visibility: 'private', createdBy: accountId, expiresAt: new Date(Date.now() + 60 * 60_000) }
    ]
  })
  createdSessions.push(licenseSessionId, photoSessionId)

  const objects = [
    { id: licenseAssetId, sessionId: licenseSessionId, purpose: 'driver-license', filename: 'license.png' },
    { id: photoAssetOneId, sessionId: photoSessionId, purpose: 'gallery', filename: 'photo-one.png' },
    { id: photoAssetTwoId, sessionId: photoSessionId, purpose: 'gallery', filename: 'photo-two.png' }
  ]
  for (const object of objects) {
    const key = `private/draft/${object.sessionId}/${object.purpose}/${object.filename}`
    await client.put(key, TEST_PNG, { mime: 'image/png', headers: { 'x-oss-object-acl': 'private', 'x-oss-forbid-overwrite': 'true' } })
    await prisma.fileAsset.create({ data: { id: object.id, kind: `${TEST_PREFIX}-asset`, url: `https://media.test/${key}`, path: key, objectKey: key, filename: object.filename, mimeType: 'image/png', size: TEST_PNG.length, uploadedBy: accountId, storageProvider: 'oss', mirrorStatus: 'synced', uploadSessionId: object.sessionId } })
    createdAssets.push(object.id)
  }
  await prisma.hostingOwnerCarApplication.create({
    data: {
      id: applicationId,
      applicationNo: `${TEST_PREFIX}-${Math.random().toString(36).slice(2, 10)}`,
      accountId,
      ownerName: '媒体晋升契约测试',
      phone: `138${String(Math.floor(Math.random() * 1_000_000_000)).padStart(9, '0')}`,
      cityId: '330100',
      storeId: 'store_hz_001',
      licenseAssetId,
      photoAssetIds: [photoAssetOneId, photoAssetTwoId],
      status: 'pending',
      mediaStatus: 'pending',
      mediaOperationKey: operationKey,
      licenseUploadSessionId: licenseSessionId,
      photoUploadSessionId: photoSessionId
    }
  })
  createdApplications.push(applicationId)

  const result = await prisma.$transaction(tx => enqueueMediaPromotionJob({
    tx,
    operationKey,
    actorId: accountId,
    ownerType: TEST_OWNER_TYPE,
    ownerId: applicationId,
    promotions: [
      { sessionId: licenseSessionId, field: 'licenseAssetId', purpose: 'driver-license', visibility: 'private', assetIds: [licenseAssetId] },
      { sessionId: photoSessionId, field: 'photoAssetIds', purpose: 'gallery', visibility: 'private', assetIds: [photoAssetOneId, photoAssetTwoId] }
    ]
  }))
  createdJobs.push(result.jobId)
  return { applicationId, licenseSessionId, photoSessionId, licenseAssetId, photoAssetOneId, photoAssetTwoId, operationKey, jobId: result.jobId, client, mover: createMover(client) }
}

async function readState(fixture: Awaited<ReturnType<typeof createFixture>>) {
  const [application, sessions, assets, references, job] = await Promise.all([
    prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: fixture.applicationId } }),
    prisma.mediaUploadSession.findMany({ where: { id: { in: [fixture.licenseSessionId, fixture.photoSessionId] } }, orderBy: { id: 'asc' } }),
    prisma.fileAsset.findMany({ where: { id: { in: [fixture.licenseAssetId, fixture.photoAssetOneId, fixture.photoAssetTwoId] } }, orderBy: { id: 'asc' } }),
    prisma.fileAssetReference.findMany({ where: { ownerType: TEST_OWNER_TYPE, ownerId: fixture.applicationId } }),
    prisma.mediaPromotionJob.findUniqueOrThrow({ where: { id: fixture.jobId } })
  ])
  return { application, sessions, assets, references, job }
}

beforeAll(async () => {
  accountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' }, select: { id: true } })).id
})

beforeEach(async () => {
  await prisma.fileAssetReference.deleteMany({ where: { ownerType: TEST_OWNER_TYPE, ownerId: { startsWith: TEST_PREFIX } } })
  await prisma.mediaPromotionJob.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  await prisma.hostingOwnerCarApplication.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  await prisma.fileAsset.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  await prisma.mediaUploadSession.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  createdApplications.length = 0
  createdJobs.length = 0
  createdSessions.length = 0
  createdAssets.length = 0
})

afterAll(async () => {
  await prisma.fileAssetReference.deleteMany({ where: { ownerType: TEST_OWNER_TYPE, ownerId: { startsWith: TEST_PREFIX } } })
  await prisma.mediaPromotionJob.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  await prisma.hostingOwnerCarApplication.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  await prisma.fileAsset.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  await prisma.mediaUploadSession.deleteMany({ where: { id: { startsWith: TEST_PREFIX } } })
  await prisma.$disconnect()
})

describe('persistent media promotion contract', () => {
  it('commits the job and claims both hosting sessions before OSS work', async () => {
    const fixture = await createFixture()
    const state = await readState(fixture)
    expect(state.job.status).toBe('pending')
    expect(state.sessions.map(session => session.status)).toEqual(['promoting', 'promoting'])
    expect(state.application.mediaStatus).toBe('pending')
  })

  it('keeps database media draft and references empty when a middle move fails', async () => {
    const fixture = await createFixture()
    let moves = 0
    const failingMover: OssMediaMover = {
      move: async (source, target, options) => {
        moves += 1
        if (moves === 2) throw new Error('middle OSS move failed')
        return fixture.mover.move(source, target, options)
      },
      delete: fixture.mover.delete
    }
    await expect(processMediaPromotionJob(prisma, failingMover, fixture.jobId)).rejects.toThrow('middle OSS move failed')
    const state = await readState(fixture)
    expect(state.job.status).toBe('pending')
    expect(state.application.mediaStatus).toBe('pending')
    expect(state.sessions.map(session => session.status)).toEqual(['promoting', 'promoting'])
    expect(state.assets.every(asset => asset.objectKey?.includes('/draft/'))).toBe(true)
    expect(state.references).toHaveLength(0)
  })

  it('takes over an expired lease and completes all media idempotently', async () => {
    const fixture = await createFixture()
    const expired = new Date(Date.now() - 1000)
    await prisma.mediaPromotionJob.update({ where: { id: fixture.jobId }, data: { status: 'processing', leaseUntil: expired, leaseToken: 'expired-token', nextAttemptAt: expired } })
    await processMediaPromotionJob(prisma, fixture.mover, fixture.jobId, { now: new Date() })
    let state = await readState(fixture)
    expect(state.job.status).toBe('completed')
    expect(state.application.mediaStatus).toBe('ready')
    expect(state.sessions.every(session => session.status === 'bound')).toBe(true)
    expect(state.assets.every(asset => asset.objectKey?.includes(`/hosting/${fixture.applicationId}/`))).toBe(true)
    expect(state.references).toHaveLength(3)
    expect(state.references.map(reference => reference.ownerId).every(ownerId => ownerId === fixture.applicationId)).toBe(true)
    await processMediaPromotionJob(prisma, fixture.mover, fixture.jobId)
    state = await readState(fixture)
    expect(state.references).toHaveLength(3)
  })

  it('retries after a finalize transaction failure without duplicating references', async () => {
    const fixture = await createFixture()
    const failingPrisma = {
      ...prisma,
      $transaction: async (callback: (tx: any) => Promise<unknown>) => prisma.$transaction(async tx => {
        const wrapped = {
          ...tx,
          mediaPromotionJob: {
            ...tx.mediaPromotionJob,
            update: async (args: any) => {
              if (args.data?.status === 'completed') throw new Error('finalize db failed')
              return tx.mediaPromotionJob.update(args)
            }
          }
        }
        return callback(wrapped)
      })
    }
    await expect(processMediaPromotionJob(failingPrisma, fixture.mover, fixture.jobId)).rejects.toThrow('finalize db failed')
    let state = await readState(fixture)
    expect(state.job.status).toBe('pending')
    expect(state.assets.every(asset => asset.objectKey?.includes('/draft/'))).toBe(true)
    expect(state.references).toHaveLength(0)
    await prisma.mediaPromotionJob.update({ where: { id: fixture.jobId }, data: { nextAttemptAt: new Date(0) } })
    await processMediaPromotionJob(prisma, fixture.mover, fixture.jobId)
    state = await readState(fixture)
    expect(state.job.status).toBe('completed')
    expect(state.application.mediaStatus).toBe('ready')
    expect(state.sessions.every(session => session.status === 'bound')).toBe(true)
    expect(state.references).toHaveLength(3)
  })
})
