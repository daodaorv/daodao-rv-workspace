import { expect, test } from '@playwright/test'

test('rental coupon drawers fit four viewport widths and cancel with keyboard', async ({ page, request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', 'Requires the isolated seeded backend')
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' }
  })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), {
    token: data.token, refreshToken: data.refreshToken, profile: data.user
  })
  let previewRequests = 0
  let writes = 0
  await page.route(/\/admin\/v1\/coupons(?:[/?]|$)/, async route => {
    const { pathname } = new URL(route.request().url())
    if (route.request().method() !== 'GET') { writes++; return route.abort() }
    if (pathname.endsWith('/preview')) {
      expect(pathname).toContain('/amount/preview')
      previewRequests++
      return route.fulfill({ json: { code: 0, data: { couponId: 'amount', available: true, discountAmount: 80, payableAmount: 920, explanations: [], blockers: [], riskHints: [] } } })
    }
    await route.fulfill({ json: { code: 0, data: {
      coupons: [{ id: 'day', name: '测试日租券', type: 'daily_rental_day', amount: 800, minAmount: 1200, status: 'active', applicableProducts: ['vehicle'] },
        { id: 'amount', name: '测试满减券', type: 'discount', amount: 80, minAmount: 120, status: 'active' }],
      pagination: { total: 2, page: 1, pageSize: 20 }
    } } })
  })
  await page.goto('/coupons')
  const row = page.getByRole('row').filter({ hasText: '测试日租券' })
  await expect(row.getByText('抵扣 1 个租赁日', { exact: true })).toBeVisible()
  await expect(row).not.toContainText('1200')
  const preview = row.getByRole('button', { name: '预览', exact: true })
  const create = page.getByRole('button', { name: '新增优惠券', exact: true })
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    for (const [trigger, title] of [[preview, '优惠券使用预览'], [create, '新增优惠券']] as const) {
      await trigger.press('Enter')
      const dialog = page.getByRole('dialog', { name: title })
      await expect(dialog).toBeVisible()
      await expect.poll(async () => {
        const box = await dialog.boundingBox()
        return Boolean(box && box.x >= -1 && box.x + box.width <= width + 1)
      }).toBe(true)
      await expect.poll(() => dialog.locator('.el-drawer__body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
      if (title === '优惠券使用预览') {
        await expect(dialog.getByText(/每张券抵扣 1 个租赁日/)).toBeVisible()
        await expect(dialog.getByText('订单金额')).toHaveCount(0)
      } else {
        const type = dialog.getByRole('combobox').first()
        await type.press('Enter')
        await type.press('End')
        await type.press('Enter')
        await expect(dialog.getByText('每张券抵扣 1 个租赁日', { exact: true })).toBeVisible()
        await expect(dialog.getByText('使用门槛', { exact: true })).toHaveCount(0)
        await page.keyboard.press('Tab')
      }
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
    }
  }
  expect(previewRequests).toBe(0)
  await page.getByRole('row').filter({ hasText: '测试满减券' }).getByRole('button', { name: '预览', exact: true }).press('Enter')
  const monetary = page.getByRole('dialog', { name: '优惠券使用预览' })
  await expect(monetary.getByText('订单金额', { exact: true })).toBeVisible()
  await expect(monetary.getByText('¥80', { exact: true })).toBeVisible()
  expect(previewRequests).toBe(1)
  expect(writes).toBe(0)
})
