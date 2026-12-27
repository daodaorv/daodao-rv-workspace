import { expect, test } from '@playwright/test'

test('管理端真实 Cookie 在刷新后轮换且退出后失效', async ({ page, baseURL }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', '仅在隔离环境运行')
  const api = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL + '/v1/auth'
  const headers = { origin: baseURL!, 'x-pc-session': '1' }
  const login = await page.request.post(api + '/login', { headers, data: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.ok()).toBeTruthy()
  expect((await login.json()).data.refreshToken).toBeUndefined()
  const cookie = async () => (await page.context().cookies(api + '/refresh-token')).find(item => item.name === 'pc_refresh')
  const before = await cookie()
  expect(before?.httpOnly).toBe(true)
  const restored = page.waitForResponse(response => response.url() === api + '/refresh-token')
  await page.goto('/')
  expect((await restored).status()).toBe(200)
  expect((await cookie())?.value !== before?.value).toBe(true)
  expect(await page.evaluate(() => localStorage.getItem('daodao-admin-auth'))).toBeNull()
  expect((await page.request.post(api + '/pc-logout', { headers })).ok()).toBe(true)
  expect(await cookie()).toBeUndefined()
  expect((await page.request.post(api + '/refresh-token', { headers })).status()).toBe(401)
})
