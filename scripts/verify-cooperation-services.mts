import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { assertCooperationScriptTarget, verifyCooperationBackendIdentity } from './isolated-http-test.lib.mjs'
const require = createRequire(import.meta.url)
const { chromium } = require('../admin-console/node_modules/@playwright/test')
const { PrismaClient } = require('../backend/node_modules/@prisma/client')
const databaseUrl = process.env.TEST_DATABASE_URL
assertCooperationScriptTarget(databaseUrl, process.env.ISOLATED_TEST_TOKEN)
await verifyCooperationBackendIdentity(databaseUrl, process.env.ISOLATED_TEST_TOKEN)
const api = process.env.COOPERATION_TEST_API || 'http://127.0.0.1:3119/api'
const site = process.env.COOPERATION_TEST_SITE || 'http://127.0.0.1:5180'
if (new URL(api).origin !== 'http://127.0.0.1:3119' || new URL(site).origin !== 'http://127.0.0.1:5180') throw new Error('请使用隔离测试后端3119和管理端5180')
if (!process.env.COOPERATION_TEST_PASSWORD) throw new Error('请设置隔离测试账号密码 COOPERATION_TEST_PASSWORD')
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
const marker = 'TEST-UI-COOP-' + randomUUID(), partnerId = marker + '-P', ruleId = marker + '-R'
const output = mkdtempSync(path.join(tmpdir(), 'rv-cooperation-ui-'))
const handoverMode = process.env.COOPERATION_TEST_HANDOVER === 'true'
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined
let page: any
try {
  const login = await fetch(api + '/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: '13900000000', password: process.env.COOPERATION_TEST_PASSWORD }) })
  assert.equal(login.status, 200)
  const session = (await login.json()).data
  const profileResponse = await fetch(api + '/v1/users/profile', { headers: { authorization: 'Bearer ' + session.token } })
  assert.equal(profileResponse.status, 200)
  const profile = (await profileResponse.json()).data
  const actor = await prisma.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
  await prisma.cooperationPartner.create({ data: { id: partnerId, partnerNo: partnerId, name: '界面验收合作方', entityType: 'company', entityName: '界面验收付款主体', contactName: '测试经办人', contactPhone: '13800000000', status: 'active', createdById: actor.id, updatedById: actor.id, stores: { create: { storeId: 'store_hz_001' } } } })
  const last = await prisma.cooperationBusinessRule.findFirst({ where: { businessType: 'temporary' }, orderBy: { version: 'desc' } })
  await prisma.cooperationBusinessRule.create({ data: { id: ruleId, businessType: 'temporary', version: (last?.version ?? 0) + 1, name: '界面验收临时合作规则', status: 'approved', createdById: actor.id, config: { businessType: 'temporary', handoverPairCents: 37500, parkingDayCents: 1000, longStayRule: 'calendar_boundary_eight_hours', revenueShare: [] } } })
  browser = await chromium.launch({ channel: 'msedge', headless: true })
  page = await browser.newPage({ viewport: { width: 1440, height: 1100 } })
  const errors: string[] = []
  page.on('pageerror', (error: Error) => errors.push(error.message))
  await page.addInitScript((value: { token: string; refreshToken: string; profile: unknown }) => localStorage.setItem('daodao-admin-auth', JSON.stringify(value)), { token: session.token, refreshToken: session.refreshToken, profile })
  await page.goto(site + '/cooperation/services')
  await page.getByRole('heading', { name: '合作服务预约' }).waitFor()
  await page.getByRole('button', { name: '录入服务预约', exact: true }).click()
  const dialog = page.getByRole('dialog')
  const field = (label: string) => dialog.locator('.el-form-item').filter({ has: page.locator('.el-form-item__label', { hasText: new RegExp('^' + label + '$') }) })
  const select = async (label: string, text: string) => { await field(label).locator('.el-select').click(); await page.getByRole('option', { name: text, exact: true }).click() }
  await select('车辆所属合作方', '界面验收合作方')
  await field('服务门店').locator('.el-select').click()
  await page.getByRole('option', { name: '杭州西湖门店', exact: true }).click()
  await field('车辆名称').locator('input').fill('界面验收房车')
  await field('车牌（现场核验）').locator('input').fill('浙A验收车')
  await select('标准车型', '自行式C型')
  await field('外部订单号（选填）').locator('input').fill(marker)
  await field('联系人').locator('input').fill('测试经办人')
  await field('联系电话').locator('input').fill('13800000000')
  if (handoverMode) {
    for (const label of ['停车','取车交付','还车接收']) await field('服务项目').locator('label.el-checkbox').filter({ hasText: label }).click()
  }
  const start = field('预计开始（北京时间）').locator('input')
  await start.fill('2026-09-18 10:00:00')
  await start.press('Enter')
  await field('已批准收费规则').locator('.el-select').click()
  await page.getByRole('option', { name: /界面验收临时合作规则/ }).click()
  // 切换两次后提交合作方，确保其他名称不会夹带进联合结构。
  await dialog.locator('label.el-radio').filter({ hasText: '其他（手动输入）' }).click()
  await field('其他付款方名称').locator('input').fill('切换后不应提交的名称')
  await dialog.locator('label.el-radio').filter({ hasText: '选择合作方' }).click()
  await page.screenshot({ path: path.join(output, 'service-form.png'), fullPage: true })
  const request = page.waitForRequest((r: { url(): string; method(): string }) => r.url() === api + '/admin/v1/cooperation/services' && r.method() === 'POST')
  const response = page.waitForResponse((r: { url(): string; request(): { method(): string } }) => r.url() === api + '/admin/v1/cooperation/services' && r.request().method() === 'POST')
  await dialog.getByRole('button', { name: '提交预约', exact: true }).click()
  assert.deepEqual((await request).postDataJSON().payer, { kind: 'partner', partnerId })
  const savedResponse = await response
  assert.equal(savedResponse.status(), 200, await savedResponse.text())
  await dialog.waitFor({ state: 'hidden' })
  const saved = await prisma.cooperationServiceOrder.findFirstOrThrow({ where: { partnerId } })
  assert.equal(saved.expectedStartAt.toISOString(), '2026-09-18T02:00:00.000Z')
  assert.equal(saved.expectedEndAt, null)
  assert.equal(saved.status, 'pending')
  await page.reload()
  await page.getByRole('cell', { name: saved.serviceNo, exact: true }).waitFor()
  await page.screenshot({ path: path.join(output, 'service-list.png'), fullPage: true })
  if (process.env.COOPERATION_TEST_PARKING === 'true' || handoverMode) {
    const row = page.getByRole('row').filter({ has: page.getByRole('cell', { name: saved.serviceNo, exact: true }) })
    await row.getByRole('button', { name: handoverMode ? '确认取还一组' : '确认停车', exact: true }).click()
    const confirmation = page.getByRole('dialog', { name: '核验服务委托与现场人员' })
    await confirmation.locator('input').nth(1).fill('13700000000')
    await confirmation.locator('textarea').fill('隔离界面验收停车协议与签署授权档案A01')
    await confirmation.locator('label.el-checkbox').click()
    await confirmation.getByRole('button', { name: '确认服务并指派人员' }).click()
    await confirmation.waitFor({ state: 'hidden' })
    await page.getByRole('row').filter({ has: page.getByRole('cell', { name: saved.serviceNo, exact: true }) }).getByRole('button', { name: '执行与验收', exact: true }).click()
    const execution = page.getByRole('dialog', { name: '合作服务执行', exact: true })
    if (handoverMode) {
      await execution.getByRole('button', { name: '现场取车，开始交付验收', exact: true }).click()
      const resultPromise = page.waitForResponse((r: any) => r.url().endsWith('/handover-actions') && r.request().method() === 'POST')
      await page.getByRole('button', { name: '确认现场执行', exact: true }).click()
      const result = await resultPromise
      assert.equal(result.status(), 200, await result.text())
      await page.getByRole('button', { name: '确认现场执行', exact: true }).waitFor({ state: 'hidden' })
      const record = await prisma.cooperationServiceOrder.findUniqueOrThrow({ where: { id: saved.id } })
      assert.equal(record.handoverAmountCents, null)
      assert.equal(record.status, 'in_progress')
      assert.equal(await prisma.cooperationParkingInterval.count({ where: { serviceId: saved.id } }), 0)
      assert.equal(await execution.getByRole('button', { name: '现场还车，开始接收验收', exact: true }).count(), 0)
      await page.screenshot({ path: path.join(output, 'handover-execution.png'), fullPage: true })
    } else {
    for (const action of ['entry', 'exit']) {
      await execution.getByRole('button', { name: action === 'entry' ? '实际入场，开始验收' : '实际离场，开始交付验收', exact: true }).click()
      const movementResponse = page.waitForResponse((r: any) => r.url().endsWith('/movements') && r.request().method() === 'POST')
      await page.getByRole('button', { name: action === 'entry' ? '车辆已实际入场' : '车辆已实际离场', exact: true }).click()
      const result = await movementResponse
      assert.equal(result.status(), 200, await result.text())
      await page.getByRole('button', { name: action === 'entry' ? '车辆已实际入场' : '车辆已实际离场', exact: true }).waitFor({ state: 'hidden' })
      const record = await prisma.cooperationParkingInterval.findUniqueOrThrow({ where: { serviceId: saved.id } })
      if (action === 'entry') { assert.equal(record.exitedAt, null); assert.equal(record.amountCents, null) }
      else { assert.ok(record.exitedAt); assert.equal(record.amountCents, 0); assert.equal(record.days, 0) }
    }
    await execution.getByText('金额已按离场时间确定，验收未完成', { exact: false }).waitFor()
    assert.equal(await prisma.fulfillmentTask.count({ where: { cooperationServiceId: saved.id } }), 2)
    assert.equal((await prisma.cooperationServiceOrder.findUniqueOrThrow({ where: { id: saved.id } })).status, 'in_progress')
    await page.screenshot({ path: path.join(output, 'parking-execution.png'), fullPage: true })
    }
    await execution.getByRole('button', { name: '统一验收资料', exact: true }).first().click()
    await page.getByText(handoverMode ? '合作车辆取车交付' : '合作车辆入场接收', { exact: false }).waitFor()
    await page.waitForFunction(() => !document.querySelector('.dialog-fade-enter-active,.dialog-fade-leave-active'))
    const acceptanceBox = await page.getByRole('dialog', { name: '订单节点验收资料', exact: true }).boundingBox()
    assert.ok(acceptanceBox && acceptanceBox.y >= 0 && acceptanceBox.y + acceptanceBox.height <= 1100, '验收窗口应保持在可用视口内')
    await page.screenshot({ path: path.join(output, 'parking-acceptance.png'), fullPage: true })
  }
  assert.deepEqual(errors, [])
  console.log(`合作服务预约真实浏览器创建、付款方式切换、北京时间与刷新持久化验证通过${handoverMode ? '；取还一组确认、取车节点和验收入口、未完成不计费通过' : process.env.COOPERATION_TEST_PARKING === 'true' ? '；停车委托确认、实际进出场、计费状态和关联验收入口通过' : ''}。截图：${output}`)
} catch (error) {
  if (page) {
    await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true })
    console.error('验证失败页面：', page.url(), (await page.locator('body').innerText()).slice(0, 1500), '截图：', output)
  }
  throw error
} finally {
  await browser?.close()
  const orders = await prisma.cooperationServiceOrder.findMany({ where: { partnerId }, select: { id: true } })
  const serviceIds = orders.map((order: { id: string }) => order.id)
  await prisma.cooperationParkingInterval.deleteMany({ where: { serviceId: { in: serviceIds } } })
  await prisma.fulfillmentTask.deleteMany({ where: { cooperationServiceId: { in: serviceIds } } })
  await prisma.adminAuditLog.deleteMany({ where: { targetId: { in: orders.map((order: { id: string }) => order.id) } } })
  await prisma.cooperationServiceOrder.deleteMany({ where: { partnerId } })
  await prisma.cooperationBusinessRule.deleteMany({ where: { id: ruleId } })
  await prisma.cooperationPartnerStore.deleteMany({ where: { partnerId } })
  await prisma.cooperationPartner.deleteMany({ where: { id: partnerId } })
  await prisma.$disconnect()
}
