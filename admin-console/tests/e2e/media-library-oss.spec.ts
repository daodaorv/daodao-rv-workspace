import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
  const library = page.locator('.library-grid')
  const createButton = await page.getByRole('button', { name: '新建目录' }).boundingBox()
  const importButton = await page.getByRole('button', { name: '批量导入目录' }).boundingBox()
  const firstFolder = await page.getByRole('button', { name: '全部素材' }).boundingBox()
  expect(createButton!.width).toBe(importButton!.width)
  expect(createButton!.height).toBe(importButton!.height)
  expect(importButton!.y + importButton!.height).toBeLessThanOrEqual(firstFolder!.y)

  const folderName = `车型-${Date.now()}`
  await page.getByRole('button', { name: '新建目录' }).click()
  const dialog = page.getByRole('dialog', { name: '新建媒体文件夹' })
  await dialog.getByRole('textbox').fill(folderName)
  await dialog.getByRole('button', { name: '保存' }).click()
  const panel = page.locator('.library-results')
  await expect(panel.getByRole('heading', { name: folderName })).toBeVisible()
  const chooser = page.waitForEvent('filechooser')
  await panel.getByRole('button', { name: '上传图片', exact: true }).click()
  const picker = await chooser
  expect(picker.isMultiple()).toBe(true)
  let limited = false
  await page.route('**/media-library/assets/upload', async route => {
    if (limited) return route.continue()
    limited = true
    await route.fulfill({ status: 429, headers: { 'retry-after': '1', 'access-control-expose-headers': 'retry-after' }, json: { code: 429 } })
  })
  const secondName = `second-${Date.now()}.png`
  await picker.setFiles([fileName, secondName].map(name => ({ name, mimeType: 'image/png', buffer: TEST_PNG })))
  await expect(page.getByRole('status').filter({ hasText: '限流等待' })).toBeVisible()
  await expect(library.locator('.asset-card').filter({ hasText: secondName })).toBeVisible()
  const row = library.locator('.asset-card').filter({ hasText: fileName })
  await expect(row).toHaveCount(1)
  const previewSrc = await row.locator('img').getAttribute('src')
  expect(previewSrc?.startsWith(`${process.env.OSS_MEDIA_BASE_URL}/`)).toBe(true)
  await expect.poll(async () => row.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await row.getByRole('button', { name: `放大查看${fileName}` }).click()
  const viewer = page.locator('.el-image-viewer__wrapper')
  await expect(viewer).toBeVisible()
  await expect(viewer.locator('img')).toHaveAttribute('src', previewSrc!)
  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)

  await page.reload()
  await page.getByRole('button', { name: folderName, exact: true }).click()
  const reloadedRow = library.locator('.asset-card').filter({ hasText: fileName })
  await expect(reloadedRow).toHaveCount(1)
  await page.getByRole('button', { name: '全选筛选结果（2）' }).click()
  await expect(page.getByRole('button', { name: '删除选中（2）' })).toBeEnabled()
  await page.getByRole('button', { name: '取消全选' }).click()
  await expect(page.getByRole('button', { name: '删除选中（0）' })).toBeDisabled()

  await page.getByText('业务筛选与维护', { exact: true }).click()
  await page.getByRole('button', { name: '查看 OSS 目录' }).click()
  const ossDrawer = page.locator('.el-drawer').filter({ hasText: 'OSS 对象目录' })
  await expect(ossDrawer).toContainText(fileName)
  const visibleDrawerOverlay = page.locator('.el-overlay.is-drawer:visible')
  await visibleDrawerOverlay.press('Escape')
  await expect(visibleDrawerOverlay).toHaveCount(0)

  const root = await mkdtemp(join(tmpdir(), 'models-'))
  const other = `第二款-${Date.now()}`
  try {
    for (const name of [folderName, other]) {
      const nested = join(root, name, '内饰')
      await mkdir(nested, { recursive: true })
      await writeFile(join(nested, `${name}.png`), TEST_PNG)
    }
    const directoryChooser = page.waitForEvent('filechooser')
    await page.getByRole('button', { name: '批量导入目录' }).click()
    await (await directoryChooser).setFiles(root)
    await expect(page.getByRole('button', { name: other, exact: true })).toBeVisible()
    await expect(library.getByText(`${folderName}.png`, { exact: true })).toBeVisible()
    await page.getByRole('button', { name: other, exact: true }).click()
    await expect(library.getByText(`${other}.png`, { exact: true })).toBeVisible()
    await expect(library.getByText(`${folderName}.png`, { exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: folderName, exact: true }).click()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
  await reloadedRow.getByRole('button', { name: '删除', exact: true }).click()
  await page.getByRole('dialog', { name: '删除素材' }).getByRole('button', { name: '确认删除' }).click()
  await expect(library.locator('.asset-card').filter({ hasText: fileName })).toHaveCount(0)
  await page.getByRole('button', { name: '查看 OSS 目录' }).click()
  const finalOssDrawer = page.locator('.el-drawer').filter({ hasText: 'OSS 对象目录' })
  await expect(finalOssDrawer).not.toContainText(fileName)
})
