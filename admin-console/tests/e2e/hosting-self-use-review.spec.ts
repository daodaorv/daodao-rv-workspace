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

interface SelfUseApplicationPayload {
  id: string
  applicationNo: string
  status: string
  vehicleId: string
}

interface SelfUseVehicleSeed {
  vehicleId: string
  pickupStoreId: string
  returnStoreId: string
  pickupTime: string
  returnTime: string
  rentalDays: number
}

function formatDateFromParts(date: Date, hour: string) {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
}

function parseDateOnly(value: string) {
  const date = new Date(`${value}T00:00:00`)

  if (Number.isNaN(date.getTime())) {
    throw new Error(`invalid date value: ${value}`)
  }

  return date
}

function addDays(date: Date, offsetDays: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + offsetDays)
  return result
}

function findAvailableSelfUseWindow(
  blockedRanges: Array<{ start?: string; end?: string }> = [],
  startOffsetDays = 1,
  durationDays = 2,
  maxOffsetDays = 30
) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const normalizedBlockedRanges = blockedRanges
    .map((range): { start: Date; end: Date } | null => {
      if (!range?.start || !range?.end) {
        return null
      }

      return {
        start: parseDateOnly(range.start),
        end: parseDateOnly(range.end)
      }
    })
    .filter((range): range is { start: Date; end: Date } => Boolean(range))

  for (let offset = startOffsetDays; offset <= maxOffsetDays; offset += 1) {
    const pickupDate = addDays(today, offset)
    const returnDate = addDays(pickupDate, durationDays)
    const conflicted = normalizedBlockedRanges.some((range) => pickupDate <= range.end && returnDate >= range.start)

    if (!conflicted) {
      return {
        pickupTime: formatDateFromParts(pickupDate, '10'),
        returnTime: formatDateFromParts(returnDate, '10'),
        rentalDays: durationDays
      }
    }
  }

  throw new Error('unable to find available self-use window for playwright')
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

function getOrderStatusCode(order: { status?: string | { code?: string } } | null | undefined) {
  if (typeof order?.status === 'string') {
    return order.status
  }

  return order?.status?.code ?? ''
}

async function login(phone: string) {
  return requestJson<LoginPayload>(`${API_BASE_URL}/v1/auth/login`, {
    method: 'POST',
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function cleanupPendingSelfUseRequests(adminToken: string) {
  const payload = await requestJson<{
    applications: Array<{
      id: string
      applicant?: {
        phone?: string
      }
    }>
  }>(`${API_BASE_URL}/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => ({ applications: [] }))

  for (const application of payload.applications) {
    if (application.applicant?.phone !== CUSTOMER_PHONE) {
      continue
    }

    await requestJson(`${API_BASE_URL}/admin/v1/hosting/self-use-requests/${application.id}/review`, {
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

async function cleanupSpecificOrder(adminToken: string, orderId?: string | null) {
  if (!orderId) {
    return
  }

  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      reason: 'playwright self-use cleanup'
    })
  }).catch(() => null)

  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => null)
}

async function fetchAvailableSelfUseVehicleSeed(customerToken: string): Promise<SelfUseVehicleSeed> {
  const vehiclesPayload = await requestJson<Array<{ id: string; status?: string }>>(`${API_BASE_URL}/v1/hosting/vehicles`, {
    headers: {
      Authorization: `Bearer ${customerToken}`
    }
  })
  const candidateVehicle =
    vehiclesPayload.find((item) => item?.id && item?.status === 'idle') ?? vehiclesPayload.find((item) => item?.id)

  if (!candidateVehicle?.id) {
    throw new Error('hosting vehicles response missing active hosting vehicle for self-use')
  }

  const vehicleDetail = await requestJson<{
    id: string
    defaultStoreId: string
    blockedRanges?: Array<{ start?: string; end?: string }>
  }>(`${API_BASE_URL}/v1/hosting/vehicles/${candidateVehicle.id}`, {
    headers: {
      Authorization: `Bearer ${customerToken}`
    }
  })

  if (!vehicleDetail?.id || !vehicleDetail?.defaultStoreId) {
    throw new Error('hosting vehicle detail response missing self-use default store')
  }

  const window = findAvailableSelfUseWindow(vehicleDetail.blockedRanges ?? [])

  return {
    vehicleId: vehicleDetail.id,
    pickupStoreId: vehicleDetail.defaultStoreId,
    returnStoreId: vehicleDetail.defaultStoreId,
    pickupTime: window.pickupTime,
    returnTime: window.returnTime,
    rentalDays: window.rentalDays
  }
}

async function createSelfUseApplication(customerToken: string, vehicleSeed: SelfUseVehicleSeed) {
  const basicInsuranceDailyFee = 50
  const serviceFee = 300
  const insuranceFee = basicInsuranceDailyFee * vehicleSeed.rentalDays
  const crossCityFee = 0

  return requestJson<SelfUseApplicationPayload>(`${API_BASE_URL}/v1/hosting/self-use/apply`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      vehicleId: vehicleSeed.vehicleId,
      pickupStoreId: vehicleSeed.pickupStoreId,
      returnStoreId: vehicleSeed.returnStoreId,
      pickupTime: vehicleSeed.pickupTime,
      returnTime: vehicleSeed.returnTime,
      insurancePlan: 'basic',
      differentLocation: false,
      serviceFee,
      insuranceFee,
      crossCityFee,
      totalFee: serviceFee + insuranceFee + crossCityFee
    })
  })
}

test('hosting self-use review page approves a pending request and refreshes the list', async ({
  page
}) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  let createdOrderId: string | null = null

  await cleanupPendingSelfUseRequests(adminSession.token)
  const vehicleSeed = await fetchAvailableSelfUseVehicleSeed(customerSession.token)
  const application = await createSelfUseApplication(customerSession.token, vehicleSeed)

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
    await page.goto('/hosting/self-use-requests')

    const row = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/hosting/self-use-requests/${application.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.getByRole('button', { name: '审核通过' }).click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    createdOrderId = reviewPayload?.data?.orderId ?? null

    expect(reviewPayload?.data?.id).toBe(application.id)
    expect(reviewPayload?.data?.status).toBe('approved')
    expect(reviewPayload?.data?.orderNo).toBeTruthy()
    expect(reviewPayload?.data?.fulfillmentTaskNo).toBeTruthy()
    await expect(row).toHaveCount(0)

    const successAlert = page.locator('.el-alert--success')
    await expect(successAlert).toContainText(application.applicationNo)
    await expect(successAlert).toContainText(reviewPayload.data.orderNo)
    await expect(successAlert).toContainText(reviewPayload.data.fulfillmentTaskNo)

    await switchStatusFilter(page, '已通过')

    const approvedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(approvedRow).toBeVisible()
    await expect(approvedRow).toContainText(`订单：${reviewPayload.data.orderNo}`)
    await expect(approvedRow).toContainText(`任务：${reviewPayload.data.fulfillmentTaskNo}`)

    await page.reload()

    await expect(page.locator('.el-alert--success')).toHaveCount(0)
    await switchStatusFilter(page, '已通过')

    const approvedRowAfterReload = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(approvedRowAfterReload).toBeVisible()
    await expect(approvedRowAfterReload).toContainText(`订单：${reviewPayload.data.orderNo}`)
    await expect(approvedRowAfterReload).toContainText(`任务：${reviewPayload.data.fulfillmentTaskNo}`)

    const orderDetail = await requestJson<{
      id: string
      orderNo: string
      status: string | { code: string }
    }>(`${API_BASE_URL}/v1/orders/${encodeURIComponent(reviewPayload.data.orderNo)}`, {
      headers: {
        Authorization: `Bearer ${customerSession.token}`
      }
    })

    expect(orderDetail.orderNo).toBe(reviewPayload.data.orderNo)
    expect(getOrderStatusCode(orderDetail)).toBe('ready')

    const fulfillmentTasks = await requestJson<{
      tasks: Array<{
        id: string
        orderNo: string
      }>
    }>(`${API_BASE_URL}/admin/v1/fulfillment/tasks?status=pending&page=1&pageSize=20`, {
      headers: {
        Authorization: `Bearer ${adminSession.token}`
      }
    })

    expect(
      fulfillmentTasks.tasks.some(
        (task) => task.id === reviewPayload.data.fulfillmentTaskId && task.orderNo === reviewPayload.data.orderNo
      )
    ).toBe(true)
  } finally {
    await cleanupPendingSelfUseRequests(adminSession.token)
    await cleanupSpecificOrder(adminSession.token, createdOrderId)
  }
})

test('hosting self-use review page rejects a pending request without creating order or task', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const rejectRemark = 'playwright reject self-use request'

  await cleanupPendingSelfUseRequests(adminSession.token)
  const vehicleSeed = await fetchAvailableSelfUseVehicleSeed(customerSession.token)
  const application = await createSelfUseApplication(customerSession.token, vehicleSeed)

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
    await page.goto('/hosting/self-use-requests')

    const row = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/hosting/self-use-requests/${application.id}/review`) &&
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
    expect(reviewPayload?.data?.orderId).toBeNull()
    expect(reviewPayload?.data?.orderNo).toBeNull()
    expect(reviewPayload?.data?.fulfillmentTaskId).toBeNull()
    expect(reviewPayload?.data?.fulfillmentTaskNo).toBeNull()

    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, '已驳回')

    const rejectedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(rejectedRow).toBeVisible()
    await expect(rejectedRow).toContainText(rejectRemark)
    await expect(rejectedRow).toContainText('订单：--')
    await expect(rejectedRow).toContainText('任务：--')
  } finally {
    await cleanupPendingSelfUseRequests(adminSession.token)
  }
})
