import Fastify, { type FastifyInstance } from 'fastify'
import { describe, expect, it, afterEach } from 'vitest'
import { buildBrandModelImages, registerAdminBrandModelRoutes } from '../src/routes/admin-brand-models.js'

type Profile = { id: string; brand: string; model: string; images: unknown }

function buildMemoryApp(seed: { profiles?: Profile[]; vehicleProfileIds?: readonly string[]; salesListingProfileIds?: readonly string[]; salesOrderProfileIds?: readonly string[]; refs?: Array<{ ownerType: string; ownerId: string }> } = {}) {
  const profiles = new Map((seed.profiles ?? [{ id: 'p-1', brand: '测试品牌', model: '测试型号', images: ['cover.jpg', 'gallery.jpg'] }]).map(profile => [profile.id, structuredClone(profile)]))
  const vehicleProfileIds = [...(seed.vehicleProfileIds ?? [])]
  const salesListingProfileIds = [...(seed.salesListingProfileIds ?? [])]
  const salesOrderProfileIds = [...(seed.salesOrderProfileIds ?? [])]
  const refs = [...(seed.refs ?? [{ ownerType: 'brand_model_profile', ownerId: 'p-1' }, { ownerType: 'vehicle_model', ownerId: 'p-1' }, { ownerType: 'other', ownerId: 'p-1' }])]
  const prisma = {
    account: { findFirst: async () => ({ staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] }) },
    adminRolePermission: { findMany: async () => [] },
    $queryRaw: async () => [],
    $transaction: async <T>(fn: (tx: any) => Promise<T>) => fn(prisma),
    brandModelProfile: {
      findMany: async () => [...profiles.values()],
      count: async () => profiles.size,
      findUnique: async ({ where: { id } }: any) => profiles.get(id) ?? null,
      findUniqueOrThrow: async ({ where: { id } }: any) => {
        const value = profiles.get(id)
        if (!value) throw new Error('not found')
        return value
      },
      update: async ({ where: { id }, data }: any) => { const value = { ...profiles.get(id)!, ...data }; profiles.set(id, value); return value },
      delete: async ({ where: { id } }: any) => { const value = profiles.get(id)!; profiles.delete(id); return value }
    },
    vehicle: {
      count: async ({ where: { brandModelProfileId } }: any) => vehicleProfileIds.filter(value => value === brandModelProfileId).length
    },
    salesListing: {
      count: async ({ where: { brandModelProfileId } }: any) => salesListingProfileIds.filter(value => value === brandModelProfileId).length
    },
    salesTransactionOrder: {
      count: async ({ where: { brandModelProfileId } }: any) => salesOrderProfileIds.filter(value => value === brandModelProfileId).length
    },
    mediaUploadSession: { findMany: async () => [] },
    fileAsset: { findMany: async () => [] },
    mediaDeletionObject: { findFirst: async () => null },
    fileAssetReference: {
      deleteMany: async ({ where }: any) => {
        const before = refs.length
        for (let index = refs.length - 1; index >= 0; index -= 1) {
          const ref = refs[index]
          if (ref.ownerId === where.ownerId && where.ownerType.in.includes(ref.ownerType)) refs.splice(index, 1)
        }
        return { count: before - refs.length }
      },
      count: async () => refs.length
    }
  }
  const app = Fastify()
  app.decorate('prisma', prisma as any)
  app.decorateRequest('user', null as any)
  app.decorate('authenticate', async (request: any) => {
    if (request.headers['x-test-auth'] !== 'ok') throw Object.assign(new Error('未登录'), { statusCode: 401 })
    request.user = { userType: request.headers['x-test-role'] === 'customer' ? 'customer' : 'staff', sub: 'admin-1' }
  })
  return { app, profiles, refs }
}

describe('品牌型号库删除与主图顺序', () => {
  let app: FastifyInstance
  afterEach(async () => { await app?.close() })

  it('returns 401/403/404 and deletes only references owned by the profile', async () => {
    ({ app } = buildMemoryApp())
    await registerAdminBrandModelRoutes(app)
    await app.ready()
    expect((await app.inject({ method: 'DELETE', url: '/v1/brand-models/p-1' })).statusCode).toBe(401)
    const forbidden = await app.inject({ method: 'DELETE', url: '/v1/brand-models/p-1', headers: { 'x-test-auth': 'ok', 'x-test-role': 'customer' } })
    expect(forbidden.statusCode).toBe(403)
    expect(forbidden.json().message).toBe('请使用员工账号')
    expect((await app.inject({ method: 'DELETE', url: '/v1/brand-models/missing', headers: { 'x-test-auth': 'ok' } })).statusCode).toBe(404)
    const result = await app.inject({ method: 'DELETE', url: '/v1/brand-models/p-1', headers: { 'x-test-auth': 'ok' } })
    expect(result.statusCode).toBe(200)
    await expect((app as any).prisma.brandModelProfile.findUnique({ where: { id: 'p-1' } })).resolves.toBeNull()
    await expect((app as any).prisma.fileAssetReference.count()).resolves.toBe(1)
  })

  it('rejects deletion when a vehicle still references the profile', async () => {
    ({ app } = buildMemoryApp({ vehicleProfileIds: ['p-1'] }))
    await registerAdminBrandModelRoutes(app)
    await app.ready()
    const result = await app.inject({ method: 'DELETE', url: '/v1/brand-models/p-1', headers: { 'x-test-auth': 'ok' } })
    expect(result.statusCode).toBe(409)
    await expect((app as any).prisma.brandModelProfile.findUnique({ where: { id: 'p-1' } })).resolves.not.toBeNull()
  })

  it.each([
    ['sales listing', { salesListingProfileIds: ['p-1'] }],
    ['sales order', { salesOrderProfileIds: ['p-1'] }]
  ] as const)('rejects deletion when a %s still references the profile', async (_label, seed) => {
    ({ app } = buildMemoryApp(seed))
    await registerAdminBrandModelRoutes(app)
    await app.ready()
    const result = await app.inject({ method: 'DELETE', url: '/v1/brand-models/p-1', headers: { 'x-test-auth': 'ok' } })
    expect(result.statusCode).toBe(409)
  })

  it('keeps images order so images[0] remains the primary image', async () => {
    ({ app } = buildMemoryApp())
    await registerAdminBrandModelRoutes(app)
    await app.ready()
    const result = await app.inject({ method: 'PATCH', url: '/v1/brand-models/p-1', headers: { 'x-test-auth': 'ok', 'content-type': 'application/json' }, payload: { images: ['gallery.jpg', 'cover.jpg'] } })
    expect(result.statusCode).toBe(200)
    await expect((app as any).prisma.brandModelProfile.findUnique({ where: { id: 'p-1' } })).resolves.toMatchObject({ images: ['gallery.jpg', 'cover.jpg'] })
  })

  it('puts a cover upload at images[0] and refuses gallery overflow', () => {
    expect(buildBrandModelImages(['old-cover.jpg', 'gallery.jpg'], 'new-cover.jpg', 'cover')).toEqual(['new-cover.jpg', 'old-cover.jpg', 'gallery.jpg'])
    expect(() => buildBrandModelImages(['1', '2', '3', '4', '5'], '6', 'gallery')).toThrowError('品牌车型图片最多 5 张，请先删除图片后再上传')
  })
})
