import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>
let authorization: string

beforeAll(async () => {
  app = await createApp()
  const account = await app.prisma.account.findFirstOrThrow({
    where: { userType: 'pc_admin', status: 'active', roles: { path: '$[0].code', equals: 'pc_admin' } }
  })
  authorization = 'Bearer ' + app.jwt.sign({ sub: account.id, phone: account.phone, userType: account.userType, roles: [] })
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await app?.close()
})

describe('租赁结算总表', () => {
  const url = '/api/admin/v1/commission/rental-reconciliation'

  it('分润开关关闭时拒绝读取总表', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'false')
    const response = await app.inject({ url, headers: { authorization } })
    expect(response.statusCode).toBe(503)
  })

  it('导出单个带固定科目列的总表，科目筛选不影响导出', async () => {
    vi.stubEnv('COMMISSION_MANAGEMENT_ENABLED', 'true')
    const request = (suffix: string) => app.inject({ url: url + suffix, headers: { authorization } })
    const list = await request('?subject=__nonexistent__')
    expect(list.statusCode).toBe(200)
    expect(list.json().data).toEqual({ items: [], total: 0 })
    const exportWithFilter = await request('/export?subject=__nonexistent__')
    const exportWithoutFilter = await request('/export')
    expect(exportWithFilter.statusCode).toBe(200)
    expect(exportWithFilter.headers['content-disposition']).toContain('attachment')
    expect(exportWithFilter.payload).toBe(exportWithoutFilter.payload)
    expect(exportWithFilter.payload.split('\r\n')[0]).toContain('"托管应付","合作商分润应付","底价应付"')
    expect(exportWithFilter.payload.split('\r\n')[0]).toContain('"门店服务费","异地还车费","保险费"')
  })
})
