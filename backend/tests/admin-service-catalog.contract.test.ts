import { vi, beforeAll, afterAll, describe, expect, it } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>, token = ''
const ids: string[] = []
const base = '/api/admin/v1/service-catalog'
const headers = () => ({ authorization: `Bearer ${token}` })
async function create(overrides = {}) {
  const response = await app.inject({ method: 'POST', url: base, headers: headers(), payload: {
    name: '专项服务标准', category: 'fulfillment', businessLines: ['rental'], ...overrides,
  } })
  expect(response.statusCode, response.body).toBe(200)
  const item = response.json().data
  ids.push(item.id)
  return item
}
beforeAll(async () => {
  app = await createApp()
  const databaseName = new URL(process.env.DATABASE_URL!).pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_[a-z0-9_]+$/)
  expect(process.env.ISOLATED_TEST_TOKEN).toBeTruthy()
  const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN! } })
  expect(identity.statusCode, identity.body).toBe(200)
  expect(identity.json().data.databaseName).toBe(databaseName)
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(response.statusCode, response.body).toBe(200)
  token = response.json().data.token
})
afterAll(async () => {
  await prisma.serviceCatalogItem.deleteMany({ where: { id: { in: ids } } })
  await app?.close()
})
describe('服务目录管理真实契约', () => {
  it('字符串 false 筛选未开放预约项，true 筛选开放项', async () => {
    const hidden = await create({ customerVisible: false })
    const visible = await create({ customerVisible: true })
    for (const [value, included, excluded] of [['false', hidden.id, visible.id], ['true', visible.id, hidden.id]]) {
      const response = await app.inject({ url: `${base}?customerVisible=${value}`, headers: headers() })
      expect(response.statusCode).toBe(200)
      const rows = response.json().data
      expect(rows.some((row: { id: string }) => row.id === included)).toBe(true)
      expect(rows.some((row: { id: string }) => row.id === excluded)).toBe(false)
    }
  })
  it.each(['0', '1', 'yes', 'FALSE', '', 'false&customerVisible=true'])('非法布尔参数 %s 返回400', async value => {
    const response = await app.inject({ url: `${base}?customerVisible=${value}`, headers: headers() })
    expect(response.statusCode, response.body).toBe(400)
  })
  it('编码创建后即不可修改，不依赖执行主体引用', async () => {
    const item = await create()
    const response = await app.inject({ method: 'PATCH', url: `${base}/${item.id}`, headers: headers(), payload: { serviceCode: 'changed_code' } })
    expect(response.statusCode, response.body).toBe(409)
    expect((await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { id: item.id } })).serviceCode).toBe(item.serviceCode)
  })
  it('无业务关联的服务项目可以删除', async () => {
    const item = await create()
    const response = await app.inject({ method: 'DELETE', url: `${base}/${item.id}`, headers: headers() })
    expect(response.statusCode, response.body).toBe(200)
    expect((await prisma.serviceCatalogItem.findUnique({ where: { id: item.id } }))).toBeNull()
  })
  it('有效变更多字段只增加一个版本，空补丁和相同内容不增版', async () => {
    const item = await create()
    const patch = async (payload: object) => {
      const response = await app.inject({ method: 'PATCH', url: `${base}/${item.id}`, headers: headers(), payload })
      expect(response.statusCode, response.body).toBe(200)
      return response.json().data
    }
    expect((await patch({ name: '变更后的标准', requiresExecutor: false })).version).toBe(item.version + 1)
    expect((await patch({ name: '变更后的标准', requiresExecutor: false })).version).toBe(item.version + 1)
    expect((await patch({})).version).toBe(item.version + 1)
    expect((await patch({ status: 'inactive' })).version).toBe(item.version + 2)
  })
  it('自定义项目只有标准定义，客户端不能写入执行能力', async () => {
    const item = await create()
    const response = await app.inject({ url: base, headers: headers() })
    expect(response.json().data.find((row: { id: string }) => row.id === item.id).supportedFlows).toEqual([])
    const forged = await app.inject({ method: 'PATCH', url: `${base}/${item.id}`, headers: headers(), payload: { supportedFlows: ['work_order'] } })
    expect(forged.statusCode).toBe(400)
  })
  it('并发相同内容只增版一次，不同内容分别增版', async () => {
    const item = await create()
    const patch = (payload: object) => app.inject({ method: 'PATCH', url: `${base}/${item.id}`, headers: headers(), payload })
    const identical = await Promise.all([patch({ name: '并发一致内容' }), patch({ name: '并发一致内容' })])
    expect(identical.map(response => response.statusCode)).toEqual([200, 200])
    expect((await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { id: item.id } })).version).toBe(item.version + 1)
    const distinct = await Promise.all([patch({ customerVisible: true }), patch({ requiresExecutor: false })])
    expect(distinct.map(response => response.statusCode)).toEqual([200, 200])
    expect(await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ customerVisible: true, requiresExecutor: false, version: item.version + 3 })
  })
  it('不支持的自定义编码不能发布工单或进入服务询价候选', async () => {
    const item = await create({ customerVisible: true })
    const workOrder = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: headers(), payload: { serviceType: item.serviceCode, publishedAmountCents: 5000, executorAmountCents: 5000 } })
    expect(workOrder.statusCode, workOrder.body).toBe(400)
    const previous = process.env.COOPERATION_MANAGEMENT_ENABLED
    process.env.COOPERATION_MANAGEMENT_ENABLED = 'true'
    try {
      const inquiry = await app.inject({ url: `/api/admin/v1/cooperation/service-inquiries/options?serviceType=${item.serviceCode}&storeIds=store_hz_001`, headers: headers() })
      expect(inquiry.statusCode, inquiry.body).toBe(400)
    } finally {
      if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
      else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
    }
  })
  it('停用标准拒绝新工单，已有工单金额和目录版本快照不变', async () => {
    const original = await prisma.serviceCatalogItem.findUniqueOrThrow({ where: { serviceCode: 'repair' } })
    let workOrderId: string | undefined
    try {
      const input = { serviceType: 'repair', publishedAmountCents: 7000, executorAmountCents: 5000, platformFeeCents: 2000 }
      const created = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: headers(), payload: input })
      expect(created.statusCode, created.body).toBe(200)
      workOrderId = created.json().data.id
      const before = await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: workOrderId } })
      const updated = await app.inject({ method: 'PATCH', url: `${base}/${original.id}`, headers: headers(), payload: { name: '新版维修标准', status: 'inactive' } })
      expect(updated.statusCode, updated.body).toBe(200)
      expect(updated.json().data.supportedFlows).toEqual([])
      const rejected = await app.inject({ method: 'POST', url: '/api/admin/v1/service-work-orders', headers: headers(), payload: input })
      expect(rejected.statusCode, rejected.body).toBe(400)
      expect(await prisma.serviceWorkOrder.findUniqueOrThrow({ where: { id: workOrderId } })).toEqual(before)
      expect(before).toMatchObject({ publishedAmountCents: 7000, executorAmountCents: 5000, platformFeeCents: 2000, serviceCatalogVersion: original.version })
    } finally {
      if (workOrderId) {
        await prisma.commissionFeeRule.deleteMany({ where: { resourceType: 'service', resourceId: workOrderId } })
        await prisma.serviceWorkOrder.delete({ where: { id: workOrderId } })
      }
      await prisma.serviceCatalogItem.update({ where: { id: original.id }, data: { name: original.name, status: original.status, version: original.version } })
    }
  })
  it('关闭合作开关后共享目录仍可读写', async () => {
    const previous = process.env.COOPERATION_MANAGEMENT_ENABLED
    process.env.COOPERATION_MANAGEMENT_ENABLED = 'false'
    try {
      const item = await create()
      const response = await app.inject({ url: base, headers: headers() })
      expect(response.statusCode).toBe(200)
      expect(response.json().data.some((row: { id: string }) => row.id === item.id)).toBe(true)
    } finally {
      if (previous === undefined) delete process.env.COOPERATION_MANAGEMENT_ENABLED
      else process.env.COOPERATION_MANAGEMENT_ENABLED = previous
    }
  })
})
