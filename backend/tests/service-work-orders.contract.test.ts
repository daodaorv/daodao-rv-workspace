import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { randomUUID } from 'node:crypto'

let app: Awaited<ReturnType<typeof createApp>>, admin = '', executor = '', workOrderId = '', commissionPlanId = '', executorDirectoryId = '', packageId = ''
let dispatcherId = '', dispatchToken = ''
async function sessionFor(accountId: string, currentStoreId: string | null = 'store_hz_001') {
  const session = await prisma.session.create({ data: { accountId, currentStoreId, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 600000) } })
  return session.id
}
beforeAll(async () => {
  app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)
  const roles = [{ id: 2, code: 'pc_admin', name: '平台管理', type: 'admin' }]
  const dispatcher = await prisma.account.create({ data: { phone: `dispatch-${randomUUID()}`, passwordHash: 'unused', nickname: '微信调度', roles, userType: 'staff', staffScope: 'headquarters' } })
  dispatcherId = dispatcher.id
  dispatchToken = app.jwt.sign({ sub: dispatcher.id, sessionId: await sessionFor(dispatcher.id, null), phone: dispatcher.phone, userType: 'staff', roles })
  for (const phone of ['13900000000', '13700000000']) {
    const result = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    if (phone === '13900000000') admin = result.json().data.token
    else executor = result.json().data.token
  }
  const workspace = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: { authorization: `Bearer ${executor}` }, payload: { storeId: 'store_hz_001' } })
  expect(workspace.statusCode, workspace.body).toBe(200)
  const adminAccount = await prisma.account.findFirstOrThrow({ where: { phone: '13900000000' }, select: { id: true } })
  const packageRow = await prisma.servicePackage.create({ data: {
    packageNo: `TEST-PKG-${Date.now()}`,
    serviceCode: 'cleaning',
    name: '测试标准整备套餐',
    version: 1,
    storeScopeMode: 'all_stores',
    storeIds: [],
    fixedAmountCents: 6000,
    items: [{ code: 'clean', name: '基础清洁', required: true }],
    evidenceRules: {},
    createdById: adminAccount.id,
    updatedById: adminAccount.id,
  } })
  packageId = packageRow.id
})
it('同车同档期并发维修只发布一单，取消后释放该单占用', async () => {
  const headers = { authorization: `Bearer ${admin}` }
  const url = '/api/admin/v1/service-work-orders'
  const vehicleId = 'vehicle_001'
  const payload = { serviceType: 'repair', vehicleId, publishedAmountCents: 0, executorAmountCents: 0,
    inventoryStartAt: '2098-03-10T10:00:00Z', inventoryEndAt: '2098-03-10T12:00:00Z' }
  const source = await prisma.order.create({ data: {
    orderNo: randomUUID(), accountId: dispatcherId, vehicleId, pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_001',
    pickupTime: new Date(payload.inventoryStartAt), returnTime: new Date(payload.inventoryEndAt), status: 'paid',
    actualAmount: 100, totalAmount: 100, contactName: '维修测试', contactPhone: '13800000000'
  } })
  const responses = await (async () => {
    try {
      expect((await app.inject({ method: 'POST', url, headers, payload })).statusCode).toBe(409)
      await prisma.order.update({ where: { id: source.id }, data: { status: 'suspended' } })
      await prisma.fulfillmentTask.create({ data: { orderId: source.id, taskNo: randomUUID(), taskType: 'repair', status: 'pending' } })
      await prisma.vehicleLock.create({ data: { vehicleId, orderNo: source.orderNo, accountId: dispatcherId,
        startDate: source.pickupTime, endDate: source.returnTime, expiresAt: source.returnTime, lockType: 'customer_order' } })
      return await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url, headers, payload })))
    } finally {
      await prisma.vehicleLock.deleteMany({ where: { orderNo: source.orderNo } })
      await prisma.fulfillmentTask.deleteMany({ where: { orderId: source.id } })
      await prisma.order.delete({ where: { id: source.id } })
    }
  })()
  expect(responses.map(r=>r.statusCode).sort(), responses.map(r=>r.body).join(' / ')).toEqual([200,409])
  const winner = responses.find(r=>r.statusCode===200)!.json().data
  const lock = await prisma.vehicleLock.findFirstOrThrow({where:{vehicleId,orderNo:winner.workOrderNo,releasedAt:null}})
  const cancel = await app.inject({method:'POST',url:`${url}/${winner.id}/cancel`,headers,payload:{note:'取消本次维修'}})
  expect(cancel.statusCode,cancel.body).toBe(200)
  expect((await prisma.vehicleLock.findUniqueOrThrow({where:{id:lock.id}})).releasedAt).not.toBeNull()
})
it('未填写完工日期的维修持续阻止未来预订，直到取消',async()=>{
  const {checkRentalWindowOccupancy}=await import('../src/services/rental-inventory.js')
  const headers={authorization:'Bearer '+admin},url='/api/admin/v1/service-work-orders',vehicleId='vehicle_001'
  const start=new Date('2099-03-10T10:00:00Z'),end=new Date('2099-03-12T10:00:00Z')
  expect(await checkRentalWindowOccupancy(prisma,vehicleId,start,end)).toBe(true)
  const opened=await app.inject({method:'POST',url,headers,payload:{serviceType:'repair',vehicleId,publishedAmountCents:0,executorAmountCents:0,inventoryStartAt:'2098-08-10T10:00:00Z'}})
  expect(opened.statusCode,opened.body).toBe(200)
  expect(await checkRentalWindowOccupancy(prisma,vehicleId,start,end)).toBe(false)
  const cancelled=await app.inject({method:'POST',url:url+'/'+opened.json().data.id+'/cancel',headers,payload:{note:'取消长期维修'}})
  expect(cancelled.statusCode,cancelled.body).toBe(200)
  expect(await checkRentalWindowOccupancy(prisma,vehicleId,start,end)).toBe(true)
})
afterAll(async () => {
  if (workOrderId) {
    await prisma.commissionAllocation.deleteMany({ where: { orderId: workOrderId } })
    await prisma.commissionFeeRule.deleteMany({ where: { resourceType: 'service', resourceId: workOrderId } })
    await prisma.supplierSettlement.deleteMany({ where: { sourceId: workOrderId } })
    await prisma.serviceWorkOrder.delete({ where: { id: workOrderId } })
  }
  if (commissionPlanId) await prisma.commissionPlan.delete({ where: { id: commissionPlanId } })
  if (executorDirectoryId) await prisma.serviceExecutorDirectory.delete({ where: { id: executorDirectoryId } })
  if (packageId) await prisma.servicePackage.delete({ where: { id: packageId } })
  if (dispatcherId) await prisma.account.delete({ where: { id: dispatcherId } })
  await app?.close()
})

describe('整备维修服务工单', () => {
  it('微信派发按实时权限和门店筛选，PC 可读取同一张工单', async () => {
    const roleCode = `dispatch-${randomUUID()}`
    await prisma.adminRolePermission.create({ data: { roleCode, roleName: '工单派发测试', permissions: ['fulfillment.dispatch'] } })
    const roles = [{ id: 12, code: roleCode, name: '派发测试', type: 'admin' }]
    const staff = await prisma.account.create({ data: { phone: roleCode, passwordHash: 'unused', nickname: '门店派发', roles, userType: 'staff', staffScope: 'store', staffStores: { create: { storeId: 'store_hz_001' } } } })
    const session = await prisma.session.create({ data: { accountId: staff.id, currentStoreId: 'store_hz_001', refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 600000) } })
    const headers = { authorization: `Bearer ${app.jwt.sign({ sub: staff.id, phone: staff.phone, userType: 'staff', sessionId: session.id, roles })}` }
    const base = '/api/ops/v1/service-work-orders'
    let id = ''
    try {
      const stores = await app.inject({ method: 'GET', url: `${base}/store-options`, headers })
      expect(stores.statusCode, stores.body).toBe(200)
      expect(stores.json().data.items.map((item: { id: string }) => item.id)).toEqual(['store_hz_001'])
      for (const path of ['?storeId=foreign', '/executor-options?serviceCode=repair&storeId=foreign', '/vehicle-options?storeId=foreign']) {
        expect((await app.inject({ method: 'GET', url: base + path, headers })).statusCode).toBe(403)
      }
      const payload = { serviceType: 'cleaning', packageId, publishedAmountCents: 6000, executorAmountCents: 6000 }
      const vehicles = await app.inject({ method: 'GET', url: `${base}/vehicle-options?storeId=store_hz_001`, headers })
      expect(vehicles.statusCode, vehicles.body).toBe(200)
      expect(vehicles.json().data.items).toContainEqual(expect.objectContaining({ id: 'vehicle_001', storeId: 'store_hz_001' }))
      await prisma.adminRolePermission.update({ where: { roleCode }, data: { permissions: [] } })
      const deniedStores = await app.inject({ method: 'GET', url: `${base}/store-options`, headers })
      expect(deniedStores.statusCode, deniedStores.body).toBe(403)
      const beforeCreate = await prisma.serviceWorkOrder.count()
      const deniedCreate = await app.inject({ method: 'POST', url: base, headers, payload })
      expect(deniedCreate.statusCode, deniedCreate.body).toBe(403)
      expect(await prisma.serviceWorkOrder.count()).toBe(beforeCreate)
      await prisma.adminRolePermission.update({ where: { roleCode }, data: { permissions: ['fulfillment.dispatch'] } })
      const response = await app.inject({ method: 'POST', url: base, headers, payload })
      expect(response.statusCode, response.body).toBe(200)
      id = response.json().data.id
      expect(response.json().data.storeId).toBe('store_hz_001')
      const orders = await app.inject({ method: 'GET', url: `${base}?storeId=store_hz_001&sourceNo=${response.json().data.workOrderNo}`, headers })
      expect(orders.statusCode, orders.body).toBe(200)
      expect(orders.json().data).toMatchObject({ total: 1, items: [{ id, storeId: 'store_hz_001', status: 'published' }] })
      const timeline = await app.inject({ method: 'GET', url: `/api/admin/v1/service-work-orders/${id}/timeline`, headers: { authorization: `Bearer ${admin}` } })
      expect(timeline.json().data.workOrder.id).toBe(id)
      await prisma.adminRolePermission.update({ where: { roleCode }, data: { permissions: [] } })
      const beforeCancel = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id } })
      const denied = await app.inject({ method: 'POST', url: `${base}/${id}/cancel`, headers, payload: { note: '撤权后禁止取消' } })
      expect(denied.statusCode, denied.body).toBe(403)
      expect((await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id } })).status).toBe('published')
      expect(await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id } })).toEqual(beforeCancel)
      await prisma.adminRolePermission.update({ where: { roleCode }, data: { permissions: ['fulfillment.dispatch'] } })
      const cancelled = await app.inject({ method: 'POST', url: `${base}/${id}/cancel`, headers, payload: { note: '撤权后禁止取消' } })
      expect(cancelled.statusCode, cancelled.body).toBe(200)
      expect(cancelled.json().data).toMatchObject({ id, status: 'cancelled' })
      expect((await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id } })).status).toBe('cancelled')
    } finally {
      if (id) await prisma.serviceWorkOrder.delete({ where: { id } })
      await prisma.account.delete({ where: { id: staff.id } })
      await prisma.adminRolePermission.delete({ where: { roleCode } })
    }
  })
  it('按门店及关联单号组合过滤并分页，不忽略未知关联号', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const ids: string[] = []
    try {
      for (let i = 0; i < 2; i++) {
        const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload: { serviceType: 'cleaning', packageId, storeId: 'store_hz_001', publishedAmountCents: 6000, executorAmountCents: 6000 } })
        expect(created.statusCode, created.body).toBe(200)
        ids.push(created.json().data.id)
        await prisma.serviceWorkOrder.update({ where: { id: ids[i] }, data: { sourceNo: 'TASK3-FILTER' } })
      }
      const response = await app.inject({ method: 'GET', url: '/api/admin/v1/service-work-orders?storeId=store_hz_001&sourceNo=TASK3-FILTER&page=2&pageSize=1', headers })
      expect(response.statusCode, response.body).toBe(200)
      expect(response.json().data).toMatchObject({ total: 2, page: 2, pageSize: 1 })
      expect(response.json().data.items).toHaveLength(1)
      const foreign = await app.inject({ method: 'GET', url: '/api/admin/v1/service-work-orders?storeId=missing-store&sourceNo=TASK3-FILTER', headers })
      expect(foreign.json().data).toMatchObject({ items: [], total: 0 })
      const absent = await app.inject({ method: 'GET', url: '/api/admin/v1/service-work-orders?sourceNo=does-not-exist-task3', headers })
      expect(absent.json().data).toMatchObject({ items: [], total: 0 })
    } finally { await prisma.serviceWorkOrder.deleteMany({ where: { id: { in: ids } } }) }
  })

  it('整备只能使用服务端启用且适用门店的套餐，不能自填快照或省略门店', async () => {
    const headers = { authorization: `Bearer ${admin}` }
    const base = { serviceType: 'cleaning', storeId: 'store_hz_001', publishedAmountCents: 6000, executorAmountCents: 6000 }
    const noPackage = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload: base })
    expect(noPackage.statusCode, noPackage.body).toBe(400)
    const changedPrice = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload: { ...base, packageId, executorAmountCents: 5000 } })
    expect(changedPrice.statusCode, changedPrice.body).toBe(400)
    const fakeSnapshot = { id: 'fake', version: 1, name: '伪造套餐', fixedAmountCents: 6000, items: [{ code: 'fake', name: '伪造内容' }] }
    const forged = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload: { ...base, packageSnapshot: fakeSnapshot } })
    expect(forged.statusCode, forged.body).toBe(400)
    const noStore = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload: { ...base, storeId: undefined, packageId } })
    expect(noStore.statusCode, noStore.body).toBe(400)
    const forgedNested = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload: { ...base, packageId, requirementSnapshot: { packageSnapshot: fakeSnapshot } } })
    expect(forgedNested.statusCode, forgedNested.body).toBe(200)
    const id = forgedNested.json().data.id
    try {
      expect(forgedNested.json().data.requirementSnapshot.packageSnapshot).toMatchObject({ id: packageId, fixedAmountCents: 6000, name: '测试标准整备套餐' })
      await prisma.servicePackage.update({ where: { id: packageId }, data: { status: 'inactive' } })
      const inactive = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload: { ...base, packageId } })
      expect(inactive.statusCode, inactive.body).toBe(400)
    } finally {
      await prisma.servicePackage.update({ where: { id: packageId }, data: { status: 'active' } })
      await prisma.serviceWorkOrder.delete({ where: { id } })
    }
  })

  it('停用服务标准后拒绝新工单并保留既有工单快照', async () => {
    const catalog = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'repair' } })
    const headers = { authorization: `Bearer ${admin}` }
    const payload = { serviceType: 'repair', publishedAmountCents: 7000, executorAmountCents: 5000, platformFeeCents: 2000 }
    let createdId: string | undefined
    try {
      const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload })
      expect(created.statusCode, created.body).toBe(200)
      createdId = created.json().data.id
      const before = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: createdId } })
      await prisma.serviceCatalogItem.update({ where: { id: catalog.id }, data: { status: 'inactive', version: { increment: 1 } } })
      const rejected = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers, payload })
      expect(rejected.statusCode, rejected.body).toBe(400)
      expect(await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: createdId } })).toEqual(before)
      expect(before).toMatchObject({ publishedAmountCents: 7000, executorAmountCents: 5000, platformFeeCents: 2000, serviceCatalogVersion: catalog.version })
    } finally {
      await prisma.serviceCatalogItem.update({ where: { id: catalog.id }, data: { status: catalog.status, version: catalog.version } })
      if (createdId) {
        await prisma.commissionFeeRule.deleteMany({ where: { resourceType: 'service', resourceId: createdId } })
        await prisma.serviceWorkOrder.delete({ where: { id: createdId } })
      }
    }
  })

  it('待接列表按每个目录的服务及门店组合隔离，且多人抢单只有一人成功', async () => {
    const adminHeaders = { authorization: `Bearer ${admin}` }
    const foreignStore = await prisma.store.findFirstOrThrow({ where: { id: { not: 'store_hz_001' } } })
    const cleaning = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'cleaning' } })
    const repair = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'repair' } })
    const accounts: string[] = [], directoryIds: string[] = [], orderIds: string[] = []
    try {
      const tokens: string[] = []
      for (let i = 0; i < 2; i++) {
        const account = await prisma.account.create({ data: { phone: `claim-${Date.now()}-${i}`, passwordHash: 'not-a-login-hash', nickname: '整备抢单测试', staffStores: { create: [{ storeId: 'store_hz_001' }, { storeId: foreignStore.id }] }, userType: 'staff', staffScope: 'store', roles: [] } })
        accounts.push(account.id)
        tokens.push(app.jwt.sign({ sub: account.id, sessionId: await sessionFor(account.id), phone: account.phone, userType: 'staff', roles: [] }))
        for (const [catalogId, storeId] of [[cleaning.id, 'store_hz_001'], [repair.id, foreignStore.id]]) {
          const directory = await prisma.serviceExecutorDirectory.create({ data: { name: '门店限定测试目录', subjectType: 'account', accountId: account.id, status: 'active', createdById: account.id, types: { create: { serviceCatalogItemId: catalogId } }, stores: { create: { storeId } } } })
          directoryIds.push(directory.id)
        }
      }
      for (const storeId of ['store_hz_001', foreignStore.id]) {
        const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: adminHeaders, payload: { serviceType: 'cleaning', storeId, packageId, publishedAmountCents: 6000, executorAmountCents: 6000 } })
        expect(created.statusCode, created.body).toBe(200)
        orderIds.push(created.json().data.id)
      }
      const listed = await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers: { authorization: `Bearer ${tokens[0]}` } })
      expect(listed.statusCode, listed.body).toBe(200)
      const ids = listed.json().data.items.map((row: { id: string }) => row.id)
      expect(ids).toContain(orderIds[0])
      expect(ids).not.toContain(orderIds[1])
      const foreign = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${orderIds[1]}/accept`, headers: { authorization: `Bearer ${tokens[0]}` } })
      expect(foreign.statusCode, foreign.body).toBe(403)
      const results = await Promise.all(tokens.map(token => app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${orderIds[0]}/accept`, headers: { authorization: `Bearer ${token}` } })))
      expect(results.map(row => row.statusCode).sort()).toEqual([200, 409])
      expect(await prisma.adminAuditLog.count({ where: { targetId: orderIds[0], action: 'service_work_order.accept' } })).toBe(1)
      const saved = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: orderIds[0] } })
      const directory = await prisma.serviceExecutorDirectory.findUniqueOrThrow({ where: { id: saved.executorDirectoryId! } })
      expect(directory.accountId).toBe(saved.assigneeId)
    } finally {
      await prisma.serviceWorkOrder.deleteMany({ where: { id: { in: orderIds } } })
      await prisma.serviceExecutorDirectory.deleteMany({ where: { id: { in: directoryIds } } })
      await prisma.account.deleteMany({ where: { id: { in: accounts } } })
    }
  })

  it('不能绕过列表直接接取其他门店未分配工单', async () => {
    const foreignStore = await prisma.store.findFirstOrThrow({ where: { id: { not: 'store_hz_001' } } })
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: { authorization: `Bearer ${admin}` }, payload: { serviceType: 'cleaning', packageId, storeId: foreignStore.id, publishedAmountCents: 6000, executorAmountCents: 6000 } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id as string
    let temporaryAccountId: string | undefined
    try {
      const account = await prisma.account.create({ data: { phone: `scope-${id}`, passwordHash: 'not-a-login-hash', nickname: '工单权限测试', userType: 'staff', staffScope: 'store', roles: [], staffStores: { create: { storeId: 'store_hz_001' } } } })
      temporaryAccountId = account.id
      const token = app.jwt.sign({ sub: account.id, sessionId: await sessionFor(account.id), phone: account.phone, userType: 'staff', roles: [] })
      const headers = { authorization: `Bearer ${token}` }
      const listed = await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers })
      expect(listed.statusCode).toBe(403)
      const claimed = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${id}/accept`, headers })
      expect(claimed.statusCode, claimed.body).toBe(403)
      const eligibility = async () => (await app.inject({ method: 'GET', url: '/api/v1/users/profile', headers })).json().data.canExecuteServiceWorkOrders
      expect(await eligibility()).toBe(false)
      const directory = await prisma.serviceExecutorDirectory.create({ data: { name: '执行入口验收', accountId: account.id, createdById: account.id } })
      try {
        expect(await eligibility()).toBe(true)
        expect((await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers })).statusCode).toBe(200)
        await prisma.serviceExecutorDirectory.update({ where: { id: directory.id }, data: { status: 'disabled' } })
        expect(await eligibility()).toBe(false)
        expect((await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers })).statusCode).toBe(403)
      } finally {
        await prisma.serviceExecutorDirectory.delete({ where: { id: directory.id } })
      }
      const unchanged = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id } })
      expect(unchanged.status).toBe('published')
      expect(unchanged.assigneeId).toBeNull()
      expect(unchanged.acceptedAt).toBeNull()
      expect(unchanged.acceptedById).toBeNull()
    } finally {
      await prisma.serviceWorkOrder.delete({ where: { id } })
      if (temporaryAccountId) await prisma.account.delete({ where: { id: temporaryAccountId } })
    }
  })

  it('整备执行人员不能看到或接取维修工单', async () => {
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: { authorization: `Bearer ${admin}` }, payload: { serviceType: 'repair', storeId: 'store_hz_001', publishedAmountCents: 6000, executorAmountCents: 6000 } })
    expect(created.statusCode, created.body).toBe(200)
    const id = created.json().data.id as string
    const phone = `cleaning-scope-${id}`
    let accountId = ''
    try {
      const account = await prisma.account.create({ data: { phone, passwordHash: 'not-a-login-hash', nickname: '整备权限测试', userType: 'staff', staffScope: 'store', roles: ['service_cleaning_executor'], staffStores: { create: { storeId: 'store_hz_001' } } } })
      accountId = account.id
      const token = app.jwt.sign({ sub: account.id, sessionId: await sessionFor(account.id), phone, userType: 'staff', roles: ['service_cleaning_executor'] as any })
      const headers = { authorization: `Bearer ${token}` }
      const listed = await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers })
      expect(listed.statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${id}/accept`, headers })).statusCode).toBe(403)
    } finally {
      await prisma.serviceWorkOrder.delete({ where: { id } })
      if (accountId) await prisma.account.delete({ where: { id: accountId } })
    }
  })

  it('执行人员只能接单并提交自己的工单，完成前不生成付款状态', async () => {
    const adminHeaders = { authorization: `Bearer ${admin}` }
    const adminAccount = await prisma.account.findFirstOrThrow({ where: { phone: '13900000000' }, select: { id: true } })
    const executorAccount = await prisma.account.findFirstOrThrow({ where: { phone: '13700000000' }, select: { id: true } })
    const cleaningCatalog = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'cleaning' }, select: { id: true } })
    const executorDirectory = await prisma.serviceExecutorDirectory.create({
      data: {
        name: '测试整备执行主体',
        subjectType: 'account',
        accountId: executorAccount.id,
        status: 'active',
        createdById: adminAccount.id,
        types: { create: [{ serviceCatalogItemId: cleaningCatalog.id }] },
        stores: { create: [{ storeId: 'store_hz_001' }] },
      },
    })
    executorDirectoryId = executorDirectory.id
    const boundCleaning = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: adminHeaders, payload: { serviceType: 'cleaning', packageId, storeId: 'store_hz_001', executorDirectoryId: executorDirectory.id, publishedAmountCents: 6000, executorAmountCents: 6000 } })
    expect(boundCleaning.statusCode, boundCleaning.body).toBe(400)
    const plan = await prisma.commissionPlan.create({ data: { planNo: `SERVICE-TEST-${Date.now()}`, version: 1, businessType: 'service', status: 'approved', basisType: 'gross_excluded_fee', participants: [{ partyId: 'platform', role: 'platform', basisPoints: 7000 }, { partyId: 'partner-test', role: 'partner', basisPoints: 3000 }], snapshot: { purpose: 'service work order contract test' }, createdById: adminAccount.id, approvedById: adminAccount.id, approvedAt: new Date(), effectiveFrom: new Date(Date.now() - 60_000), settlementTrigger: 'acceptance', settlementCycle: 'manual', refundAdjustmentRule: 'proportional' } })
    commissionPlanId = plan.id
    const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: adminHeaders, payload: { serviceType: 'cleaning', packageId, storeId: 'store_hz_001', publishedAmountCents: 7000, executorAmountCents: 6000, platformFeeCents: 1000, vehicleId:'vehicle_001', inventoryStartAt:'2097-07-01T10:00:00Z', inventoryEndAt:'2097-07-01T12:00:00Z', requirementSnapshot: { copy: '整备车辆' } } })
    expect(created.statusCode, created.body).toBe(200)
    workOrderId = created.json().data.id
    const activeLocks=()=>prisma.vehicleLock.count({where:{orderNo:created.json().data.workOrderNo, vehicleId:'vehicle_001',lockType:'maintenance',releasedAt:null}})
    expect(await activeLocks()).toBe(1)
    expect(created.json().data.executorDirectoryId).toBeNull()
    expect(created.json().data.feeSnapshot).toEqual(expect.arrayContaining([
      expect.objectContaining({ feeType: 'executor_fee', amountCents: 6000, excludeFromCommission: true }),
      expect.objectContaining({ feeType: 'platform_service_fee', amountCents: 1000, excludeFromCommission: false }),
    ]))
    expect(created.json().data.commissionSnapshot).toMatchObject({version:1,plan:{id:plan.id,version:1},sourcePartners:[]})
    // 发布后修改方案和收费规则，既有工单仍按发布时的700/300比例结算。
    await prisma.commissionPlan.update({where:{id:plan.id},data:{status:'draft',participants:[{partyId:'platform',role:'platform',basisPoints:10000}],excludedFeeTypes:['platform_service_fee']}})
    await prisma.commissionFeeRule.create({ data: { resourceType: 'service', resourceId: workOrderId, feeType: 'platform_service_fee', excludeFromCommission: false, createdById: adminAccount.id } })
    const headers = { authorization: `Bearer ${executor}` }
    const list = await app.inject({ method: 'GET', url: '/api/ops/v1/service-work-orders/mine', headers })
    expect(list.statusCode).toBe(200)
    expect(list.json().data.items.some((item: { id: string }) => item.id === workOrderId)).toBe(true)
    expect(list.json().data.items.find((item: { id: string }) => item.id === workOrderId)).not.toHaveProperty('commissionSnapshot')
    expect(list.json().data.items.find((item: { id: string }) => item.id === workOrderId)).toMatchObject({ serviceCode: 'cleaning', sourceType: 'manual' })
    const accepted = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/accept`, headers })
    expect(accepted.statusCode).toBe(200)
    expect(accepted.json().data.status).toBe('accepted')
    expect((await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: workOrderId }, select: { executorDirectoryId: true } })).executorDirectoryId).toBe(executorDirectory.id)
    const forbiddenUpload = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/evidence/upload`, headers: { authorization: `Bearer ${admin}`, 'content-type': 'multipart/form-data; boundary=boundary' }, payload: '--boundary\r\nContent-Disposition: form-data; name="file"; filename="not-owner.jpg"\r\nContent-Type: image/jpeg\r\n\r\nnot owner\r\n--boundary--\r\n' })
    expect(forbiddenUpload.statusCode).toBe(403)
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64')
    const upload = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/evidence/upload`, headers: { authorization: `Bearer ${executor}`, 'content-type': 'multipart/form-data; boundary=boundary' }, payload: Buffer.concat([Buffer.from('--boundary\r\nContent-Disposition: form-data; name="file"; filename="service-evidence.png"\r\nContent-Type: image/png\r\n\r\n'), png, Buffer.from('\r\n--boundary--\r\n')]) })
    expect(upload.statusCode).toBe(200)
    const evidenceAssetId = upload.json().data.id
    expect(evidenceAssetId).toBeTruthy()
    const evidenceAsset = await prisma.fileAsset.findUniqueOrThrow({ where: { id: evidenceAssetId }, select: { objectKey: true } })
    const originalObjectKey = evidenceAsset.objectKey
    if (!originalObjectKey) throw new Error('服务工单证据对象缺少 OSS key')
    const forgedObjectKey = originalObjectKey.replace('/evidence/', '/attachment/')
    await prisma.fileAsset.update({ where: { id: evidenceAssetId }, data: { objectKey: forgedObjectKey, path: forgedObjectKey } })
    const forgedComplete = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/complete`, headers, payload: { assetIds: [evidenceAssetId] } })
    expect(forgedComplete.statusCode).toBe(400)
    await prisma.fileAsset.update({ where: { id: evidenceAssetId }, data: { objectKey: originalObjectKey, path: originalObjectKey } })
    const completed = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/complete`, headers, payload: { assetIds: [evidenceAssetId] } })
    expect(completed.statusCode).toBe(200)
    expect(completed.json().data.status).toBe('pending_acceptance')
    expect(await activeLocks()).toBe(1)
    const dispatchHeaders = { authorization: `Bearer ${dispatchToken}` }
    const base = '/api/ops/v1/service-work-orders'
    const options = await app.inject({ method: 'GET', url: `${base}/executor-options?serviceCode=cleaning&storeId=store_hz_001`, headers: dispatchHeaders })
    expect(options.statusCode, options.body).toBe(200)
    expect(options.json().data.items).toContainEqual({ id: executorDirectory.id, name: executorDirectory.name, subjectType: 'account' })
    const state = async () => ({
      order: await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: workOrderId } }),
      locks: await activeLocks(),
      settlements: await prisma.supplierSettlement.count({ where: { sourceId: workOrderId } }),
      allocations: await prisma.commissionAllocation.count({ where: { orderId: workOrderId } }),
      audits: await prisma.adminAuditLog.count({ where: { targetId: workOrderId } }),
    })
    const expectDenied = async (action: 'return' | 'approve' | 'rework-accept', actor: typeof headers, note?: string) => {
      const before = await state()
      const result = await app.inject({ method: 'POST', url: `${base}/${workOrderId}/${action}`, headers: actor, ...(note ? { payload: { note } } : {}) })
      expect(result.statusCode, result.body).toBe(403)
      expect(await state()).toEqual(before)
    }
    await expectDenied('return', headers, '请补充车内清洁照片并重新处理')
    const returned = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/return`, headers: dispatchHeaders, payload: { note: '请补充车内清洁照片并重新处理' } })
    expect(returned.statusCode).toBe(200)
    expect(returned.json().data.status).toBe('returned_for_rework')
    await expectDenied('rework-accept', dispatchHeaders)
    const reaccepted = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/rework-accept`, headers })
    expect(reaccepted.statusCode).toBe(200)
    const recompleted = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/complete`, headers, payload: { assetIds: [evidenceAssetId] } })
    expect(recompleted.statusCode).toBe(200)
    expect(recompleted.json().data.status).toBe('pending_acceptance')
    expect(await activeLocks()).toBe(1)
    const deniedContent = await app.inject({ method: 'GET', url: `${base}/${workOrderId}/evidence/${evidenceAssetId}/content`, headers })
    expect(deniedContent.statusCode).toBe(403)
    const evidenceRead = await app.inject({ method: 'GET', url: `/api/ops/v1/service-work-orders/${workOrderId}/evidence/${evidenceAssetId}/content`, headers: dispatchHeaders })
    expect(evidenceRead.statusCode, evidenceRead.body).toBe(200)
    expect(evidenceRead.headers['cache-control']).toBe('private, no-store')
    expect(evidenceRead.rawPayload).toEqual(png)
    const deniedEvidence = await app.inject({ method: 'GET', url: `/api/admin/v1/service-work-orders/${workOrderId}/evidence/${evidenceAssetId}/content`, headers })
    expect(deniedEvidence.statusCode).toBe(403)
    const alienEvidence = await app.inject({ method: 'GET', url: `/api/admin/v1/service-work-orders/${workOrderId}/evidence/not-this-order/content`, headers: adminHeaders })
    expect(alienEvidence.statusCode).toBe(404)
    await expectDenied('approve', headers, '已核验整备照片和结果')
    const approved = await app.inject({ method: 'POST', url: `/api/ops/v1/service-work-orders/${workOrderId}/approve`, headers: dispatchHeaders, payload: { note: '已核验整备照片和结果' } })
    expect(approved.statusCode).toBe(200)
    expect(approved.json().data.status).toBe('completed')
    expect(await activeLocks()).toBe(0)
    const assigned = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: workOrderId }, select: { assigneeId: true } })
    const payable = await prisma.supplierSettlement.findUnique({ where: { subjectId_sourceType_sourceId: { subjectId: assigned.assigneeId!, sourceType: 'cleaning', sourceId: workOrderId } } })
    expect(payable?.approvedCents).toBe(6000)
    expect(payable?.privateCostSnapshot).toMatchObject({ serviceType: 'cleaning', executorAmountCents: 6000 })
    const allocations = await prisma.commissionAllocation.findMany({ where: { orderId: workOrderId }, orderBy: { partyRole: 'asc' } })
    expect(allocations.map(item => item.amountCents)).toEqual([300, 700])
    expect(allocations.every(item => item.basisCents === 1000)).toBe(true)
    const repeat = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/approve`, headers: adminHeaders, payload: { note: '重复验收幂等检查' } })
    expect(repeat.statusCode).toBe(200)
    expect(await prisma.supplierSettlement.count({ where: { sourceId: workOrderId } })).toBe(1)
    expect(
      await prisma.adminAuditLog.count({
        where: {
          targetId: workOrderId,
          action: {
            in: [
              'service_work_order.accept',
              'service_work_order.rework_accept',
              'service_work_order.complete',
              'service_work_order.return',
              'service_work_order.approve',
            ],
          },
        },
      }),
    ).toBeGreaterThanOrEqual(5)
    expect(await prisma.commissionAllocation.count({ where: { orderId: workOrderId } })).toBe(2)
    const overRefund = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/commission-refund-adjustment`, headers: adminHeaders, payload: { refundId: `refund-over-${Date.now()}`, refundCents: 7001, reason: '超额退款边界' } })
    expect(overRefund.statusCode, overRefund.body).toBe(400)
    const refundId = `refund-${Date.now()}`
    const refund = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/commission-refund-adjustment`, headers: adminHeaders, payload: { refundId, refundCents: 500, commissionableRefundCents: 400, reason: '部分退款冲减分润' } })
    expect(refund.statusCode, refund.body).toBe(200)
    const repeatRefund = await app.inject({ method: 'POST', url: `/api/admin/v1/service-work-orders/${workOrderId}/commission-refund-adjustment`, headers: adminHeaders, payload: { refundId, refundCents: 500, commissionableRefundCents: 400, reason: '重复退款编号幂等' } })
    expect(repeatRefund.statusCode, repeatRefund.body).toBe(200)
    expect(repeatRefund.json().data.created).toBe(false)
    const adjusted = await prisma.commissionAllocation.findMany({ where: { orderId: workOrderId }, orderBy: { partyRole: 'asc' } })
    expect(adjusted.map(item => item.adjustmentCents)).toEqual([120, 280])
    expect(await prisma.commissionAdjustment.count({ where: { orderId: workOrderId, sourceReference: refundId } })).toBe(2)
  })

  it('拒绝收费项快照与发布金额不一致，避免分润基数被篡改', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: { authorization: `Bearer ${admin}` }, payload: {
      serviceType: 'repair', storeId: 'store_hz_001', publishedAmountCents: 7000, executorAmountCents: 6000, platformFeeCents: 1000,
      feeSnapshot: [{ id: 'only-platform', feeType: 'platform_service_fee', name: '平台服务费', amountCents: 1000, excludeFromCommission: false }],
    } })
    expect(response.statusCode, response.body).toBe(400)
    expect(response.json().message).toContain('收费项快照合计必须等于工单发布金额')
  })

  it('拒绝不在服务收费项目录中的自定义收费项', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: { authorization: `Bearer ${admin}` }, payload: {
      serviceType: 'repair', storeId: 'store_hz_001', publishedAmountCents: 1000, executorAmountCents: 0, platformFeeCents: 1000,
      feeSnapshot: [{ id: 'unsupported', feeType: 'private_cost', name: '内部成本', amountCents: 1000, excludeFromCommission: true }],
    } })
    expect(response.statusCode, response.body).toBe(400)
    expect(response.json().message).toContain('不在标准目录中')
  })
})
