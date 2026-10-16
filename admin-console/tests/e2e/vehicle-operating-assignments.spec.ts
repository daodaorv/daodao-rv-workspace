import { expect, test } from '@playwright/test'

test('平台车辆经营分配页加载当前记录并提供车辆、代理商搜索', async ({ page, request }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.url().includes('/api/') && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  const apiBase = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL!
  const login = await request.post(`${apiBase}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' }, headers: { 'x-contract-test': 'pc-e2e-vehicle-operating-assignments' } })
  expect(login.ok(), await login.text()).toBeTruthy()
  const auth = (await login.json()).data
  await page.addInitScript(value => localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: value.token, refreshToken: value.refreshToken, profile: value.user })), auth)
  await page.goto('/login')
  await page.goto('/cooperation/vehicle-operating-assignments')
  await expect(page.locator('.sidebar')).toBeVisible()
  await expect(page.getByRole('heading', { name: '车辆经营分配', exact: true })).toBeVisible()
  await expect(page.getByPlaceholder('搜索车辆名称或车牌')).toBeVisible()
  await expect(page.getByPlaceholder('搜索代理商名称或编号')).toBeVisible()
  await expect(page.getByRole('button', { name: '首次分配', exact: true })).toBeVisible()
  await expect(page.getByText('车辆来源与经营分配分开记录。', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})
