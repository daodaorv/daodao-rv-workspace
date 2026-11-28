import { preparePendingSalesFixture } from './rental-fixture'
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

test('商城待支付单部分收款后可登记退款，退清后不再显示登记入口', async ({ page }) => {
  const { orderNo } = await preparePendingSalesFixture()
  await login(page)
  await page.goto('/mall')
  await page.getByPlaceholder('订单号或资源编号').fill(orderNo)
  await page.getByRole('button', { name: '查询', exact: true }).click()
  const row = page.getByRole('row').filter({ hasText: orderNo })
  await expect(row).toContainText('待支付')
  const refund = row.getByRole('button', { name: '登记退款' })
  await expect(refund).toHaveCount(0)
  const answers = [`PAY-${orderNo}`, '12.34', `REF-${orderNo}`, '12.34']
  page.on('dialog', async dialog => { await dialog.accept(answers.shift()) })
  await row.getByRole('button', { name: '登记支付' }).click()
  await expect(row).toContainText('¥12.34 / ¥0.00')
  await expect(row).toContainText('待支付')
  await expect(row.getByRole('button', { name: '取消', exact: true })).toHaveCount(0)
  await refund.click()
  await expect(row).toContainText('¥12.34 / ¥12.34')
  await expect(row).toContainText('已退款')
  await expect(refund).toHaveCount(0)
  expect(answers).toHaveLength(0)
})