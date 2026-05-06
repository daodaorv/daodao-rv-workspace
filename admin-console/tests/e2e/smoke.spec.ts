import { expect, test } from '@playwright/test'

test('can enter dashboard from login screen', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.locator('main h1')).toBeVisible()
  await expect(page.locator('aside nav')).toBeVisible()
})
