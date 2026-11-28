import { expect, test } from '@playwright/test'

test('enterprise rental order table scrolls independently and opens details by keyboard', async ({ page, request }) => {
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), { token: data.token, refreshToken: data.refreshToken, profile: data.user })
  const order = { id: 'viewport-master', masterOrderNo: 'EM-VIEWPORT', status: 'partially_fulfilled', actualAmount: 10000, paidAmount: 10000, guaranteeAmount: 1000 }
  await page.route('**/api/admin/v1/enterprise-master-orders?*', route => route.fulfill({ json: { code: 0, data: { items: [order, { ...order, id: 'viewport-settled', masterOrderNo: 'EM-SETTLED', status: 'settled' }], total: 2 } } }))
  await page.route('**/api/admin/v1/enterprise-master-orders/viewport-master', route => route.fulfill({ json: { code: 0, data: { ...order, contractStatus: 'signed', paymentStatus: 'paid', invoiceStatus: 'future_invoice_code', subOrders: [{ id: 'sub', subOrderNo: 'EM-VIEWPORT-1', status: 'ready', inventoryStatus: 'confirmed', actualAmount: 10000 }, { id: 'sub-paused', subOrderNo: 'EM-VIEWPORT-2', status: 'suspended', inventoryStatus: 'confirmed', actualAmount: 0 }], invoices: [], guaranteeLedgers: [{ id: 'unknown-guarantee', guaranteeType: 'future_guarantee_type', status: 'future_guarantee_status', amount: 500 }] } } }))
  await page.goto('/enterprise/master-orders')
  const table = page.getByRole('region', { name: '企业主订单列表' })
  await expect(table.getByText('部分履约')).toBeVisible()
  await expect(table.getByText('已结算', { exact: true })).toBeVisible()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await table.evaluate(el => { el.scrollLeft = 0 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    const overflow = await table.evaluate(el => el.scrollWidth - el.clientWidth)
    if (width <= 375) expect(overflow).toBeGreaterThan(0)
    if (overflow > 1) {
      await table.press('ArrowRight')
      await expect.poll(() => table.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
      expect(await page.evaluate(() => window.scrollX)).toBe(0)
    }
  }
  await table.getByRole('button', { name: '详情', exact: true }).first().press('Enter')
  await expect(table.getByText('待履约 / 库存已确认')).toBeVisible()
  await expect(table.getByText('已暂停 / 库存已确认', { exact: true })).toBeVisible()
  await expect(table.getByText(/发票：状态待核查/)).toBeVisible()
  await expect(table.getByText('保证金类型待核查', { exact: true })).toBeVisible()
  await expect(table.getByText('违章保证金', { exact: true })).toHaveCount(0)
})

test('enterprise pending guarantee remains read-only when admin wallet payment is closed', async ({ page, request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', 'Requires isolated backend')
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), { token: data.token, refreshToken: data.refreshToken, profile: data.user })
  const order = { id: 'payment-master', masterOrderNo: 'EM-PAYMENT', status: 'paid', actualAmount: 10000, paidAmount: 10000, guaranteeAmount: 1500 }
  const guarantees = [{ id: 'pending-vehicle', guaranteeType: 'vehicle', amount: 1000, status: 'pending' }, { id: 'frozen-traffic', guaranteeType: 'traffic', amount: 500, status: 'frozen' }]
  const writes: string[] = []
  await page.route('**/api/admin/v1/enterprise-master-orders?*', route => route.fulfill({ json: { code: 0, data: { items: [order], total: 1 } } }))
  await page.route('**/api/admin/v1/enterprise-master-orders/payment-master', route => route.fulfill({ json: { code: 0, data: { ...order, contractStatus: 'signed', paymentStatus: 'paid', invoiceStatus: 'pending', subOrders: [], invoices: [], guaranteeLedgers: guarantees } } }))
  await page.route('**/api/admin/v1/enterprise-guarantees/**/pay-wallet', route => {
    writes.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await page.route('**/api/admin/v1/enterprise-master-orders/**/invoice', route => {
    writes.push(new URL(route.request().url()).pathname)
    return route.abort()
  })
  await page.goto('/enterprise/master-orders')
  const table = page.getByRole('region', { name: '企业主订单列表' })
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await table.getByRole('button', { name: '详情', exact: true }).press('Enter')
    await expect(table.getByText('后台余额支付未开放', { exact: true })).toBeVisible()
    await expect(table.getByText('已冻结', { exact: true })).toHaveCount(1)
    await expect(table.getByRole('button', { name: /余额支付/ })).toHaveCount(0)
    await expect(table.getByText('后台开票未开放', { exact: true })).toBeVisible()
    await expect(table.getByRole('button', { name: '生成统一发票', exact: true })).toHaveCount(0)
    await table.getByRole('button', { name: '收起', exact: true }).press('Enter')
    await expect(table.getByText('后台余额支付未开放', { exact: true })).toHaveCount(0)
  }
  expect(writes).toEqual([])
})
