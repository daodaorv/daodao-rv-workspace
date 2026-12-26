import { expect, test } from '@playwright/test'

test('can enter dashboard from login screen', async ({ page }) => {
  await page.goto('/login')
  const phone = page.getByPlaceholder('请输入手机号')
  const password = page.getByPlaceholder('请输入密码')
  await expect(phone).toHaveValue('')
  await expect(password).toHaveValue('')
  await phone.fill('13900000000')
  await password.fill('Passw0rd!')
  const submit = page.getByRole('button', { name: '进入工作台' })
  await page.keyboard.press('Tab')
  await expect(submit).toBeFocused()
  await page.keyboard.press('Enter')

  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('.sidebar')).toBeVisible()
  await expect(page.locator('.dashboard')).toBeVisible()
  await expect(page.locator('.hero-card')).toBeVisible()
  await expect(page.locator('.todo-grid')).toBeVisible()
})
