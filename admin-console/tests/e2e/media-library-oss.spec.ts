import { expect, test } from '@playwright/test'

const TEST_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

test('uploads, reloads, previews, and deletes a media-library OSS asset', async ({ page, request }) => {
  const fileName = `oss-browser-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`

  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' },
    headers: { 'x-contract-test': 'pc-e2e-media-library' }
  })
  expect(login.ok()).toBeTruthy()
  const session = (await login.json()).data
  await page.addInitScript(value => localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: value.token, refreshToken: value.refreshToken, profile: value.user })), session)
  await page.goto('/media/library')
  await expect(page.getByRole('heading', { name: '媒体资源中心' })).toBeVisible()
  const library = page.locator('.media-library-page > .el-table')

  await page.locator('input[type="file"]').first().setInputFiles({ name: fileName, mimeType: 'image/png', buffer: TEST_PNG })
  const row = library.locator('.el-table__body tr').filter({ hasText: fileName })
  await expect(row).toHaveCount(1)
  const previewSrc = await row.locator('img.preview').getAttribute('src')
  expect(previewSrc?.startsWith(`${process.env.OSS_MEDIA_BASE_URL}/`)).toBe(true)
  await expect.poll(async () => row.locator('img.preview').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)

  await page.reload()
  const reloadedRow = library.locator('.el-table__body tr').filter({ hasText: fileName })
  await expect(reloadedRow).toHaveCount(1)

  await page.getByRole('button', { name: '查看 OSS 目录' }).click()
  const ossDrawer = page.locator('.el-drawer').filter({ hasText: 'OSS 对象目录' })
  await expect(ossDrawer).toContainText(fileName)
  const visibleDrawerOverlay = page.locator('.el-overlay.is-drawer:visible')
  await visibleDrawerOverlay.press('Escape')
  await expect(visibleDrawerOverlay).toHaveCount(0)

  await reloadedRow.getByRole('button', { name: '删除' }).click()
  await expect(library.locator('.el-table__body tr').filter({ hasText: fileName })).toHaveCount(0)
  await page.getByRole('button', { name: '查看 OSS 目录' }).click()
  const finalOssDrawer = page.locator('.el-drawer').filter({ hasText: 'OSS 对象目录' })
  await expect(finalOssDrawer).not.toContainText(fileName)
})
