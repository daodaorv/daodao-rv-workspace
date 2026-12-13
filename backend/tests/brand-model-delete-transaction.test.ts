import Fastify from 'fastify'
import { expect, it } from 'vitest'
import { registerAdminBrandModelRoutes } from '../src/routes/admin-brand-models.js'

it('rolls back the profile references when deleting the profile fails', async () => {
  const originalReferences = [
    { ownerType: 'brand_model_profile', ownerId: 'profile-1' },
    { ownerType: 'vehicle_model', ownerId: 'profile-1' },
    { ownerType: 'other', ownerId: 'profile-1' }
  ]
  let references = structuredClone(originalReferences)
  const profile = { id: 'profile-1' }
  let referenceDeletionReached = false
  let profileDeletionReached = false
  let referencesAtProfileDeletion: typeof originalReferences = []
  const tx = {
    $queryRaw: async () => [profile],
    brandModelProfile: {
      findUnique: async () => profile,
      delete: async () => {
        profileDeletionReached = true
        referencesAtProfileDeletion = structuredClone(references)
        throw new Error('模拟模板删除失败')
      }
    },
    vehicle: { count: async () => 0 },
    salesListing: { count: async () => 0 },
    salesTransactionOrder: { count: async () => 0 },
    fileAssetReference: {
      deleteMany: async ({ where }: { where: { ownerId: string; ownerType: { in: string[] } } }) => {
        referenceDeletionReached = true
        references = references.filter(ref => ref.ownerId !== where.ownerId || !where.ownerType.in.includes(ref.ownerType))
        return { count: 2 }
      }
    }
  }
  const app = Fastify()
  // Only the transaction client exposes mutation methods. Using the outer client
  // would fail before reaching the deliberate database failure below.
  app.decorate('prisma', {
    account: { findFirst: async () => ({ staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] }) },
    adminRolePermission: { findMany: async () => [] },
    $transaction: async (operation: (client: typeof tx) => Promise<unknown>) => {
      const snapshot = structuredClone(references)
      try { return await operation(tx) }
      catch (error) { references = snapshot; throw error }
    }
  } as any)
  app.decorate('authenticate', async (request: any) => {
    request.user = { sub: 'admin-1', userType: 'staff', staffScope: 'headquarters', status: 'active' }
  })
  try {
    await registerAdminBrandModelRoutes(app)
    const response = await app.inject({ method: 'DELETE', url: '/v1/brand-models/profile-1' })
    expect(response.statusCode).toBe(500)
    expect(referenceDeletionReached).toBe(true)
    expect(profileDeletionReached).toBe(true)
    expect(referencesAtProfileDeletion).toEqual([{ ownerType: 'other', ownerId: 'profile-1' }])
    expect(references).toEqual(originalReferences)
    expect(profile).toEqual({ id: 'profile-1' })
  } finally { await app.close() }
})
