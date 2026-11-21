import { expect, test } from '@playwright/test'

test('rental rules supports four viewport widths and keyboard cancellation', async ({ page, request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', 'Requires the isolated seeded backend')
  const login = await request.post(`${process.env.ADMIN_CONSOLE_E2E_API_BASE_URL}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' }
  })
  expect(login.ok()).toBeTruthy()
  const { data } = await login.json()
  await page.addInitScript(session => localStorage.setItem('daodao-admin-auth', JSON.stringify(session)), {
    token: data.token, refreshToken: data.refreshToken, profile: data.user
  })
  let writes = 0
  await page.route(/\/v1\/rules\/rental(?:\?|$)/, route => {
    if (route.request().method() !== 'GET') {
      writes++
      return route.abort()
    }
    const productType = new URL(route.request().url()).searchParams.get('productType')
    return route.fulfill({ json: { code: 0, data: { productType, version: '2026.11.21', sections: [{
      id: 'viewport-section', title: productType === 'vehicle' ? '常规租车示例' : '特惠套餐示例',
      summary: '视口测试正文', items: []
    }] } } })
  })
  await page.goto('/content/rental-rules')
  await expect(page.getByText('常规租车示例')).toBeVisible()
  const switcher = page.getByRole('radio', { name: '常规租车' })
  await switcher.press('ArrowRight')
  await expect(page.getByText('特惠套餐示例')).toBeVisible()
  const add = page.getByRole('button', { name: '新增须知', exact: true })
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    await add.press('Enter')
    const editor = page.getByRole('dialog', { name: '新增租车须知' })
    await editor.getByPlaceholder('例如：取还车流程').fill('不会保留的草稿')
    await expect.poll(() => editor.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    await page.keyboard.press('Escape')
    await expect(editor).toBeHidden()
    await expect(add).toBeFocused()
    await expect(page.getByRole('article')).toHaveCount(1)
    await expect(page.getByText('不会保留的草稿')).toHaveCount(0)
  }
  expect(writes).toBe(0)
})
