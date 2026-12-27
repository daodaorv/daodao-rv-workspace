import { beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyRichContent, normalizeRichContent, parseRichContent } from '../src/lib/rich-content.js'

const mocks = vi.hoisted(() => ({ createOssAssetMover: vi.fn() }))
vi.mock('../src/services/media-asset-service.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/services/media-asset-service.js')>()
  return { ...original, createOssAssetMover: mocks.createOssAssetMover }
})

import * as media from '../src/services/vehicle-rich-content-media.js'

function fixture() {
  const key = (kind: string) => `public/draft/session-${kind}/${kind === 'image' ? 'detail' : 'video'}/${kind}.${kind === 'image' ? 'png' : 'mp4'}`
  let state = {
    sessions: ['image', 'video'].map(kind => ({
      id: `session-${kind}`, domain: 'vehicles', purpose: kind === 'image' ? 'detail' : 'video', visibility: 'public',
      createdBy: 'admin', status: 'draft', expiresAt: new Date(Date.now() + 60000), ownerType: null, ownerId: null
    })),
    assets: ['image', 'video'].map(kind => ({
      id: `asset-${kind}`, url: `https://media.test/${key(kind)}`, objectKey: key(kind), path: key(kind),
      filename: `${kind}.${kind === 'image' ? 'png' : 'mp4'}`, mimeType: kind === 'image' ? 'image/png' : 'video/mp4',
      size: 10, uploadedBy: 'admin', storageProvider: 'oss', uploadSessionId: `session-${kind}`
    })),
    references: [] as any[], records: [] as any[]
  }
  const objects = new Set(state.assets.map(asset => asset.objectKey))
  const move = vi.fn(async (from: string, to: string) => {
    if (!objects.has(from)) throw new Error(`missing object ${from}`)
    objects.delete(from); objects.add(to)
  })
  mocks.createOssAssetMover.mockResolvedValue({ move })
  const tx = {
    $queryRaw: vi.fn(async (sql: TemplateStringsArray, ...values: unknown[]) => {
      if (sql.join('').includes('SELECT id, url, mimeType, objectKey')) {
        const ids = (values[0] as { values: string[] }).values
        return state.assets.filter(asset => ids.includes(asset.id))
      }
      return []
    }),
    mediaDeletionObject: { findFirst: vi.fn(async () => null) },
    systemConfig: { findUnique: vi.fn(async () => null) },
    mediaAssetFolder: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async ({ create }) => create)
    },
    mediaUploadSession: {
      findMany: vi.fn(async ({ where }: any) => state.sessions.filter(session => where.id.in.includes(session.id)).map(session => ({ ...session, assets: state.assets.filter(asset => asset.uploadSessionId === session.id) }))),
      findUnique: vi.fn(async ({ where }: any) => { const session = state.sessions.find(session => session.id === where.id); return session ? { ...session, assets: state.assets.filter(asset => asset.uploadSessionId === session.id) } : null }),
      update: vi.fn(async ({ where, data }: any) => { const session = state.sessions.find(session => session.id === where.id)!; Object.assign(session, data); return session })
    },
    fileAsset: {
      update: vi.fn(async ({ where, data }: any) => { const asset = state.assets.find(asset => asset.id === where.id)!; Object.assign(asset, data); return asset }),
      findMany: vi.fn(async ({ where }: any) => state.assets.filter(asset => where.url ? where.url.in.includes(asset.url) : where.id.in.includes(asset.id)).map(asset => ({ ...asset })))
    },
    fileAssetReference: { findMany: vi.fn(async () => state.references), deleteMany: vi.fn(async () => ({ count: 0 })), createMany: vi.fn(async ({ data }: any) => { state.references.push(...data); return { count: data.length } }) }
  }
  const prisma = {
    ...tx,
    $transaction: vi.fn(async (callback: any) => {
      const snapshot = structuredClone(state)
      try { return await callback(tx) } catch (error) { state = snapshot; throw error }
    })
  }
  const richContent = {
    ...emptyRichContent(),
    nodes: [{ type: 'paragraph' as const, html: `<p style="text-align: center"><strong>保留排版</strong><img data-asset-id="asset-image" src="${state.assets[0].url}"/><video controls data-asset-id="asset-video" src="${state.assets[1].url}"></video></p>` }],
    assets: state.assets.map(asset => ({ assetId: asset.id, url: asset.url, version: '', hash: '' }))
  }
  const input = {
    app: { prisma } as any, actorId: 'admin', ownerType: 'vehicle' as const, ownerId: 'vehicle-new',
    sessionIds: state.sessions.map(session => session.id), richContent,
    save: vi.fn(async (_tx: any, content: any) => { const row = { id: 'vehicle-new', richContent: content, images: ['cover.png'] }; state.records.push(row); return row })
  }
  return { input, objects, move, prisma, tx, state: () => state }
}

beforeEach(() => mocks.createOssAssetMover.mockReset())

describe('车辆详情保存与媒体晋升', () => {
  it('保存结构化车辆图文和视频后可按正式地址重新打开', async () => {
    const f = fixture()
    const doc = parseRichContent({ ...f.input.richContent, nodes: [
      { type: 'paragraph', html: '<p><strong>保留排版</strong></p>' },
      { type: 'image', assetId: 'asset-image', alt: '车内' },
      { type: 'video', assetId: 'asset-video' }
    ] })
    const saved = await media.saveVehicleRichContentMedia({ ...f.input, richContent: doc })
    const reopened = normalizeRichContent(saved.richContent)
    expect(reopened.nodes).toEqual(doc.nodes)
    expect(reopened.assets.map(asset => asset.assetId)).toEqual(['asset-image', 'asset-video'])
    expect(reopened.assets.every(asset => asset.url.includes('/public/') && !asset.url.includes('/draft/'))).toBe(true)
  })

  it('archives article drafts under the title supplied at save, with shared image and video directory', async () => {
    const f = fixture()
    for (const session of f.state().sessions) session.domain = 'help'
    const saved = await media.saveVehicleRichContentMedia({ ...f.input, ownerType: 'help_article', ownerId: 'article-1', archiveTitle: '取车指南', sessionIds: undefined })
    expect(saved.richContent.assets.map((asset: { url: string }) => asset.url)).toEqual([
      'https://media.test/public/help/article-1/取车指南/image.png',
      'https://media.test/public/help/article-1/取车指南/video.mp4'
    ])
    expect(f.state().assets.map(asset => asset.objectKey)).toEqual([...f.objects])
    expect(f.tx.mediaAssetFolder.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ name: '取车指南' }) }))
  })

  it('promotes new gallery images at save and preserves the order and URL of reused photos', async () => {
    const f = fixture()
    Object.assign(f.state().sessions[0], { domain: 'vehicle-models', purpose: 'gallery' })
    const reused = 'https://media.test/public/media-library/existing/cover/photo.jpg'
    const images = await media.saveVehicleRichContentMedia({ ...f.input, ownerType: 'vehicle_model', ownerId: 'model-1', archiveTitle: '家庭版',
      galleryUrls: [reused, f.state().assets[0].url], sessionIds: undefined, richContent: emptyRichContent(), save: async (_tx, _content, gallery) => gallery })
    expect(images).toEqual([reused, 'https://media.test/public/vehicle-models/model-1/家庭版/image.png'])
    expect(f.move).toHaveBeenCalledTimes(1)
    expect(f.state().references).toContainEqual(expect.objectContaining({ field: 'images', purpose: 'gallery' }))
  })

  it('binds uploaded fee images and videos to the new fee and returns permanent URLs', async () => {
    const f = fixture()
    for (const session of f.state().sessions) session.domain = 'value-fees'
    const saved = await media.saveVehicleRichContentMedia({ ...f.input, ownerType: 'value_fee', ownerId: 'fee-1',
      richContent: { ...f.input.richContent, nodes: [{ type: 'image', assetId: 'asset-image' }, { type: 'video', assetId: 'asset-video' }] }
    })
    expect(f.state().references).toHaveLength(2)
    expect(f.state().references).toEqual(expect.arrayContaining([expect.objectContaining({ ownerId: 'fee-1', ownerType: 'value_fee', field: 'descriptionContent' })]))
    expect(saved.richContent.assets.every((asset: { url: string }) => asset.url.includes('/public/value-fees/fee-1/'))).toBe(true)
  })

  it.each(['vehicle', 'vehicle_model'] as const)('saves all fifty detail images and a separate video for %s', async ownerType => {
    const f = fixture()
    for (const session of f.state().sessions) session.domain = ownerType === 'vehicle' ? 'vehicles' : 'vehicle-models'
    const firstImage = f.state().assets[0]
    for (let index = 2; index <= 50; index++) {
      const objectKey = `public/draft/session-image/detail/image-${index}.png`
      f.state().assets.push({ ...firstImage, id: `asset-image-${index}`, filename: `image-${index}.png`, objectKey, path: objectKey, url: `https://media.test/${objectKey}` })
      f.objects.add(objectKey)
    }
    f.input.richContent.assets = f.state().assets.map(asset => ({ assetId: asset.id, url: asset.url, version: '', hash: '' }))
    f.input.richContent.nodes[0].html = `<p style="text-align: center"><strong>完整车辆详情</strong>${f.state().assets.map(asset => asset.mimeType.startsWith('image/')
      ? `<img data-asset-id="${asset.id}" src="${asset.url}"/>`
      : `<video controls data-asset-id="${asset.id}" src="${asset.url}"></video>`).join('')}</p>`

    const saved = await media.saveVehicleRichContentMedia({ ...f.input, ownerType })

    expect(saved.images).toEqual(['cover.png'])
    expect(saved.richContent.assets).toHaveLength(51)
    expect(saved.richContent.nodes[0].html.match(/<img\b/g)).toHaveLength(50)
    expect(saved.richContent.nodes[0].html).toContain('完整车辆详情')
    expect(saved.richContent.nodes[0].html).toContain('<video')
    expect(saved.richContent.nodes[0].html).not.toContain('/draft/')
    const domain = ownerType === 'vehicle' ? 'vehicles' : 'vehicle-models'
    expect(saved.richContent.assets.every((asset: any) => asset.url.startsWith(`https://media.test/public/${domain}/vehicle-new/`))).toBe(true)
    expect(f.state().references.filter(reference => reference.purpose === 'detail')).toHaveLength(50)
    expect(f.state().references.filter(reference => reference.purpose === 'video')).toHaveLength(1)
    expect(f.state().sessions.every(session => session.status === 'bound')).toBe(true)
  })

  it('saves stable image/video URLs, keeps formatting and leaves cover images independent', async () => {
    const f = fixture()
    const saved = await media.saveVehicleRichContentMedia(f.input)
    expect(saved.images).toEqual(['cover.png'])
    expect(saved.richContent.nodes[0].html).toContain('text-align: center')
    expect(saved.richContent.nodes[0].html).toContain('保留排版')
    expect(saved.richContent.nodes[0].html).not.toContain('/draft/')
    expect(saved.richContent.assets.map((asset: any) => asset.url)).toEqual([
      'https://media.test/public/vehicles/vehicle-new/detail/image.png',
      'https://media.test/public/vehicles/vehicle-new/video/video.mp4'
    ])
    expect(f.state().sessions.every(session => session.status === 'bound')).toBe(true)
    expect(f.state().references.map(ref => ref.field)).toEqual(['richContent', 'richContent'])
    expect(f.input.save.mock.calls[0][0]).toBe(f.tx)
  })

  it('rolls back all earlier sessions and moved objects when the later video fails', async () => {
    const f = fixture()
    const initial = structuredClone(f.state())
    const originalMove = f.move.getMockImplementation()!
    f.move.mockImplementation(async (from, to) => { if (from.includes('/video/')) throw new Error('视频迁移失败'); return originalMove(from, to) })
    await expect(media.saveVehicleRichContentMedia(f.input)).rejects.toThrow('视频迁移失败')
    expect(f.state()).toEqual(initial)
    expect([...f.objects].sort()).toEqual(initial.assets.map(asset => asset.objectKey).sort())
    expect(f.input.save).not.toHaveBeenCalled()
  })

  it('restores media and database state if the final business save fails', async () => {
    const f = fixture()
    const initial = structuredClone(f.state())
    f.input.save.mockImplementation(async () => { throw new Error('车辆保存失败') })
    await expect(media.saveVehicleRichContentMedia(f.input)).rejects.toThrow('车辆保存失败')
    expect(f.state()).toEqual(initial)
    expect([...f.objects].sort()).toEqual(initial.assets.map(asset => asset.objectKey).sort())
  })

  it('compensates a partially moved second session only once', async () => {
    const f = fixture()
    const extra = { ...f.state().assets[1], id: 'asset-video-second', filename: 'second.mp4', objectKey: 'public/draft/session-video/video/second.mp4', path: 'public/draft/session-video/video/second.mp4', url: 'https://media.test/public/draft/session-video/video/second.mp4' }
    f.state().assets.push(extra)
    f.objects.add(extra.objectKey)
    const initial = structuredClone(f.state())
    const originalMove = f.move.getMockImplementation()!
    f.move.mockImplementation(async (from, to) => { if (from === extra.objectKey) throw new Error('第二个视频迁移失败'); return originalMove(from, to) })
    await expect(media.saveVehicleRichContentMedia(f.input)).rejects.toThrow('第二个视频迁移失败')
    expect(f.state()).toEqual(initial)
    expect([...f.objects].sort()).toEqual(initial.assets.map(asset => asset.objectKey).sort())
    expect(f.input.save).not.toHaveBeenCalled()
  })

  it('rejects another administrator draft before moving objects or saving', async () => {
    const f = fixture()
    f.state().sessions[1].createdBy = 'other-admin'
    await expect(media.saveVehicleRichContentMedia(f.input)).rejects.toThrow('不属于当前管理员')
    expect(f.move).not.toHaveBeenCalled()
    expect(f.input.save).not.toHaveBeenCalled()
  })

  it('rejects draft content whose upload sessions were omitted', async () => {
    const f = fixture()
    f.input.sessionIds = []
    await expect(media.saveVehicleRichContentMedia(f.input)).rejects.toThrow('上传会话')
    expect(f.move).not.toHaveBeenCalled()
    expect(f.input.save).not.toHaveBeenCalled()
  })

  it('can retry saving the same image and video after a failed business save', async () => {
    const f = fixture()
    f.input.save.mockRejectedValueOnce(new Error('保存失败'))
    await expect(media.saveVehicleRichContentMedia(f.input)).rejects.toThrow('保存失败')
    await media.saveVehicleRichContentMedia(f.input)
    expect(f.state().records).toHaveLength(1)
    expect(f.state().sessions.every(session => session.status === 'bound')).toBe(true)
  })

  it('rewrites stale draft URLs on a retry without moving already bound media', async () => {
    const f = fixture()
    await media.saveVehicleRichContentMedia(f.input)
    f.move.mockClear()
    const saved = await media.saveVehicleRichContentMedia(f.input)
    expect(saved.richContent.nodes[0].html).not.toContain('/draft/')
    expect(f.move).not.toHaveBeenCalled()
    expect(f.state().references).toHaveLength(2)
  })

  it('saves text-only content without requiring OSS', async () => {
    const f = fixture()
    f.input.sessionIds = []
    f.input.richContent = { ...emptyRichContent(), nodes: [{ type: 'paragraph', html: '<p>标题与颜色保留</p>' }], assets: [] }
    const saved = await media.saveVehicleRichContentMedia(f.input)
    expect(saved.richContent).toEqual(f.input.richContent)
    expect(mocks.createOssAssetMover).not.toHaveBeenCalled()
  })

  it.each([
    '<img src=https://media.test/public/draft/session/detail/a.png>',
    '<img src="https://media.test/public&#47;draft&#47;session/detail/a.png">',
    '<video src="https://media.test/public%2Fdraft%2Fsession/video/a.mp4"></video>'
  ])('rejects untracked draft URLs in raw HTML: %s', async html => {
    const f = fixture()
    f.input.sessionIds = []
    f.input.richContent = { ...emptyRichContent(), nodes: [{ type: 'paragraph', html }], assets: [] }
    await expect(media.saveVehicleRichContentMedia(f.input)).rejects.toThrow('草稿媒体')
    expect(f.input.save).not.toHaveBeenCalled()
  })
})
