import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
let app: Awaited<ReturnType<typeof createApp>>
let token: string
beforeAll(async () => {
  app = await createApp()
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  token = response.json().data.token
})
afterAll(async () => { await app.close() })

async function uploadDraft(endpoint: string) {
  const headers = { authorization: `Bearer ${token}` }
  return app.inject({ method: 'POST', url: endpoint, headers: { ...headers, 'content-type': 'multipart/form-data; boundary=photo' }, payload: Buffer.concat([
      Buffer.from('--photo\r\nContent-Disposition: form-data; name="file"; filename="cover.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'), Buffer.from([255,216,255,217]), Buffer.from('\r\n--photo--\r\n')
    ]) })
}

describe('运营页面草稿归档', () => {
  it('上传草稿、保存失败补偿、重试归档；另一营地复用原图', async () => {
    const base = '/api/admin/v1/campsites'
    const headers = { authorization: `Bearer ${token}` }
    const draft = await uploadDraft(base + '/assets/draft')
    expect(draft.statusCode, draft.body).toBe(200)
    const { assetId, url } = draft.json().data
    const form = { name: '青海湖测试营地', type: '湖畔', address: '湖边路', latitude: 31, longitude: 121, coverImage: url, minPrice: 200, description: '测试' }
    const save = (data: Record<string,unknown>) => app.inject({ method: 'POST', url: base, headers, payload: { ...form, ...data } })
    const failed = await save({ id: 'camp-draft-save', responsibleStoreId: 'missing-store' })
    expect(failed.statusCode).toBe(400)
    const original = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } })
    expect(original.folderId).toBeNull()
    expect(memoryOss.has(original.objectKey!)).toBe(true)
    const store = await prisma.store.findFirstOrThrow({ where: { status: 'active' } })
    const saved = await save({ id: 'camp-draft-save', responsibleStoreId: store.id })
    expect(saved.statusCode, saved.body).toBe(200)
    const asset = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId }, include: { folder: true } })
    expect(asset.folder?.name).toBe(form.name)
    expect(asset.objectKey).toContain('/青海湖测试营地/')
    expect(memoryOss.has(asset.objectKey!)).toBe(true)
    expect(memoryOss.has(original.objectKey!)).toBe(false)
    const reused = await save({ id: 'camp-draft-reuse', name: '复用素材营地', responsibleStoreId: store.id, coverImage: asset.url })
    expect(reused.statusCode, reused.body).toBe(200)
    const stable = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } })
    expect(stable.folderId).toBe(asset.folderId)
    expect(stable.objectKey).toBe(asset.objectKey)
    expect(await prisma.fileAssetReference.count({ where: { assetId, ownerId: 'camp-draft-reuse' } })).toBeGreaterThan(0)
  })
  it('旅游线路新建时按线路名称归档封面', async () => {
    const base = '/api/admin/v1/tours'
    const draft = await uploadDraft(base + '/assets/draft')
    expect(draft.statusCode, draft.body).toBe(200)
    const { assetId, url } = draft.json().data
    const saved = await app.inject({ method: 'POST', url: base, headers: { authorization: `Bearer ${token}` }, payload: { title: '环湖线路测试', destination: '青海湖', coverImage: url, images: [url], days: 3, minPeople: 1, maxPeople: 5, pricePerPerson: 400, childPrice: 100 } })
    expect(saved.statusCode, saved.body).toBe(200)
    const asset = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId }, include: { folder: true } })
    expect(asset.folder?.name).toBe('环湖线路测试')
    expect(saved.json().data.coverImage).toBe(asset.url)
  })

  it('须知保存草稿并持久化引用，移除章节后解除引用', async () => {
    const base = '/api/v1/rules/rental'
    const draft = await uploadDraft(base + '/assets/draft')
    expect(draft.statusCode, draft.body).toBe(200)
    const { assetId, url } = draft.json().data
    const section = { id: 'before-pickup', title: '取车前须知', images: [url], richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'image', assetId }], assets: [{ assetId, url, version: '', hash: '' }] } }
    const save = (sections: unknown[]) => app.inject({ method: 'PUT', url: base, headers: { authorization: `Bearer ${token}` }, payload: { productType: 'vehicle', version: '1', sections } })
    const original = (await app.inject({ method: 'GET', url: base + '?productType=vehicle' })).json().data
    try {
      const saved = await save([section])
      expect(saved.statusCode, saved.body).toBe(200)
      expect(saved.json().data.sections[0].richContent.assets[0].url).toContain('/取车前须知/')
      expect(await prisma.fileAssetReference.count({ where: { assetId } })).toBe(1)
      expect((await save([])).statusCode).toBe(200)
      expect(await prisma.fileAssetReference.count({ where: { assetId } })).toBe(0)
    } finally {
      const restored = await app.inject({ method: 'PUT', url: base, headers: { authorization: `Bearer ${token}` }, payload: { productType: 'vehicle', version: original.version, sections: original.sections } })
      expect(restored.statusCode, restored.body).toBe(200)
    }
  })
})
