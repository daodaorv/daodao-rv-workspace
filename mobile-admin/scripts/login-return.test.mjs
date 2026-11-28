import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { captureLoginReturn, openAfterLogin } from '../utils/login-return.mjs'

test('微信无参数 POST 发送有效 JSON，查询和显式业务参数不变', async () => {
  const source = readFileSync(new URL('../utils/api.js', import.meta.url), 'utf8')
    .replace('import.meta.env.VITE_API_BASE_URL', JSON.stringify('http://localhost/api'))
    .replace('./login-return.mjs', new URL('../utils/login-return.mjs', import.meta.url).href)
  const { request } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
  const calls = []
  globalThis.uni = { getStorageSync: () => ({ token: 'test-token' }), request(options) {
    calls.push(options)
    options.success({ statusCode: 200, data: { data: {} } })
  } }
  try {
    await request('/work-order/accept', { method: 'POST', idempotencyKey: 'test-key' })
    await request('/work-order/mine')
    const data = { reason: '整改完成' }
    await request('/work-order/complete', { method: 'POST', data })
    assert.deepEqual(calls[0].data, {})
    assert.equal(calls[0].header.Authorization, 'Bearer test-token')
    assert.equal(calls[0].header['Idempotency-Key'], 'test-key')
    assert.equal(calls[1].data, undefined)
    assert.equal(calls[2].data, data)
  } finally { delete globalThis.uni }
})

test('重新登录仅恢复同账号的已知办理页面和必要参数', () => {
  const visited = []
  const navigate = ({ url, success }) => { visited.push(url); success() }
  globalThis.uni = { switchTab: navigate, navigateTo: navigate }
  try {
    const pages = [
      { route: 'pages/orders/handoff', options: { id: 'task-1' } },
      { route: 'pages/orders/incident', options: { orderId: 'order-1', phone: 'ignored' } },
    ]
    const target = captureLoginReturn(pages, 'staff-1')
    openAfterLogin(target, 'staff-1')
    assert.deepEqual(visited, ['/pages/workbench/index', '/pages/orders/handoff?id=task-1', '/pages/orders/incident?orderId=order-1'])
    visited.length = 0
    openAfterLogin(target, 'staff-2')
    assert.deepEqual(visited, ['/pages/workbench/index'])
    assert.equal(captureLoginReturn([{ route: 'pages/orders/detail', options: { id: 'a&b' } }], 'staff-1'), null)
    assert.equal(captureLoginReturn([{ route: 'pages/login/index' }], 'staff-1'), null)
    const incidentPage = { route: 'pages/orders/detail', options: { id: 'order-1', incidentId: 'incident-2' } }
    assert.deepEqual(captureLoginReturn([incidentPage], 'staff-1')?.urls, ['/pages/orders/detail?id=order-1&incidentId=incident-2'])
    const enterpriseRoute = 'pages/enterprise-orders/platform'
    assert.deepEqual(captureLoginReturn([{ route: enterpriseRoute, options: { id: 'master-1', phone: 'ignored' } }], 'staff-1')?.urls, [`/${enterpriseRoute}?id=master-1`])
    assert.deepEqual(captureLoginReturn([{ route: enterpriseRoute, options: { id: 'a&b' } }], 'staff-1')?.urls, [`/${enterpriseRoute}`])
  } finally {
    delete globalThis.uni
  }
})
