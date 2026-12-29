import { Agent, get, type IncomingHttpHeaders } from 'node:http'
import { setImmediate } from 'node:timers/promises'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let staffId = '',
  customerId = '',
  authorization = ''
const roles = [{ id: 6, code: 'finance_admin', type: 'admin', name: '财务管理员' }]
const base = '/api/ops/v1/finance/'
beforeAll(async () => {
  app = await createApp()
  await app.ready()
  const { passwordHash } = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' }, select: { passwordHash: true } })
  const staff = await prisma.account.create({
    data: {
      nickname: '平台财务',
      phone: '13800009672',
      passwordHash,
      userType: 'staff',
      staffScope: 'headquarters',
      status: 'active',
      roles
    }
  })
  staffId = staff.id
  const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: staff.phone, password: 'Passw0rd!' } })
  expect(login.statusCode).toBe(200)
  authorization = 'Bearer ' + login.json().data.token
  const customer = await prisma.account.create({
    data: {
      nickname: '客户',
      phone: '13800009673',
      passwordHash: 'unused',
      userType: 'customer',
      status: 'active',
      roles: []
    }
  })
  customerId = customer.id
})
afterAll(async () => {
  await app.close()
})

it('员工充值、幂等重试和原交易冲正均记入操作审计', async () => {
  const headers = { authorization }
  const recharge = {
    method: 'POST' as const,
    url: base + 'wallet/recharges',
    headers,
    payload: {
      accountId: customerId,
      amount: 10,
      reason: '余额补录',
      idempotencyKey: 'ops-finance-test-create'
    }
  }
  const first = await app.inject(recharge)
  expect(first.statusCode, first.body).toBe(200)
  const transactionId = first.json().data.id
  expect((await app.inject(recharge)).json().data.id).toBe(transactionId)
  const reversal = await app.inject({
    method: 'POST',
    url: base + 'wallet/reversals',
    headers,
    payload: { transactionId, reason: '余额冲正', idempotencyKey: 'ops-finance-test-reverse' }
  })
  expect(reversal.statusCode, reversal.body).toBe(200)
  expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, module: 'wallet' } })).toBe(2)
  expect((await prisma.account.findUniqueOrThrow({ where: { id: customerId } })).balance).toBe(0)
})

it('员工导出产生可下载文件和审计，账号撤权即时生效', async () => {
  const headers = { authorization }
  const result = await app.inject({
    method: 'GET',
    url: base + 'reconciliation/export?from=2026-01-01&to=2026-01-02',
    headers
  })
  expect(result.statusCode, result.body).toBe(200)
  const file = result.json().data.file
  expect(file.downloadUrl).toBe(base + 'reconciliation/files/' + file.id + '/download')
  expect((await app.inject({ method: 'GET', url: file.downloadUrl, headers })).statusCode).toBe(200)
  expect(
    await prisma.adminAuditLog.count({
      where: { actorId: staffId, action: 'finance.reconciliation.export', targetId: file.id }
    })
  ).toBe(1)
  const compare = await app.inject({
    method: 'POST',
    url: base + 'reconciliation/channel-diffs',
    headers,
    payload: {
      provider: 'balance',
      internalFileId: file.id,
      channelStatementCsv: 'trade_no,amount,status\nMOBILE_CHANNEL_ONLY,55.00,SUCCESS'
    }
  })
  expect(compare.statusCode, compare.body).toBe(200)
  const { batch, differences } = compare.json().data
  const history = await app.inject({
    method: 'GET',
    url: base + 'reconciliation/batches/' + batch.id + '/differences',
    headers
  })
  expect(history.json().data.items[0].id).toBe(differences[0].id)
  const path = base + 'reconciliation/channel-differences/' + differences[0].id
  const review = {
    method: 'PATCH' as const,
    url: path + '/review',
    headers,
    payload: { action: 'resolve', remark: '已核对渠道凭证' }
  }
  expect(
    (await Promise.all([app.inject(review), app.inject(review)])).map((r) => r.statusCode).sort()
  ).toEqual([200, 409])
  const adjustment = {
    method: 'POST' as const,
    url: path + '/adjustment',
    headers,
    payload: { remark: '渠道调整', secondConfirmText: '确认生成渠道对账调整凭证' }
  }
  expect(
    (await app.inject({ ...adjustment, payload: { ...adjustment.payload, secondConfirmText: '错误确认' } }))
      .statusCode
  ).toBe(400)
  expect(
    (await Promise.all([app.inject(adjustment), app.inject(adjustment)])).map((r) => r.statusCode).sort()
  ).toEqual([200, 409])
  await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
  expect((await app.inject({ method: 'GET', url: file.downloadUrl, headers })).statusCode).toBe(403)
  await prisma.account.update({ where: { id: staffId }, data: { roles } })
  const pcToken = app.jwt.sign({ sub: staffId, phone: '13800009672', userType: 'pc_admin', roles })
  expect(
    (
      await app.inject({
        method: 'GET',
        url: base + 'payments',
        headers: { authorization: 'Bearer ' + pcToken }
      })
    ).statusCode
  ).toBe(401)
  await prisma.account.update({ where: { id: staffId }, data: { status: 'disabled' } })
  expect((await app.inject({ method: 'GET', url: base + 'payments', headers })).statusCode).toBe(401)
  await prisma.account.update({ where: { id: staffId }, data: { status: 'active' } })
  const store = await prisma.store.findFirstOrThrow()
  await prisma.account.update({ where: { id: staffId }, data: { staffScope: 'store', adminStoreId: store.id } })
  expect((await app.inject({ method: 'GET', url: base + 'payments', headers })).statusCode).toBe(403)
})

it('移动对账仅导出与仅调整的七个动作独立授权', async () => {
  const roleCode = `reconcile_${staffId}`
  const headers = { authorization }
  const root = base + 'reconciliation/'
  const grant = async (action: 'export' | 'adjust') => {
    const permissions = [`finance.reconciliation.${action}`]
    await prisma.adminRolePermission.upsert({
      where: { roleCode }, update: { permissions }, create: { roleCode, roleName: '对账单权', permissions }
    })
  }
  try {
    await grant('export')
    await prisma.account.update({ where: { id: staffId }, data: {
      staffScope: 'headquarters', adminStoreId: null, roles: [{ ...roles[0], code: roleCode }]
    } })
    const exportFile = () => app.inject({ method: 'GET', url: root + 'export?from=2026-01-01&to=2026-01-02', headers })
    const exported = await exportFile()
    expect(exported.statusCode, exported.body).toBe(200)
    const fileId = exported.json().data.file.id
    const download = () => app.inject({ method: 'GET', url: `${root}files/${fileId}/download`, headers })
    expect((await download()).statusCode).toBe(200)
    const compare = () => app.inject({ method: 'POST', url: root + 'channel-diffs', headers, payload: {
      provider: 'balance', internalFileId: fileId, channelStatementCsv: 'trade_no,amount,status\nSINGLE_ACTION,55.00,SUCCESS'
    } })
    const compared = await compare()
    expect(compared.statusCode, compared.body).toBe(200)
    const { batch, differences } = compared.json().data
    const batches = () => app.inject({ method: 'GET', url: root + 'batches', headers })
    const list = await batches()
    expect(list.statusCode, list.body).toBe(200)
    expect(list.json().data.items).toContainEqual(expect.objectContaining({ id: batch.id }))
    const history = () => app.inject({ method: 'GET', url: `${root}batches/${batch.id}/differences`, headers })
    const detail = await history()
    expect(detail.statusCode, detail.body).toBe(200)
    expect(detail.json().data.items[0].id).toBe(differences[0].id)
    const path = `${root}channel-differences/${differences[0].id}`
    const review = () => app.inject({ method: 'PATCH', url: path + '/review', headers, payload: { action: 'resolve', remark: '已核实差异' } })
    expect((await review()).statusCode).toBe(200)
    const adjust = () => app.inject({ method: 'POST', url: path + '/adjustment', headers, payload: {
      remark: '已核实差异', secondConfirmText: '确认生成渠道对账调整凭证'
    } })
    expect((await adjust()).statusCode).toBe(403)
    await grant('adjust')
    for (const call of [exportFile, download, compare, batches, history, review]) {
      const denied = await call()
      expect(denied.statusCode, denied.body).toBe(403)
    }
    const adjusted = await adjust()
    expect(adjusted.statusCode, adjusted.body).toBe(200)
  } finally {
    await prisma.account.update({ where: { id: staffId }, data: { roles } })
    await prisma.adminRolePermission.deleteMany({ where: { roleCode } })
  }
})

it.each(['ops', 'admin'])('%s 对账文件在复用的 HTTP/1.1 连接上每次只发送一次', async prefix => {
  const root = `/api/${prefix}/v1/finance/reconciliation/`
  const headers = { authorization }
  const exported = await app.inject({ method: 'GET', url: `${root}export?from=2026-01-01&to=2026-01-02`, headers })
  expect(exported.statusCode, exported.body).toBe(200)
  const { id } = exported.json().data.file
  const file = await prisma.reconciliationFile.findUniqueOrThrow({ where: { id } })
  const url = `${root}files/${id}/download`
  const auditCount = () => prisma.adminAuditLog.count({ where: { actorId: staffId, action: { not: 'system.permission.denied' } } })
  const before = await auditCount()
  expect((await app.inject({ method: 'GET', url: `${root}files/missing/download`, headers })).statusCode).toBe(404)
  await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
  try {
    expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(403)
  } finally {
    await prisma.account.update({ where: { id: staffId }, data: { roles } })
  }

  const server = await createApp()
  const agent = new Agent({ keepAlive: true, maxSockets: 1 })
  const traces = new Map<string, { sends: number[]; responses: number[]; logs: string[] }>()
  server.addHook('onRequest', async request => {
    const logs: string[] = []
    traces.set(request.id, { sends: [], responses: [], logs })
    for (const level of ['warn', 'error'] as const) {
      request.log[level] = (entry: { err?: { code?: string }; code?: string }) => {
        logs.push(`${level}: ${entry?.err?.code ?? entry?.code ?? 'unknown'}`)
      }
    }
  })
  server.addHook('onSend', async (request, reply, payload) => {
    traces.get(request.id)!.sends.push(reply.statusCode)
    await setImmediate()
    return payload
  })
  server.addHook('onResponse', async (request, reply) => {
    traces.get(request.id)!.responses.push(reply.statusCode)
  })
  try {
    const origin = await server.listen({ host: '127.0.0.1', port: 0 })
    const download = () => new Promise<{ body: Buffer; headers: IncomingHttpHeaders; status?: number; version: string; reused: boolean }>((resolve, reject) => {
      const req = get(origin + url, { headers, agent }, res => {
        const chunks: Buffer[] = []
        res.on('data', chunk => chunks.push(chunk))
        res.on('error', reject)
        res.on('end', () => resolve({ body: Buffer.concat(chunks), headers: res.headers, status: res.statusCode, version: res.httpVersion, reused: req.reusedSocket }))
      })
      req.on('error', reject)
    })
    const bytes = Buffer.from(file.csvText)
    for (const reused of [false, true]) {
      const response = await download()
      await setImmediate()
      expect.soft([...traces.values()].at(-1)).toEqual({ sends: [200], responses: [200], logs: [] })
      expect(response.version).toBe('1.1')
      expect(response.reused).toBe(reused)
      expect(response.status).toBe(200)
      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8')
      expect(response.headers['content-disposition']).toBe(`attachment; filename="${file.fileName}"`)
      expect(response.headers['content-length']).toBe(String(bytes.length))
      expect(response.body).toEqual(bytes)
    }
    expect(traces.size).toBe(2)
    expect(await auditCount()).toBe(before)
    expect(await prisma.reconciliationFile.findUniqueOrThrow({ where: { id } })).toEqual(file)
  } finally {
    agent.destroy()
    await server.close()
  }
})
