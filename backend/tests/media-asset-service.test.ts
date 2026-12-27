import { describe, expect, it } from 'vitest'
import {
  cleanupExpiredMediaUploadSessions,
  createOssMoveJournal,
  getStableObjectKey,
  moveOssObject,
  persistOssAsset,
  promoteDraftAssets,
  readOssAssetContent
} from '../src/services/media-asset-service.js'

describe('media asset service', () => {
  it('keeps same-named draft uploads on distinct stable keys', () => {
    const first = getStableObjectKey(
      'public/draft/session_1/gallery/11111111-1111-4111-8111-111111111111-photo.jpg',
      { domain: 'community', entityId: 'post_collision', purpose: 'gallery', visibility: 'public' },
      'photo.jpg',
      'session_1'
    )
    const second = getStableObjectKey(
      'public/draft/session_1/gallery/22222222-2222-4222-8222-222222222222-photo.jpg',
      { domain: 'community', entityId: 'post_collision', purpose: 'gallery', visibility: 'public' },
      'photo.jpg',
      'session_1'
    )

    expect(first).not.toBe(second)
    expect(first).toContain('11111111-1111-4111-8111-111111111111-photo.jpg')
    expect(second).toContain('22222222-2222-4222-8222-222222222222-photo.jpg')
  })

  it('reverses all completed OSS moves in reverse order when the outer transaction fails', async () => {
    const events: string[] = []
    const journal = createOssMoveJournal({
      move: async (sourceKey, targetKey) => { events.push(`${sourceKey}->${targetKey}`) }
    })
    await journal.storage.move('draft/license.png', 'hosting/app/license.png', { mime: 'image/png', visibility: 'private' })
    await journal.storage.move('draft/photo.png', 'hosting/app/photo.png', { mime: 'image/png', visibility: 'private' })
    await journal.rollback()
    expect(events).toEqual([
      'draft/license.png->hosting/app/license.png',
      'draft/photo.png->hosting/app/photo.png',
      'hosting/app/photo.png->draft/photo.png',
      'hosting/app/license.png->draft/license.png'
    ])
  })

  it('does not repeat an inner compensation or a completed outer rollback', async () => {
    const objects = new Set(['draft/image.png', 'draft/video.mp4'])
    const events: string[] = []
    const journal = createOssMoveJournal({ move: async (from, to) => {
      if (!objects.has(from)) throw new Error('重复回滚')
      objects.delete(from); objects.add(to); events.push(`${from}->${to}`)
    } })
    await journal.storage.move('draft/image.png', 'vehicle/image.png')
    await journal.storage.move('draft/video.mp4', 'vehicle/video.mp4')
    await journal.storage.move('vehicle/video.mp4', 'draft/video.mp4')
    await journal.rollback()
    await journal.rollback()
    expect(objects).toEqual(new Set(['draft/image.png', 'draft/video.mp4']))
    expect(events).toHaveLength(4)
  })

  it('treats a target that was written before a PUT response failure as an idempotent move', async () => {
    const source = Buffer.from('media-content')
    const objects = new Map<string, Buffer>([['draft/photo.jpg', source]])
    await expect(moveOssObject({
      get: async (key: string) => {
        const content = objects.get(key)
        if (!content) throw Object.assign(new Error('missing'), { status: 404 })
        return { content }
      },
      put: async (key: string, content: Buffer) => {
        objects.set(key, Buffer.from(content))
        throw new Error('response lost after target write')
      },
      delete: async (key: string) => { objects.delete(key) }
    }, 'draft/photo.jpg', 'public/photo.jpg', { mime: 'image/jpeg', visibility: 'public' })).resolves.toBeUndefined()
    expect(objects.has('draft/photo.jpg')).toBe(false)
    expect(objects.get('public/photo.jpg')).toEqual(source)
  })

  it('treats a source delete response failure as success when the source is already gone', async () => {
    const source = Buffer.from('media-content')
    const objects = new Map<string, Buffer>([['draft/photo.jpg', source]])
    await expect(moveOssObject({
      get: async (key: string) => {
        const content = objects.get(key)
        if (!content) throw Object.assign(new Error('missing'), { status: 404 })
        return { content }
      },
      put: async (key: string, content: Buffer) => { objects.set(key, Buffer.from(content)) },
      delete: async (key: string) => {
        objects.delete(key)
        if (key === 'draft/photo.jpg') throw new Error('response lost after source delete')
      }
    }, 'draft/photo.jpg', 'public/photo.jpg', { mime: 'image/jpeg', visibility: 'public' })).resolves.toBeUndefined()
    expect(objects.has('draft/photo.jpg')).toBe(false)
    expect(objects.get('public/photo.jpg')).toEqual(source)
  })

  it('拒绝在社区发帖事务之外直接归档图片',async()=>{
    await expect(promoteDraftAssets({prisma:{},sessionId:'session',actorId:'alice',ownerType:'community_post',ownerId:'post',field:'images',storage:{move:async()=>{throw Error('不应移动')}}})).rejects.toThrow('社区图片必须通过发帖事务归档')
  })

  it('promotes ratings draft assets to the rating key and writes references atomically', async () => {
    const events: string[] = []
    const asset = {
      id: 'asset_1', filename: 'photo.jpg', mimeType: 'image/jpeg', size: 10,
      uploadedBy: 'alice', storageProvider: 'oss',
      objectKey: 'public/draft/session_1/gallery/photo.jpg',
      path: 'public/draft/session_1/gallery/photo.jpg',
      url: 'https://media.example/public/draft/session_1/gallery/photo.jpg',
      uploadSessionId: 'session_1', references: []
    }
    const session = {
      id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public',
      createdBy: 'alice', ownerType: null, ownerId: null, status: 'draft',
      expiresAt: new Date(Date.now() + 60_000), boundAt: null, assets: [asset]
    }
    let currentSession = session
    const prisma = {
      mediaUploadSession: {
        findUnique: async () => currentSession,
        update: async ({ data }: any) => { events.push(`session:${data.status}`); currentSession = { ...currentSession, ...data }; return currentSession }
      },
      fileAsset: {
        update: async ({ data }: any) => { events.push(`asset:${data.objectKey}`); return { ...asset, ...data } }
      },
      fileAssetReference: {
        createMany: async ({ data }: any) => { events.push(`refs:${data.length}`); return { count: data.length } }
      },
      $transaction: async (callback: any) => callback(prisma)
    }
    const moved: string[] = []
    const result = await promoteDraftAssets({
      prisma,
      sessionId: 'session_1',
      actorId: 'alice',
      ownerType: 'rating',
      ownerId: 'post_1',
      field: 'images',
      purpose: 'gallery',
      visibility: 'public',
      storage: { move: async (source, target) => { moved.push(`${source}->${target}`) } }
    })
    expect(moved).toEqual(['public/draft/session_1/gallery/photo.jpg->public/ratings/post_1/gallery/photo.jpg'])
    expect(events).toEqual(['session:promoting', 'asset:public/ratings/post_1/gallery/photo.jpg', 'refs:1', 'session:bound'])
    expect(result.assetIds).toEqual(['asset_1'])
    expect(result.status).toBe('bound')
  })

  it('serializes concurrent promotion and makes the same-entity retry idempotent', async () => {
    const asset = {
      id: 'asset_1', filename: 'photo.jpg', mimeType: 'image/jpeg', size: 10,
      uploadedBy: 'alice', storageProvider: 'oss',
      objectKey: 'public/draft/session_1/gallery/photo.jpg',
      path: 'public/draft/session_1/gallery/photo.jpg',
      url: 'https://media.example/public/draft/session_1/gallery/photo.jpg',
      uploadSessionId: 'session_1', references: []
    }
    const state = {
      id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public',
      createdBy: 'alice', ownerType: null as string | null, ownerId: null as string | null,
      status: 'draft', expiresAt: new Date(Date.now() + 60_000), boundAt: null as Date | null,
      assets: [asset]
    }
    const moved: string[] = []
    let transactionTail = Promise.resolve()
    const readSession = () => ({ ...state, assets: [{ ...asset }] })
    const prisma = {
      mediaUploadSession: {
        findUnique: async () => readSession(),
        update: async ({ data }: any) => {
          Object.assign(state, data)
          return readSession()
        }
      },
      fileAsset: {
        update: async ({ data }: any) => {
          Object.assign(asset, data)
          return { ...asset }
        }
      },
      fileAssetReference: {
        createMany: async () => ({ count: 1 })
      },
      $queryRaw: async () => undefined,
      $transaction: async (callback: any) => {
        const run = transactionTail.then(() => callback(prisma))
        transactionTail = run.then(() => undefined, () => undefined)
        return run
      }
    }
    const storage = {
      move: async (source: string, target: string) => {
        moved.push(`${source}->${target}`)
      }
    }

    const [first, second] = await Promise.all([
      promoteDraftAssets({ prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'rating', ownerId: 'post_1', field: 'images', storage }),
      promoteDraftAssets({ prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'rating', ownerId: 'post_1', field: 'images', storage })
    ])

    expect(first).toMatchObject({ status: 'bound', ownerId: 'post_1', assetIds: ['asset_1'] })
    expect(second).toMatchObject({ status: 'bound', ownerId: 'post_1', assetIds: ['asset_1'] })
    expect(moved).toEqual(['public/draft/session_1/gallery/photo.jpg->public/ratings/post_1/gallery/photo.jpg'])
  })

  it('rejects an entity type from another media domain before moving OSS objects', async () => {
    const storage = { move: async () => { throw new Error('must not move') } }
    const prisma = {
      mediaUploadSession: { findUnique: async () => ({
        id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public', createdBy: 'alice',
        ownerType: null, ownerId: null, status: 'draft', expiresAt: new Date(Date.now() + 60_000), boundAt: null,
        assets: [{ id: 'asset_1', filename: 'photo.jpg', mimeType: 'image/jpeg', size: 1, uploadedBy: 'alice', storageProvider: 'oss', objectKey: 'public/draft/session_1/gallery/photo.jpg', path: 'public/draft/session_1/gallery/photo.jpg', url: '', uploadSessionId: 'session_1', references: [] }]
      }) }
    }
    await expect(promoteDraftAssets({ prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'tour', ownerId: 'tour_1', field: 'images', storage }))
      .rejects.toThrow('业务域与实体类型不匹配')
  })

  it('rejects an asset whose draft key belongs to another upload session', async () => {
    const prisma = { mediaUploadSession: { findUnique: async () => ({
      id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public', createdBy: 'alice',
      ownerType: null, ownerId: null, status: 'draft', expiresAt: new Date(Date.now() + 60_000), boundAt: null,
      assets: [{ id: 'asset_1', filename: 'photo.jpg', mimeType: 'image/jpeg', size: 1, uploadedBy: 'alice', storageProvider: 'oss', objectKey: 'public/draft/session_2/gallery/photo.jpg', path: 'public/draft/session_2/gallery/photo.jpg', url: '', uploadSessionId: 'session_1', references: [] }]
    }) } }
    await expect(promoteDraftAssets({ prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'rating', ownerId: 'post_1', field: 'images', storage: { move: async () => undefined } }))
      .rejects.toThrow('草稿媒体对象目录无效')
  })

  it('treats an already-bound session as an idempotent retry for the same entity', async () => {
    const prisma = { mediaUploadSession: { findUnique: async () => ({
      id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public', createdBy: 'alice',
      ownerType: 'rating', ownerId: 'post_1', status: 'bound', expiresAt: new Date(Date.now() - 60_000), boundAt: new Date(),
      assets: [{ id: 'asset_1' }]
    }) } }
    const result = await promoteDraftAssets({ prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'rating', ownerId: 'post_1', field: 'images', storage: { move: async () => { throw new Error('must not move') } } })
    expect(result).toMatchObject({ status: 'bound', assetIds: ['asset_1'] })
  })

  it('rejects binding after the draft session expiry', async () => {
    const prisma = { mediaUploadSession: { findUnique: async () => ({
      id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public', createdBy: 'alice',
      ownerType: null, ownerId: null, status: 'draft', expiresAt: new Date(Date.now() - 1), boundAt: null, assets: []
    }) } }
    await expect(promoteDraftAssets({ prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'rating', ownerId: 'post_1', field: 'images', storage: { move: async () => undefined } }))
      .rejects.toThrow('上传会话已过期')
  })

  it('restores the draft key when the binding transaction fails', async () => {
    const session = {
      id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public', createdBy: 'alice',
      ownerType: null, ownerId: null, status: 'draft', expiresAt: new Date(Date.now() + 60_000), boundAt: null,
      assets: [{ id: 'asset_1', filename: 'photo.jpg', mimeType: 'image/jpeg', size: 1, uploadedBy: 'alice', storageProvider: 'oss', objectKey: 'public/draft/session_1/gallery/photo.jpg', path: 'public/draft/session_1/gallery/photo.jpg', url: '', uploadSessionId: 'session_1', references: [] }]
    }
    const moved: string[] = []
    const events: string[] = []
    let currentSession = session
    const prisma = {
      mediaUploadSession: {
        findUnique: async () => currentSession,
        update: async ({ data }: any) => { events.push(`session:${data.status}`); currentSession = { ...currentSession, ...data }; return currentSession }
      },
      fileAsset: { update: async () => { throw new Error('database unavailable') } },
      fileAssetReference: { createMany: async () => ({ count: 1 }) },
      $transaction: async (callback: any) => callback(prisma)
    }
    await expect(promoteDraftAssets({ prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'rating', ownerId: 'post_1', field: 'images', storage: { move: async (source, target) => { events.push(`move:${source}->${target}`); moved.push(`${source}->${target}`) } } }))
      .rejects.toThrow('database unavailable')
    expect(moved).toEqual([
      'public/draft/session_1/gallery/photo.jpg->public/ratings/post_1/gallery/photo.jpg',
      'public/ratings/post_1/gallery/photo.jpg->public/draft/session_1/gallery/photo.jpg'
    ])
    expect(events).toEqual([
      'session:promoting',
      'move:public/draft/session_1/gallery/photo.jpg->public/ratings/post_1/gallery/photo.jpg',
      'move:public/ratings/post_1/gallery/photo.jpg->public/draft/session_1/gallery/photo.jpg',
      'session:draft'
    ])
  })

  it('rejects partial asset binding so unselected draft assets cannot become permanent orphans', async () => {
    const session = {
      id: 'session_1', domain: 'ratings', purpose: 'gallery', visibility: 'public', createdBy: 'alice',
      ownerType: null, ownerId: null, status: 'draft', expiresAt: new Date(Date.now() + 60_000), boundAt: null,
      assets: [
        { id: 'asset_1', filename: 'one.jpg', mimeType: 'image/jpeg', size: 1, uploadedBy: 'alice', storageProvider: 'oss', objectKey: 'public/draft/session_1/gallery/one.jpg', path: '', url: '', uploadSessionId: 'session_1' },
        { id: 'asset_2', filename: 'two.jpg', mimeType: 'image/jpeg', size: 1, uploadedBy: 'alice', storageProvider: 'oss', objectKey: 'public/draft/session_1/gallery/two.jpg', path: '', url: '', uploadSessionId: 'session_1' }
      ]
    }
    const prisma = { mediaUploadSession: { findUnique: async () => session } }
    const moved: string[] = []
    await expect(promoteDraftAssets({
      prisma, sessionId: 'session_1', actorId: 'alice', ownerType: 'rating', ownerId: 'post_1',
      field: 'images', assetIds: ['asset_1'], storage: { move: async source => { moved.push(source) } }
    })).rejects.toThrow('必须完整绑定上传会话中的全部媒体资产')
    expect(moved).toEqual([])
  })

  it('cleans only expired unbound assets without references and reports failures for retry', async () => {
    const deleted: string[] = []
    const failedAsset = { id: 'asset_failed', objectKey: 'public/draft/session_failed/gallery/a.jpg' }
    const sessions = [
      { id: 'session_ok', status: 'draft', expiresAt: new Date(Date.now() - 60_000) },
      { id: 'session_failed', status: 'draft', expiresAt: new Date(Date.now() - 60_000) }
    ]
    const prisma = {
      mediaUploadSession: {
        findMany: async () => sessions,
        update: async ({ where }: any) => { deleted.push(`session:${where.id}`); return {} }
      },
      fileAsset: {
        findMany: async ({ where }: any) => where.uploadSessionId === 'session_ok'
          ? [{ id: 'asset_ok', objectKey: 'public/draft/session_ok/gallery/a.jpg' }]
          : [failedAsset],
        delete: async ({ where }: any) => { deleted.push(`asset:${where.id}`); return {} }
      },
      fileAssetReference: { findMany: async () => [] }
    }
    const result = await cleanupExpiredMediaUploadSessions(prisma, {
      now: new Date(),
      storage: { delete: async key => { if (key.includes('session_failed')) throw new Error('OSS unavailable'); deleted.push(`oss:${key}`) } }
    })
    expect(deleted).toEqual([
      'oss:public/draft/session_ok/gallery/a.jpg', 'asset:asset_ok', 'session:session_ok'
    ])
    expect(result.failed).toEqual([{ sessionId: 'session_failed', assetId: 'asset_failed', error: 'OSS unavailable' }])
    expect(result.retryable).toBe(1)
  })

  it('locks expired-session assets before checking references and deleting them', async () => {
    const queries: string[] = []
    const prisma = {
      mediaUploadSession: {
        findMany: async () => [{ id: 'session-1', status: 'draft', expiresAt: new Date(Date.now() - 60_000) }],
        update: async () => undefined
      },
      fileAsset: {
        findMany: async () => [{ id: 'asset-1', objectKey: 'public/draft/session-1/gallery/a.jpg' }],
        delete: async () => undefined
      },
      fileAssetReference: { findMany: async () => [] },
      $queryRaw: async (strings: TemplateStringsArray) => { queries.push(strings.join('')) }
    }

    await cleanupExpiredMediaUploadSessions(prisma, {
      storage: { delete: async () => undefined }
    })

    expect(queries).toHaveLength(2)
    expect(queries[0]).toContain('MediaUploadSession')
    expect(queries[1]).toContain('FileAsset')
  })

  it('reconciles a stale promoting session and removes both draft and partially promoted keys', async () => {
    const deleted: string[] = []
    const now = new Date()
    const prisma = {
      mediaUploadSession: {
        findMany: async () => [{
          id: 'session-promoting', domain: 'community', purpose: 'gallery', visibility: 'public',
          ownerType: 'community_post', ownerId: 'post-1', status: 'promoting',
          expiresAt: new Date(now.getTime() - 60_000), updatedAt: new Date(now.getTime() - 20 * 60_000)
        }],
        findUnique: async () => ({
          id: 'session-promoting', domain: 'community', purpose: 'gallery', visibility: 'public',
          ownerType: 'community_post', ownerId: 'post-1', status: 'promoting',
          expiresAt: new Date(now.getTime() - 60_000), updatedAt: new Date(now.getTime() - 20 * 60_000)
        }),
        update: async ({ data }: any) => { deleted.push(`session:${data.status}`); return {} }
      },
      fileAsset: {
        findMany: async () => [{ id: 'asset-1', filename: 'photo.jpg', objectKey: 'public/draft/session-promoting/gallery/photo.jpg' }],
        delete: async ({ where }: any) => { deleted.push(`asset:${where.id}`); return {} }
      },
      fileAssetReference: { findMany: async () => [] },
      $queryRaw: async () => undefined,
      $transaction: async (callback: any) => callback(prisma)
    }
    const result = await cleanupExpiredMediaUploadSessions(prisma, {
      now,
      storage: { delete: async key => { deleted.push(`oss:${key}`) } }
    })
    expect(result).toMatchObject({ inspected: 1, cleanedAssets: 1, cleanedSessions: 1, retryable: 0 })
    expect(deleted).toEqual([
      'oss:public/draft/session-promoting/gallery/photo.jpg',
      'oss:public/community/post-1/gallery/photo.jpg',
      'asset:asset-1',
      'session:expired'
    ])
  })

  it('does not clean an expired promoting session held by an active promotion job', async () => {
    const deleted: string[] = []
    const now = new Date()
    const prisma = {
      mediaUploadSession: {
        findMany: async () => [{ id: 'session-active', domain: 'hosting', purpose: 'gallery', visibility: 'private', ownerType: 'hosting_owner_car_application', ownerId: 'application-1', status: 'promoting', expiresAt: new Date(now.getTime() - 60_000), updatedAt: new Date(now.getTime() - 20 * 60_000) }],
        findUnique: async () => ({ id: 'session-active', domain: 'hosting', purpose: 'gallery', visibility: 'private', ownerType: 'hosting_owner_car_application', ownerId: 'application-1', status: 'promoting', expiresAt: new Date(now.getTime() - 60_000), updatedAt: new Date(now.getTime() - 20 * 60_000) }),
        update: async () => { deleted.push('session:expired'); return {} }
      },
      mediaPromotionJob: {
        findMany: async () => [{ status: 'pending', plan: [{ sessionId: 'session-active' }] }]
      },
      fileAsset: { findMany: async () => [], delete: async () => undefined },
      fileAssetReference: { findMany: async () => [] },
      $transaction: async (callback: any) => callback(prisma)
    }
    const result = await cleanupExpiredMediaUploadSessions(prisma, { now, storage: { delete: async (key) => { deleted.push(`oss:${key}`) } } })
    expect(result).toMatchObject({ inspected: 1, cleanedAssets: 0, cleanedSessions: 0 })
    expect(deleted).toEqual([])
  })

  it('skips an expired cleanup candidate that was bound before its cleanup lock', async () => {
    const deleted: string[] = []
    const prisma = {
      mediaUploadSession: {
        findMany: async () => [{ id: 'session-1', status: 'draft', expiresAt: new Date(Date.now() - 60_000) }],
        findUnique: async () => ({ id: 'session-1', status: 'bound', expiresAt: new Date(Date.now() - 60_000) }),
        update: async () => { deleted.push('session') }
      },
      fileAsset: {
        findMany: async () => { deleted.push('assets-read'); return [{ id: 'asset-1', objectKey: 'public/draft/session-1/gallery/a.jpg' }] },
        delete: async () => { deleted.push('asset') }
      },
      fileAssetReference: { findMany: async () => [] },
      $queryRaw: async () => undefined,
      $transaction: async (callback: any) => callback(prisma)
    }

    const result = await cleanupExpiredMediaUploadSessions(prisma, {
      storage: { delete: async key => { deleted.push(`oss:${key}`) } }
    })

    expect(result).toMatchObject({ inspected: 1, cleanedAssets: 0, cleanedSessions: 0, retryable: 0 })
    expect(deleted).toEqual([])
  })

  it('deletes the OSS object when database creation fails', async () => {
    const deleted: string[] = []
    await expect(persistOssAsset({
      descriptor: { domain: 'campsites', entityId: 'cmp_1', purpose: 'gallery', visibility: 'public' },
      filename: 'cover.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from('image'),
      kind: 'campsite-gallery',
      mediaBaseUrl: 'https://media.example',
      storage: { put: async () => undefined, delete: async key => { deleted.push(key) } },
      database: { create: async () => { throw new Error('database unavailable') } }
    })).rejects.toThrow('database unavailable')
    expect(deleted).toHaveLength(1)
    expect(deleted[0]).toMatch(/^public\/campsites\/cmp_1\/gallery\/[\w-]+-cover.jpg$/)
  })

  it('creates a database asset only after the OSS object is stored', async () => {
    const events: string[] = []
    const asset = await persistOssAsset({
      descriptor: { domain: 'tours', entityId: 'tour_1', purpose: 'detail', visibility: 'public' },
      filename: 'detail.png',
      mimeType: 'image/png',
      buffer: Buffer.from('image'),
      kind: 'tour-detail',
      mediaBaseUrl: 'https://media.example',
      storage: { put: async key => { events.push(`put:${key}`) }, delete: async () => undefined },
      database: { create: async data => { events.push(`create:${data.objectKey}`); return { id: 'asset_1', ...data } } }
    })
    expect(events).toEqual([`put:${asset.objectKey}`, `create:${asset.objectKey}`])
    expect(asset.url).toBe(`https://media.example/${asset.objectKey}`)
  })

  it('reads private content from OSS by object key', async () => {
    const content = await readOssAssetContent({ objectKey: 'private/finance/batch_1/proof/a.jpg', storage: { get: async key => { expect(key).toContain('batch_1'); return { content: Buffer.from('proof') } } } })
    expect(content).toEqual(Buffer.from('proof'))
  })

  it('stores private objects with a private ACL and no public URL, preserving uploader and prefix', async () => {
    const asset = await persistOssAsset({
      descriptor: { domain: 'users', entityId: 'account_1', purpose: 'identity', visibility: 'private' },
      filename: 'identity.png', mimeType: 'image/png', buffer: Buffer.from('image'), kind: 'identity-document',
      mediaBaseUrl: 'https://media.example', pathPrefix: 'dev', uploadedBy: 'account_1',
      storage: { put: async (_key, _buffer, options) => { expect(options.headers['x-oss-object-acl']).toBe('private') }, delete: async () => undefined },
      database: { create: async data => ({ id: 'asset_1', ...data }) }
    })
    expect(asset.url).toBe('')
    expect(asset.uploadedBy).toBe('account_1')
    expect(asset.objectKey).toMatch(/^dev\/private\/users\/account_1\/identity\//)
  })

  it('does not overwrite two files with the same original filename', async () => {
    const input = {
      descriptor: { domain: 'campsites', entityId: 'cmp_1', purpose: 'gallery', visibility: 'public' } as const,
      filename: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('image'), kind: 'campsite', mediaBaseUrl: 'https://media.example',
      storage: { put: async () => undefined, delete: async () => undefined },
      database: { create: async (data: import('../src/services/media-asset-service.js').MediaAssetCreateData) => ({ id: 'asset', ...data }) }
    }
    const first = await persistOssAsset(input)
    const second = await persistOssAsset(input)
    expect(first.objectKey).not.toBe(second.objectKey)
    expect(first.filename).toBe('photo.jpg')
  })

  it('does not override public object ACLs when the bucket policy manages public delivery', async () => {
    let headers: Record<string, string> | undefined
    await persistOssAsset({
      descriptor: { domain: 'campsites', entityId: 'cmp_1', purpose: 'gallery', visibility: 'public' },
      filename: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('image'), kind: 'campsite', mediaBaseUrl: 'https://media.example',
      storage: { put: async (_key, _buffer, options) => { headers = options.headers }, delete: async () => undefined },
      database: { create: async data => ({ id: 'asset_public_acl', ...data }) }
    })
    expect(headers?.['x-oss-object-acl']).toBeUndefined()
    expect(headers?.['x-oss-forbid-overwrite']).toBe('true')
  })

  it('reports both failures and the object key when compensation deletion fails', async () => {
    await expect(persistOssAsset({
      descriptor: { domain: 'tours', entityId: 'tour_1', purpose: 'gallery', visibility: 'public' },
      filename: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('image'), kind: 'tour', mediaBaseUrl: 'https://media.example',
      storage: { put: async () => undefined, delete: async () => { throw new Error('delete unavailable') } },
      database: { create: async () => { throw new Error('database unavailable') } }
    })).rejects.toThrow('OSS 补偿删除失败')
  })
})
