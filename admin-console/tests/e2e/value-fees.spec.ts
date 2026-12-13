import { expect, test } from '@playwright/test'

test('增值费用按日封顶保存回显，删除取消不生效且确认后真实删除', async ({ page, request }) => {
  const name = `浏览器日费封顶-${Date.now()}`
  const apiBase = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL!
  const login = await request.post(`${apiBase}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' },
    headers: { 'x-contract-test': 'pc-e2e-value-fees' }
  })
  expect(login.ok(), await login.text()).toBeTruthy()
  const auth = (await login.json()).data
  await page.addInitScript(value => localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: value.token, refreshToken: value.refreshToken, profile: value.user })), auth)
  await page.goto('/value-fees')
  await page.waitForLoadState('networkidle')
  if (await page.getByRole('button', { name: '进入工作台', exact: true }).isVisible().catch(() => false)) {
    await page.getByRole('textbox', { name: '手机号' }).fill('13900000000')
    await page.getByRole('textbox', { name: '密码' }).fill('Passw0rd!')
    await page.getByRole('button', { name: '进入工作台', exact: true }).click()
    await page.waitForURL('**/value-fees')
  }
  await page.getByRole('button', { name: '新增费用', exact: true }).click()
  const drawer = page.locator('.el-drawer')
  async function expectWorkspaceDrawer() {
    const sidebar = await page.locator('.sidebar').boundingBox()
    const viewport = page.viewportSize()!
    await expect.poll(() => drawer.boundingBox()).toEqual({
      x: viewport.width > 900 ? sidebar!.width : 0, y: 0,
      width: viewport.width - (viewport.width > 900 ? sidebar!.width : 0), height: viewport.height
    })
    await expect(drawer.getByRole('button', { name: '图片', exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: '视频', exact: true })).toBeVisible()
  }
  await expectWorkspaceDrawer()
  const field = (label: string) => drawer.locator('.el-form-item').filter({ has: page.locator('.el-form-item__label', { hasText: label }) })
  await field('费用名称').locator('input').fill(name)
  await field('费用类型').locator('.el-select__wrapper').click()
  await page.getByRole('option', { name: '增值服务', exact: true }).click()
  await field('计价单位').locator('.el-select__wrapper').click()
  await page.getByRole('option', { name: '元/日', exact: true }).click()
  await field('费用金额').locator('input').fill('50')
  await field('收费封顶天数').locator('input').fill('5')
  const editor = field('费用说明').locator('[contenteditable="true"]')
  const description = '保障与服务说明'
  await editor.fill(description)
  await editor.press('ControlOrMeta+a')
  await field('费用说明').getByRole('button', { name: '加粗' }).click()
  await expect(editor.locator('b,strong')).toHaveText(description)
  await editor.press('End')
  const uploadResponses: string[] = []
  page.on('response', response => {
    const path = new URL(response.url()).pathname
    if (response.request().method() === 'POST' && path.includes('/media-upload-sessions')) {
      uploadResponses.push(`${response.status()} ${path}`)
    }
  })
  await field('费用说明').locator('input[accept="image/*"]').setInputFiles({
    name: 'fee-description.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  })
  const image = editor.locator('img')
  try {
    await expect(image).toHaveAttribute('data-asset-id', /.+/)
  } catch (error) {
    await test.info().attach('费用说明图片上传请求', { body: uploadResponses.join('\n') || '未收到上传响应', contentType: 'text/plain' })
    throw error
  }
  const assetId = await image.getAttribute('data-asset-id')
  const created = page.waitForResponse(response => response.request().method() === 'POST' && response.url().endsWith('/value-fees'))
  await drawer.getByRole('button', { name: '保存', exact: true }).click()
  expect((await created).ok()).toBeTruthy()
  await expect(drawer).not.toBeVisible()
  await page.getByPlaceholder('费用名称 / 编码').fill(name)
  await page.getByPlaceholder('费用名称 / 编码').press('Enter')
  const row = page.locator('.el-table__body tr').filter({ hasText: name })
  await expect(row).toContainText('50元/日，5日封顶（最高250元）')
  await page.reload()
  await page.getByPlaceholder('费用名称 / 编码').fill(name)
  await page.getByPlaceholder('费用名称 / 编码').press('Enter')
  await expect(row).toContainText('50元/日，5日封顶（最高250元）')
  await row.getByRole('button', { name: '编辑', exact: true }).click()
  await expectWorkspaceDrawer()
  await expect(field('收费封顶天数').locator('input')).toHaveValue('5')
  await expect(field('费用类型')).toContainText('增值服务')
  await expect(editor.locator('b,strong')).toHaveText(description)
  await expect(row).toContainText(description)
  await expect(image).toHaveAttribute('data-asset-id', assetId!)
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await drawer.getByRole('button', { name: '取消', exact: true }).click()
  await expect(drawer).not.toBeVisible()
  await page.screenshot({ path: 'test-results/value-fee-daily-cap.png', fullPage: true })
  await row.getByRole('button', { name: '删除', exact: true }).click()
  await page.locator('.el-message-box').getByRole('button', { name: '取消', exact: true }).click()
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: '删除', exact: true }).click()
  const deleted = page.waitForResponse(response => response.request().method() === 'DELETE' && response.url().includes('/value-fees/'))
  await page.locator('.el-message-box').getByRole('button', { name: /确定|确认/, exact: false }).click()
  expect((await deleted).ok()).toBeTruthy()
  await expect(row).toHaveCount(0)
  await page.reload()
  await page.getByPlaceholder('费用名称 / 编码').fill(name)
  await page.getByPlaceholder('费用名称 / 编码').press('Enter')
  await expect(row).toHaveCount(0)
})
