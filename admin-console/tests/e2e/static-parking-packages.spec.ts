import { expect, test } from '@playwright/test'

test.use({ channel: 'chrome' })

test('opens static parking package configuration with site, vehicle and term controls', async ({ page, request }) => {
  const login = await request.post('http://127.0.0.1:3001/api/v1/auth/login', { data: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.ok()).toBeTruthy()
  const auth = (await login.json()).data
  await page.addInitScript((value) => localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: value.token, refreshToken: value.refreshToken, profile: value.user })), auth)
  await page.goto('/hosting/static-parking')
  await expect(page.getByRole('tab', { name: '托管车辆', exact: true })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: '套餐设置', exact: true }).click()
  await expect(page.getByRole('heading', { name: '场地、车型与套餐价格' })).toBeVisible()
  await expect(page.getByText('套餐总价（元）', { exact: true })).toBeVisible()
  await page.locator('.el-select__wrapper').first().click()
  await expect(page.getByRole('option')).toHaveCount(12)
  await page.screenshot({ path: 'test-results/vehicle-type-options.png', fullPage: true })
  await page.getByRole('option', { name: '自行式C型', exact: true }).click()
  await page.getByText('室内', { exact: true }).click()
  await expect(page.getByRole('radio', { name: '室内', exact: true })).toBeChecked()
  await page.locator('.el-select__wrapper').last().click()
  await page.getByRole('option', { name: '年套餐', exact: true }).click()
  await expect(page.getByRole('option', { name: '年套餐', exact: true })).toBeHidden()
  await expect(page.getByRole('button', { name: '保存套餐' })).toBeEnabled()
  await page.screenshot({ path: 'test-results/static-parking-packages.png', fullPage: true })
})
