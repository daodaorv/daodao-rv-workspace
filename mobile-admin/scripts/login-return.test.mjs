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
    assert.equal(captureLoginReturn([{ route: 'pages/vehicles/intake', options: { application: 'application1' } }], 'staff-1'), null)
    assert.deepEqual(captureLoginReturn([{ route: 'pages/vehicles/intake' }], 'staff-1')?.urls, ['/pages/vehicles/intake'])
    const incidentPage = { route: 'pages/orders/detail', options: { id: 'order-1', incidentId: 'incident-2' } }
    assert.deepEqual(captureLoginReturn([incidentPage], 'staff-1')?.urls, ['/pages/orders/detail?id=order-1&incidentId=incident-2'])
    const enterpriseRoute = 'pages/enterprise-orders/platform'
    assert.deepEqual(captureLoginReturn([{ route: enterpriseRoute, options: { id: 'master-1', phone: 'ignored' } }], 'staff-1')?.urls, [`/${enterpriseRoute}?id=master-1`])
    assert.deepEqual(captureLoginReturn([{ route: enterpriseRoute, options: { id: 'a&b' } }], 'staff-1')?.urls, [`/${enterpriseRoute}`])
  } finally {
    delete globalThis.uni
  }
})

test('合作商使用专用登录并校验绑定，员工请求继续使用独立会话', async () => {
  const source = readFileSync(new URL('../utils/api.js', import.meta.url), 'utf8')
    .replace('import.meta.env.VITE_API_BASE_URL', JSON.stringify('http://localhost/api'))
    .replace('./login-return.mjs', new URL('../utils/login-return.mjs', import.meta.url).href)
  const { loginCooperationPartner, request, requestCooperationApplications } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
  const paths = []
  const authHeaders = []
  let allowed = true
  globalThis.uni = {
    getStorageSync: () => ({ token: 'staff-token' }),
    request(options) {
      const path = new URL(options.url).pathname
      paths.push(path)
      authHeaders.push(options.header.Authorization)
      if (path.endsWith('/login')) options.success({ statusCode: 200, data: { data: { accessToken: 'partner-token' } } })
      else if (path.endsWith('/options') && !allowed) options.success({ statusCode: 403, data: { message: '当前账号未绑定有效合作方' } })
      else options.success({ statusCode: 200, data: { data: { stores: [] } } })
    }
  }
  try {
    const session = await loginCooperationPartner('13800000000', 'password')
    await requestCooperationApplications(session.token)
    await request('/staff')
    assert.deepEqual(paths, [
      '/api/v1/cooperation/partner-portal/login', '/api/v1/cooperation/partner-applications/options',
      '/api/v1/cooperation/partner-applications', '/api/staff'
    ])
    assert.deepEqual(authHeaders, [undefined, 'Bearer partner-token', 'Bearer partner-token', 'Bearer staff-token'])
    allowed = false
    await assert.rejects(() => loginCooperationPartner('13800000000', 'password'), /未绑定有效合作方/)
  } finally {
    delete globalThis.uni
  }
})

test('登录后切换工作台失败会重试，两次失败时向表单返回原因', async () => {
  const paths = []
  globalThis.uni = {
    switchTab(options) { paths.push(options.url); options.fail() },
    reLaunch(options) { paths.push(options.url); options.success() }
  }
  try {
    await openAfterLogin(null, 'staff')
    assert.deepEqual(paths, ['/pages/workbench/index', '/pages/workbench/index'])
    globalThis.uni.reLaunch = options => options.fail()
    await assert.rejects(openAfterLogin(null, 'staff'), /登录成功，但页面未能打开/)
  } finally { delete globalThis.uni }
})

test('登录页缓存和刷新令牌均失效时清空会话并留在表单', async () => {
  const source = readFileSync(new URL('../utils/api.js', import.meta.url), 'utf8')
    .replace('import.meta.env.VITE_API_BASE_URL', JSON.stringify('http://localhost/api'))
    .replace('./login-return.mjs', new URL('../utils/login-return.mjs', import.meta.url).href)
  const { request } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
  const calls = []
  let session = { token: 'expired', refreshToken: 'revoked', accountId: 'staff' }
  globalThis.getCurrentPages = () => [{ route: 'pages/login/index' }]
  globalThis.uni = {
    getStorageSync: () => session,
    removeStorageSync() { session = null },
    request(options) {
      calls.push(new URL(options.url).pathname)
      options.success({ statusCode: 401, data: {} })
    }
  }
  try {
    await assert.rejects(request('/v1/users/profile'), /登录已失效，请重新登录/)
    assert.equal(session, null)
    assert.deepEqual(calls, ['/api/v1/users/profile', '/api/v1/auth/refresh-token'])
  } finally {
    delete globalThis.getCurrentPages
    delete globalThis.uni
  }
})
