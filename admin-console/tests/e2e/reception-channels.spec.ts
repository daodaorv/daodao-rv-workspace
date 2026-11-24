import { expect, test } from '@playwright/test'

// The repository Playwright config requires an identity-checked isolated backend.
test('接待渠道在后台创建、验证、启用后可停用', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page).toHaveURL(/\/$/)
  await page.goto('/customer-service/channels')
  await page.locator('.channel').filter({ has: page.getByRole('heading', { name: '支付宝小程序' }) }).getByRole('button', {name:'新增应用'}).click()
  const drawer = page.getByRole('dialog')
  await drawer.getByLabel('应用显示名').fill('支付宝测试客服')
  await drawer.getByLabel('小程序应用标识（AppID）').fill('test-alipay-reception')
  await drawer.getByRole('button', {name:'保存配置'}).click()
  await expect(page.getByText('配置已保存', {exact:true})).toBeVisible()
  await drawer.getByRole('button', {name:'验证已保存配置'}).click()
  await expect(drawer.locator('dt').filter({hasText:'配置验证'}).locator('+ dd')).not.toHaveText('待验证')
  await drawer.getByRole('button', {name:'启用', exact:true}).click()
  await page.locator('.el-message-box').getByRole('button', {name:/确定|确认/}).click()
  await expect(drawer.getByRole('button', {name:'停用',exact:true})).toBeVisible()
  await drawer.getByRole('button', {name:'停用',exact:true}).click()
  await page.locator('.el-message-box').getByRole('button', {name:/确定|确认/}).click()
  await expect(drawer.getByRole('button', {name:'启用',exact:true})).toBeVisible()
})
