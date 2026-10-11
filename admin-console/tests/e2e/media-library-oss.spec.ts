import { expect, test } from '@playwright/test'

const TEST_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

test('uploads, reloads, previews, and deletes a media-library OSS asset', async ({ page }) => {
  const fileName = `oss-browser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`

  await page.goto('/login')
  await page.getByPlaceholder('13900000000').fill('13900000000')
  await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await page.goto('/media/library')
  await expect(page.getByRole('heading', { name: '媒体资源中心' })).toBeVisible()

  await page.locator('input[type="file"]').first().setInputFiles({ name: fileName, mimeType: 'image/png', buffer: TEST_PNG })
  const row = page.locator('.el-table__body tr').filter({ hasText: fileName })
  await expect(row).toHaveCount(1)
  await expect(row.locator('img.preview')).toHaveAttribute('src', /https:\/\/media\./)
  await expect.poll(async () => row.locator('img.preview').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)

  await page.reload()
  const reloadedRow = page.locator('.el-table__body tr').filter({ hasText: fileName })
  await expect(reloadedRow).toHaveCount(1)

  await page.getByRole('button', { name: '查看 OSS 目录' }).click()
  const ossDrawer = page.locator('.el-drawer').filter({ hasText: 'OSS 对象目录' })
  await expect(ossDrawer).toContainText(fileName)
  const visibleDrawerOverlay = page.locator('.el-overlay.is-drawer:visible')
  await visibleDrawerOverlay.press('Escape')
  await expect(visibleDrawerOverlay).toHaveCount(0)

  await reloadedRow.getByRole('button', { name: '删除' }).click()
  await expect(page.locator('.el-table__body tr').filter({ hasText: fileName })).toHaveCount(0)
  await page.getByRole('button', { name: '查看 OSS 目录' }).click()
  const finalOssDrawer = page.locator('.el-drawer').filter({ hasText: 'OSS 对象目录' })
  await expect(finalOssDrawer).not.toContainText(fileName)
})
