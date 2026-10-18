import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('合作方真实登录后回复本人询价，平台选定后报价只读并保持金额', async ({ page }, testInfo) => {
  const base = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL!
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const adminLogin = await page.request.post(`${base}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(adminLogin.status()).toBe(200)
  const admin = (await adminLogin.json()).data.token
  const customerLogin = await page.request.post(`${base}/v1/auth/login`, { data: { phone: '13800000000', password: 'Passw0rd!' } })
  expect(customerLogin.status()).toBe(200)
  const customer = (await customerLogin.json()).data.user
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${base}/admin/v1/cooperation/${path}`, { headers: { authorization: `Bearer ${admin}` }, data })
    expect(response.status(), `${path}: ${await response.text()}`).toBe(200)
    return (await response.json()).data
  }
  const partner = await post('partners', {
    requestId: randomUUID(), name: '本人询价浏览器测试供应商', entityType: 'company', entityName: '浏览器验收供应主体',
    contactName: '测试联系人', contactPhone: '13800000000', storeScopeMode: 'selected_stores', storeIds: ['store_hz_001'], remark: '临时库浏览器验收',
  })
  await post(`partners/${partner.id}/status`, { expectedVersion: 1, status: 'pending', reason: '提交浏览器测试主体' })
  await post(`partners/${partner.id}/status`, { expectedVersion: 2, status: 'active', reason: '核对浏览器测试主体' })
  await post(`partners/${partner.id}/account-bindings/batch`, { accountIds: [customer.id] })
  await post(`partners/${partner.id}/service-capabilities/batch`, { items: [{ serviceCode: 'repair', storeScopeMode: 'selected_stores' }] })
  const inquiry = await post('service-inquiries', {
    businessType: 'service', serviceType: 'repair', serviceName: '浏览器验收空调检修',
    storeIds: ['store_hz_001'], partnerIds: [partner.id], requirement: { description: '检查空调制冷并说明材料和工时' },
    responseDueAt: new Date(Date.now() + 3600_000).toISOString(),
  })
  await page.goto('/login')
  await page.getByPlaceholder('13900000000').fill('13800000000')
  await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page.locator('.sidebar')).toBeVisible()
  await page.getByRole('link', { name: '我的询价', exact: true }).click()
  await expect(page.getByRole('heading', { name: '我的询价回复', exact: true })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: inquiry.inquiryNo })).toBeVisible()
  await page.getByRole('row').filter({ hasText: inquiry.inquiryNo }).getByRole('button', { name: '查看并回复' }).click()
  await expect(page.getByText('检查空调制冷并说明材料和工时', { exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: '报价金额（元）' }).fill('123.45')
  await page.getByRole('textbox', { name: '报价说明' }).fill('含检查工时，材料另列说明')
  const replyResponse = page.waitForResponse(response => response.url().endsWith(`/my-service-inquiries/${inquiry.id}/responses`) && response.request().method() === 'POST')
  await page.getByRole('button', { name: '提交本人报价', exact: true }).click()
  const reply = await replyResponse
  expect(reply.status()).toBe(200)
  const submitted = (await reply.json()).data
  expect(submitted.priceCents).toBe(12345)
  await expect(page.getByRole('row').filter({ hasText: inquiry.inquiryNo })).toContainText('123.45')
  await post(`service-inquiries/${inquiry.id}/select`, { responseId: submitted.id, reason: '确认浏览器验收服务价' })
  await page.reload()
  await page.getByRole('row').filter({ hasText: inquiry.inquiryNo }).getByRole('button', { name: '查看并回复' }).click()
  await expect(page.getByRole('button', { name: '提交本人报价', exact: true })).toBeDisabled()
  await expect(page.getByRole('row').filter({ hasText: inquiry.inquiryNo })).toContainText('已选中')
  await expect(page.getByRole('textbox', { name: '报价金额（元）' })).toHaveValue('123.45')
  await expect(page.getByRole('link', { name: '供应商采购询价', exact: true })).toHaveCount(0)
  await page.screenshot({ path: testInfo.outputPath('partner-inquiry-selected.png'), fullPage: true })
  expect(errors).toEqual([])
})
