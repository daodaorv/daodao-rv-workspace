import { prepareRentalFixture } from './rental-fixture'
import { expect, test } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const PC_ADMIN_PERMISSIONS = [
  'dashboard.view',
  'orders.view',
  'orders.detail',
  'orders.aftersale.view',
  'orders.aftersale.renewals.review',
  'orders.aftersale.incidents.handle',
  'orders.aftersale.work_orders.create',
  'orders.aftersale.resolutions.manage',
  'orders.aftersale.claim_callbacks.submit',
  'orders.aftersale.expenses.create',
  'orders.aftersale.expenses.review',
  'orders.aftersale.tax_invoices.validate',
  'orders.aftersale.vendor_settlements.create',
  'orders.aftersale.vendor_settlements.manage',
  'orders.aftersale.vendor_payments.proof',
  'orders.aftersale.vendor_payments.callback',
  'orders.aftersale.reconciliation.export'
]

interface LoginPayload {
  token: string
  refreshToken: string
  user: {
    id: string
    nickname: string
    phone: string
  }
}

async function requestJson<T>(
  url: string,
  options: RequestInit & {
    headers?: Record<string, string>
  } = {}
): Promise<T> {
  const headers = {
    ...(options.headers ?? {})
  }

  if (typeof options.body !== 'undefined' && !headers['content-type']) {
    headers['content-type'] = 'application/json'
  }

  const response = await fetch(url, {
    ...options,
    headers
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0) {
    const message = payload?.message ?? `request failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data as T
}

function formatDate(offsetDays: number, hour: string) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
}

async function login(phone: string) {
  const session = await requestJson<LoginPayload>(`${API_BASE_URL}/v1/auth/login`, {
    method: 'POST',
    headers: { 'x-contract-test': 'pc-e2e-aftersale-callback' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
  const profile = await requestJson<LoginPayload['user'] & { permissions?: string[] }>(`${API_BASE_URL}/v1/users/profile`, {
    headers: {
      Authorization: `Bearer ${session.token}`
    }
  })

  return {
    ...session,
    user: profile
  }
}

async function createOrder(customerToken: string) {
  const returnTime = formatDate(122, '10')
  const fixture = await prepareRentalFixture(returnTime, CUSTOMER_PHONE, 500000)
  return requestJson<{ id: string; orderNo: string; actualAmount: number }>(`${API_BASE_URL}/v1/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(120, '10'),
      returnTime,
      rentalNoticeVersion: fixture.rentalNoticeVersion,
      rentalNoticeAccepted: true,
      insuranceType: 'basic',
      remarks: 'playwright aftersale callback ops order',
      contactInfo: {
        name: '张三',
        phone: CUSTOMER_PHONE,
        idCard: '330102199001011234',
        ocrToken: fixture.ocrToken
      }
    })
  })
}

async function payOrder(customerToken: string, order: { id: string; orderNo: string; actualAmount: number }) {
  const paymentPassword = '482615'
  await requestJson(`${API_BASE_URL}/v1/auth/payment-password`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ oldPassword: paymentPassword, newPassword: paymentPassword })
  })

  await requestJson(`${API_BASE_URL}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      orderId: order.id,
      orderNo: order.orderNo,
      paymentMethod: 'balance',
      paymentPassword,
      amount: order.actualAmount
    })
  })
}

async function confirmOrder(adminToken: string, orderNo: string) {
  await requestJson(`${API_BASE_URL}/admin/v1/orders/${encodeURIComponent(orderNo)}/decision`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      action: 'approve'
    })
  })
}

async function createIncident(adminToken: string, orderId: string) {
  return requestJson<{ id: string; reportNo: string }>(`${API_BASE_URL}/admin/v1/orders/incidents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      orderIdOrOrderNo: orderId,
      reportType: 'breakdown',
      description: 'playwright 售后回调测试故障',
      imageAssetIds: [],
      contactPhone: CUSTOMER_PHONE,
      location: {
        address: '杭州西湖门店',
        latitude: 30.25,
        longitude: 120.16
      }
    })
  })
}

async function cleanupOrder(adminToken: string, customerToken: string, orderId: string) {
  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({ reason: 'playwright aftersale callback cleanup' })
  }).catch(() => null)

  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => null)
}

test('aftersale operator submits claim and vendor payment callbacks from PC page', async ({ page }) => {
  test.setTimeout(90_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const adminHeaders = { Authorization: `Bearer ${adminSession.token}` }
  const customerHeaders = { Authorization: `Bearer ${customerSession.token}` }
  const adminProfile = {
    ...adminSession.user,
    permissions: PC_ADMIN_PERMISSIONS
  }
  const order = await createOrder(customerSession.token)

  try {
    await payOrder(customerSession.token, order)
    await confirmOrder(adminSession.token, order.orderNo)
    const incident = await createIncident(adminSession.token, order.id)
    const resolution = await requestJson<{ id: string; resolutionNo: string; agreementDueAt: string }>(
      `${API_BASE_URL}/admin/v1/orders/incidents/${incident.id}/resolution`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          responsibility: 'third_party',
          claimStatus: 'submitted',
          claimAmount: 1200,
          approvedClaimAmount: 0,
          compensationType: 'wallet_credit',
          compensationAmount: 300,
          resolution: 'playwright mock insurer callback pending',
          status: 'confirmed'
        })
      }
    )
    const expense = await requestJson<{ id: string; expenseNo: string }>(
      `${API_BASE_URL}/admin/v1/orders/incidents/${incident.id}/expenses`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          expenseType: 'repair_invoice',
          vendorName: 'Playwright 回调维修供应商',
          invoiceNo: `INV-${incident.reportNo}`,
          amount: 980,
          taxAmount: 58.8,
          description: 'playwright vendor payment callback expense',
          attachments: ['https://example.com/aftersale-callback-invoice.jpg']
        })
      }
    )
    await requestJson(`${API_BASE_URL}/admin/v1/orders/incidents/expenses/${expense.id}/review`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ action: 'approve', remark: 'playwright approve expense' })
    })
    const settlement = await requestJson<{ id: string; settlementNo: string }>(
      `${API_BASE_URL}/admin/v1/orders/incidents/expenses/${expense.id}/vendor-settlement`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          payableAmount: 980,
          taxAmount: 58.8,
          payeeAccountName: 'Playwright 回调维修供应商',
          payeeAccountNo: '6222000011112222',
          payeeBankName: '杭州银行',
          settlementRemark: 'playwright mock bank callback pending',
          status: 'confirmed'
        })
      }
    )

    await page.route('**/api/v1/users/profile', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ code: 0, message: 'success', data: adminProfile })
      })
    })

    await page.addInitScript(
      ({ session, storageKey }) => {
        localStorage.setItem(storageKey, JSON.stringify(session))
      },
      {
        storageKey: AUTH_STORAGE_KEY,
        session: {
          token: adminSession.token,
          refreshToken: adminSession.refreshToken,
          profile: adminProfile
        }
      }
    )

    await page.clock.setFixedTime(new Date(resolution.agreementDueAt))
    await page.goto('/orders/aftersale')

    await page.getByRole('tab', { name: '理赔/赔付台账' }).click()
    const resolutionRow = page.locator('tr').filter({ hasText: resolution.resolutionNo }).first()
    await expect(resolutionRow).toBeVisible()
    await expect(resolutionRow).toContainText(order.orderNo)
    await expect(resolutionRow.getByText('第三方责任', { exact: true })).toBeVisible()
    await expect(resolutionRow.getByText('钱包补偿', { exact: true })).toBeVisible()
    await expect(resolutionRow.getByText('已确认', { exact: true })).toBeVisible()
    await expect(resolutionRow.getByText('签署逾期，待人工确认', { exact: true })).toBeVisible()
    const verifyTabTable = async (row: typeof resolutionRow) => {
      const scroller = page.getByRole('tabpanel').filter({ has: row }).locator('.el-table__body-wrapper .el-scrollbar__wrap')
      for (const width of [320, 375, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        if (width <= 375) {
          const x = await page.evaluate(() => window.scrollX)
          await expect.poll(() => scroller.evaluate(el => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)
          await expect(scroller).toHaveAttribute('tabindex', '0')
          await scroller.focus()
          await expect(scroller).toBeFocused()
          await expect.poll(() => scroller.evaluate(async el => {
            el.scrollTo({ left: 0, behavior: 'instant' })
            await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
            return el.scrollLeft
          })).toBe(0)
          await scroller.press('ArrowRight')
          await expect(async () => {
            const { scrollWidth, clientWidth, scrollLeft } = await scroller.evaluate(el => ({
              scrollWidth: el.scrollWidth,
              clientWidth: el.clientWidth,
              scrollLeft: el.scrollLeft
            }))
            if (scrollLeft === 0) await scroller.press('ArrowRight')
            expect(scrollLeft, `视口 ${width}px，scrollWidth=${scrollWidth}，clientWidth=${clientWidth}，scrollLeft=${scrollLeft}`).toBeGreaterThan(0)
          }).toPass({ timeout: 5000, intervals: [250, 500, 1000] })
          expect(await page.evaluate(() => window.scrollX)).toBe(x)
        }
      }
      await scroller.evaluate(el => { el.scrollLeft = el.scrollWidth })
    }
    await verifyTabTable(resolutionRow)

    const openClaimCallback = resolutionRow.getByRole('button', { name: '理赔回调' })
    await openClaimCallback.focus()
    await openClaimCallback.press('Enter')
    const expectDrawerWithinViewport = async (name: string, submitName: string) => {
      const drawer = page.getByRole('dialog', { name })
      const submit = drawer.getByRole('button', { name: submitName })
      const body = drawer.locator('.el-drawer__body')
      await expect(drawer).toBeVisible()
      for (const width of [320, 375, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        await expect.poll(() => body.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
        for (const target of [drawer, submit]) {
          await expect.poll(async () => {
            const box = await target.boundingBox()
            return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
          }).toBeLessThanOrEqual(1)
        }
      }
    }
    await expectDrawerWithinViewport('保险理赔回调', '提交回调')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: '保险理赔回调' })).toBeHidden()
    await expect(openClaimCallback).toBeFocused()
    await openClaimCallback.press('Enter')
    const claimSubmit = page.getByRole('button', { name: '提交回调' })
    await expect(claimSubmit).toBeVisible()
    const [claimResponse] = await Promise.all([
      page.waitForResponse(response => response.url().includes(`/api/admin/v1/orders/incidents/resolutions/${resolution.id}/claim-callback`) && response.request().method() === 'POST', { timeout: 15_000 }),
      claimSubmit.click()
    ])
    const claimPayload = await claimResponse.json()
    expect(claimPayload?.data?.claimStatus).toBe('approved')
    expect(claimPayload?.data?.approvedClaimAmount).toBe(1200)

    const refreshedResolutionRow = page.locator('tr').filter({ hasText: resolution.resolutionNo }).first()
    await expect(refreshedResolutionRow).toContainText('已核赔')
    await expect(refreshedResolutionRow).toContainText('1200')

    const verifyDrawer = async (trigger: ReturnType<typeof page.getByRole>, name: string, action = '提交') => {
      await trigger.scrollIntoViewIfNeeded()
      await trigger.focus()
      await trigger.press('Enter')
      await expectDrawerWithinViewport(name, action)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog', { name })).toBeHidden()
      await expect(trigger).toBeFocused()
    }

    await page.getByRole('tab', { name: '异常单处理' }).click()
    const incidentRow = page.getByRole('row').filter({ hasText: incident.reportNo })
    await expect(incidentRow.getByRole('cell', { name: '故障', exact: true })).toBeVisible()
    await verifyTabTable(incidentRow)
    for (const [button, title] of [
      ['维修工单', '异常工单处理'], ['理赔/赔付', '理赔/赔付处理方案'], ['费用凭证', '费用凭证']
    ]) {
      await verifyDrawer(incidentRow.getByRole('button', { name: button, exact: true }), title)
    }
    await verifyDrawer(incidentRow.getByRole('button', { name: '详情', exact: true }), '异常单详情', '进入订单详情')

    await page.getByRole('tab', { name: '费用凭证审核' }).click()
    const expenseRow = page.getByRole('row').filter({ hasText: expense.expenseNo })
    await expect(expenseRow.getByRole('cell', { name: '已通过', exact: true })).toBeVisible()
    await verifyTabTable(expenseRow)
    await verifyDrawer(expenseRow.getByRole('button', { name: '生成结算' }), '供应商应付结算')

    await page.getByRole('tab', { name: '供应商结算台账' }).click()
    const settlementRow = page.locator('tr').filter({ hasText: settlement.settlementNo }).first()
    await expect(settlementRow).toBeVisible()
    await expect(settlementRow).toContainText('Playwright 回调维修供应商')
    await verifyTabTable(settlementRow)

    await verifyDrawer(settlementRow.getByRole('button', { name: '登记付款' }), '供应商付款凭证')
    const openVendorCallback = settlementRow.getByRole('button', { name: '渠道回调' })
    await verifyDrawer(openVendorCallback, '供应商付款渠道回调', '提交回调')
    await openVendorCallback.press('Enter')
    const paymentResponsePromise = page.waitForResponse((response) => {
      return response.url().includes(`/api/admin/v1/orders/incidents/vendor-settlements/${settlement.id}/payment-callback`) && response.request().method() === 'POST'
    })
    await page.getByRole('button', { name: '提交回调' }).click()
    const paymentResponse = await paymentResponsePromise
    const paymentPayload = await paymentResponse.json()
    expect(paymentPayload?.data?.status).toBe('paid')
    expect(paymentPayload?.data?.paidAmount).toBe(980)

    const refreshedSettlementRow = page.locator('tr').filter({ hasText: settlement.settlementNo }).first()
    await expect(refreshedSettlementRow).toContainText('已付款')
    await expect(refreshedSettlementRow).toContainText('PAY-')

    const openIncident = page.getByRole('button', { name: '新建异常单', exact: true })
    await openIncident.focus()
    await openIncident.press('Enter')
    await expectDrawerWithinViewport('新建异常单', '提交异常单')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: '新建异常单' })).toBeHidden()
    await expect(openIncident).toBeFocused()

    const settledResolution = await requestJson<{ status: string }>(
      `${API_BASE_URL}/admin/v1/orders/incidents/resolutions/${resolution.id}/status`, {
        method: 'PATCH', headers: adminHeaders, body: JSON.stringify({ status: 'settled', remark: '隔离环境更正抽屉验收' })
      }
    )
    expect(settledResolution.status).toBe('settled')
    await page.reload()
    await page.getByRole('tab', { name: '理赔/赔付台账' }).click()
    const correctionTrigger = refreshedResolutionRow.getByRole('button', { name: '更正退款' })
    await verifyDrawer(correctionTrigger, '异常结算更正退款', '提交更正退款')
    // Exercise legacy/unknown codes in the real drawer without submitting refunds.
    await page.route(`**/resolutions/${resolution.id}/corrections?*`, route => route.fulfill({ json: { code: 0, data: {
      items: [{ id: 'test-correction', resolutionId: resolution.id, amountCents: 200, reason: '展示验收', createdAt: '2026-11-20T00:00:00Z', lines: [
        { id: 'known', sourceType: 'incident_top_up', method: 'wechat', amountCents: 100, status: 'SUCCEEDED' },
        { id: 'unknown', sourceType: '__proto__', method: 'constructor', amountCents: 100, status: 'unknown' }
      ] }], pagination: { page: 1, pageSize: 10, total: 1 }
    } } }))
    await correctionTrigger.press('Enter')
    const correction = page.getByRole('dialog', { name: '异常结算更正退款' })
    await expect(correction.getByText('异常补款 · 微信 · ¥1.00 · 已退回', { exact: true })).toBeVisible()
    await expect(correction.getByText('来源待核查 · 渠道待核查 · ¥1.00 · 退款状态待核查', { exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(correction).toBeHidden()
    const renewals = [
        { id: 'viewport-renewal', extensionNo: 'REN-VIEWPORT', orderNo: order.orderNo, requestedDays: 2, totalAmount: 500, status: 'pending' },
        { id: 'viewport-renewal-reject', extensionNo: 'REN-TO-REJECT', orderNo: order.orderNo, requestedDays: 2, totalAmount: 500, status: 'submitted' },
        { id: 'viewport-renewal-awaiting-payment', extensionNo: 'REN-AWAITING-PAYMENT', orderNo: order.orderNo, requestedDays: 2, totalAmount: 500, status: 'pending_payment' }
    ]
    const reviews: Array<{ id: string; method: string; body: unknown }> = []
    await page.route(/\/api\/admin\/v1\/orders\/renewals\/[^/]+\/review$/, route => {
      const request = route.request()
      const id = new URL(request.url()).pathname.split('/').at(-2) ?? ''
      const body = request.postDataJSON()
      reviews.push({ id, method: request.method(), body })
      const record = renewals.find(item => item.id === id)
      if (request.method() !== 'POST' || !record || !['pending', 'submitted'].includes(record.status) || !['approve', 'reject'].includes(body?.action)) {
        return route.fulfill({ status: 400, json: { code: 400, message: 'Unexpected renewal review' } })
      }
      record.status = body.action === 'approve' ? 'pending_payment' : 'rejected'
      return route.fulfill({ json: { code: 0, data: record } })
    })
    await page.route('**/api/admin/v1/orders/renewals?*', route => route.fulfill({ json: { code: 0, data: {
      renewals,
      pagination: { page: 1, pageSize: 20, total: renewals.length }
    } } }))
    await page.reload()
    await page.getByRole('tab', { name: '续租审批', exact: true }).click()
    const renewalRow = page.getByRole('row').filter({ hasText: 'REN-VIEWPORT' })
    await expect(renewalRow).toBeVisible()
    const awaitingPayment = page.getByRole('row').filter({ hasText: 'REN-AWAITING-PAYMENT' })
    await expect(awaitingPayment.getByRole('cell', { name: '待支付', exact: true })).toBeVisible()
    for (const name of ['通过', '驳回']) {
      await expect(renewalRow.getByRole('button', { name, exact: true })).toBeEnabled()
      await expect(awaitingPayment.getByRole('button', { name, exact: true })).toBeDisabled()
    }
    await verifyTabTable(renewalRow)
    await verifyDrawer(renewalRow.getByRole('button', { name: '详情', exact: true }), '续租详情', '进入订单详情')
    await renewalRow.getByRole('button', { name: '订单详情', exact: true }).press('Tab')
    await expect(renewalRow.getByRole('button', { name: '通过', exact: true })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(renewalRow.getByRole('cell', { name: '待支付', exact: true })).toBeVisible()
    const rejectRow = page.getByRole('row').filter({ hasText: 'REN-TO-REJECT' })
    await rejectRow.getByRole('button', { name: '订单详情', exact: true }).press('Tab')
    await expect(rejectRow.getByRole('button', { name: '通过', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(rejectRow.getByRole('button', { name: '驳回', exact: true })).toBeFocused()
    await page.keyboard.press('Space')
    await expect(rejectRow.getByRole('cell', { name: '已驳回', exact: true })).toBeVisible()
    for (const row of [renewalRow, rejectRow, awaitingPayment]) {
      for (const name of ['通过', '驳回']) {
        await expect(row.getByRole('button', { name, exact: true })).toBeDisabled()
      }
    }
    await renewalRow.getByRole('button', { name: '订单详情', exact: true }).press('Tab')
    await expect(rejectRow.getByRole('button', { name: '详情', exact: true })).toBeFocused()
    expect(reviews).toEqual([
      { id: 'viewport-renewal', method: 'POST', body: { action: 'approve' } },
      { id: 'viewport-renewal-reject', method: 'POST', body: { action: 'reject' } }
    ])
    let resolutionWrites = 0
    await page.route('**/api/admin/v1/orders/incidents/resolutions/unknown-resolution/status', route => {
      resolutionWrites++
      return route.abort()
    })
    await page.route('**/api/admin/v1/orders/incidents/resolutions?*', route => route.fulfill({ json: { code: 0, data: {
      resolutions: [{ id: 'unknown-resolution', resolutionNo: 'RS-UNKNOWN-STATE', orderNo: order.orderNo, status: 'constructor', claimStatus: '__proto__', claimAmount: 100, responsibility: 'constructor', compensationType: '__proto__' }],
      pagination: { page: 1, pageSize: 20, total: 1 }
    } } }))
    await page.reload()
    await page.getByRole('tab', { name: '理赔/赔付台账' }).click()
    const unknownResolution = page.getByRole('row').filter({ hasText: 'RS-UNKNOWN-STATE' })
    const stateColumnIndex = await page.getByRole('tabpanel', { name: '理赔/赔付台账' })
      .getByRole('columnheader', { name: '状态', exact: true })
      .evaluate(node => (node as HTMLTableCellElement).cellIndex)
    await expect(unknownResolution.getByRole('cell').nth(stateColumnIndex)).toHaveText('未知状态')
    await expect(unknownResolution.getByRole('cell', { name: '未知状态', exact: true })).toHaveCount(2)
    await expect(unknownResolution.getByRole('cell', { name: '未识别责任', exact: true })).toBeVisible()
    await expect(unknownResolution.getByRole('cell', { name: '未识别赔付方式', exact: true })).toBeVisible()
    for (const action of ['确认', '确认执行', '取消', '理赔回调']) {
      await expect(unknownResolution.getByRole('button', { name: action, exact: true })).toBeDisabled()
    }
    expect(resolutionWrites).toBe(0)

    let vendorWrites = 0
    await page.route('**/api/admin/v1/orders/incidents/vendor-settlements/unknown-vendor/**', route => {
      vendorWrites++
      return route.abort()
    })
    await page.route('**/api/admin/v1/orders/incidents/vendor-settlements?*', route => route.fulfill({ json: { code: 0, data: {
      settlements: [{ id: 'unknown-vendor', settlementNo: 'VS-UNKNOWN-STATE', orderNo: order.orderNo, status: 'future_status' }],
      pagination: { page: 1, pageSize: 20, total: 1 }
    } } }))
    await page.reload()
    await page.getByRole('tab', { name: '供应商结算台账' }).click()
    const unknownVendor = page.getByRole('row').filter({ hasText: 'VS-UNKNOWN-STATE' })
    await expect(unknownVendor.getByRole('cell', { name: '未知状态', exact: true })).toBeVisible()
    for (const action of ['确认', '登记付款', '渠道回调', '取消']) {
      await expect(unknownVendor.getByRole('button', { name: action, exact: true })).toBeDisabled()
    }
    await unknownVendor.getByRole('button', { name: '详情', exact: true }).focus()
    await unknownVendor.getByRole('button', { name: '详情', exact: true }).press('Tab')
    await expect(unknownVendor.getByRole('button', { name: '订单详情', exact: true })).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(unknownVendor.getByRole('button', { name: '确认', exact: true })).not.toBeFocused()
    expect(vendorWrites).toBe(0)
  } finally {
    await cleanupOrder(adminSession.token, customerSession.token, order.id)
  }
})
