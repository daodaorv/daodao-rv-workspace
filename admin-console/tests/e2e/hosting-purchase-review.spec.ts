import { expect, test, type Page } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3001/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'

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

async function login(phone: string) {
  return requestJson<LoginPayload>(`${API_BASE_URL}/v1/auth/login`, {
    method: 'POST',
    headers: { 'x-contract-test': 'pc-e2e-hosting-purchase' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function fetchFirstModelId() {
  const payload = await requestJson<Array<{ id: string }>>(`${API_BASE_URL}/v1/hosting/models/popular`)
  return payload[0]?.id
}

async function createPurchaseApplication(customerToken: string, modelId: string) {
  return requestJson<{
    id: string
    applicationNo: string
    status: string
  }>(`${API_BASE_URL}/v1/hosting/new-car/apply`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      modelId,
      name: 'Playwright 托管申请人',
      phone: CUSTOMER_PHONE
    })
  })
}

async function cleanupPendingApplications(adminToken: string) {
  const payload = await requestJson<{
    applications: Array<{
      id: string
      contactPhone?: string
      status: string
    }>
  }>(`${API_BASE_URL}/admin/v1/hosting/purchase-applications?status=pending&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => ({ applications: [] }))

  for (const application of payload.applications) {
    if (application.contactPhone !== CUSTOMER_PHONE) {
      continue
    }

    await requestJson(`${API_BASE_URL}/admin/v1/hosting/purchase-applications/${application.id}/review`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        action: 'reject',
        remark: 'playwright cleanup reject'
      })
    }).catch(() => null)
  }
}

async function switchStatusFilter(page: Page, label: '待审核' | '已通过' | '已驳回') {
  await page.locator('.toolbar .el-select').click()
  await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').filter({ hasText: label }).click()
}

test('hosting purchase review page keeps approved application visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const modelId = await fetchFirstModelId()

  if (!modelId) {
    throw new Error('missing seeded hosting model')
  }

  await cleanupPendingApplications(adminSession.token)
  const application = await createPurchaseApplication(customerSession.token, modelId)

  await page.addInitScript(
    ({ session, storageKey }) => {
      localStorage.setItem(storageKey, JSON.stringify(session))
    },
    {
      storageKey: AUTH_STORAGE_KEY,
      session: {
        token: adminSession.token,
        refreshToken: adminSession.refreshToken,
        profile: adminSession.user
      }
    }
  )

  try {
    await page.goto('/hosting/purchase-applications')

    const row = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/hosting/purchase-applications/${application.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.getByRole('button', { name: '审核通过' }).click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.id).toBe(application.id)
    expect(reviewPayload?.data?.status).toBe('approved')
    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, '已通过')

    const approvedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(approvedRow).toBeVisible()
    await expect(approvedRow).toContainText('已通过')
    await expect(approvedRow).toContainText('已处理')

    await page.reload()
    await switchStatusFilter(page, '已通过')

    const reloadedApprovedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(reloadedApprovedRow).toBeVisible()
    await expect(reloadedApprovedRow).toContainText('已通过')
    await expect(reloadedApprovedRow).toContainText('已处理')
  } finally {
    await cleanupPendingApplications(adminSession.token)
  }
})

test('hosting purchase review page rejects a pending application and keeps the remark in rejected list', async ({
  page
}) => {
  test.setTimeout(60_000)
  const rejectRemark = 'playwright reject purchase application'
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const modelId = await fetchFirstModelId()

  if (!modelId) {
    throw new Error('missing seeded hosting model')
  }

  await cleanupPendingApplications(adminSession.token)
  const application = await createPurchaseApplication(customerSession.token, modelId)

  await page.addInitScript(
    ({ session, storageKey }) => {
      localStorage.setItem(storageKey, JSON.stringify(session))
    },
    {
      storageKey: AUTH_STORAGE_KEY,
      session: {
        token: adminSession.token,
        refreshToken: adminSession.refreshToken,
        profile: adminSession.user
      }
    }
  )

  try {
    await page.goto('/hosting/purchase-applications')

    const row = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/hosting/purchase-applications/${application.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.getByRole('button', { name: '驳回' }).click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__input input').fill(rejectRemark)
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.id).toBe(application.id)
    expect(reviewPayload?.data?.status).toBe('rejected')
    expect(reviewPayload?.data?.reviewRemark).toBe(rejectRemark)
    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, '已驳回')

    const rejectedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(rejectedRow).toBeVisible()
    await expect(rejectedRow).toContainText(rejectRemark)
    await expect(rejectedRow).toContainText('已驳回')
    await expect(rejectedRow).toContainText('已处理')

    await page.reload()
    await switchStatusFilter(page, '已驳回')

    const reloadedRejectedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(reloadedRejectedRow).toBeVisible()
    await expect(reloadedRejectedRow).toContainText(rejectRemark)
    await expect(reloadedRejectedRow).toContainText('已驳回')
    await expect(reloadedRejectedRow).toContainText('已处理')
  } finally {
    await cleanupPendingApplications(adminSession.token)
  }
})
