import { expect, test } from '@playwright/test'

test('rental fee settings keeps header, form and save controls within four viewport widths', async ({ page, request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', 'Requires the isolated seeded backend')
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' }
  })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), {
    token: data.token, refreshToken: data.refreshToken, profile: data.user
  })
  const category = 'store_fee'
  let fee = { perKmFeeCents: 100, vehicleDepositCents: 1000000, violationDepositCents: 500000 }
  const writes: unknown[] = []
  await page.route('**/api/admin/v1/system/settings', route => route.fulfill({ json: { code: 0, data: { settings: [{ category, config: fee }] } } }))
  await page.route('**/api/admin/v1/system/settings/store_fee', route => {
    expect(route.request().method()).toBe('PUT')
    const body = route.request().postDataJSON()
    writes.push(body)
    fee = body.config
    return route.fulfill({ json: { code: 0, data: { category, config: fee } } })
  })
  await page.goto('/system/settings')
  const tab = page.getByRole('tab', { name: '租赁费用配置' })
  await page.getByRole('tab', { name: '地图服务' }).press('ArrowRight')
  await expect(tab).toHaveAttribute('aria-selected', 'true')
  await expect(tab).toBeFocused()
  const region = page.getByRole('region', { name: '租赁费用配置' })
  const controls = [region.getByRole('heading'), ...['车辆保证金', '违章保证金', '异地还车每公里单价'].map(name => region.getByRole('spinbutton', { name })), region.getByPlaceholder('请填写本次费用配置变更原因'), region.getByRole('button', { name: '保存费用配置' })]
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    await expect.poll(() => region.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    for (const control of controls) {
      await expect(control).toBeVisible()
      await expect.poll(async () => {
        const box = await control.boundingBox()
        return box === null ? Number.POSITIVE_INFINITY : Math.max(-box.x, box.x + box.width - width)
      }, { message: `${control} should stay within the ${width}px viewport` }).toBeLessThanOrEqual(1)
    }
    const reason = region.getByPlaceholder('请填写本次费用配置变更原因')
    await reason.focus()
    await page.keyboard.type('键盘验收')
    await expect(reason).toHaveValue('键盘验收')
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+End')
    await page.keyboard.press('Backspace')
    await expect(reason).toHaveValue('')
    const save = region.getByRole('button', { name: '保存费用配置' })
    const previousWrites = writes.length
    await save.press('Enter')
    await expect(page.getByText('请先补充本次系统配置变更原因', { exact: true })).toBeVisible()
    expect(writes).toHaveLength(previousWrites)

    const perKm = region.getByRole('spinbutton', { name: '异地还车每公里单价' })
    const nextFee = { ...fee, perKmFeeCents: fee.perKmFeeCents + 10 }
    await perKm.press('ArrowUp')
    await reason.focus()
    const auditReason = `键盘保存验收 ${width}px`
    await page.keyboard.type(auditReason)
    const reloaded = page.waitForResponse(response => response.request().method() === 'GET' && new URL(response.url()).pathname === '/api/admin/v1/system/settings')
    await save.press('Enter')
    expect((await reloaded).ok()).toBeTruthy()
    expect(writes).toHaveLength(previousWrites + 1)
    expect(writes.at(-1)).toEqual({ config: nextFee, reason: auditReason })
    await expect(reason).toHaveValue('')
    await expect(perKm).toHaveValue((nextFee.perKmFeeCents / 100).toFixed(2))
  }
})

test('rental contract template publishing dialog fits all four viewport widths', async ({ page, request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', 'Requires the isolated seeded backend')
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' }
  })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), {
    token: data.token, refreshToken: data.refreshToken, profile: data.user
  })
  // Display a draft without uploading or publishing any contract.
  await page.route('**/api/admin/v1/system/contract-templates', route => route.fulfill({ json: {
    code: 0,
    data: {
      templates: [{ id: 'rental-pdf-v1', title: '房车租赁主合同', businessType: 'rental', version: 1, status: 'draft', providerTemplateNo: '' }],
      definitions: [{ id: 'rental-pdf-v1', title: '房车租赁主合同' }]
    }
  } }))
  await page.goto('/system/contract-center')
  const region = page.getByRole('region', { name: '模板与协议' })
  const publish = region.getByRole('button', { name: '发布', exact: true })
  const tableScroll = region.locator('.el-table__body-wrapper .el-scrollbar__wrap')
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    if (width <= 375) {
      await expect.poll(() => tableScroll.evaluate(el => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)
      const pageX = await page.evaluate(() => window.scrollX)
      await tableScroll.evaluate(el => { el.scrollLeft = el.scrollWidth })
      await expect.poll(() => tableScroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
      expect(await page.evaluate(() => window.scrollX)).toBe(pageX)
      await tableScroll.evaluate(el => { el.scrollLeft = 0 })
    }
  }
  await publish.focus()
  await publish.press('Enter')
  const dialog = page.getByRole('dialog', { name: '发布PDF模板' })
  await expect(dialog).toBeVisible()
  const confirm = dialog.getByRole('button', { name: '确认发布' })
  await expect(confirm).toBeDisabled()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    for (const target of [dialog, dialog.getByPlaceholder('填写该 PDF 版本已通过的法务审定记录编号'), confirm]) {
      await expect.poll(async () => {
        const box = await target.boundingBox()
        return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
      }).toBeLessThanOrEqual(1)
    }
  }
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(publish).toBeFocused()
})

test('rental contract signing records support four viewport widths and keyboard cancellation', async ({ page, request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', 'Requires the isolated seeded backend')
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' }
  })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), {
    token: data.token, refreshToken: data.refreshToken, profile: data.user
  })
  const base = '**/api/admin/v1/electronic-contracts'
  await page.route(base, route => route.fulfill({ json: { code: 0, data: [
    { id: 'viewport-rental', title: '房车租赁主合同', businessId: 'RV-ACCEPTANCE', version: 1, status: 'draft', archiveStatus: 'pending' }
  ] } }))
  await page.route(`${base}/templates`, route => route.fulfill({ json: { code: 0, data: [] } }))
  await page.route(`${base}/viewport-rental`, route => route.fulfill({ json: { code: 0, data: { templateParameters: { 长参数: '合同参数'.repeat(150) } } } }))
  let sends = 0
  await page.route(`${base}/viewport-rental/send`, route => { sends++; return route.abort() })
  await page.goto('/system/contract-center')
  await page.getByRole('tab', { name: '签署记录' }).click()
  const table = page.getByRole('region', { name: '合同签署记录表' })
  const preview = table.getByRole('button', { name: '查看模板参数' })
  const send = table.getByRole('button', { name: '发起沙箱签约' })
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    if (width <= 375) {
      await table.evaluate(node => { node.scrollLeft = 0 })
      await table.press('ArrowRight')
      await expect.poll(() => table.evaluate(node => node.scrollLeft)).toBeGreaterThan(0)
      expect(await page.evaluate(() => window.scrollX)).toBe(0)
    }
    for (const [trigger, title] of [[preview, '冻结 PDF 模板参数'], [send, '发起沙箱合同']] as const) {
      await trigger.press('Enter')
      const dialog = page.getByRole('dialog', { name: title })
      await expect(dialog).toBeVisible()
      await expect.poll(async () => {
        const box = await dialog.boundingBox()
        return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
      }).toBeLessThanOrEqual(1)
      await expect.poll(() => dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
    }
  }
  expect(sends).toBe(0)
})
