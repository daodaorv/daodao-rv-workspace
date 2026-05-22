import { expect, test } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3001/api'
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
      returnTime: formatDate(122, '10'),
      insuranceType: 'basic',
      remarks: 'playwright aftersale callback ops order',
      contactInfo: {
        name: '张三',
        phone: CUSTOMER_PHONE,
        idCard: '330102199001011234',
        driverLicense: 'DL-PLAYWRIGHT-AFTERSALE'
      }
    })
  })
}

async function payOrder(customerToken: string, order: { id: string; orderNo: string; actualAmount: number }) {
  await requestJson(`${API_BASE_URL}/v1/wallet/recharge`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      paymentMethod: 'wechat',
      amount: Math.ceil(order.actualAmount + 100)
    })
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

async function createIncident(customerToken: string, orderId: string) {
  return requestJson<{ reportId: string; reportNo: string }>(`${API_BASE_URL}/v1/orders/${orderId}/incidents`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      reportType: 'breakdown',
      description: 'playwright 售后回调测试故障',
      images: [
        'https://example.com/aftersale-callback-incident-1.jpg',
        'https://example.com/aftersale-callback-incident-2.jpg',
        'https://example.com/aftersale-callback-incident-3.jpg'
      ],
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
    const incident = await createIncident(customerSession.token, order.id)
    const resolution = await requestJson<{ id: string; resolutionNo: string }>(
      `${API_BASE_URL}/admin/v1/orders/incidents/${incident.reportId}/resolution`,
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
      `${API_BASE_URL}/admin/v1/orders/incidents/${incident.reportId}/expenses`,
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

    await page.goto('/orders/aftersale')

    await page.getByRole('tab', { name: '理赔/赔付台账' }).click()
    const resolutionRow = page.locator('tr').filter({ hasText: resolution.resolutionNo }).first()
    await expect(resolutionRow).toBeVisible()
    await expect(resolutionRow).toContainText(order.orderNo)

    const claimResponsePromise = page.waitForResponse((response) => {
      return response.url().includes(`/api/admin/v1/orders/incidents/resolutions/${resolution.id}/claim-callback`) && response.request().method() === 'POST'
    })
    await resolutionRow.getByRole('button', { name: '理赔回调' }).click()
    await page.getByRole('button', { name: '提交回调' }).click()
    const claimResponse = await claimResponsePromise
    const claimPayload = await claimResponse.json()
    expect(claimPayload?.data?.claimStatus).toBe('approved')
    expect(claimPayload?.data?.approvedClaimAmount).toBe(1200)

    const refreshedResolutionRow = page.locator('tr').filter({ hasText: resolution.resolutionNo }).first()
    await expect(refreshedResolutionRow).toContainText('approved')
    await expect(refreshedResolutionRow).toContainText('1200')

    await page.getByRole('tab', { name: '供应商结算台账' }).click()
    const settlementRow = page.locator('tr').filter({ hasText: settlement.settlementNo }).first()
    await expect(settlementRow).toBeVisible()
    await expect(settlementRow).toContainText('Playwright 回调维修供应商')

    const paymentResponsePromise = page.waitForResponse((response) => {
      return response.url().includes(`/api/admin/v1/orders/incidents/vendor-settlements/${settlement.id}/payment-callback`) && response.request().method() === 'POST'
    })
    await settlementRow.getByRole('button', { name: '渠道回调' }).click()
    await page.getByRole('button', { name: '提交回调' }).click()
    const paymentResponse = await paymentResponsePromise
    const paymentPayload = await paymentResponse.json()
    expect(paymentPayload?.data?.status).toBe('paid')
    expect(paymentPayload?.data?.paidAmount).toBe(980)

    const refreshedSettlementRow = page.locator('tr').filter({ hasText: settlement.settlementNo }).first()
    await expect(refreshedSettlementRow).toContainText('paid')
    await expect(refreshedSettlementRow).toContainText('PAY-')
  } finally {
    await cleanupOrder(adminSession.token, customerSession.token, order.id)
  }
})
