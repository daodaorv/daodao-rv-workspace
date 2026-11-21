import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { chromium, expect } from '../admin-console/node_modules/@playwright/test/index.mjs'

const [customerDir, mobileDir] = process.argv.slice(2).map(value => path.resolve(value))
assert.ok(customerDir && mobileDir, 'Supply customer and mobile H5 build directories')
const origin = 'http://rental-h5.test'
const widths = [320, 375, 768, 1280]
const browser = await chromium.launch({ channel: process.env.ADMIN_CONSOLE_E2E_BROWSER_CHANNEL || 'chrome' })

async function open(dir, route, width, fixture, run) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  const writes = []
  try {
    await page.addInitScript(() => {
      const save = (key, type, data) => localStorage.setItem(key, JSON.stringify({ type, data }))
      save('mobileAdminSession', 'object', { token: 'synthetic-local' })
      save('token', 'string', 'synthetic-local')
      save('userInfo', 'string', JSON.stringify({ id: 'synthetic-local' }))
    })
    await page.route('**/*', async interception => {
      const request = interception.request()
      const url = new URL(request.url())
      if (url.pathname.startsWith('/api/')) {
        if (request.method() === 'OPTIONS') return interception.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
        if (request.method() !== 'GET') writes.push([url.pathname, request.postDataJSON()])
        return interception.fulfill({ json: { code: 0, data: fixture(url.pathname, request) }, headers: { 'access-control-allow-origin': '*' } })
      }
      if (url.origin !== origin) return interception.abort()
      const name = request.isNavigationRequest() ? 'index.html' : url.pathname.slice(1)
      const file = path.resolve(dir, name)
      if (!file.startsWith(`${dir}${path.sep}`) || !(await stat(file).catch(() => null))?.isFile()) return interception.abort()
      return interception.fulfill({ path: file })
    })
    await page.goto(`${origin}${route}`)
    await run(page, writes)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${route}: horizontal overflow at ${width}px`)
  } finally {
    await page.close()
  }
}

try {
  for (const width of widths) {
    await open(customerDir, '/pages/order/renewal?orderId=local-order', width, (url, request) => {
      if (url === '/api/v1/orders/local-order') return { id: 'local-order', orderNo: 'H5-LOCAL-ORDER', returnTime: '2026-12-20T10:00:00+08:00' }
      if (url.endsWith('/renewal/calculate')) return { dailyPrice: 100, totalAmount: request.postDataJSON().days * 100 }
      if (url.endsWith('/renewal')) return { id: 'local-renewal', status: 'pending' }
      return { id: 'synthetic-local' }
    }, async (page, writes) => {
      await expect(page.getByText('H5-LOCAL-ORDER')).toBeVisible()
      await page.getByText('+', { exact: true }).press('Enter')
      await expect(page.locator('.num-value')).toHaveText('2')
      await expect(page.locator('.amount')).toHaveText('￥200')
      await page.getByText('提交续租申请', { exact: true }).press('Enter')
      await expect(page.getByText('续租申请已提交')).toBeVisible()
      assert.deepEqual(writes.filter(([url]) => !url.endsWith('/calculate')), [['/api/v1/orders/local-order/renewal', { days: 2 }]])
    })
    await open(mobileDir, '/#/pages/tasks/index', width, (url, request) => {
      if (url.endsWith('/tasks')) return { tasks: [{ id: 'local-pickup', taskNo: 'H5-LOCAL-TASK', taskType: 'pickup', status: 'pending', orderStatus: 'ready' }] }
      if (url.endsWith('/electronic-contracts')) return request.method() === 'POST' ? { status: 'pending' } : [{ title: '本地租赁合同', status: 'signed' }]
      return {}
    }, async (page, writes) => {
      await expect(page.getByText(/H5-LOCAL-TASK/)).toBeVisible()
      await page.getByText('发起租赁合同', { exact: true }).press('Enter')
      await expect(page.getByText('合同已发起', { exact: true })).toBeVisible()
      assert.deepEqual(writes, [['/api/ops/v1/tasks/local-pickup/electronic-contracts', { send: true }]])
    })
  }
  console.log('Customer H5 renewal: four widths and keyboard submission passed')
  console.log('Mobile H5 contract: four widths and keyboard initiation passed')
} finally {
  await browser.close()
}
