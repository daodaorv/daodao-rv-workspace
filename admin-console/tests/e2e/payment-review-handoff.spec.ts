import { expect, test } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3001/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const MOBILE_ADMIN_PHONE = '13700000000'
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

function formatDate(offsetDays: number, hour: string) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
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

async function uploadTransferProofFile(token: string) {
  const formData = new FormData()
  formData.set(
    'file',
    new Blob(['playwright payment review handoff proof'], { type: 'text/plain' }),
    'playwright-payment-review-proof.txt'
  )

  const response = await fetch(`${API_BASE_URL}/v1/payments/transfer-proof/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: formData
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0 || !payload?.data?.url) {
    const message = payload?.message ?? `upload failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data.url as string
}

async function createTransferProofOrder(customerToken: string) {
  const order = await requestJson<{ id: string; orderNo: string; actualAmount: number }>(`${API_BASE_URL}/v1/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(7, '10'),
      returnTime: formatDate(9, '10'),
      insuranceType: 'basic',
      remarks: 'playwright payment review handoff order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        driverLicense: 'DL-PLAYWRIGHT-001'
      }
    })
  })

  const proofUrl = await uploadTransferProofFile(customerToken)

  await requestJson(`${API_BASE_URL}/v1/payments/transfer-proof`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      orderNo: order.orderNo,
      imageUrls: [proofUrl],
      remark: 'playwright payment review handoff proof'
    })
  })

  return order
}

async function fetchMobileAdminAssignee(adminToken: string) {
  const payload = await requestJson<
    Array<{
      id: string
      nickname: string
      phone: string
    }>
  >(`${API_BASE_URL}/admin/v1/fulfillment/assignees`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.find((item) => item.phone === MOBILE_ADMIN_PHONE) ?? null
}

async function createPickupTask(adminToken: string, orderNo: string) {
  return requestJson<{
    id: string
    taskNo: string
    orderNo: string
    assigneeId?: string | null
    status: {
      code: string
    }
  }>(`${API_BASE_URL}/admin/v1/fulfillment/tasks`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`
    },
    body: JSON.stringify({
      orderNo,
      taskType: 'pickup'
    })
  })
}

async function fetchAdminTaskById(adminToken: string, taskId: string) {
  const payload = await requestJson<{
    tasks: Array<{
      id: string
      orderNo: string
      assigneeId?: string | null
      assigneeName?: string | null
      assigneePhone?: string | null
      status: {
        code: string
      }
    }>
  }>(`${API_BASE_URL}/admin/v1/fulfillment/tasks?page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.tasks.find((item) => item.id === taskId) ?? null
}

async function fetchOpsWorkbenchTask(mobileAdminToken: string, taskId: string) {
  const payload = await requestJson<{
    recentTasks: Array<{
      id: string
      orderNo: string
      assigneeId?: string | null
      taskType: string
    }>
  }>(`${API_BASE_URL}/ops/v1/workbench`, {
    headers: {
      Authorization: `Bearer ${mobileAdminToken}`
    }
  })

  return payload.recentTasks.find((item) => item.id === taskId) ?? null
}

async function cleanupOrder(token: string, orderId: string) {
  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      reason: 'playwright payment review cleanup'
    })
  }).catch(() => null)

  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`
    }
  }).catch(() => null)
}

test('approval handoff redirects into fulfillment assign mode', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const mobileAdminSession = await login(MOBILE_ADMIN_PHONE)
  const mobileAdminAssignee = await fetchMobileAdminAssignee(adminSession.token)
  const order = await createTransferProofOrder(customerSession.token)

  if (!mobileAdminAssignee?.id) {
    throw new Error('missing seeded mobile admin assignee')
  }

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
    await page.goto('/orders/review')

    const reviewRow = page.locator('tr').filter({ hasText: order.orderNo }).first()
    await expect(reviewRow).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return response.url().endsWith('/api/admin/v1/payments/review') && response.request().method() === 'POST'
    })

    await reviewRow.locator('button').first().click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()
    const taskId = reviewPayload?.data?.fulfillmentTaskId as string | undefined
    const taskNo = reviewPayload?.data?.fulfillmentTaskNo as string | undefined

    expect(taskId).toBeTruthy()
    expect(taskNo).toBeTruthy()

    if (!taskId || !taskNo) {
      throw new Error('payment review response missing fulfillment handoff task identifiers')
    }

    await page.waitForURL((url) => {
      return (
        url.pathname === '/fulfillment/tasks' &&
        url.searchParams.get('taskId') === taskId &&
        url.searchParams.get('autoAssign') === '1' &&
        url.searchParams.get('orderNo') === order.orderNo
      )
    })

    const orderInput = page.locator('.dispatch-form .el-form-item').nth(0).locator('input').first()
    await expect(orderInput).toHaveValue(order.orderNo)
    await expect(orderInput).toBeDisabled()

    const assigneeField = page.locator('.dispatch-form .el-form-item').nth(2)
    const assigneeInput = assigneeField.locator('input').first()
    await expect(assigneeInput).toHaveValue('')

    const assignRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/fulfillment/tasks/${taskId}/assign`) &&
        response.request().method() === 'PUT'
      )
    })

    await assigneeField.locator('.el-select').click()
    await page.locator('.el-select-dropdown__item').filter({ hasText: mobileAdminAssignee.phone }).first().click()
    await page.getByRole('button', { name: '保存指派' }).click()

    const assignResponse = await assignRequest
    const assignPayload = await assignResponse.json()

    expect(assignPayload?.data?.id).toBe(taskId)
    expect(assignPayload?.data?.assigneeId).toBe(mobileAdminAssignee.id)
    expect(assignPayload?.data?.status?.code).toBe('pending')

    const taskRow = page.locator('tr').filter({ hasText: taskNo }).first()
    await expect(taskRow).toContainText(mobileAdminAssignee.nickname)
    await expect(taskRow).toContainText(MOBILE_ADMIN_PHONE)

    const adminTask = await fetchAdminTaskById(adminSession.token, taskId)
    expect(adminTask?.assigneeId).toBe(mobileAdminAssignee.id)
    expect(adminTask?.assigneePhone).toBe(MOBILE_ADMIN_PHONE)
    expect(adminTask?.status?.code).toBe('pending')

    const opsTask = await fetchOpsWorkbenchTask(mobileAdminSession.token, taskId)
    expect(opsTask?.orderNo).toBe(order.orderNo)
    expect(opsTask?.taskType).toBe('pickup')

    await page.goto('/orders/review')

    const reviewedOrderRow = page.locator('tr').filter({ hasText: order.orderNo }).first()
    await expect(reviewedOrderRow).toBeVisible()
    await expect(reviewedOrderRow).toContainText('审核通过')
    await expect(reviewedOrderRow).toContainText('已通过')
    await expect(reviewedOrderRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(reviewedOrderRow.getByRole('button', { name: '驳回' })).toHaveCount(0)

    await page.reload()

    const reloadedReviewedOrderRow = page.locator('tr').filter({ hasText: order.orderNo }).first()
    await expect(reloadedReviewedOrderRow).toBeVisible()
    await expect(reloadedReviewedOrderRow).toContainText('审核通过')
    await expect(reloadedReviewedOrderRow).toContainText('已通过')
    await expect(reloadedReviewedOrderRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(reloadedReviewedOrderRow.getByRole('button', { name: '驳回' })).toHaveCount(0)
  } finally {
    await cleanupOrder(customerSession.token, order.id)
  }
})

test('approval handoff reuses an existing pickup task and still enters assign mode', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const mobileAdminSession = await login(MOBILE_ADMIN_PHONE)
  const mobileAdminAssignee = await fetchMobileAdminAssignee(adminSession.token)
  const order = await createTransferProofOrder(customerSession.token)
  const existingTask = await createPickupTask(adminSession.token, order.orderNo)

  if (!mobileAdminAssignee?.id) {
    throw new Error('missing seeded mobile admin assignee')
  }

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
    await page.goto('/orders/review')

    const reviewRow = page.locator('tr').filter({ hasText: order.orderNo }).first()
    await expect(reviewRow).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return response.url().endsWith('/api/admin/v1/payments/review') && response.request().method() === 'POST'
    })

    await reviewRow.locator('button').first().click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()
    const taskId = reviewPayload?.data?.fulfillmentTaskId as string | undefined
    const taskNo = reviewPayload?.data?.fulfillmentTaskNo as string | undefined

    expect(reviewPayload?.data?.fulfillmentTaskCreated).toBe(false)
    expect(taskId).toBe(existingTask.id)
    expect(taskNo).toBe(existingTask.taskNo)

    if (!taskId || !taskNo) {
      throw new Error('payment review response missing existing fulfillment handoff task identifiers')
    }

    await page.waitForURL((url) => {
      return (
        url.pathname === '/fulfillment/tasks' &&
        url.searchParams.get('taskId') === existingTask.id &&
        url.searchParams.get('taskNo') === existingTask.taskNo &&
        url.searchParams.get('autoAssign') === '1' &&
        url.searchParams.get('orderNo') === order.orderNo
      )
    })

    const orderInput = page.locator('.dispatch-form .el-form-item').nth(0).locator('input').first()
    await expect(orderInput).toHaveValue(order.orderNo)
    await expect(orderInput).toBeDisabled()

    const assigneeField = page.locator('.dispatch-form .el-form-item').nth(2)
    const assigneeInput = assigneeField.locator('input').first()
    await expect(assigneeInput).toHaveValue('')

    const assignRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/fulfillment/tasks/${existingTask.id}/assign`) &&
        response.request().method() === 'PUT'
      )
    })

    await assigneeField.locator('.el-select').click()
    await page.locator('.el-select-dropdown__item').filter({ hasText: mobileAdminAssignee.phone }).first().click()
    await page.getByRole('button', { name: '保存指派' }).click()

    const assignResponse = await assignRequest
    const assignPayload = await assignResponse.json()

    expect(assignPayload?.data?.id).toBe(existingTask.id)
    expect(assignPayload?.data?.assigneeId).toBe(mobileAdminAssignee.id)
    expect(assignPayload?.data?.status?.code).toBe('pending')

    const taskRow = page.locator('tr').filter({ hasText: existingTask.taskNo }).first()
    await expect(taskRow).toContainText(mobileAdminAssignee.nickname)
    await expect(taskRow).toContainText(MOBILE_ADMIN_PHONE)

    const adminTask = await fetchAdminTaskById(adminSession.token, existingTask.id)
    expect(adminTask?.orderNo).toBe(order.orderNo)
    expect(adminTask?.assigneeId).toBe(mobileAdminAssignee.id)
    expect(adminTask?.assigneePhone).toBe(MOBILE_ADMIN_PHONE)
    expect(adminTask?.status?.code).toBe('pending')

    const opsTask = await fetchOpsWorkbenchTask(mobileAdminSession.token, existingTask.id)
    expect(opsTask?.orderNo).toBe(order.orderNo)
    expect(opsTask?.taskType).toBe('pickup')
  } finally {
    await cleanupOrder(customerSession.token, order.id)
  }
})
