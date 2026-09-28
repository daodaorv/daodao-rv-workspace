import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let originalPermissions: unknown = null

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const role = await prisma.adminRolePermission.findUnique({ where: { roleCode: 'pc_admin' } })
  originalPermissions = role?.permissions ?? null
  const permissions = Array.isArray(role?.permissions) ? [...role.permissions, 'content.page_decoration.manage'] : ['content.page_decoration.manage']
  await prisma.adminRolePermission.upsert({ where: { roleCode: 'pc_admin' }, update: { permissions }, create: { roleCode: 'pc_admin', roleName: 'PC管理员', roleType: 'admin', permissions } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  adminToken = login.json().data.token
})

afterAll(async () => { await prisma.adminRolePermission.update({ where: { roleCode: 'pc_admin' }, data: { permissions: originalPermissions as any } }).catch(() => undefined); await app.close() })

describe('media library API contract', () => {
  it('lists local assets and exposes OSS configuration state', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const assets = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/assets?page=1&pageSize=10', headers })
    expect(assets.statusCode).toBe(200)
    expect(assets.json()).toMatchObject({ code: 0, data: { items: expect.any(Array), pagination: expect.objectContaining({ current: 1 }) } })
    const oss = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/oss/objects?prefix=', headers })
    expect(oss.statusCode).toBe(200)
    expect(oss.json()).toMatchObject({ code: 0, data: { configured: expect.any(Boolean), items: expect.any(Array) } })
    const directories = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/directories?prefix=', headers })
    expect(directories.statusCode).toBe(200)
    expect(directories.json()).toMatchObject({ code: 0, data: { prefix: '', folders: expect.any(Array), items: expect.any(Array), pagination: expect.objectContaining({ current: 1 }) } })
  })

  it('rejects deletion of a missing asset without mutating data', async () => {
    const response = await app.inject({ method: 'DELETE', url: '/api/admin/v1/media-library/assets/not-found-asset', headers: { authorization: `Bearer ${adminToken}` } })
    expect(response.statusCode).toBe(404)
    expect(response.json()).toMatchObject({ code: 404 })
  })

  it('keeps empty folders visible and rejects duplicate names', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const name = `契约测试文件夹-${Date.now()}`
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/media-library/folders', headers, payload: { name } })
    expect(created.statusCode).toBe(200)
    const folderId = created.json().data.id as string
    try {
      const listed = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/folders', headers })
      expect(listed.statusCode).toBe(200)
      expect(listed.json().data).toEqual(expect.arrayContaining([expect.objectContaining({ id: folderId, name })]))
      const duplicate = await app.inject({ method: 'POST', url: '/api/admin/v1/media-library/folders', headers, payload: { name } })
      expect(duplicate.statusCode).toBe(409)
      expect(duplicate.json()).toMatchObject({ code: 409, message: '文件夹已存在' })
    } finally {
      await prisma.mediaAssetFolder.delete({ where: { id: folderId } })
    }
  })
})
