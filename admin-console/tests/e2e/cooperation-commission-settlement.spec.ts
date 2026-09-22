import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/login')
  await page.getByPlaceholder('13900000000').fill('13900000000')
  await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page.locator('.sidebar')).toBeVisible()
}

test('合作方与分润管理入口可访问并加载接口', async ({ page }) => {
  const apiPaths: string[] = []
  page.on('request', request => {
    if (request.url().includes('/api/admin/')) apiPaths.push(new URL(request.url()).pathname)
  })

  await login(page)
  await page.goto('/cooperation/partners')
  await expect(page.getByRole('heading', { name: '合作方档案', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '录入合作方' })).toBeVisible()

  await page.goto('/finance/commission')
  await expect(page.getByRole('heading', { name: '对账与结算中心' })).toBeVisible()
  await expect(page.getByRole('link', { name: '合作方档案', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '分销渠道码' })).toBeVisible()
  await expect(page.locator('.commission-links').getByRole('link', { name: '供应商底价', exact: true })).toBeVisible()
  await expect(page.getByRole('tab', { name: '分润方案' })).toBeVisible()
  await expect(page.getByRole('tab', { name: '供应商应付' })).toBeVisible()
  await page.getByRole('button', { name: '新建分润方案' }).click()
  await expect(page.getByRole('dialog', { name: '新建分润方案' })).toBeVisible()
  await expect(page.getByText('平台比例（基点）')).toBeVisible()
  await expect(page.getByText('在经营方分润之外另行支付')).toBeVisible()
  await page.getByRole('button', { name: '取消' }).click()
  await expect.poll(() => apiPaths.some(path => path.includes('/commission/plans'))).toBe(true)
  await page.getByRole('tab', { name: '供应商应付', exact: true }).click()
  await expect.poll(() => apiPaths.some(path => path.includes('/supplier-settlements'))).toBe(true)
})


test('结算各页签及商城分类无请求错误，旧链接保持兼容', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.url().includes('/api/') && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  await login(page)
  await page.goto('/finance/cooperation')
  await expect(page).toHaveURL(/finance\/settlements\?tab=receivables/)
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await page.waitForLoadState('networkidle')
  await page.goto('/finance/commission')
  for (const name of ['收费项规则', '订单分润', '分润结算单']) {
    await page.getByRole('tab', { name, exact: true }).click()
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.el-alert--error')).toHaveCount(0)
  }
  await page.goto('/finance/sales-orders')
  await expect(page).toHaveURL(/\/mall$/)
  for (const name of ['新车销售', '二手车销售', '寄售成交', '商城商品', '配件', '全部交易']) {
    await page.getByRole('tab', { name, exact: true }).click()
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.el-alert--error')).toHaveCount(0)
  }
  await page.getByRole('tab', { name: '配件', exact: true }).click()
  await page.getByRole('button', { name: '新建订单', exact: true }).click()
  await expect(page.getByRole('dialog').getByText('配件', { exact: true })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
  expect(errors).toEqual([])
})
