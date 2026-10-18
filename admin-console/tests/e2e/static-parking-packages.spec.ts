import { expect, test } from '@playwright/test'

test.use({ channel: 'chrome' })

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'

test('opens static parking package configuration with independent prices for all three terms', async ({ page, request }) => {
  const login = await request.post(`${API_BASE_URL}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' }, headers: { 'x-contract-test': 'pc-e2e-static-parking' } })
  expect(login.ok()).toBeTruthy()
  const auth = (await login.json()).data
  await page.addInitScript((value) => localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: value.token, refreshToken: value.refreshToken, profile: value.user })), auth)
  await page.goto('/hosting/static-parking')
  await expect(page.getByRole('tab', { name: '托管车辆', exact: true })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: '套餐设置', exact: true }).click()
  await expect(page.getByRole('heading', { name: '场地、车型与套餐价格' })).toBeVisible()
  for (const label of ['1个月套餐价（元）', '3个月套餐价（元）', '12个月套餐价（元）']) {
    await expect(page.getByText(label, { exact: true })).toBeVisible()
  }
  await expect(page.getByText('季度折扣', { exact: true })).toHaveCount(0)
  await page.locator('.el-select__wrapper').first().click()
  await expect(page.getByRole('option', { name: 'C 型车', exact: true })).toBeVisible()
  await page.screenshot({ path: 'test-results/vehicle-type-options.png', fullPage: true })
  await page.getByRole('option', { name: 'C 型车', exact: true }).click()
  await page.getByText('室内', { exact: true }).click()
  await expect(page.getByRole('radio', { name: '室内', exact: true })).toBeChecked()
  await page.getByText('3个月套餐价（元）', { exact: true }).locator('..').locator('input').fill('2500.00')
  await expect(page.getByRole('button', { name: '保存套餐' })).toBeEnabled()
  await page.screenshot({ path: 'test-results/static-parking-packages.png', fullPage: true })
})
