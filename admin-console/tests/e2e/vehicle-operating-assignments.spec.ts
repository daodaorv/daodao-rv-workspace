import { expect, test } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('车辆经营移入合作方详情，来源与经营历史分别读取', async ({ page, request }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.url().includes('/api/') && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  const apiBase = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL!
  const login = await request.post(`${apiBase}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' }, headers: { 'x-contract-test': 'pc-e2e-vehicle-operating-assignments' } })
  expect(login.ok(), await login.text()).toBeTruthy()
  const auth = (await login.json()).data
  const name = `车辆档案验收-${randomUUID().slice(0, 8)}`
  const created = await request.post(`${apiBase}/admin/v1/cooperation/partners`, {
    headers: { authorization: `Bearer ${auth.token}` },
    data: { requestId: randomUUID(), name, entityType: 'company', entityName: name, contactName: '测试联系人', contactPhone: '13900000001', storeScopeMode: 'all_stores', storeIds: [], remark: '临时库浏览器验收' }
  })
  expect(created.ok(), await created.text()).toBeTruthy()
  await page.addInitScript(value => localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: value.token, refreshToken: value.refreshToken, profile: value.user })), auth)
  await page.goto('/login')
  await page.goto('/cooperation/partners')
  await expect(page.locator('.sidebar')).toBeVisible()
  await expect(page.getByRole('heading', { name: '合作方档案', exact: true })).toBeVisible()
  await expect(page.locator('.sidebar').getByText('车辆经营分配', { exact: true })).toHaveCount(0)
  await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: '查看详情', exact: true }).click()
  const detail = page.getByRole('dialog', { name: '合作方详情', exact: true })
  await detail.getByRole('tab', { name: '车辆与经营', exact: true }).click()
  await expect(detail.getByRole('button', { name: '来源车辆', exact: true })).toBeVisible()
  const active = page.waitForResponse(response => response.url().includes('/vehicle-operating-assignments?') && response.url().includes('status=active'))
  await detail.getByRole('button', { name: '经营车辆', exact: true }).click()
  expect((await active).status()).toBe(200)
  const history = page.waitForResponse(response => response.url().includes('/vehicle-operating-assignments?') && response.url().includes('status=ended'))
  await detail.getByRole('button', { name: '分配历史', exact: true }).click()
  expect((await history).status()).toBe(200)
  await page.screenshot({ path: testInfo.outputPath('partner-vehicle-history.png'), fullPage: true })
  expect(errors).toEqual([])
})
