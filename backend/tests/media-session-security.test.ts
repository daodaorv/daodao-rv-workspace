import Fastify from 'fastify'
import { describe, it, expect, vi } from 'vitest'
import { registerMediaUploadSessionRoutes } from '../src/routes/v1/media-upload-sessions.js'
import { registerMediaAssetRoutes } from '../src/routes/v1/media-assets.js'

vi.mock('../src/services/oss-config-service.js', async () => {
  const fixtures = await import('./fixtures/oss-config-mock.js')
  return {
    ...fixtures,
    resolveOssConfig: async () => ({ ...fixtures.testOssConfig, enabled: false })
  }
})

async function makeApp(userType = 'customer', asset?: object) {
  const app = Fastify()
  app.decorate('authenticate', async (request: any) => { request.user = { sub: 'alice', userType, sessionId: 'current-session' } })
  app.decorate('prisma', {
    mediaUploadSession: { create: async ({ data }: any) => ({ ...data, id: 'session1' }), findUnique: async () => ({ id: 'session1', createdBy: 'alice', status: 'draft', assets: [] }) },
    fileAsset: { findUnique: async () => asset },
    account: { findUnique: async () => null },
    systemConfig: { findUnique: async () => null },
    adminRolePermission: { findMany: async () => [] },
    adminAuditLog: { create: async () => undefined },
    fulfillmentTask: { findUnique: async () => null }
  } as any)
  await registerMediaUploadSessionRoutes(app)
  await registerMediaAssetRoutes(app)
  return app
}

describe('media session authorization', () => {
  it('rejects a customer creating public financial media', async () => {
    const app = await makeApp()
    try {
      const result = await app.inject({ method: 'POST', url: '/v1/media-upload-sessions', payload: { domain: 'finance', purpose: 'transfer-proof', visibility: 'public' } })
      expect(result.statusCode).toBe(403)
    } finally { await app.close() }
  })
  it('rejects public community uploads and accepts only private unbound drafts', async () => {
    let created: any
    const app = await makeApp()
    ;(app as any).prisma.mediaUploadSession.create = async ({ data }: any) => { created = data; return { ...data, id: 'session1' } }
    try {
      const result = await app.inject({ method: 'POST', url: '/v1/media-upload-sessions', payload: { domain: 'community', purpose: 'gallery', visibility: 'public', entity: { type: 'community_post', id: 'post_1' } } })
      expect(result.statusCode).toBe(400)
      expect(created).toBeUndefined()
      const draft=await app.inject({method:'POST',url:'/v1/media-upload-sessions',payload:{domain:'community',purpose:'gallery',visibility:'private'}})
      expect(draft.statusCode).toBe(200)
      expect(created.visibility).toBe('private')
    } finally { await app.close() }
  })
  it('rejects a draft entity declared for another media domain', async () => {
    const app = await makeApp()
    try {
      const result = await app.inject({ method: 'POST', url: '/v1/media-upload-sessions', payload: { domain: 'community', purpose: 'gallery', visibility: 'public', entity: { type: 'tour', id: 'tour_1' } } })
      expect(result.statusCode).toBe(400)
    } finally { await app.close() }
  })
  it('does not expose client-controlled business binding', async () => {
    const app = await makeApp()
    try {
      const result = await app.inject({ method: 'POST', url: '/v1/media-upload-sessions/session1/bind', payload: { ownerType: 'users', ownerId: 'bob', field: 'identity' } })
      expect(result.statusCode).toBe(404)
    } finally { await app.close() }
  })
  it('does not let any PC account read another user private document', async () => {
    const app = await makeApp('pc_admin', { uploadedBy: 'bob', objectKey: 'private/users/bob/identity/x.jpg', references: [], storageProvider: 'oss' })
    try { expect((await app.inject('/v1/media-assets/asset1/content')).statusCode).toBe(403) }
    finally { await app.close() }
  })
  it('does not treat arbitrary ownerId references as user ownership', async () => {
    const app = await makeApp('customer', { uploadedBy: 'bob', objectKey: 'private/finance/record/settlement/x.jpg', references: [{ ownerType: 'finance', ownerId: 'alice' }], storageProvider: 'oss' })
    try { expect((await app.inject('/v1/media-assets/asset1/content')).statusCode).toBe(403) }
    finally { await app.close() }
  })
  it('allows another PC admin with fulfillment permission to read task-scoped media', async () => {
    const app = await makeApp('staff', {
      id: 'asset1',
      uploadedBy: 'mobile-operator',
      objectKey: 'private/fulfillment/task1/evidence/photo.jpg',
      references: [{ ownerType: 'fulfillment_task', ownerId: 'task1', purpose: 'evidence', visibility: 'private' }],
      completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null },
      storageProvider: 'oss'
    })
    ;(app as any).prisma.session = { findFirst: async () => ({ currentStoreId: null, account: { staffStores: [{ storeId: null }] } }) }
    ;(app as any).prisma.account.findUnique = async () => ({ userType: 'staff', status: 'active', staffScope: 'headquarters', roles: [{ id: 1, code: 'pc_admin', name: 'PC管理员', type: 'admin' }], adminStoreId: null, adminOrganizationId: null })
    ;(app as any).prisma.adminRolePermission.findMany = async () => [{ roleCode: 'pc_admin', roleName: 'PC管理员', roleType: 'admin', permissions: ['fulfillment.dispatch'] }]
    ;(app as any).prisma.fulfillmentTask.findUnique = async () => ({ id: 'task1', taskType: 'pickup', completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null }, order: { pickupStoreId: 'store-1', returnStoreId: 'store-2' }, hostingOwnerCarApplication: null })
    try {
      // Authorization succeeds; the test environment has no usable OSS configuration.
      expect((await app.inject('/v1/media-assets/asset1/content')).statusCode).toBe(503)
    } finally { await app.close() }
  })
  it('denies a store-scoped PC admin reading another store task media', async () => {
    const app = await makeApp('staff', {
      id: 'asset1',
      uploadedBy: 'mobile-operator',
      objectKey: 'private/fulfillment/task1/evidence/photo.jpg',
      references: [{ ownerType: 'fulfillment_task', ownerId: 'task1', purpose: 'evidence', visibility: 'private' }],
      completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null },
      storageProvider: 'oss'
    })
    ;(app as any).prisma.session = { findFirst: async () => ({ currentStoreId: 'store-2', account: { staffStores: [{ storeId: 'store-2' }] } }) }
    ;(app as any).prisma.account.findUnique = async () => ({ userType: 'staff', status: 'active', staffScope: 'store', roles: [{ id: 2, code: 'store_operator', name: '门店运营', type: 'admin' }], adminStoreId: null, adminOrganizationId: null })
    ;(app as any).prisma.adminRolePermission.findMany = async () => [{ roleCode: 'store_operator', roleName: '门店运营', roleType: 'admin', permissions: ['fulfillment.dispatch'] }]
    ;(app as any).prisma.fulfillmentTask.findUnique = async () => ({ id: 'task1', taskType: 'pickup', completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null }, order: { pickupStoreId: 'store-1', returnStoreId: 'store-2' }, hostingOwnerCarApplication: null })
    try {
      expect((await app.inject('/v1/media-assets/asset1/content')).statusCode).toBe(403)
    } finally { await app.close() }
  })
  it('allows a store-scoped PC admin when the fulfillment task store and city match', async () => {
    const app = await makeApp('staff', {
      id: 'asset1',
      uploadedBy: 'mobile-operator',
      objectKey: 'private/fulfillment/task1/evidence/photo.jpg',
      references: [{ ownerType: 'fulfillment_task', ownerId: 'task1', purpose: 'evidence', visibility: 'private' }],
      completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null },
      storageProvider: 'oss'
    })
    ;(app as any).prisma.session = { findFirst: async () => ({ currentStoreId: 'store-1', account: { staffStores: [{ storeId: 'store-1' }] } }) }
    ;(app as any).prisma.account.findUnique = async () => ({ userType: 'staff', status: 'active', staffScope: 'store', roles: [{ id: 2, code: 'store_operator', name: '门店运营', type: 'admin' }], adminStoreId: null, adminOrganizationId: 'city-1' })
    ;(app as any).prisma.adminRolePermission.findMany = async () => [{ roleCode: 'store_operator', roleName: '门店运营', roleType: 'admin', permissions: ['fulfillment.dispatch'] }]
    ;(app as any).prisma.fulfillmentTask.findUnique = async () => ({ id: 'task1', taskType: 'pickup', completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null }, order: { pickupStoreId: 'store-1', returnStoreId: 'store-2', pickupStore: { cityId: 'city-1' }, returnStore: { cityId: 'city-2' } }, hostingOwnerCarApplication: null, cooperationService: null, serviceWorkOrder: null })
    try {
      expect((await app.inject('/v1/media-assets/asset1/content')).statusCode).toBe(503)
    } finally { await app.close() }
  })
  it('denies a store-scoped PC admin when the fulfillment task city is outside scope', async () => {
    const app = await makeApp('staff', {
      id: 'asset1',
      uploadedBy: 'mobile-operator',
      objectKey: 'private/fulfillment/task1/evidence/photo.jpg',
      references: [{ ownerType: 'fulfillment_task', ownerId: 'task1', purpose: 'evidence', visibility: 'private' }],
      completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null },
      storageProvider: 'oss'
    })
    ;(app as any).prisma.session = { findFirst: async () => ({ currentStoreId: 'store-1', account: { staffStores: [{ storeId: 'store-1' }] } }) }
    ;(app as any).prisma.account.findUnique = async () => ({ userType: 'staff', status: 'active', staffScope: 'store', roles: [{ id: 2, code: 'store_operator', name: '门店运营', type: 'admin' }], adminStoreId: null, adminOrganizationId: 'city-2' })
    ;(app as any).prisma.adminRolePermission.findMany = async () => [{ roleCode: 'store_operator', roleName: '门店运营', roleType: 'admin', permissions: ['fulfillment.dispatch'] }]
    ;(app as any).prisma.fulfillmentTask.findUnique = async () => ({ id: 'task1', taskType: 'pickup', completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null }, order: { pickupStoreId: 'store-1', returnStoreId: 'store-2', pickupStore: { cityId: 'city-1' }, returnStore: { cityId: 'city-2' } }, hostingOwnerCarApplication: null, cooperationService: null, serviceWorkOrder: null })
    try {
      expect((await app.inject('/v1/media-assets/asset1/content')).statusCode).toBe(403)
    } finally { await app.close() }
  })
  it('uses the linked hosting application store and city for fulfillment media scope', async () => {
    const app = await makeApp('staff', {
      id: 'asset1',
      uploadedBy: 'mobile-operator',
      objectKey: 'private/fulfillment/task1/evidence/photo.jpg',
      references: [{ ownerType: 'fulfillment_task', ownerId: 'task1', purpose: 'evidence', visibility: 'private' }],
      completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null },
      storageProvider: 'oss'
    })
    ;(app as any).prisma.session = { findFirst: async () => ({ currentStoreId: 'store-hosting', account: { staffStores: [{ storeId: 'store-hosting' }] } }) }
    ;(app as any).prisma.account.findUnique = async () => ({ userType: 'staff', status: 'active', staffScope: 'store', roles: [{ id: 2, code: 'store_operator', name: '门店运营', type: 'admin' }], adminStoreId: null, adminOrganizationId: 'city-hosting' })
    ;(app as any).prisma.adminRolePermission.findMany = async () => [{ roleCode: 'store_operator', roleName: '门店运营', roleType: 'admin', permissions: ['fulfillment.dispatch'] }]
    ;(app as any).prisma.fulfillmentTask.findUnique = async () => ({ id: 'task1', taskType: 'hosting_review', completionResult: { attachments: ['asset1'], issueReports: [], checklist: [], assetIntake: null }, order: null, hostingOwnerCarApplication: { id: 'application1', storeId: 'store-hosting', cityId: 'city-hosting' }, cooperationService: null, serviceWorkOrder: null })
    try {
      expect((await app.inject('/v1/media-assets/asset1/content')).statusCode).toBe(503)
    } finally { await app.close() }
  })
})
