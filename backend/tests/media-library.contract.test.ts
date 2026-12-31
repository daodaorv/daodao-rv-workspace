import { openSystemConfig } from '../src/services/system-settings-service.js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { vi } from 'vitest'
import { Prisma } from '@prisma/client'
import { runMediaTransaction } from '../src/services/media-deletion-service.js'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { hashPassword } from '../src/lib/auth.js'
import { buildMediaObjectKey } from '../src/lib/media-key.js'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import * as oss from '../src/services/oss-config-service.js'
import { memoryOss, testOssConfig } from './fixtures/oss-config-mock.js'

let app: Awaited<ReturnType<typeof createApp>>
const diagnostics: unknown[] = []
let adminToken = ''
let originalPermissions: unknown = null

beforeAll(async () => {
  app = await createApp()
  app.addHook('onRequest', async request => {
    if (!request.url.includes('/oss/test-connection')) return
    const capture = (value: unknown, message?: string) => {
      if (message === '对象存储连接测试') diagnostics.push(value)
    }
    request.log.info = capture
    request.log.warn = capture
  })
  await app.ready()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(identity.statusCode).toBe(200)
  const database = new URL(process.env.TEST_DATABASE_URL ?? '').pathname.slice(1)
  expect(database).toMatch(/^daodao_test_run_[a-z0-9-]+$/)
  expect(identity.json().data.databaseName).toBe(database)
  console.info('契约测试写前身份已核对', database)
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
  it.each(['admin', 'ops'])('%s 连接测试只使用预设，成功与失败仅返回状态及可关联的追踪号', async prefix => {
    const post = () => app.inject({ method: 'POST', url: `/api/${prefix}/v1/media-library/oss/test-connection?region=ignored`,
      headers: { authorization: `Bearer ${adminToken}` }, payload: { bucket: 'ignored', endpoint: 'ignored', pathPrefix: 'ignored', enabled: false } })
    const list = vi.spyOn(memoryOss, 'list')
    const resolve = vi.spyOn(oss, 'resolveOssConfig')
    const create = vi.spyOn(oss, 'createOssClient')
    const traces = new Set<string>()
    async function check(status: number, code: string, message: string) {
      const response = await post()
      expect(response.statusCode).toBe(status)
      const data = { ok: status === 200, code, traceId: expect.stringMatching(/^[\w-]{21}$/) }
      expect(response.json()).toEqual({ code: status === 200 ? 0 : status, message, data })
      expect(diagnostics.splice(0)).toEqual([{ ...data, traceId: response.json().data.traceId }])
      traces.add(response.json().data.traceId)
    }
    try {
      await check(200, 'OSS_CONNECTED', '连接成功')
      expect(create).toHaveBeenCalledWith(testOssConfig)
      expect(list).toHaveBeenCalledWith({ prefix: '', 'max-keys': 1 }, {})
      list.mockRejectedValueOnce(new Error('上游敏感详情'))
      await check(502, 'OSS_CONNECTION_FAILED', '连接失败，请稍后重试')
      resolve.mockResolvedValueOnce({ ...testOssConfig, enabled: false })
      await check(409, 'OSS_NOT_CONFIGURED', '存储配置不可用，请检查系统设置')
      resolve.mockRejectedValueOnce(new Error('配置读取详情'))
      await check(502, 'OSS_CONNECTION_FAILED', '连接失败，请稍后重试')
      create.mockImplementationOnce(() => { throw new Error('初始化详情') })
      await check(502, 'OSS_CONNECTION_FAILED', '连接失败，请稍后重试')
      expect(traces.size).toBe(5)
      expect(list).toHaveBeenCalledTimes(2)
    } finally {
      list.mockRestore()
      resolve.mockRestore()
      create.mockRestore()
    }
  })


  it('仅对已回滚的事务冲突或原始 SQL 死锁最多尝试三次', async () => {
    const options = { isolationLevel: 'Serializable' } as const
    const conflict = new Prisma.PrismaClientKnownRequestError('冲突', { code: 'P2034', clientVersion: Prisma.prismaVersion.client })
    const work = vi.fn().mockRejectedValue(conflict)
    await expect(runMediaTransaction(prisma, work, options)).rejects.toMatchObject({ statusCode: 409 })
    expect(work).toHaveBeenCalledTimes(3)
    const other = new Prisma.PrismaClientKnownRequestError('其他错误', {
      code: 'P2010', meta: { code: '1064' }, clientVersion: Prisma.prismaVersion.client
    })
    work.mockReset().mockRejectedValue(other)
    await expect(runMediaTransaction(prisma, work, options)).rejects.toBe(other)
    expect(work).toHaveBeenCalledTimes(1)
  })

  it('filters archived assets by their referenced purpose and still finds legacy keys', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const entityId = 'media_contract_model'
    const assetIds: string[] = []
    async function createAsset(purpose: 'gallery' | 'video', archived: boolean) {
      const filename = `purpose-contract-${archived ? 'archive' : 'legacy'}-${purpose}.${purpose === 'video' ? 'mp4' : 'jpg'}`
      const objectKey = buildMediaObjectKey({ domain: 'vehicle-models', entityId, purpose, visibility: 'public', archiveFolderName: archived ? 'gallery' : undefined }, filename)
      const asset = await prisma.fileAsset.create({ data: { filename, objectKey, path: objectKey, url: `https://media.test/${objectKey}`, mimeType: purpose === 'video' ? 'video/mp4' : 'image/jpeg', kind: 'media-library', size: 10, storageProvider: 'oss' } })
      assetIds.push(asset.id)
      if (archived) {
        await prisma.fileAssetReference.create({ data: { assetId: asset.id, ownerType: 'vehicle', ownerId: 'media-contract-vehicle', field: purpose, purpose, visibility: 'public' } })
      }
      return asset.id
    }
    try {
      const gallery = await createAsset('gallery', true)
      const video = await createAsset('video', true)
      const legacyGallery = await createAsset('gallery', false)
      const legacyVideo = await createAsset('video', false)
      for (const entity of ['', `&entityId=${entityId}`]) {
        for (const [purpose, expected] of [['gallery', [gallery, legacyGallery]], ['video', [video, legacyVideo]]] as const) {
          const response = await app.inject({ url: `/api/admin/v1/media-library/assets?domain=vehicle-models${entity}&visibility=public&keyword=purpose-contract&purpose=${purpose}`, headers })
          expect(response.statusCode, response.body).toBe(200)
          expect(response.json().data.items.map((asset: { id: string }) => asset.id).sort()).toEqual([...expected].sort())
          expect(response.json().data.pagination.total).toBe(expected.length)
        }
      }
    } finally {
      await prisma.fileAsset.deleteMany({ where: { id: { in: assetIds } } })
    }
  })

  it('authorizes only selectable media reads for staff with special-offer product permission', async () => {
    const role = { id: 7490, code: 'media_contract_special_offer', name: '特惠商品测试', type: 'admin' }
    await prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, roleType: role.type, permissions: ['special-offer.products.manage'] } })
    let accountId: string | undefined
    try {
      const staff = await prisma.account.create({ data: { phone: '13900174890', passwordHash: await hashPassword('Passw0rd!'), nickname: role.name, userType: 'staff', staffScope: 'headquarters', roles: [role] } })
      accountId = staff.id
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: staff.phone, password: 'Passw0rd!' } })
      expect(login.statusCode, login.body).toBe(200)
      const headers = { authorization: `Bearer ${login.json().data.token}` }
      const paths = ['/api/admin/v1/media-library', '/api/ops/v1/media-library']
      for (const base of paths) {
        for (const resource of ['folders', 'assets']) {
          const response = await app.inject({ url: `${base}/${resource}?selectable=true`, headers })
          expect(response.statusCode, response.body).toBe(200)
          expect((await app.inject({ url: `${base}/${resource}`, headers })).statusCode).toBe(403)
        }
        expect((await app.inject({ url: `${base}/assets?selectable=true&visibility=private`, headers })).statusCode).toBe(403)
      }
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staff.id } })
      for (const base of paths) {
        for (const resource of ['folders', 'assets']) {
          expect((await app.inject({ url: `${base}/${resource}?selectable=true`, headers })).statusCode).toBe(403)
          const logs = await prisma.adminAuditLog.findMany({ where: { actorId: staff.id, action: 'system.permission.denied' } })
          expect(logs).toEqual([expect.objectContaining({
            module: 'system', actorId: staff.id, actorPhone: staff.phone, actorName: staff.phone,
            targetType: 'admin_action', targetId: 'content.page_decoration.manage', reason: 'admin action permission required',
            metadata: expect.objectContaining({ actionCode: 'content.page_decoration.manage', permissions: [], roles: [], dataScopeType: 'platform', allowedStoreId: null, allowedOrganizationId: null })
          })])
          await prisma.adminAuditLog.deleteMany({ where: { id: { in: logs.map(log => log.id) } } })
        }
      }
    } finally {
      if (accountId) {
        await prisma.adminAuditLog.deleteMany({ where: { actorId: accountId } })
        await prisma.account.delete({ where: { id: accountId } })
      }
      await prisma.adminRolePermission.delete({ where: { roleCode: role.code } })
    }
  })

  it('lists only folders with selectable public assets on both picker mounts', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const fixture = [
      { folder: '公开', keys: ['public/media-library/fixture/public.jpg'] },
      { folder: '私有', keys: ['private/media-library/fixture/private.jpg'] },
      { folder: '其他业务', keys: ['public/community/fixture/community.jpg'] },
      { folder: '混合不可选', keys: ['private/media-library/fixture/mixed-private.jpg', 'public/community/fixture/mixed-community.jpg'] },
      { folder: '混合可选', keys: ['public/special-offers/fixture/mixed-public.jpg', 'private/media-library/fixture/mixed-hidden.jpg'] },
      { folder: '空目录', keys: [] },
      { folder: '非图片视频', keys: ['public/media-library/fixture/file.pdf'] },
      { folder: '无访问地址', keys: ['public/media-library/fixture/no-url.jpg'] }
    ]
    const folders: Array<{ id: string; name: string }> = []
    try {
      for (const { folder, keys } of fixture) {
        const row = await prisma.mediaAssetFolder.create({ data: { name: `选库契约-${folder}` } })
        folders.push(row)
        for (const objectKey of keys) {
          const filename = `picker-folder-contract-${objectKey.split('/').at(-1)}`
          await prisma.fileAsset.create({ data: { folderId: row.id, filename, objectKey, path: objectKey, url: folder === '无访问地址' ? '' : `https://media.test/${objectKey}`, mimeType: folder === '非图片视频' ? 'application/pdf' : 'image/jpeg', kind: 'media-library', size: 10, storageProvider: 'oss' } })
        }
      }
      const expected = [folders[0], folders[4]].map(({ id, name }) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id))
      for (const mount of ['admin', 'ops']) {
        const base = `/api/${mount}/v1/media-library`
        const assets = await app.inject({ url: `${base}/assets?selectable=true&keyword=picker-folder-contract`, headers })
        expect(assets.statusCode, assets.body).toBe(200)
        expect(assets.json().data.items.map((asset: { folderId: string }) => asset.folderId).sort()).toEqual(expected.map(folder => folder.id).sort())
        const response = await app.inject({ url: `${base}/folders?selectable=true`, headers })
        expect(response.statusCode, response.body).toBe(200)
        expect(response.json().data.filter((folder: { id: string }) => folders.some(row => row.id === folder.id))
          .map(({ id, name }: { id: string; name: string }) => ({ id, name })).sort((a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id))).toEqual(expected)
      }
    } finally {
      const folderIds = folders.map(folder => folder.id)
      await prisma.fileAsset.deleteMany({ where: { folderId: { in: folderIds } } })
      await prisma.mediaAssetFolder.deleteMany({ where: { id: { in: folderIds } } })
    }
  })

  it.each([
    ['picker_scope%literal', ['pickerXscope%literal', 'picker_scope-extra-literal']],
    ['picker\\scope', ['pickerscope']]
  ] as const)('matches the picker path prefix %s literally', async (pathPrefix, similarPrefixes) => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const originalPrefix = testOssConfig.pathPrefix
    const folderIds: string[] = []
    testOssConfig.pathPrefix = pathPrefix
    try {
      const keys = [
        `${pathPrefix}/public/media-library/literal.jpg`,
        ...similarPrefixes.map(prefix => `${prefix}/public/media-library/similar.jpg`),
        `${pathPrefix}/private/media-library/private.jpg`
      ]
      for (const [index, objectKey] of keys.entries()) {
        const folder = await prisma.mediaAssetFolder.create({ data: { name: `选库前缀契约-${index}` } })
        folderIds.push(folder.id)
        await prisma.fileAsset.create({ data: { folderId: folder.id, filename: `picker-prefix-contract-${index}.jpg`, objectKey, path: objectKey, url: `https://media.test/${objectKey}`, mimeType: 'image/jpeg', kind: 'media-library', size: 10, storageProvider: 'oss' } })
      }
      for (const mount of ['admin', 'ops']) {
        const base = `/api/${mount}/v1/media-library`
        const publicAssets = await app.inject({ url: `${base}/assets?selectable=true&visibility=public&keyword=picker-prefix-contract`, headers })
        expect(publicAssets.statusCode, publicAssets.body).toBe(200)
        expect(publicAssets.json().data.items.map((asset: { folderId: string }) => asset.folderId)).toEqual([folderIds[0]])

        const folders = await app.inject({ url: `${base}/folders?selectable=true`, headers })
        expect(folders.statusCode, folders.body).toBe(200)
        expect(folders.json().data.map((folder: { id: string }) => folder.id)).toEqual([folderIds[0]])

        const assets = await app.inject({ url: `${base}/assets?selectable=true&keyword=picker-prefix-contract`, headers })
        expect(assets.statusCode, assets.body).toBe(200)
        expect(assets.json().data.items.map((asset: { folderId: string }) => asset.folderId)).toEqual([folderIds[0]])
      }
    } finally {
      testOssConfig.pathPrefix = originalPrefix
      await prisma.fileAsset.deleteMany({ where: { folderId: { in: folderIds } } })
      await prisma.mediaAssetFolder.deleteMany({ where: { id: { in: folderIds } } })
    }
  })

  it('微信批量上传单项保留相对目录、PC 回读文件夹与索引，撤权后旧会话不能删除或清理', async () => {
    const role = { id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const staff = await prisma.account.create({ data: { phone: '13900174869', passwordHash: await hashPassword('Passw0rd!'), nickname: '媒体员工', userType: 'staff', staffScope: 'headquarters', roles: [role] } })
    const base = '/api/ops/v1/media-library'
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: staff.phone, password: 'Passw0rd!' } })
    expect(login.statusCode).toBe(200)
    const headers = { authorization: 'Bearer ' + login.json().data.token }
    const name = '微信媒体测试目录'
    let assetId = '', folderId = ''
    try {
      const job = await prisma.mediaPromotionJob.create({ data: {
        operationKey: staff.id, actorId: staff.id, ownerType: 'content_page', ownerId: 'home',
        status: 'failed', attempts: 8, plan: [], lastError: '测试内部错误',
      } })
      const jobs = await app.inject({ method: 'GET', url: base + '/promotions?status=failed&page=1&pageSize=20', headers })
      expect(jobs.statusCode, jobs.body).toBe(200)
      const result = jobs.json().data
      expect(result.pagination).toMatchObject({ current: 1, pageSize: 20, total: await prisma.mediaPromotionJob.count({ where: { status: 'failed' } }) })
      const listed = result.items.find((item: { id: string }) => item.id === job.id)
      expect(listed).toMatchObject({ ownerType: 'content_page', ownerId: 'home', status: 'failed', attempts: 8 })
      expect(listed).not.toHaveProperty('plan')
      expect(listed).not.toHaveProperty('lastError')

      const createFolder = () => app.inject({ method: 'POST', url: base + '/folders', headers, payload: { name } })
      const folderByName = () => prisma.mediaAssetFolder.findUnique({ where: { name } })
      expect(await folderByName()).toBeNull()
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      const deniedFolder = await createFolder()
      expect(deniedFolder.statusCode, deniedFolder.body).toBe(403)
      expect(await folderByName()).toBeNull()
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [role] } })
      const folder = await createFolder()
      expect(folder.statusCode, folder.body).toBe(200)
      folderId = folder.json().data.id
      expect(await folderByName()).toMatchObject({ id: folderId, name })
      const payload = Buffer.concat([Buffer.from('--media-test\r\nContent-Disposition: form-data; name="relativePath"\r\n\r\nfolder/asset.jpg\r\n--media-test\r\nContent-Disposition: form-data; name="file"; filename="asset.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'), Buffer.from([255,216,255,217]), Buffer.from('\r\n--media-test--\r\n')])
      const upload = () => app.inject({ method: 'POST', url: base + '/assets/upload', headers: { ...headers, 'content-type': 'multipart/form-data; boundary=media-test' }, payload })
      const uploadState = async () => ({
        assets: await prisma.fileAsset.count({ where: { uploadedBy: staff.id } }),
        objects: memoryOss.keys().sort(),
      })
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      const beforeUpload = await uploadState()
      const deniedUpload = await upload()
      expect(deniedUpload.statusCode, deniedUpload.body).toBe(403)
      expect(await uploadState()).toEqual(beforeUpload)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [role] } })
      const response = await upload()
      expect(response.statusCode, response.body).toBe(200)
      assetId = response.json().data.id
      const saved = await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } })
      expect(saved).toMatchObject({ uploadedBy: staff.id, relativePath: 'folder/asset.jpg', kind: 'media-library' })
      expect(memoryOss.has(saved.objectKey!)).toBe(true)
      const moved = await app.inject({ method: 'PATCH', url: base + '/assets/' + assetId + '/folder', headers, payload: { folderId } })
      expect(moved.statusCode, moved.body).toBe(200)
      expect(moved.json().data).toMatchObject({ relativePath: 'folder/asset.jpg', folderId })
      const pc = await app.inject({ url: '/api/admin/v1/media-library/directories?prefix=folder', headers: { authorization: 'Bearer ' + adminToken } })
      expect(pc.json().data.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: assetId, folderId })]))
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [{ id: 7, code: 'content_admin', name: '内容运营', type: 'admin' }] } })
      expect((await app.inject({ url: base + '/assets?visibility=private', headers })).statusCode).toBe(403)
      expect((await app.inject({ url: base + '/promotions', headers })).statusCode).toBe(403)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      const deniedMove = await app.inject({ method: 'PATCH', url: base + '/assets/' + assetId + '/folder', headers, payload: { folderId: null } })
      expect(deniedMove.statusCode).toBe(403)
      expect(await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } })).toMatchObject({ folderId, relativePath: 'folder/asset.jpg' })
      expect((await app.inject({ method: 'DELETE', url: base + '/assets/' + assetId, headers })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: base + '/cleanup', headers, payload: { dryRun: true } })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: base + '/cleanup', headers, payload: { dryRun: false } })).statusCode).toBe(403)
    } finally {
      await prisma.mediaPromotionJob.deleteMany({ where: { operationKey: staff.id } })
      if (assetId) await prisma.fileAsset.deleteMany({ where: { id: assetId } })
      if (folderId) await prisma.mediaAssetFolder.deleteMany({ where: { id: folderId } })
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('微信对象存储配置写入保护原密钥、脱敏回读、校验版本及系统权限', async () => {
    const previous = await prisma.systemConfig.findUnique({ where: { category: 'oss' } })
    const role = { id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const staff = await prisma.account.create({ data: { phone: '13900174873', passwordHash: await hashPassword('Passw0rd!'), nickname: '存储配置员工', userType: 'staff', staffScope: 'headquarters', roles: [role] } })
    const path = '/api/ops/v1/system/settings/oss'
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: staff.phone, password: 'Passw0rd!' } })
    expect(login.statusCode).toBe(200)
    const headers = { authorization: 'Bearer ' + login.json().data.token }
    try {
      const before = (await app.inject({ url: path, headers })).json().data
      const config = { ...before.config, enabled: false, accessKeySecret: 'isolated-storage-fixture' }
      const change = { method: 'PUT' as const, url: path, headers, payload: { config, reason: '隔离存储权限验证', updatedAt: before.updatedAt } }
      const state = async () => ({
        config: await prisma.systemConfig.findUnique({ where: { category: 'oss' } }),
        audits: await prisma.adminAuditLog.count({ where: { actorId: staff.id, action: { not: 'system.permission.denied' } } })
      })
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      const snapshot = await state()
      expect((await app.inject(change)).statusCode).toBe(403)
      expect(await state()).toEqual(snapshot)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [role] } })
      const response = await app.inject(change)
      expect(response.statusCode, response.body).toBe(200)
      expect(response.body).not.toContain(config.accessKeySecret)
      expect(response.json().data.config.accessKeySecret).toBe('[REDACTED]')
      const read = await app.inject({ url: path, headers })
      expect(read.statusCode).toBe(200)
      expect(read.body).not.toContain(config.accessKeySecret)
      expect(read.json().data).toMatchObject({ updatedAt: response.json().data.updatedAt, config: { enabled: false, accessKeySecret: '[REDACTED]' } })
      expect((await app.inject(change)).statusCode).toBe(409)
      const second = await app.inject({ ...change, payload: { ...change.payload, config: response.json().data.config, updatedAt: response.json().data.updatedAt } })
      expect(second.statusCode).toBe(200)
      const storedOss = (await prisma.systemConfig.findUniqueOrThrow({ where: { category: 'oss' } })).value
      expect(storedOss).not.toMatchObject({ accessKeySecret: config.accessKeySecret })
      expect(openSystemConfig('oss', storedOss)).toMatchObject({ accessKeySecret: config.accessKeySecret })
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

  it('整批复查旧 URL、富文本位置，拒绝未预览的目录变更，并保留 OSS 失败项供重试', async () => {
    const { memoryOss } = await import('./fixtures/oss-config-mock.js')
    const headers = { authorization: `Bearer ${adminToken}` }
    const base = '/api/admin/v1/media-library/deletions/'
    const request = (action: string, payload: object) => app.inject({ method: 'POST', url: base + action, headers, payload })
    const folder = await prisma.mediaAssetFolder.create({ data: { name: '删除恢复测试目录' } })
    const add = async (name: string) => {
      const objectKey = 'public/media-library/deletion-test/gallery/' + name
      await memoryOss.put(objectKey, Buffer.from(name))
      return prisma.fileAsset.create({ data: { filename: name, mimeType: 'image/jpeg', kind: 'media-library', objectKey, url: 'https://media.test/' + objectKey, path: objectKey, size: 10, storageProvider: 'oss', folderId: folder.id } })
    }
    const asset = await add('reference.jpg')
    const category = await prisma.helpCategory.create({ data: { id: 'media-delete-category', name: '测试分类' } })
    await prisma.helpArticle.create({ data: { id: 'media-delete-article', categoryId: category.id, title: '首次取车指南', summary: '', richContent: { nodes: [{ type: 'html', html: '<p>准备</p>' }, { type: 'image', assetId: asset.id }] } } })
    const model = await prisma.brandModelProfile.create({ data: { brand: '测试', model: '80B43', vehicleType: 'rv', features: [], images: [asset.url + '?v=1'] } })
    const proof = await prisma.transferProof.create({ data: { orderNo: 'media-reference-contract', assetIds: [asset.id] } })
    const selection = { folderId: folder.id }
    try {
      const initial = await request('preview', selection)
      expect(initial.statusCode, initial.body).toBe(200)
      const { items, previewToken } = initial.json().data
      expect(items[0].references.map((ref: { location: string }) => ref.location)).toEqual(expect.arrayContaining(['车型 → 80B43 → 车型相册第 1 张', '帮助文章 → 首次取车指南 → 正文第 2 段', `转账凭证 → ${proof.id} → 凭证第 1 项`]))
      expect((await request('execute', { ...selection, previewToken })).json().data.blocked).toBe(true)
      expect(memoryOss.has(asset.objectKey!)).toBe(true)
      await prisma.transferProof.delete({ where: { id: proof.id } })
      await prisma.brandModelProfile.update({ where: { id: model.id }, data: { images: [] } })
      await prisma.helpArticle.update({ where: { id: 'media-delete-article' }, data: { richContent: { nodes: [] } } })
      await add('another.jpg')
      expect((await request('execute', { ...selection, previewToken })).statusCode).toBe(409)
      const next = (await request('preview', selection)).json().data
      const erase = memoryOss.delete.bind(memoryOss)
      const failOne = vi.spyOn(memoryOss, 'delete').mockImplementation(async key => {
        if (key === asset.objectKey) throw new Error('模拟对象删除失败')
        return erase(key)
      })
      const failed = (await request('execute', { ...selection, previewToken: next.previewToken })).json().data
      expect(failed.items.map((item: { status: string }) => item.status).sort()).toEqual(['deleted', 'failed'])
      expect(failed.folderDeleted).toBe(false)
      expect(await prisma.mediaDeletionObject.count({ where: { folderId: folder.id, status: 'pending' } })).toBe(1)
      await expect(prisma.fileAssetReference.create({ data: { assetId: asset.id, ownerType: 'test', ownerId: 'test', field: 'cover' } })).rejects.toThrow()
      failOne.mockRestore()
      // Storage succeeded before an interrupted acknowledgement. Replay the exact key.
      await memoryOss.delete(asset.objectKey!)
      const retried = await request('execute', { assetIds: [asset.id] })
      expect(retried.json().data.items[0].status).toBe('deleted')
      expect(await prisma.mediaAssetFolder.findUnique({ where: { id: folder.id } })).toBeNull()
      expect(memoryOss.has(asset.objectKey!)).toBe(false)
      expect(await prisma.mediaDeletionObject.count({ where: { folderId: folder.id, status: 'deleted' } })).toBe(2)
    } finally {
      vi.restoreAllMocks()
      memoryOss.clearFailure()
      await prisma.transferProof.deleteMany({ where: { id: proof.id } })
      await prisma.helpArticle.deleteMany({ where: { categoryId: category.id } })
      await prisma.helpCategory.delete({ where: { id: category.id } })
      await prisma.brandModelProfile.delete({ where: { id: model.id } })
      await prisma.fileAsset.deleteMany({ where: { folderId: folder.id } })
      await prisma.mediaDeletionObject.deleteMany({ where: { folderId: folder.id } })
      await prisma.mediaAssetFolder.deleteMany({ where: { id: folder.id } })
    }
  })
  it('选库只列稳定的公开运营图片，不返回业务引用和磁盘路径', async () => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const prefix = 'picker-contract'
    const files = ['public/media-library/item/gallery/a.jpg', 'private/vehicles/item/evidence/a.jpg', 'public/draft/session/gallery/a.jpg', 'public/community/post/gallery/a.jpg', 'public/media-library/item/video/a.mp4']
    const rows = await Promise.all(files.map(objectKey => prisma.fileAsset.create({ data: { filename: prefix + objectKey.split('/').pop(), kind: 'media-library', objectKey, storageProvider: 'oss', path: objectKey, url: 'https://media.test/' + objectKey, size: 20, mimeType: objectKey.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg' } })))
    try {
      const response = await app.inject({ url: `/api/admin/v1/media-library/assets?selectable=true&visibility=public&mediaType=image&keyword=${prefix}`, headers })
      expect(response.statusCode, response.body).toBe(200)
      const items = response.json().data.items
      expect(items.map((item: { id: string }) => item.id)).toEqual([rows[0].id])
      expect(items[0]).not.toHaveProperty('references')
      expect(items[0]).not.toHaveProperty('path')
    } finally {
      await prisma.fileAsset.deleteMany({ where: { id: { in: rows.map(row => row.id) } } })
    }
  })
  it('有版本号的 OSS 素材按确认版本删除，重试沿用原版本', async () => {
    const { memoryOss } = await import('./fixtures/oss-config-mock.js')
    const key = 'public/media-library/versioned/gallery/car.jpg'
    await memoryOss.put(key, 'test')
    const asset = await prisma.fileAsset.create({ data: { url: 'https://media.test/' + key, path: key, objectKey: key, storageProvider: 'oss', mimeType: 'image/jpeg', filename: 'car.jpg', kind: 'media-library', size: 4 } })
    const head = memoryOss.head.bind(memoryOss)
    const headSpy = vi.spyOn(memoryOss, 'head').mockImplementation(async name => {
      const result = await head(name)
      return { ...result, res: { ...result.res, headers: { 'x-oss-version-id': 'original-v1' } } }
    })
    const del = vi.spyOn(memoryOss, 'delete').mockRejectedValueOnce(new Error('稍后重试'))
    const execute = () => app.inject({ method: 'POST', url: '/api/admin/v1/media-library/deletions/execute', headers: { authorization: `Bearer ${adminToken}` }, payload: { assetIds: [asset.id] } })
    try {
      expect((await execute()).json().data.items[0].status).toBe('failed')
      expect(await prisma.mediaDeletionObject.findUnique({ where: { id: asset.id } })).toMatchObject({ status: 'pending', objectVersion: 'original-v1' })
      expect((await execute()).json().data.items[0].status).toBe('deleted')
      expect(del).toHaveBeenLastCalledWith(key, expect.objectContaining({ versionId: 'original-v1' }))
      expect(headSpy).toHaveBeenCalledTimes(1)
    } finally {
      vi.restoreAllMocks()
      await prisma.mediaDeletionObject.deleteMany({ where: { id: asset.id } })
      await prisma.fileAsset.deleteMany({ where: { id: asset.id } })
    }
  })
  it.each(['清理过期草稿', '删除单个素材'])('平台管理员在移动端只能试算，%s 仅电脑端可执行', async action => {
    const headers = { authorization: `Bearer ${adminToken}` }
    const cleanup = action === '清理过期草稿'
    const session = await prisma.mediaUploadSession.create({ data: {
      domain: 'media-library', purpose: 'gallery', visibility: 'public', createdBy: 'media-contract', expiresAt: new Date(0)
    } })
    const key = `public/media-library/${session.id}/gallery/test.jpg`
    await memoryOss.put(key, 'test')
    const asset = await prisma.fileAsset.create({ data: {
      url: `https://media.test/${key}`, path: key, objectKey: key, uploadSessionId: session.id,
      storageProvider: 'oss', mimeType: 'image/jpeg', filename: 'test.jpg', kind: 'media-library', size: 4
    } })
    const where = { id: asset.id }
    const audit = () => prisma.adminAuditLog.count({ where: { action: 'media.upload_session.cleanup' } })
    const before = await audit()
    const remove = vi.spyOn(memoryOss, 'delete')
    const execute = (prefix: 'ops' | 'admin') => {
      const base = `/api/${prefix}/v1/media-library`
      return cleanup
        ? app.inject({ method: 'POST', url: `${base}/cleanup`, headers, payload: { dryRun: false, limit: 1 } })
        : app.inject({ method: 'DELETE', url: `${base}/assets/${asset.id}`, headers })
    }
    try {
      if (cleanup) {
        for (const payload of [{ limit: 1 }, { dryRun: true, limit: 1 }]) {
          const preview = await app.inject({ method: 'POST', url: '/api/ops/v1/media-library/cleanup', headers, payload })
          expect(preview.statusCode).toBe(200)
          expect(preview.json().data).toMatchObject({ dryRun: true, inspected: 1, cleanedAssets: 0, cleanedSessions: 0, failed: [] })
        }
      }
      const denied = await execute('ops')
      expect(denied.statusCode, denied.body).toBe(403)
      expect(denied.json().code).toBe(403)
      expect(remove).not.toHaveBeenCalled()
      expect(memoryOss.has(key)).toBe(true)
      expect(await prisma.fileAsset.findUnique({ where })).toEqual(asset)
      expect(await prisma.mediaUploadSession.findUnique({ where: { id: session.id } })).toEqual(session)
      expect(await prisma.mediaDeletionObject.findUnique({ where })).toBeNull()
      expect(await audit()).toBe(before)
      const allowed = await execute('admin')
      expect(allowed.statusCode, allowed.body).toBe(200)
      expect(allowed.json().data).toMatchObject(cleanup ? { dryRun: false, cleanedAssets: 1, cleanedSessions: 1 } : { deleted: true })
      expect(memoryOss.has(key)).toBe(false)
      expect(await prisma.fileAsset.findUnique({ where })).toBeNull()
    } finally {
      remove.mockRestore()
      await memoryOss.delete(key)
      await prisma.mediaDeletionObject.deleteMany({ where })
      await prisma.fileAsset.deleteMany({ where })
      await prisma.mediaUploadSession.delete({ where: { id: session.id } })
    }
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
