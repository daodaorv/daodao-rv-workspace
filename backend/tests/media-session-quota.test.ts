import { describe, expect, it, vi } from 'vitest'
import { promoteDraftAssets } from '../src/services/media-asset-service.js'
import Fastify from 'fastify'
import { registerMediaUploadSessionRoutes } from '../src/routes/v1/media-upload-sessions.js'
import { MEDIA_SESSION_TOTAL_BYTES } from '../src/lib/media-session-quota.js'

const uploadMocks = vi.hoisted(() => {
  const state = { nextUploadSize: 1, didPersist: false }
  return {
    state,
    persistMultipartUpload: vi.fn(async (...args: any[]) => {
      const options = args[3] as { imageOnly?: boolean; validateFile?: (input: { filename: string; mimetype: string; buffer: Buffer }) => void } | undefined
      const mimeType = options?.imageOnly === false ? 'video/mp4' : 'image/jpeg'
      options?.validateFile?.({ filename: 'photo.jpg', mimetype: mimeType, buffer: Buffer.alloc(state.nextUploadSize) })
      state.didPersist = true
      return { id: 'asset-new', mimeType, url: 'https://media.example/new.jpg' }
    })
  }
})
vi.mock('../src/lib/upload-asset.js', () => uploadMocks)

type FixtureOptions = { domain: string; purpose: string; count: number }

function promotionFixture(options: FixtureOptions) {
  const assets = Array.from({ length: options.count }, (_, index) => ({
    id: `asset-${index}`,
    filename: `photo-${index}.jpg`,
    mimeType: 'image/jpeg',
    size: 1,
    uploadedBy: 'admin',
    storageProvider: 'oss',
    objectKey: `public/draft/session-1/detail/photo-${index}.jpg`,
    path: `public/draft/session-1/detail/photo-${index}.jpg`,
    url: `https://media.example/public/draft/session-1/detail/photo-${index}.jpg`,
    uploadSessionId: 'session-1',
    references: []
  }))
  const session = {
    id: 'session-1',
    domain: options.domain,
    purpose: options.purpose,
    visibility: 'public',
    createdBy: 'admin',
    ownerType: null as string | null,
    ownerId: null as string | null,
    status: 'draft',
    expiresAt: new Date(Date.now() + 60_000),
    boundAt: null,
    assets
  }
  const prisma: any = {
    $transaction: async (callback: (tx: any) => Promise<unknown>) => callback(prisma),
    mediaUploadSession: {
      findUnique: vi.fn(async () => ({ ...session, assets })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => Object.assign(session, data))
    },
    fileAsset: {
      update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const asset = assets.find(item => item.id === where.id)!
        Object.assign(asset, data)
        return asset
      })
    },
    fileAssetReference: { createMany: vi.fn(async () => ({ count: assets.length })) }
  }
  const move = vi.fn(async () => undefined)
  return { prisma, assets, session, move }
}

async function promote(fixture: ReturnType<typeof promotionFixture>) {
  return promoteDraftAssets({
    prisma: fixture.prisma,
    sessionId: fixture.session.id,
    actorId: 'admin',
    ownerType: fixture.session.domain === 'vehicle-models' ? 'vehicle_model' : fixture.session.domain === 'campsites' ? 'campsite' : 'vehicle',
    ownerId: 'vehicle-1',
    field: 'richContent',
    purpose: fixture.session.purpose,
    visibility: 'public',
    assetIds: fixture.assets.map(asset => asset.id),
    storage: { move: fixture.move }
  })
}

async function makeUploadApp(purpose: string, currentAssetCount: number, currentBytes = 0, domain = 'vehicles') {
  const app = Fastify()
  app.decorate('authenticate', async (request: any) => { request.user = { sub: 'admin', userType: 'pc_admin' } })
  app.decorate('prisma', {
    mediaUploadSession: {
      findUnique: async () => ({ id: 'session-1', createdBy: 'admin', status: 'draft', purpose, domain, visibility: 'public', expiresAt: new Date(Date.now() + 60_000) }),
      count: async () => currentAssetCount
    },
    fileAsset: {
      count: async () => currentAssetCount,
      aggregate: async () => ({ _sum: { size: currentBytes } })
    }
  } as any)
  await registerMediaUploadSessionRoutes(app)
  return app
}

describe('vehicle detail media session quota', () => {
  it('allows 50 detail assets in one vehicle session', async () => {
    for (const domain of ['vehicles', 'vehicle-models']) {
      const fixture = promotionFixture({ domain, purpose: 'detail', count: 50 })

      const result = await promote(fixture)

      expect(result.status).toBe('bound')
      expect(result.assetIds).toHaveLength(50)
      expect(fixture.move).toHaveBeenCalledTimes(50)
    }
  })

  it('rejects the 51st detail asset in the same vehicle session', async () => {
    const fixture = promotionFixture({ domain: 'vehicles', purpose: 'detail', count: 51 })

    await expect(promote(fixture)).rejects.toMatchObject({
      statusCode: 413,
      message: '车辆详情图片每个上传会话最多 50 张'
    })
    expect(fixture.move).not.toHaveBeenCalled()
  })

  it('keeps video and non-vehicle detail sessions at the existing nine-asset limit', async () => {
    const video = promotionFixture({ domain: 'vehicles', purpose: 'video', count: 10 })
    const vehicleGallery = promotionFixture({ domain: 'vehicles', purpose: 'gallery', count: 10 })
    const campsiteDetail = promotionFixture({ domain: 'campsites', purpose: 'detail', count: 10 })

    await expect(promote(video)).rejects.toMatchObject({ statusCode: 413, message: '媒体资产数量超过会话额度' })
    await expect(promote(vehicleGallery)).rejects.toMatchObject({ statusCode: 413, message: '媒体资产数量超过会话额度' })
    await expect(promote(campsiteDetail)).rejects.toMatchObject({ statusCode: 413, message: '媒体资产数量超过会话额度' })
    expect(video.move).not.toHaveBeenCalled()
    expect(vehicleGallery.move).not.toHaveBeenCalled()
    expect(campsiteDetail.move).not.toHaveBeenCalled()
  })

  it('accepts detail uploads through fifty and rejects fifty-one before persistence in both vehicle domains', async () => {
    for (const domain of ['vehicles', 'vehicle-models']) {
      for (const currentCount of [9, 49, 50]) {
        uploadMocks.persistMultipartUpload.mockClear()
        uploadMocks.state.didPersist = false
        const app = await makeUploadApp('detail', currentCount, 0, domain)
        try {
          const result = await app.inject({ method: 'POST', url: '/v1/media-upload-sessions/session-1/assets' })
          expect(result.statusCode).toBe(currentCount < 50 ? 200 : 413)
          expect(uploadMocks.persistMultipartUpload).toHaveBeenCalledTimes(currentCount < 50 ? 1 : 0)
          expect(uploadMocks.state.didPersist).toBe(currentCount < 50)
          if (currentCount === 50) expect(result.json().message).toBe('车辆详情图片每个上传会话最多 50 张')
        } finally {
          await app.close()
        }
      }
    }
    for (const [domain, purpose] of [['vehicles', 'video'], ['vehicles', 'gallery'], ['campsites', 'detail']]) {
      for (const currentCount of [8, 9]) {
        uploadMocks.persistMultipartUpload.mockClear()
        const app = await makeUploadApp(purpose, currentCount, 0, domain)
        try {
          const result = await app.inject({ method: 'POST', url: '/v1/media-upload-sessions/session-1/assets' })
          expect(result.statusCode).toBe(currentCount < 9 ? 200 : 413)
          expect(uploadMocks.persistMultipartUpload).toHaveBeenCalledTimes(currentCount < 9 ? 1 : 0)
          if (currentCount === 9) expect(result.json().message).toBe('媒体资产数量超过会话额度')
        } finally {
          await app.close()
        }
      }
    }
  })

  it('checks the 100MB total at upload time and keeps the exact boundary valid', async () => {
    uploadMocks.persistMultipartUpload.mockClear()
    uploadMocks.state.nextUploadSize = 1
    uploadMocks.state.didPersist = false
    const atLimitApp = await makeUploadApp('detail', 0, MEDIA_SESSION_TOTAL_BYTES - 1)
    try {
      const result = await atLimitApp.inject({ method: 'POST', url: '/v1/media-upload-sessions/session-1/assets' })
      expect(result.statusCode).toBe(200)
      expect(uploadMocks.persistMultipartUpload).toHaveBeenCalledTimes(1)
      expect(uploadMocks.state.didPersist).toBe(true)
    } finally {
      await atLimitApp.close()
    }

    uploadMocks.persistMultipartUpload.mockClear()
    uploadMocks.state.didPersist = false
    const overLimitApp = await makeUploadApp('detail', 0, MEDIA_SESSION_TOTAL_BYTES)
    try {
      const result = await overLimitApp.inject({ method: 'POST', url: '/v1/media-upload-sessions/session-1/assets' })
      expect(result.statusCode).toBe(413)
      expect(result.json().message).toBe('媒体资产总大小超过会话额度')
      expect(uploadMocks.persistMultipartUpload).toHaveBeenCalledTimes(1)
      expect(uploadMocks.state.didPersist).toBe(false)
    } finally {
      await overLimitApp.close()
    }
  })

  it('checks the same 100MB total at business-save promotion time', async () => {
    const atLimit = promotionFixture({ domain: 'vehicles', purpose: 'detail', count: 1 })
    atLimit.assets[0].size = MEDIA_SESSION_TOTAL_BYTES
    const result = await promote(atLimit)
    expect(result.status).toMatch('bound')
    expect(atLimit.move).toHaveBeenCalledTimes(1)

    const overLimit = promotionFixture({ domain: 'vehicles', purpose: 'detail', count: 2 })
    overLimit.assets[0].size = MEDIA_SESSION_TOTAL_BYTES
    overLimit.assets[1].size = 1
    await expect(promote(overLimit)).rejects.toMatchObject({ statusCode: 413, message: '媒体资产总大小超过会话额度' })
    expect(overLimit.move).not.toHaveBeenCalled()
  })
})
