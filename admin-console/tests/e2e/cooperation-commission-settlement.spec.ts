import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/login')
  await page.getByPlaceholder('13900000000').fill('13900000000')
  await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page.locator('.sidebar')).toBeVisible()
}

test('商城现行交易分类无请求错误', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.url().includes('/api/') && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  await login(page)
  await page.goto('/mall')
  for (const name of ['新车销售', '二手车销售', '寄售成交', '全部交易']) {
    await page.getByRole('tab', { name, exact: true }).click()
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.el-alert--error')).toHaveCount(0)
  }
  await expect(page.getByText('配件库存、物流和维修服务仍未开放。', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})
