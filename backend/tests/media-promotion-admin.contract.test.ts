import Fastify from 'fastify'
import { describe, expect, it, vi } from 'vitest'
import { ZodError } from 'zod'
import { registerAdminMediaLibraryRoutes } from '../src/routes/admin-media-library.js'
import { retryMediaPromotionJob } from '../src/services/media-promotion-service.js'

vi.mock('../src/services/media-promotion-service.js', () => ({
  retryMediaPromotionJob: vi.fn(async () => undefined)
}))

function buildApp(input: { roles: Array<{ id: number; code: string; name: string; type: string }>; jobs?: unknown[]; total?: number }) {
  const app = Fastify()
  app.decorate('authenticate', async (request: any) => {
    request.user = { sub: 'operator-1', phone: '13800000000', userType: 'staff', staffScope: 'headquarters', status: 'active', roles: [] }
  })
  app.decorate('prisma', {
    account: { findUnique: vi.fn(async () => ({ userType: 'staff', staffScope: 'headquarters', status: 'active', roles: input.roles, adminStoreId: null, adminOrganizationId: null })) },
    adminRolePermission: { findMany: vi.fn(async () => [{ roleCode: 'content_admin', permissions: ['content.page_decoration.manage'] }, { roleCode: 'pc_admin', permissions: ['content.page_decoration.manage'] }]) },
    mediaPromotionJob: {
      findMany: vi.fn(async () => input.jobs ?? []),
      count: vi.fn(async () => input.total ?? (input.jobs?.length ?? 0)),
      findUniqueOrThrow: vi.fn(async () => input.jobs?.[0] ?? { id: 'job-1', status: 'pending' })
    },
    adminAuditLog: { create: vi.fn(async () => undefined), findMany: vi.fn(async () => []) },
    systemConfig: { findUnique: vi.fn(async () => null) }
  } as any)
  app.setErrorHandler((error, _request, reply) => {
    const statusCode = error instanceof ZodError ? 400 : 500
    return reply.status(statusCode).send({ code: statusCode, message: '请求参数不符合要求', data: null })
  })
  return app
}

describe('媒体晋升任务管理接口', () => {
  it('allows platform administrators to list tasks with pagination', async () => {
    const app = buildApp({
      roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }],
      jobs: [{ id: 'job-1', ownerType: 'community_post', ownerId: 'post-1', status: 'failed', attempts: 8, nextAttemptAt: null, leaseUntil: null, createdAt: new Date(), updatedAt: new Date() }],
      total: 1
    })
    await registerAdminMediaLibraryRoutes(app)
    await app.ready()
    try {
      const response = await app.inject({ method: 'GET', url: '/v1/media-library/promotions?status=failed&page=1&pageSize=20', headers: { authorization: 'Bearer synthetic' } })
      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({ code: 0, data: { items: [{ id: 'job-1', status: 'failed' }], pagination: { total: 1, pages: 1 } } })
    } finally {
      await app.close()
    }
  })

  it('rejects non-platform administrators before reading promotion tasks', async () => {
    const app = buildApp({ roles: [{ id: 2, code: 'content_admin', name: '内容管理员', type: 'admin' }], jobs: [] })
    await registerAdminMediaLibraryRoutes(app)
    await app.ready()
    try {
      const response = await app.inject({ method: 'GET', url: '/v1/media-library/promotions', headers: { authorization: 'Bearer synthetic' } })
      expect(response.statusCode).toBe(403)
      expect(response.json().message).toContain('平台管理员')
      expect((app.prisma as any).mediaPromotionJob.findMany).not.toHaveBeenCalled()
    } finally {
      await app.close()
    }
  })

  it('allows platform administrators to retry a failed task and returns the refreshed task', async () => {
    const app = buildApp({
      roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }],
      jobs: [{ id: 'job-1', ownerType: 'community_post', ownerId: 'post-1', status: 'pending', attempts: 1 }]
    })
    await registerAdminMediaLibraryRoutes(app)
    await app.ready()
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/media-library/promotions/job-1/retry',
        headers: { authorization: 'Bearer synthetic' },
        payload: { reason: '确认 OSS 已恢复，重新处理' }
      })
      expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({ code: 0, data: { id: 'job-1', status: 'pending' } })
      expect(retryMediaPromotionJob).toHaveBeenCalledWith(expect.anything(), {
        jobId: 'job-1',
        actorId: 'operator-1',
        actorPhone: '13800000000',
        reason: '确认 OSS 已恢复，重新处理'
      })
    } finally {
      await app.close()
    }
  })

  it('rejects retry requests from non-platform administrators before invoking the service', async () => {
    vi.mocked(retryMediaPromotionJob).mockClear()
    const app = buildApp({ roles: [{ id: 2, code: 'content_admin', name: '内容管理员', type: 'admin' }] })
    await registerAdminMediaLibraryRoutes(app)
    await app.ready()
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/media-library/promotions/job-1/retry',
        headers: { authorization: 'Bearer synthetic' },
        payload: { reason: '尝试重试' }
      })
      expect(response.statusCode).toBe(403)
      expect(response.json().message).toContain('平台管理员')
      expect(retryMediaPromotionJob).not.toHaveBeenCalled()
    } finally {
      await app.close()
    }
  })

  it('requires a meaningful retry reason', async () => {
    const app = buildApp({ roles: [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }] })
    await registerAdminMediaLibraryRoutes(app)
    await app.ready()
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/media-library/promotions/job-1/retry',
        headers: { authorization: 'Bearer synthetic' },
        payload: { reason: 'x' }
      })
      expect(response.statusCode).toBe(400)
      expect(retryMediaPromotionJob).not.toHaveBeenCalled()
    } finally {
      await app.close()
    }
  })
})
