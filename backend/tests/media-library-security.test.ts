import Fastify from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { registerAdminMediaLibraryRoutes } from '../src/routes/admin-media-library.js'

describe('media library private asset administration', () => {
  it('keeps content managers from mutating or auditing private assets', async () => {
    const asset = { id: 'private-asset', objectKey: 'private/users/account-1/driver-license/front.jpg', path: 'private/users/account-1/driver-license/front.jpg', storageProvider: 'oss', mirrorStatus: 'synced', references: [] }
    const app = Fastify()
    const fileAsset = {
      findUnique: vi.fn(async () => asset),
      update: vi.fn(async () => { throw new Error('private asset must not be updated') })
    }
    app.decorate('authenticate', async (request: any) => { request.user = { sub: 'content-user', phone: '13800000000', userType: 'staff', staffScope: 'headquarters', status: 'active', roles: [] } })
    app.decorate('prisma', {
      account: { findUnique: async () => ({ userType: 'staff', staffScope: 'headquarters', status: 'active', roles: [{ id: 1, code: 'content_admin', name: '内容管理员', type: 'admin' }], adminStoreId: null, adminOrganizationId: null }) },
      adminRolePermission: { findMany: async () => [{ roleCode: 'content_admin', permissions: ['content.page_decoration.manage'] }] },
      adminAuditLog: { create: async () => undefined, findMany: async () => [] },
      fileAsset,
      mediaAssetFolder: { findUnique: async () => ({ id: 'folder-1' }) },
      systemConfig: { findUnique: async () => null }
    } as any)
    await registerAdminMediaLibraryRoutes(app)
    await app.ready()
    try {
      const headers = { authorization: 'Bearer synthetic' }
      for (const response of [
        await app.inject({ method: 'PATCH', url: '/v1/media-library/assets/private-asset/folder', headers, payload: { folderId: 'folder-1' } }),
        await app.inject({ method: 'POST', url: '/v1/media-library/assets/private-asset/sync', headers }),
        await app.inject({ method: 'DELETE', url: '/v1/media-library/assets/private-asset', headers }),
        await app.inject({ method: 'GET', url: '/v1/media-library/cleanup/audit', headers })
      ]) {
        expect(response.statusCode).toBe(403)
      }
      expect(fileAsset.update).not.toHaveBeenCalled()
    } finally {
      await app.close()
    }
  })

  it('keeps content managers from inspecting the private cleanup queue', async () => {
    const app = Fastify()
    app.decorate('authenticate', async (request: any) => { request.user = { sub: 'content-user', phone: '13800000000', userType: 'staff', staffScope: 'headquarters', status: 'active', roles: [] } })
    app.decorate('prisma', {
      account: { findUnique: async () => ({ userType: 'staff', staffScope: 'headquarters', status: 'active', roles: [{ id: 1, code: 'content_admin', name: '内容管理员', type: 'admin' }], adminStoreId: null, adminOrganizationId: null }) },
      adminRolePermission: { findMany: async () => [{ roleCode: 'content_admin', permissions: ['content.page_decoration.manage'] }] },
      adminAuditLog: { create: async () => undefined, findMany: async () => [] },
      systemConfig: { findUnique: async () => null }
    } as any)
    await registerAdminMediaLibraryRoutes(app)
    await app.ready()
    try {
      const response = await app.inject({ method: 'POST', url: '/v1/media-library/cleanup', headers: { authorization: 'Bearer synthetic' }, payload: { dryRun: true } })
      expect(response.statusCode).toBe(403)
      expect(response.json().message).toContain('平台管理员')
    } finally {
      await app.close()
    }
  })
})
