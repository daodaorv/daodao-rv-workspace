import { expect, test } from '@playwright/test'

test('enterprise booking ledger and drawers support four widths and keyboard cancellation', async ({ page, request }) => {
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), { token: data.token, refreshToken: data.refreshToken, profile: data.user })
  const writes: string[] = []
  await page.route('**/api/admin/v1/enterprise-bookings**', route => {
    if (route.request().method() !== 'GET') {
      writes.push(route.request().method())
      return route.abort()
    }
    return route.fulfill({ json: { code: 0, data: {
      requests: [{ id: 'eb-viewport', requestNo: 'EB-VIEWPORT', companyName: '测试企业', contactName: '测试联系人', businessScenario: 'team_building', status: 'pending', statusText: '待运营评估', readinessSummary: { items: [] } }],
      summary: { total: 1, pendingCount: 1 }, pagination: { current: 1, total: 1, pageSize: 20, pages: 1 }
    } } })
  })
  await page.goto('/enterprise/bookings')
  await expect(page.getByText('EB-VIEWPORT')).toBeVisible()
  const scroller = page.locator('[aria-label="企业团建需求列表"] .el-scrollbar__wrap[tabindex="0"]')
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    await scroller.evaluate(el => { el.scrollLeft = 0 })
    await expect.poll(() => scroller.evaluate(el => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)
    await scroller.press('ArrowRight')
    await expect(scroller).toBeFocused()
    await expect.poll(() => scroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
    expect(await page.evaluate(() => window.scrollX)).toBe(0)
    for (const [button, title, submit] of [['新增需求', '新增企业团建需求', '保存需求'], ['评估', '需求评估与准备度', '保存评估']]) {
      const trigger = page.getByRole('button', { name: button, exact: true })
      await trigger.press('Enter')
      const drawer = page.getByRole('dialog', { name: title })
      await expect(drawer).toBeVisible()
      await expect.poll(async () => (await drawer.boundingBox())?.x ?? -1).toBeGreaterThanOrEqual(-1)
      await expect.poll(async () => { const box = await drawer.boundingBox(); return box ? box.x + box.width : Infinity }).toBeLessThanOrEqual(width + 1)
      await expect(drawer.getByRole('button', { name: submit, exact: true })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
      await expect(trigger).toBeFocused()
    }
  }
  expect(writes).toEqual([])
})
