import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { hashPassword } from '../src/lib/auth.js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

const prefix = 'ops-library-test'
const role = { id: 93, code: prefix, name: '车辆档案测试', type: 'admin' }
const platform = { id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }
const staffId = `${prefix}-staff`
const root = '/api/ops/v1/vehicles'
let app: Awaited<ReturnType<typeof createApp>>
let staffToken: string
function get(path = '', userType = 'staff') {
  const token = userType === 'staff' ? staffToken : app.jwt.sign({ sub: staffId, userType, phone: '', roles: [platform] })
  return app.inject({ method: 'GET', url: root + path, headers: { authorization: `Bearer ${token}` } })
}

async function expectRevoked(request: () => PromiseLike<{ statusCode: number; body: string }>, state?: () => Promise<unknown>) {
  await prisma.adminRolePermission.update({ where: { roleCode: role.code }, data: { permissions: [] } })
  try {
    const before = await state?.()
    const denied = await request()
    expect(denied.statusCode, denied.body).toBe(403)
    if (state) expect(await state()).toEqual(before)
  } finally {
    await prisma.adminRolePermission.update({ where: { roleCode: role.code }, data: { permissions: ['vehicles.manage'] } })
  }
}

async function vehicleState(id: string) {
  return {
    vehicle: await prisma.vehicle.findUniqueOrThrow({ where: { id } }),
    audits: await prisma.adminAuditLog.count({ where: { targetId: id } }),
    bindings: await prisma.hostingVehicleBinding.count({ where: { vehicleId: id } }),
    transfers: await prisma.vehicleTransferRecord.count({ where: { vehicleId: id } }),
    references: await prisma.fileAssetReference.findMany({ where: { ownerType: 'vehicle', ownerId: id }, orderBy: { id: 'asc' } }),
    locks: await prisma.vehicleLock.findMany({ where: { vehicleId: id }, orderBy: { id: 'asc' } }),
  }
}

describe('微信员工车辆档案', () => {
  beforeAll(async () => {
    app = await createApp()
    await assertIsolatedContractApp(app)
    await prisma.adminRolePermission.create({ data: { roleCode: role.code, roleName: role.name, permissions: ['vehicles.manage'] } })
    await prisma.account.create({ data: { id: staffId, phone: '13900889943', nickname: '车辆管理员', passwordHash: await hashPassword('Passw0rd!'), userType: 'staff', roles: [role], staffScope: 'store', staffStores: { create: { storeId: 'store_sh_001' } } } })
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900889943', password: 'Passw0rd!' } })
    expect(login.statusCode, login.body).toBe(200)
    staffToken = login.json().data.token
    expect((await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: 'Bearer ' + staffToken }, payload: { storeId: 'store_sh_001' } })).statusCode).toBe(200)
    for (const [suffix, storeId] of [['a', 'store_sh_001'], ['b', 'store_sh_001'], ['c', 'store_hz_001']]) {
      await prisma.vehicle.create({ data: { id: `${prefix}-${suffix}`, name: prefix, brand: '品牌', model: '车型', vehicleType: 'type_c', storeId,
        licensePlate: `${prefix}-${suffix}`, businessForms: ['rental'], status: 'available', seats: 4, beds: 2, transmission: '自动', fuelType: '柴油',
        image: '', images: [], features: [], tags: [], adminNotes: '内部资料', telematicsDeviceId: `${prefix}-secret-${suffix}` } })
    }
  })
  afterAll(async () => {
    await prisma.vehicle.deleteMany({ where: { id: { startsWith: prefix } } })
    await prisma.account.deleteMany({ where: { id: staffId } })
    await prisma.adminRolePermission.deleteMany({ where: { roleCode: role.code } })
    await app.close()
  })
  it('入库只开放本店，继承品牌型号资料并可从档案回读', async () => {
    const id = `${prefix}-intake`
    const profile = await prisma.brandModelProfile.create({ data: { brand: prefix, model: '入库车型', vehicleType: 'motorhome_c', rentalBasePriceCents: 30000, seats: 5, images: [], features: [] } })
    const token = staffToken
    const create = (storeId: string) => app.inject({ method: 'POST', url: root, headers: { authorization: `Bearer ${token}` }, payload: {
      id, storeId, name: '本店入库车辆', brandModelProfileId: profile.id, brand: prefix, model: profile.model, vehicleType: profile.vehicleType,
      licensePlate: id, businessForms: ['rental'], reason: '门店验收入库'
    } })
    try {
      await expectRevoked(() => get('/intake-stores'))
      const stores = await get('/intake-stores')
      expect(stores.statusCode, stores.body).toBe(200)
      expect(stores.json().data.stores.map((row: { id: string }) => row.id)).toEqual(['store_sh_001'])
      expect((await create('store_hz_001')).statusCode).toBe(403)
      const response = await create('store_sh_001')
      expect(response.statusCode, response.body).toBe(200)
      expect((await get(`/${id}`)).json().data).toMatchObject({ id, seats: 5, status: 'offline' })
      expect(await prisma.adminAuditLog.count({ where: { targetId: id, actorId: staffId, action: 'vehicles.create' } })).toBe(1)
    } finally {
      await prisma.adminAuditLog.deleteMany({ where: { targetId: id } })
      await prisma.vehicle.deleteMany({ where: { id } })
      await prisma.brandModelProfile.delete({ where: { id: profile.id } })
    }
  })
  it('本店车辆管理员可准备入库媒体，不能指定已有车辆或在撤权后继续上传', async () => {
    const token = staffToken
    const headers = { authorization: `Bearer ${token}` }
    const url = '/api/v1/media-upload-sessions'
    expect((await app.inject({ method: 'POST', url: `${root}/${prefix}-c/assets/upload?purpose=cover`, headers })).statusCode).toBe(404)
    expect((await app.inject({ method: 'POST', url: `${root}/${prefix}-a/assets/upload?purpose=video`, headers })).statusCode).toBe(400)
    const vehicleId = prefix + '-a'
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#234567' } }).png().toBuffer()
    const upload = await app.inject({ method: 'POST', url: root + '/' + vehicleId + '/assets/upload?purpose=cover',
      headers: { ...headers, 'content-type': 'multipart/form-data; boundary=vehicle-cover' },
      payload: Buffer.concat([Buffer.from('--vehicle-cover\r\nContent-Disposition: form-data; name="file"; filename="cover.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from('\r\n--vehicle-cover--\r\n')]) })
    expect(upload.statusCode, upload.body).toBe(200)
    const cover = upload.json().data
    try {
      expect(cover).toMatchObject({ purpose: 'cover', url: expect.stringMatching(/^https:\/\/media\.test\//), vehicle: { image: cover.url, images: [cover.url] } })
      expect(await prisma.fileAssetReference.findFirst({ where: { assetId: cover.assetId, ownerId: vehicleId, ownerType: 'vehicle', purpose: 'cover', visibility: 'public' } })).toBeTruthy()
    } finally {
      await prisma.vehicle.update({ where: { id: vehicleId }, data: { image: '', images: [] } })
      await prisma.fileAsset.delete({ where: { id: cover.assetId } })
    }
    const payload = { domain: 'vehicles', purpose: 'detail' }
    expect((await app.inject({ method: 'POST', url, headers, payload: { ...payload, ownerType: 'vehicle', ownerId: `${prefix}-c` } })).statusCode).toBe(403)
    const draft = await app.inject({ method: 'POST', url, headers, payload })
    expect(draft.statusCode, draft.body).toBe(200)
    const id = draft.json().data.sessionId
    try {
      await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
      expect((await app.inject({ method: 'POST', url: `${url}/${id}/assets`, headers })).statusCode).toBe(403)
    } finally {
      await prisma.account.update({ where: { id: staffId }, data: { staffScope: 'store', roles: [role] } })
      await prisma.mediaUploadSession.delete({ where: { id } })
    }
  })
  it('门店可查询品牌，平台可维护，收回权限后旧凭证立即失效', async () => {
    const url = '/api/ops/v1/brand-models'
    const token = staffToken
    const headers = { authorization: `Bearer ${token}` }
    const payload = { brand: prefix, model: '现场型号', rentalBasePriceCents: 25000, vehicleType: 'motorhome_c' }
    const createSession = () => app.inject({ method: 'POST', url: '/api/v1/media-upload-sessions', headers, payload: { domain: 'vehicle-models', purpose: 'detail' } })
    const pricingRules = '/api/ops/v1/vehicle-price-strategy/rules'
    const pricingLocations = '/api/ops/v1/vehicle-price-strategy/locations'
    expect((await app.inject({ method: 'GET', url: pricingLocations, headers })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: pricingRules, headers })).statusCode).toBe(403)
    expect((await app.inject({ method: 'POST', url: pricingRules, headers, payload: {} })).statusCode).toBe(403)
    expect((await createSession()).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url, headers })).json().data.canManage).toBe(false)
    expect((await app.inject({ method: 'POST', url, headers, payload })).statusCode).toBe(403)
    try {
      await prisma.account.update({ where: { id: staffId }, data: { staffScope: 'headquarters', roles: [platform] } })
      expect((await app.inject({ method: 'GET', url, headers })).json().data.canManage).toBe(true)
      expect((await app.inject({ method: 'GET', url: pricingRules, headers })).statusCode).toBe(200)
      const directory = await app.inject({ method: 'GET', url: pricingLocations, headers })
      expect(directory.statusCode, directory.body).toBe(200)
      const rule = { name: '移动端停用城市系数', kind: 'city_factor', startDate: null, endDate: null, factorBasisPoints: 11000,
        amountCents: null, active: false, reason: '隔离契约测试', targets: [{ cityId: '310000' }] }
      const added = await app.inject({ method: 'POST', url: pricingRules, headers, payload: rule })
      expect(added.statusCode, added.body).toBe(200)
      const ruleId = added.json().data.id
      try {
        expect(added.json().data).toMatchObject(rule)
        expect(await prisma.vehicleRentalPriceRule.findUniqueOrThrow({ where: { id: ruleId }, include: { targets: true } })).toMatchObject({ ...rule, createdById: staffId })
      } finally {
        await prisma.vehicleRentalPriceRule.delete({ where: { id: ruleId } })
      }
      expect(directory.json().data.stores).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'store_sh_001' })]))
      const session = await createSession()
      expect(session.statusCode, session.body).toBe(200)
      const created = await app.inject({ method: 'POST', url, headers, payload })
      expect(created.statusCode, created.body).toBe(200)
      const models = await app.inject({ method: 'GET', url: url + '?keyword=' + prefix, headers })
      expect(models.statusCode, models.body).toBe(200)
      expect(models.json().data.items).toContainEqual(expect.objectContaining({ id: created.json().data.id, ...payload }))
      const itemUrl = `${url}/${created.json().data.id}`
      const disabled = await app.inject({ method: 'PATCH', url: itemUrl, headers, payload: { status: 'disabled' } })
      expect(disabled.statusCode, disabled.body).toBe(200)
      expect(disabled.json().data).toMatchObject({ id: created.json().data.id, ...payload, status: 'disabled' })
      await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
      expect((await app.inject({ method: 'PATCH', url: itemUrl, headers, payload: { status: 'active' } })).statusCode).toBe(403)
      expect(await prisma.brandModelProfile.findUniqueOrThrow({ where: { id: created.json().data.id } })).toMatchObject({ status: 'disabled' })
      const profile = () => prisma.brandModelProfile.findUniqueOrThrow({ where: { id: created.json().data.id } })
      const beforeDelete = await profile()
      const deniedDelete = await app.inject({ method: 'DELETE', url: itemUrl, headers })
      expect(deniedDelete.statusCode, deniedDelete.body).toBe(403)
      expect(await profile()).toEqual(beforeDelete)
      await prisma.account.update({ where: { id: staffId }, data: { roles: [platform] } })
      expect((await app.inject({ method: 'DELETE', url: itemUrl, headers })).statusCode).toBe(200)
      expect(await prisma.brandModelProfile.findUnique({ where: { id: beforeDelete.id } })).toBeNull()
      await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
      expect((await app.inject({ method: 'POST', url: `/api/v1/media-upload-sessions/${session.json().data.sessionId}/assets`, headers })).statusCode).toBe(403)
      expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(403)
    } finally {
      await prisma.mediaUploadSession.deleteMany({ where: { createdBy: staffId } })
      await prisma.brandModelProfile.deleteMany({ where: { brand: prefix } })
      await prisma.account.update({ where: { id: staffId }, data: { staffScope: 'store', roles: [role] } })
    }
  })
  it('基于归属门店先筛选后分页，详情仅包含现场档案字段', async () => {
    const query = `?keyword=${prefix}&status=available&businessForm=rental&pageSize=1`
    const first = await get(query)
    expect(first.statusCode, first.body).toBe(200)
    expect(first.json().data.scopeStores).toEqual([])
    const { vehicles, pagination, scopeType, storeId } = first.json().data
    expect({ pagination, scopeType, storeId }).toEqual({ pagination: { current: 1, pageSize: 1, total: 2, pages: 2 }, scopeType: 'store', storeId: 'store_sh_001' })
    const second = (await get(`${query}&page=2`)).json().data.vehicles[0]
    expect(new Set([vehicles[0].id, second.id])).toEqual(new Set([`${prefix}-a`, `${prefix}-b`]))
    const detail = (await get(`/${vehicles[0].id}`)).json().data
    expect(detail).toEqual({ ...vehicles[0], image: '', images: [], richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [], assets: [] } })
    expect(Object.keys(detail).sort()).toEqual('id name brand model vehicleType typeLabel status licensePlate businessForms sourceType seats beds transmission fuelType storeId store insuranceStatus insuranceExpireAt inspectionExpireAt nextMaintenanceAt image images richContent'.split(' ').sort())
    expect(Object.keys(detail.store).sort()).toEqual(['cityId', 'cityName', 'id', 'name'])
    expect((await get(`${query}&storeId=store_hz_001`)).json().data.pagination.total).toBe(0)
    expect((await get(`?keyword=${prefix}&businessForm=hosting`)).json().data.pagination.total).toBe(0)
    expect((await get(`/${prefix}-c`)).statusCode).toBe(404)
    await prisma.vehicle.update({ where: { id: vehicles[0].id }, data: { storeId: 'store_hz_001' } })
    try { expect((await get(`/${vehicles[0].id}`)).statusCode).toBe(404) } finally {
      await prisma.vehicle.update({ where: { id: vehicles[0].id }, data: { storeId: 'store_sh_001' } })
    }
  })
  it('仅本店可人工锁车，相交时段互斥，重复解锁仅生成一次审计', async () => {
    const token = staffToken
    const headers = { authorization: `Bearer ${token}` }
    const vehicleId = `${prefix}-a`, url = `${root}/${vehicleId}/locks`
    const payload = { startDate: '2090-03-01T01:00:00Z', endDate: '2090-03-03T02:00:00Z', lockType: 'maintenance', reason: '保养检修' }
    try {
      expect((await app.inject({ method: 'POST', url: `${root}/${prefix}-c/locks`, headers, payload })).statusCode).toBe(404)
      const locks = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url, headers, payload })))
      expect(locks.map(result => result.statusCode).sort()).toEqual([200, 409])
      const listLocks = () => app.inject({ method: 'GET', url, headers })
      await expectRevoked(listLocks)
      const listed = await listLocks()
      expect(listed.statusCode, listed.body).toBe(200)
      const active = listed.json().data.items
      expect(active).toHaveLength(1)
      await expectRevoked(() => app.inject({ method: 'PATCH', url: url + '/' + active[0].id + '/release', headers, payload: { reason: '检修完成' } }), () => vehicleState(vehicleId))
      for (let i = 0; i < 2; i++) expect((await app.inject({ method: 'PATCH', url: `${url}/${active[0].id}/release`, headers, payload: { reason: '检修完成' } })).statusCode).toBe(200)
      expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, targetId: vehicleId, action: 'vehicles.lock.release' } })).toBe(1)
      expect((await app.inject({ method: 'GET', url, headers })).json().data.items).toEqual([])
    } finally {
      await prisma.vehicleLock.deleteMany({ where: { vehicleId, accountId: staffId } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: vehicleId } })
    }
  })
  it('车辆运营记录按当前门店办理，附件错误时不产生记录和审计', async () => {
    const token = staffToken
    const headers = { authorization: `Bearer ${token}` }, vehicleId = `${prefix}-a`, url = `${root}/${vehicleId}/operation-records`
    const payload = { recordType: 'maintenance', title: '保养更换机油', cost: 321.45, mileage: 38200, handlerName: '测试经办人' }
    try {
      expect((await app.inject({ method: 'POST', url: `${root}/${prefix}-c/operation-records`, headers, payload })).statusCode).toBe(404)
      expect((await app.inject({ method: 'POST', url, headers, payload: { ...payload, assetIds: ['missing-ops-asset'] } })).statusCode).toBe(400)
      const saved = await app.inject({ method: 'POST', url, headers, payload })
      expect(saved.statusCode, saved.body).toBe(200)
      const records = () => get('/' + vehicleId + '/operation-records')
      await expectRevoked(records)
      const listed = await records()
      expect(listed.statusCode, listed.body).toBe(200)
      expect(listed.json().data.items).toEqual([expect.objectContaining({ ...payload, createdById: staffId })])
      expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, targetId: vehicleId, action: 'vehicles.operation_record.create' } })).toBe(1)
    } finally {
      await prisma.vehicleOperationRecord.deleteMany({ where: { vehicleId, createdById: staffId } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: vehicleId } })
    }
  })
  it('车辆状态调整校验归属与原状态，并记录真实操作人', async () => {
    const token = staffToken
    const vehicleId = `${prefix}-a`
    const change = (id: string) => app.inject({ method: 'PATCH', url: `${root}/${id}/status`, headers: { authorization: `Bearer ${token}` }, payload: { previousStatus: 'available', status: 'cleaning', reason: '安排整备' } })
    try {
      expect((await change(`${prefix}-c`)).statusCode).toBe(404)
      expect((await change(vehicleId)).json().data.status).toBe('cleaning')
      expect((await change(vehicleId)).statusCode).toBe(409)
      expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, targetId: vehicleId, action: 'vehicles.status.update', reason: '安排整备' } })).toBe(1)
    } finally {
      await prisma.vehicle.update({ where: { id: vehicleId }, data: { status: 'available' } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: vehicleId, action: 'vehicles.status.update' } })
    }
  })
  it('登记资料校验版本、门店和来源主体，托管绑定与资料同时提交', async () => {
    const headers = { authorization: `Bearer ${staffToken}` }
    const id = `${prefix}-a`, path = `/${id}/registration`
    const original = (await get(path)).json().data
    const owner = await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' }, select: { id: true } })
    const save = (data: Record<string, unknown>) => app.inject({ method: 'PATCH', url: root + path, headers, payload: { previousUpdatedAt: original.updatedAt, ...data } })
    try {
      expect((await get(`/${prefix}-c/registration`)).statusCode).toBe(404)
      expect((await save({ licensePlate: `${prefix}-b` })).statusCode).toBe(409)
      expect((await save({ operationCertificateNo: '临时证号', source: { type: 'partner', ownerId: '无效来源' } })).statusCode).toBe(400)
      expect((await get(path)).json().data).toEqual(original)
      expect((await save({ source: { type: 'hosting', ownerId: staffId } })).statusCode).toBe(400)
      const registration = { operationCertificateNo: '证号一', source: { type: 'hosting', ownerId: owner.id }, businessForms: ['hosting'] }
      await expectRevoked(() => save(registration), () => vehicleState(id))
      const saved = await save(registration)
      expect(saved.statusCode, saved.body).toBe(200)
      expect(await prisma.hostingVehicleBinding.count({ where: { vehicleId: id, accountId: owner.id, status: 'active' } })).toBe(1)
      expect((await save({ licensePlate: '沪测001' })).statusCode).toBe(409)
    } finally {
      await prisma.hostingVehicleBinding.deleteMany({ where: { vehicleId: id, accountId: owner.id } })
      await prisma.vehicle.update({ where: { id }, data: { sourceType: original.sourceType, sourceOwnerId: original.sourceOwnerId, businessForms: original.businessForms, operationCertificateNo: original.operationCertificateNo } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('车辆已有轮播图可调整顺序和封面，拒绝任意外部图片并同步资产引用', async () => {
    const headers = { authorization: `Bearer ${staffToken}` }
    const id = `${prefix}-a`, first = '/vehicle/gallery/1', second = '/vehicle/gallery/2'
    const previous = { image: first, images: [first, second] }
    const asset = await prisma.fileAsset.create({ data: { kind: 'image', url: second, path: second, filename: '二.png', mimeType: 'image/png', size: 1 } })
    try {
      await prisma.vehicle.update({ where: { id }, data: previous })
      await prisma.fileAssetReference.create({ data: { assetId: asset.id, ownerType: 'vehicle', ownerId: id, field: 'images', purpose: 'gallery', sort: 1 } })
      const patch = (image: string) => app.inject({ method: 'PATCH', url: `${root}/${id}/gallery`, headers, payload: { previous, changes: { image, images: [second, first] } } })
      expect((await patch('/vehicle/unknown')).statusCode).toBe(400)
      await expectRevoked(() => patch(second), () => vehicleState(id))
      expect((await patch(second)).statusCode).toBe(200)
      expect((await patch(first)).statusCode).toBe(409)
      expect((await get(`/${id}`)).json().data).toMatchObject({ image: second, images: [second, first] })
      expect(await prisma.fileAssetReference.findMany({ where: { assetId: asset.id }, select: { purpose: true, sort: true }, orderBy: { purpose: 'asc' } })).toEqual([{ purpose: 'cover', sort: 0 }, { purpose: 'gallery', sort: 0 }])
    } finally {
      await prisma.vehicle.update({ where: { id }, data: { image: '', images: [] } })
      await prisma.fileAsset.delete({ where: { id: asset.id } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('车辆规格可独立覆盖且保留布置和设备，拒绝无效尺寸及过期写入', async () => {
    const headers = { authorization: `Bearer ${staffToken}` }
    const id = `${prefix}-a`, path = `/${id}/specification`
    expect((await get(`/${prefix}-c/specification`)).statusCode).toBe(404)
    const previous = (await get(path)).json().data
    const changes = { dimensions: { lengthMm: 5990 }, parameters: { layouts: ['后横床'], equipment: ['冰箱'], freshWaterL: 110 }, tags: ['家庭'], features: ['太阳能'] }
    const patch = (lengthMm: number) => app.inject({ method: 'PATCH', url: root + path, headers, payload: { previous, changes: { ...changes, dimensions: { lengthMm } } } })
    try {
      expect((await patch(-1)).statusCode).toBe(400)
      await expectRevoked(() => patch(5990), () => vehicleState(id))
      expect((await patch(5990)).statusCode).toBe(200)
      expect((await patch(5000)).statusCode).toBe(409)
      expect((await get(path)).json().data).toEqual(changes)
    } finally {
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('员工按详情接口原值保存旧排版时不误报冲突，新正文仍执行清洗', async () => {
    const id = prefix + '-a'
    const original = (await get('/' + id)).json().data.richContent
    const legacy = { ...original, nodes: [{ type: 'paragraph', html: '<p class="old">原说明</p>' }] }
    try {
      await prisma.vehicle.update({ where: { id }, data: { richContent: legacy } })
      const previous = (await get('/' + id)).json().data.richContent
      expect(previous).toEqual(legacy)
      const richContent = { ...previous, nodes: [{ type: 'paragraph', html: '<p class="note">新说明</p>' }] }
      const response = await app.inject({ method: 'PATCH', url: root + '/' + id + '/description',
        headers: { authorization: 'Bearer ' + staffToken }, payload: { previous, richContent } })
      expect(response.statusCode, response.body).toBe(200)
      expect((await get('/' + id)).json().data.richContent.nodes).toEqual([{ type: 'paragraph', html: '<p>新说明</p>' }])
    } finally {
      await prisma.vehicle.update({ where: { id }, data: { richContent: original } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('仅清洗会移除的排版属性发生变化也应拒绝旧原值，且不写审计', async () => {
    const id = prefix + '-a'
    const original = (await get('/' + id)).json().data.richContent
    const legacy = (name: string) => ({ ...original, nodes: [{ type: 'paragraph', html: '<p class="' + name + '">说明</p>' }] })
    try {
      await prisma.vehicle.update({ where: { id }, data: { richContent: legacy('first') } })
      const previous = (await get('/' + id)).json().data.richContent
      await prisma.vehicle.update({ where: { id }, data: { richContent: legacy('second') } })
      const response = await app.inject({ method: 'PATCH', url: root + '/' + id + '/description',
        headers: { authorization: 'Bearer ' + staffToken }, payload: { previous, richContent: original } })
      expect(response.statusCode).toBe(409)
      expect((await get('/' + id)).json().data.richContent).toEqual(legacy('second'))
      expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })).toBe(0)
    } finally {
      await prisma.vehicle.update({ where: { id }, data: { richContent: original } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('同一详情原值并发保存只能成功一次，冲突请求不得覆盖正文或新增审计', async () => {
    const id = prefix + '-a'
    const previous = (await get('/' + id)).json().data.richContent
    const versions = ['第一版', '第二版'].map(text => ({ ...previous, nodes: [{ type: 'text', text }] }))
    try {
      const results = await Promise.all(versions.map(richContent => app.inject({ method: 'PATCH', url: root + '/' + id + '/description',
        headers: { authorization: 'Bearer ' + staffToken }, payload: { previous, richContent } })))
      expect(results.map(r => r.statusCode).sort()).toEqual([200, 409])
      expect((await get('/' + id)).json().data.richContent).toEqual(versions[results.findIndex(r => r.statusCode === 200)])
      expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })).toBe(1)
    } finally {
      await prisma.vehicle.update({ where: { id }, data: { richContent: previous } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('车辆详情图文同店保存，旧版和失效草稿不能覆盖现有内容', async () => {
    const token = staffToken
    const id = `${prefix}-a`
    const previous = (await get(`/${id}`)).json().data.richContent
    const updated = { ...previous, nodes: [{ type: 'text', text: '床铺说明' }] }
    const save = (target: string, mediaUploadSessionIds: string[] = []) => app.inject({ method: 'PATCH', url: `${root}/${target}/description`, headers: { authorization: `Bearer ${token}` }, payload: { previous, richContent: updated, mediaUploadSessionIds } })
    try {
      expect((await save(`${prefix}-c`)).statusCode).toBe(404)
      expect((await save(id, ['missing-session'])).statusCode).toBe(404)
      expect((await save(id)).statusCode).toBe(200)
      expect((await save(id)).statusCode).toBe(409)
      expect((await get(`/${id}`)).json().data.richContent).toEqual(updated)
    } finally {
      await prisma.vehicle.update({ where: { id }, data: { richContent: previous } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('本店车辆基本资料保存后可回读，拒绝跨店及过期原值', async () => {
    const token = staffToken
    const id = `${prefix}-a`
    const { name } = await prisma.vehicle.findUniqueOrThrow({ where: { id }, select: { name: true } })
    const change = (target: string) => app.inject({ method: 'PATCH', url: `${root}/${target}/basic-profile`, headers: { authorization: `Bearer ${token}` }, payload: { previous: { name }, changes: { name: '更新后的车辆名称' } } })
    try {
      expect((await change(`${prefix}-c`)).statusCode).toBe(404)
      expect((await change(id)).statusCode).toBe(200)
      expect((await change(id)).statusCode).toBe(409)
      expect((await get(`/${id}`)).json().data.name).toBe('更新后的车辆名称')
      expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })).toBe(1)
    } finally {
      await prisma.vehicle.update({ where: { id }, data: { name } })
      await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: id, action: 'vehicles.profile.update' } })
    }
  })
  it('保险和年检资料可分字段修改与清除，拒绝跨店和覆盖已变更日期', async () => {
    const token = staffToken
    const change = (suffix: string, previous: string | null, value: string | null) => app.inject({ method: 'PATCH', url: `${root}/${prefix}-${suffix}/compliance`, headers: { authorization: `Bearer ${token}` }, payload: { previous: { inspectionExpireAt: previous }, changes: { inspectionExpireAt: value } } })
    expect((await change('c', null, '2028-02-29')).statusCode).toBe(404)
    expect((await change('a', null, '2028-02-30')).statusCode).toBe(400)
    expect((await change('a', null, '2028-02-29')).statusCode).toBe(200)
    expect((await change('a', null, '2028-03-01')).statusCode).toBe(409)
    expect((await get(`/${prefix}-a`)).json().data.inspectionExpireAt).toBe('2028-02-29T00:00:00.000Z')
    expect((await change('a', '2028-02-29', null)).statusCode).toBe(200)
    expect((await get(`/${prefix}-a`)).json().data.inspectionExpireAt).toBeNull()
    await prisma.adminAuditLog.deleteMany({ where: { actorId: staffId, targetId: `${prefix}-a`, action: 'vehicles.profile.update' } })
  })
  it('退役办理按归属和原状态提交，附件校验失败回滚，并发只登记一次', async () => {
    const token = staffToken
    const vehicleId = `${prefix}-a`
    const retire = (id: string, assetIds: string[] = []) => app.inject({ method: 'POST', url: `${root}/${id}/retire`, headers: { authorization: `Bearer ${token}` },
      payload: { previousStatus: 'available', retireType: 'retired', reason: '车辆退役', assetIds } })
    try {
      expect((await retire(`${prefix}-c`)).statusCode).toBe(404)
      expect((await retire(vehicleId, ['missing-asset'])).statusCode).toBeGreaterThanOrEqual(400)
      expect(await prisma.vehicle.findUnique({ where: { id: vehicleId } })).toMatchObject({ status: 'available' })
      const responses = await Promise.all([retire(vehicleId), retire(vehicleId)])
      expect(responses.map(response => response.statusCode).sort()).toEqual([200, 409])
      expect(responses.find(response => response.statusCode === 200)?.json().data).toMatchObject({
        vehicle: { id: vehicleId, status: 'retired' }, operationRecord: { recordType: 'retire', title: '车辆退役', status: 'retired' }
      })
      expect(await prisma.vehicleOperationRecord.count({ where: { vehicleId, recordType: 'retire' } })).toBe(1)
      expect(await prisma.adminAuditLog.count({ where: { targetId: vehicleId, action: 'vehicles.retire.create' } })).toBe(1)
    } finally {
      await prisma.vehicle.update({ where: { id: vehicleId }, data: { status: 'available' } })
      await prisma.vehicleOperationRecord.deleteMany({ where: { vehicleId, recordType: 'retire' } })
      await prisma.adminAuditLog.deleteMany({ where: { targetId: vehicleId, action: 'vehicles.retire.create' } })
    }
  })
  it('登记调拨立即转移车辆归属，并发重复提交只生成一条调拨和审计', async () => {
    const token = staffToken
    const headers = { authorization: `Bearer ${token}` }
    const vehicleId = `${prefix}-a`, url = `${root}/${vehicleId}/transfers`
    const payload = { fromStoreId: 'store_sh_001', toStoreId: 'store_hz_001', statusAfterTransfer: 'cleaning', reason: '车源调拨' }
    try {
      await expectRevoked(() => app.inject({ method: 'POST', url, headers, payload }), () => vehicleState(vehicleId))
      const results = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url, headers, payload })))
      expect(results.map(result => result.statusCode).sort()).toEqual([200, 404])
      expect(await prisma.vehicle.findUnique({ where: { id: vehicleId } })).toMatchObject({ storeId: 'store_hz_001', status: 'cleaning' })
      expect(await prisma.vehicleTransferRecord.count({ where: { vehicleId, createdById: staffId } })).toBe(1)
      expect(await prisma.adminAuditLog.count({ where: { targetId: vehicleId, actorId: staffId, action: 'vehicles.transfer.create' } })).toBe(1)
      expect((await get(`/${vehicleId}/transfers`)).statusCode).toBe(404)
    } finally {
      await prisma.vehicle.update({ where: { id: vehicleId }, data: { storeId: 'store_sh_001', status: 'available' } })
      await prisma.vehicleTransferRecord.deleteMany({ where: { vehicleId, createdById: staffId } })
      await prisma.adminAuditLog.deleteMany({ where: { targetId: vehicleId, actorId: staffId } })
    }
  })
  it('日历按门店授权，利用率和调拨统计与 PC 一致，员工看不到业务备注', async () => {
    const start = new Date('2027-01-01T00:00:00Z')
    const end = new Date('2027-01-01T23:59:59Z')
    const vehicleId = `${prefix}-a`
    await prisma.vehicleLock.create({ data: { vehicleId, accountId: staffId, startDate: start, endDate: end, expiresAt: end, lockType: 'maintenance', reason: '私有锁车备注' } })
    await prisma.vehicleTransferRecord.create({ data: { vehicleId: `${prefix}-b`, fromStoreId: 'store_hz_001', toStoreId: 'store_sh_001', scheduledAt: start, transferredAt: end, reason: '私有调拨原因' } })
    const transfers = await get(`/${prefix}-b/transfers`)
    expect(transfers.statusCode, transfers.body).toBe(200)
    expect(transfers.json().data.items).toEqual([expect.objectContaining({ reason: '私有调拨原因' })])
    expect((await get(`/${prefix}-c/transfers`)).statusCode).toBe(404)
    const range = 'startDate=2027-01-01&endDate=2027-01-02'
    const path = `/inventory-calendar?${range}&storeId=store_sh_001`
    const response = await get(path)
    expect(response.statusCode, response.body).toBe(200)
    const calendar = response.json().data
    expect(calendar.vehicles.find((row: { id: string }) => row.id === vehicleId).days.map((day: { status: string }) => day.status)).toEqual(['maintenance', 'available'])
    expect(response.body).not.toMatch(/私有锁车备注|私有调拨原因|"reasons"|"orderNo"|"accountId"/)
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
    expect(login.statusCode).toBe(200)
    const pc = await app.inject({ method: 'GET', url: `/api/admin/v1/vehicles${path}`, headers: { authorization: `Bearer ${login.json().data.token}` } })
    expect(pc.statusCode, pc.body).toBe(200)
    const pcSummary = pc.json().data.summary
    for (const key of ['storeBreakdown', 'vehicleUtilization', 'utilizationBreakdown', 'storeRiskAlerts']) expect(calendar.summary[key]).toEqual(pcSummary[key])
    expect(calendar.summary.transferFlowSummary.routeCount).toBeGreaterThan(0)
    expect(calendar.summary.transferFlowSummary.routeCount).toBe(pcSummary.transferFlowSummary.routeCount)
    expect((await get(`/inventory-calendar?${range}&storeId=store_hz_001`)).json().data).toMatchObject({ vehicles: [], summary: { vehicleCount: 0 } })
    for (const invalid of ['startDate=2027-02-30&endDate=2027-03-01', 'startDate=2027-01-01&endDate=2027-03-04']) expect((await get(`/inventory-calendar?${invalid}`)).statusCode).toBe(400)
    expect((await get('/inventory-calendar?startDate=2027-01-01&endDate=2027-03-03')).statusCode).toBe(200)
  })
  it('解绑立即收回车辆范围，仅在职且获授权的总部员工可跨店读取', async () => {
    expect((await app.inject({ method: 'GET', url: root })).statusCode).toBe(401)
    expect((await get('', 'pc_admin')).statusCode).toBe(401)
    await prisma.staffStoreBinding.delete({ where: { accountId_storeId: { accountId: staffId, storeId: 'store_sh_001' } } })
    expect((await get(`/${prefix}-a`)).statusCode).toBe(403)
    expect((await get('/inventory-calendar?startDate=2027-01-01&endDate=2027-01-02')).statusCode).toBe(403)
    await prisma.account.update({ where: { id: staffId }, data: { roles: [platform] } })
    expect((await get()).statusCode).toBe(403)
    await prisma.account.update({ where: { id: staffId }, data: { staffScope: 'headquarters', roles: [platform] } })
    expect((await get(`?keyword=${prefix}`)).json().data).toMatchObject({ scopeType: 'platform', pagination: { total: 3 } })
    const emptyPage = (await get('?keyword=not-a-vehicle-zzz&pageSize=1')).json().data
    expect(emptyPage.vehicles).toEqual([])
    expect(emptyPage.scopeStores).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'store_sh_001' }), expect.objectContaining({ id: 'store_hz_001' })]))
    expect(Object.keys(emptyPage.scopeStores[0]).sort()).toEqual(['cityId', 'cityName', 'id', 'name'])
    await prisma.account.update({ where: { id: staffId }, data: { status: 'disabled' } })
    expect((await get()).statusCode).toBe(401)
    await prisma.account.update({ where: { id: staffId }, data: { roles: [], status: 'active' } })
    expect((await get('/inventory-calendar?startDate=2027-01-01&endDate=2027-01-02')).statusCode).toBe(403)
    expect((await get()).statusCode).toBe(403)
  })
})
