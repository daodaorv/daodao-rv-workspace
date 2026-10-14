import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
const require = createRequire(import.meta.url)
const { chromium, expect } = require('../admin-console/node_modules/@playwright/test')
const databaseUrl = process.env.TEST_DATABASE_URL
const databaseName = databaseUrl ? new URL(databaseUrl).pathname.slice(1) : ''
if (!databaseUrl || !/^daodao_test_run_[a-z0-9][a-z0-9-]{2,63}$/.test(databaseName) || !['127.0.0.1', 'localhost'].includes(new URL(databaseUrl).hostname)) throw new Error('只允许一次性 daodao_test_run_* 隔离测试库')
process.env.DATABASE_URL = databaseUrl
const { prisma } = await import('../backend/src/lib/prisma.js')
const marker = 'TEST-STORE-UI-' + randomUUID()
const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
page.setDefaultTimeout(15000)
const pageErrors: string[] = []
page.on('pageerror', (error: Error) => pageErrors.push(error.message))
let headers: Record<string, string> = {}
let originalFee: any
let feeChanged = false
let storeId = ''
async function api(path: string, options: any = {}) {
  const response = await fetch(`http://127.0.0.1:3001/api${path}`, { ...options, headers: { ...headers, ...options.headers } })
  const payload: any = await response.json()
  assert.equal(response.status, 200, payload.message)
  assert.equal(payload.code, 0, payload.message)
  return payload.data
}
try {
  await page.goto('http://localhost:5174/login')
  await page.getByPlaceholder('13900000000').fill('13900000000')
  await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page.locator('.sidebar')).toBeVisible()
  headers = { authorization: `Bearer ${await page.evaluate(() => JSON.parse(localStorage.getItem('daodao-admin-auth')!).token)}`, 'content-type': 'application/json' }
  // Only the external map response is simulated; all store writes and reads use the running backend.
  await page.route('**/v1/location/geocode?**', (route: any) => route.fulfill({ json: { code: 0, data: { status: 0, result: { location: { lat: 30.25, lng: 120.16 } } } } }))
  const configOptions = await api('/admin/v1/stores/configuration-options')
  await page.goto('http://localhost:5174/stores')
  await page.getByRole('button', { name: '新增门店', exact: true }).click()
  const drawer = page.locator('.el-drawer')
  const field = (label: string) => drawer.locator('.el-form-item').filter({ has: page.locator('.el-form-item__label', { hasText: new RegExp(`^${label}$`) }) })
  await field('所属城市').locator('.el-select__wrapper').click()
  await page.locator('.el-select-dropdown:visible').getByRole('option', { name: '杭州', exact: true }).click()
  await field('门店名称').locator('input').fill(marker)
  await field('地址').locator('input').fill('杭州市西湖区测试路100号')
  await field('联系电话').locator('input').fill('0571-12345678')
  await drawer.getByPlaceholder('开始营业').click()
  await expect(page.locator('.el-time-range-picker:visible')).toBeVisible()
  await drawer.getByPlaceholder('结束营业').fill('18:30')
  await drawer.getByPlaceholder('结束营业').press('Enter')
  await expect(page.locator('.el-time-range-picker:visible')).toHaveCount(0)
  await drawer.getByPlaceholder('开始营业').click()
  await expect(page.locator('.el-time-range-picker:visible')).toBeVisible()
  await drawer.getByPlaceholder('开始营业').fill('09:00')
  await drawer.getByPlaceholder('开始营业').press('Enter')
  await expect(page.locator('.el-time-range-picker:visible')).toHaveCount(0)
  await expect(drawer.getByPlaceholder('开始营业')).toHaveValue('09:00')
  await expect(drawer.getByPlaceholder('结束营业')).toHaveValue('18:30')
  await drawer.locator('.capability-option').filter({ hasText: '取车交付' }).locator('label').click()
  await drawer.getByRole('button', { name: '新增接收人' }).click()
  await drawer.locator('.repeat-card').first().locator('.el-select__wrapper').first().click()
  await page.getByRole('option', { name: `${configOptions.notificationAccounts[0].nickname} / ${configOptions.notificationAccounts[0].phone}`, exact: true }).click()
  await drawer.getByRole('button', { name: '新增指派' }).click()
  const assignee = drawer.locator('.repeat-card').last()
  await assignee.locator('.el-select__wrapper').first().click()
  await page.locator('.el-select-dropdown:visible').getByRole('option', { name: '取车交付', exact: true }).click()
  await assignee.locator('.el-select__wrapper').last().click()
  await page.getByRole('option', { name: `${configOptions.assignees[0].nickname} / ${configOptions.assignees[0].phone}`, exact: true }).click()
  const createResponse = page.waitForResponse((r: any) => r.request().method() === 'POST' && r.url().endsWith('/admin/v1/stores'))
  await drawer.getByRole('button', { name: '创建门店', exact: true }).click()
  const createdResponse = await createResponse
  assert.equal(createdResponse.status(), 200)
  const created = (await createdResponse.json()).data
  storeId = created.id
  assert.ok(await prisma.store.findFirst({ where: { id: storeId, name: marker } }), '浏览器后端须连接隔离测试库')
  assert.equal(created.serviceCapabilities.find((c: any) => c.code === 'pickup').enabled, true)
  assert.equal(created.notificationReceivers.length, 1)
  assert.equal(created.defaultAssignees.length, 1)
  assert.equal(created.businessHours, '09:00-18:30')
  await page.getByPlaceholder('门店 / 地址 / 电话').fill(marker)
  await page.getByPlaceholder('门店 / 地址 / 电话').press('Enter')
  await page.locator('.el-table__row').filter({ hasText: marker }).getByRole('button', { name: '配置', exact: true }).click()
  await expect(drawer.locator('.capability-grid').getByRole('checkbox', { name: '取车交付', exact: true })).toBeChecked()
  await field('联系电话').locator('input').fill('0571-87654321')
  await drawer.locator('.capability-option').filter({ hasText: '道路救援' }).locator('label').click()
  const profileSave = page.waitForResponse((r: any) => r.request().method() === 'PATCH' && r.url().endsWith(`/stores/${storeId}`))
  await drawer.getByRole('button', { name: '保存基础资料' }).click()
  assert.equal((await profileSave).status(), 200)
  await expect(drawer.locator('.capability-grid').getByRole('checkbox', { name: '道路救援', exact: true })).toBeChecked()
  await field('联系电话').locator('input').fill('0571-11112222')
  const configSave = page.waitForResponse((r: any) => r.request().method() === 'PATCH' && r.url().endsWith('/configuration'))
  await drawer.getByRole('button', { name: '保存运营配置' }).click()
  assert.equal((await configSave).status(), 200)
  await expect(field('联系电话').locator('input')).toHaveValue('0571-11112222')
  const saved = await api(`/admin/v1/stores/${storeId}`)
  assert.equal(saved.phone, '0571-87654321')
  assert.equal(saved.serviceCapabilities.find((c: any) => c.code === 'rescue').enabled, true)
  await drawer.screenshot({ path: 'output/store-editor-unified.png' })
  const settings = await api('/admin/v1/system/settings')
  originalFee = settings.settings.find((s: any) => s.category === 'store_fee').config
  await drawer.getByRole('button', { name: '配置异地还车及费用' }).click()
  await expect(page.getByRole('tab', { name: '门店费用', exact: true })).toHaveAttribute('aria-selected', 'true')
  const crossRow = page.locator('.el-form-item').filter({ has: page.locator('.el-form-item__label', { hasText: /^启用异地还车$/ }) })
  if ((await crossRow.getByRole('switch').getAttribute('aria-checked')) !== 'true') await crossRow.locator('.el-switch').click()
  await page.getByPlaceholder('请填写门店费用配置变更原因').fill('门店配置隔离浏览器验证')
  feeChanged = true
  const feeSave = page.waitForResponse((r: any) => r.request().method() === 'PUT' && r.url().includes('/system/settings/'))
  await page.getByRole('button', { name: '保存门店费用配置', exact: true }).click()
  assert.equal((await feeSave).status(), 200)
  await page.goto('http://localhost:5174/stores')
  await page.getByPlaceholder('门店 / 地址 / 电话').fill(marker)
  await page.getByPlaceholder('门店 / 地址 / 电话').press('Enter')
  await page.locator('.el-table__row').filter({ hasText: marker }).getByRole('button', { name: '配置', exact: true }).click()
  await expect(drawer.locator('.summary-card')).toContainText('支持')
  assert.equal((await api('/admin/v1/stores/configuration-options')).storeFee.crossStoreReturnRules.enabled, true)
  assert.deepEqual(pageErrors, [])
  console.log('PASS: 新增配置原子保存、编辑回显、分区保存保留草稿、异地还车启用及门店回显')
} catch (error) {
  await page.screenshot({ path: 'output/store-editor-error.png', fullPage: true })
  throw error
} finally {
  if (feeChanged && originalFee) await api('/admin/v1/system/settings/store_fee', { method: 'PUT', body: JSON.stringify({ config: originalFee, reason: '恢复隔离浏览器验证前配置' }) })
  await prisma.storeOperationLog.deleteMany({ where: { store: { name: marker } } })
  await prisma.store.deleteMany({ where: { name: marker } })
  await browser.close()
  await prisma.$disconnect()
}
