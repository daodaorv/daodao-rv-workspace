import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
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
  const permissions = Array.isArray(role?.permissions) ? [...role.permissions, 'content.page_decoration.manage', 'system.settings.manage'] : ['content.page_decoration.manage', 'system.settings.manage']
  await prisma.adminRolePermission.upsert({ where: { roleCode: 'pc_admin' }, update: { permissions }, create: { roleCode: 'pc_admin', roleName: 'PC管理员', roleType: 'admin', permissions } })
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  adminToken = login.json().data.token
})

afterAll(async () => { await prisma.adminRolePermission.update({ where: { roleCode: 'pc_admin' }, data: { permissions: originalPermissions as any } }).catch(() => undefined); await app.close() })

describe('media library API contract', () => {
  it('微信批量上传单项保留相对目录、PC 回读文件夹与索引，撤权后旧会话不能删除或清理', async () => {
    const role = { id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const staff = await prisma.account.create({ data: { phone: '13900174869', passwordHash: 'disabled', nickname: '媒体员工', userType: 'mobile_admin', roles: [role] } })
    const base = '/api/ops/v1/media-library'
    const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'mobile_admin', roles: [role] }) }
    const name = '微信媒体测试目录'
    let assetId = '', folderId = ''
    try {
      const folder = await app.inject({ method: 'POST', url: base + '/folders', headers, payload: { name } })
      expect(folder.statusCode, folder.body).toBe(200)
      folderId = folder.json().data.id
      const payload = Buffer.concat([Buffer.from('--media-test\r\nContent-Disposition: form-data; name="relativePath"\r\n\r\nfolder/asset.jpg\r\n--media-test\r\nContent-Disposition: form-data; name="file"; filename="asset.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'), Buffer.from([255,216,255,217]), Buffer.from('\r\n--media-test--\r\n')])
      const response = await app.inject({ method: 'POST', url: base + '/assets/upload', headers: { ...headers, 'content-type': 'multipart/form-data; boundary=media-test' }, payload })
      expect(response.statusCode, response.body).toBe(200)
      assetId = response.json().data.id
      const moved = await app.inject({ method: 'PATCH', url: base + '/assets/' + assetId + '/folder', headers, payload: { folderId } })
      expect(moved.json().data).toMatchObject({ relativePath: 'folder/asset.jpg', folderId })
      const pc = await app.inject({ url: '/api/admin/v1/media-library/directories?prefix=folder', headers: { authorization: 'Bearer ' + adminToken } })
      expect(pc.json().data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: assetId, folderId })]))
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [{ id: 7, code: 'content_admin', name: '内容运营', type: 'admin' }] } })
      expect((await app.inject({ url: base + '/assets?visibility=private', headers })).statusCode).toBe(403)
      expect((await app.inject({ url: base + '/promotions', headers })).statusCode).toBe(403)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject({ method: 'DELETE', url: base + '/assets/' + assetId, headers })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: base + '/cleanup', headers, payload: { dryRun: false } })).statusCode).toBe(403)
    } finally {
      if (assetId) await prisma.fileAsset.deleteMany({ where: { id: assetId } })
      if (folderId) await prisma.mediaAssetFolder.deleteMany({ where: { id: folderId } })
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('微信对象存储配置写入保护原密钥、脱敏回读、校验版本及系统权限', async () => {
    const previous = await prisma.systemConfig.findUnique({ where: { category: 'oss' } })
    const role = { id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const staff = await prisma.account.create({ data: { phone: '13900174873', passwordHash: 'disabled', nickname: '存储配置员工', userType: 'mobile_admin', roles: [role] } })
    const path = '/api/ops/v1/system/settings/oss'
    const headers = { authorization: 'Bearer ' + app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'mobile_admin', roles: [role] }) }
    try {
      const before = (await app.inject({ url: path, headers })).json().data
      const config = { ...before.config, enabled: false, accessKeySecret: 'isolated-storage-fixture' }
      const change = { method: 'PUT' as const, url: path, headers, payload: { config, reason: '隔离存储权限验证', updatedAt: before.updatedAt } }
      const response = await app.inject(change)
      expect(response.statusCode, response.body).toBe(200)
      expect(response.body).not.toContain(config.accessKeySecret)
      expect(response.json().data.config.accessKeySecret).toBe('[REDACTED]')
      expect((await app.inject(change)).statusCode).toBe(409)
      const second = await app.inject({ ...change, payload: { ...change.payload, config: response.json().data.config, updatedAt: response.json().data.updatedAt } })
      expect(second.statusCode).toBe(200)
      expect((await prisma.systemConfig.findUniqueOrThrow({ where: { category: 'oss' } })).value).toMatchObject({ accessKeySecret: config.accessKeySecret })
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await app.inject({ url: path, headers })).statusCode).toBe(403)
    } finally {
      if (previous) await prisma.systemConfig.update({ where: { category: 'oss' }, data: { value: previous.value as any, updatedById: previous.updatedById, updatedAt: previous.updatedAt } })
      else await prisma.systemConfig.deleteMany({ where: { category: 'oss' } })
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('lists local assets and exposes OSS configuration state', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const assets = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/assets?page=1&pageSize=10', headers })
    expect(assets.statusCode).toBe(200)
    expect(assets.json()).toMatchObject({ code: 0, data: { items: expect.any(Array), pagination: expect.objectContaining({ current: 1 }) } })
    const scopedAssets = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/assets?domain=community&entityId=post_contract&purpose=gallery&visibility=public&page=1&pageSize=10', headers })
    expect(scopedAssets.statusCode).toBe(200)
    expect(scopedAssets.json()).toMatchObject({ code: 0, data: { items: expect.any(Array) } })
    const invalidScope = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/assets?entityId=post_contract', headers })
    expect(invalidScope.statusCode).toBe(400)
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

  it('provides a dry-run cleanup result and records executed cleanup in audit', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const dryRun = await app.inject({ method: 'POST', url: '/api/admin/v1/media-library/cleanup', headers, payload: { dryRun: true, limit: 10 } })
    expect(dryRun.statusCode).toBe(200)
    expect(dryRun.json()).toMatchObject({ code: 0, data: { dryRun: true, inspected: expect.any(Number), cleanedAssets: 0, cleanedSessions: 0, failed: expect.any(Array) } })

    const executed = await app.inject({ method: 'POST', url: '/api/admin/v1/media-library/cleanup', headers, payload: { dryRun: false, limit: 10 } })
    expect(executed.statusCode).toBe(200)
    expect(executed.json()).toMatchObject({ code: 0, data: { dryRun: false, inspected: expect.any(Number) } })
    const audit = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/cleanup/audit?limit=5', headers })
    expect(audit.statusCode).toBe(200)
    expect(audit.json()).toMatchObject({ code: 0, data: expect.arrayContaining([expect.objectContaining({ after: expect.objectContaining({ dryRun: false }) })]) })
  })

  it('does not expose generic reference writes while keeping reference reads and scoped OSS listing', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const asset = await prisma.fileAsset.create({ data: { kind: 'media-library-test', url: '', path: 'test', filename: 'test.jpg', mimeType: 'image/jpeg', size: 1 } })
    try {
      const reference = await app.inject({ method: 'POST', url: `/api/admin/v1/media-library/assets/${asset.id}/references`, headers, payload: { ownerType: 'supplier_settlement', ownerId: 'forged-id', field: 'proof', purpose: 'evidence', visibility: 'private' } })
      expect(reference.statusCode).toBe(404)
      const referenceList = await app.inject({ method: 'GET', url: `/api/admin/v1/media-library/assets/${asset.id}/references`, headers })
      expect(referenceList.statusCode).toBe(200)
      expect(referenceList.json()).toMatchObject({ code: 0, data: [] })
      const privatePrefix = await app.inject({ method: 'GET', url: '/api/admin/v1/media-library/oss/objects?prefix=private/users/u1/identity/', headers })
      expect(privatePrefix.statusCode).toBe(200)
      expect(privatePrefix.json()).toMatchObject({ code: 0, data: { configured: expect.any(Boolean), items: expect.any(Array) } })
    } finally {
      await prisma.fileAsset.delete({ where: { id: asset.id } })
    }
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
