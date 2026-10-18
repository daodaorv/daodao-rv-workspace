import { expect, test, type Page, type Response } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const MOBILE_ADMIN_PHONE = '13700000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const TEST_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const createdOrdersForCleanup: Array<{ token: string; orderId: string }> = []
let transferProofOrderIndex = 0

interface LoginPayload {
  token: string
  refreshToken: string
  user: {
    id: string
    nickname: string
    phone: string
  }
}

interface StoredAdminSession {
  token: string
  refreshToken: string
  profile: LoginPayload['user']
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
    headers: { 'x-contract-test': 'pc-e2e-payment-handoff' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function uploadTransferProofFile(token: string, orderNo: string) {
  const formData = new FormData()
  formData.set(
    'file',
    new Blob([TEST_PNG], { type: 'image/png' }),
    'playwright-payment-review-proof.png'
  )

  const response = await fetch(`${API_BASE_URL}/v1/payments/transfer-proof/upload?orderNo=${encodeURIComponent(orderNo)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: formData
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0 || !payload?.data?.assetId) {
    const message = payload?.message ?? `upload failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data.assetId as string
}

async function createTransferProofOrder(customerToken: string) {
  const pickupOffsetDays = 30 + (Date.now() % 3000) + transferProofOrderIndex * 3
  transferProofOrderIndex += 1

  const order = await requestJson<{ id: string; orderNo: string; actualAmount: number }>(`${API_BASE_URL}/v1/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(pickupOffsetDays, '10'),
      returnTime: formatDate(pickupOffsetDays + 2, '10'),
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

  createdOrdersForCleanup.push({ token: customerToken, orderId: order.id })

  const proofAssetId = await uploadTransferProofFile(customerToken, order.orderNo)

  await requestJson(`${API_BASE_URL}/v1/payments/transfer-proof`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      orderNo: order.orderNo,
      assetIds: [proofAssetId],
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

function isPaymentReviewApprovalResponse(response: Response, orderNo: string) {
  if (!response.url().endsWith('/api/admin/v1/payments/review') || response.request().method() !== 'POST') {
    return false
  }

  try {
    const payload = response.request().postDataJSON() as { orderNo?: string; action?: string } | null
    return payload?.orderNo === orderNo && payload.action === 'approve'
  } catch {
    return false
  }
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

test.afterEach(async () => {
  while (createdOrdersForCleanup.length > 0) {
    const order = createdOrdersForCleanup.pop()
    if (order) {
      await cleanupOrder(order.token, order.orderId)
    }
  }
})

async function seedAdminSession(page: Page, adminSession: LoginPayload) {
  await page.addInitScript(
    ({ session, storageKey }: { session: StoredAdminSession; storageKey: string }) => {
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
}

async function approvePaymentReview(page: Page, orderNo: string) {
  await page.goto('/orders/review')

  const reviewRow = page.locator('tr').filter({ hasText: orderNo }).first()
  await expect(reviewRow).toBeVisible()

  const reviewRequest = page.waitForResponse((response) => isPaymentReviewApprovalResponse(response, orderNo))
  const approveButton = reviewRow.getByRole('button', { name: '审核通过' })
  await expect(approveButton).toBeVisible()
  await approveButton.click()
  await expect(page.locator('.el-message-box')).toBeVisible()
  await page.locator('.el-message-box__btns .el-button--primary').click()

  const reviewResponse = await reviewRequest
  const reviewPayload = await reviewResponse.json()

  expect(reviewPayload?.data?.orderNo).toBe(orderNo)
  expect(reviewPayload?.data?.orderStatus).toBe('paid')
  expect(reviewPayload?.data?.fulfillmentTaskCreated).toBe(false)
  expect(reviewPayload?.data?.fulfillmentTaskId ?? null).toBeNull()
  expect(reviewPayload?.data?.fulfillmentTaskNo ?? null).toBeNull()

  await page.waitForURL((url) => url.pathname === `/orders/${orderNo}`)
  await expect(page.getByRole('button', { name: '确认订单' })).toBeVisible()
  await expect(page.locator('.section-copy--warning')).toContainText('当前订单已付款')
}

async function confirmOrderFromDetail(page: Page, orderNo: string) {
  const decisionRequest = page.waitForResponse((response) => {
    return /\/api\/admin\/v1\/orders\/[^/]+\/decision$/.test(response.url()) && response.request().method() === 'POST'
  })

  await page.getByRole('button', { name: '确认订单' }).click()
  await expect(page.locator('.el-message-box')).toBeVisible()
  await page.locator('.el-message-box__btns .el-button--primary').click()

  const decisionResponse = await decisionRequest
  const decisionPayload = await decisionResponse.json()
  const taskId = decisionPayload?.data?.fulfillmentTaskId as string | undefined
  const taskNo = decisionPayload?.data?.fulfillmentTaskNo as string | undefined

  expect(decisionPayload?.data?.orderNo).toBe(orderNo)
  expect(decisionPayload?.data?.status).toBe('confirmed')
  expect(taskId).toBeTruthy()
  expect(taskNo).toBeTruthy()

  if (!taskId || !taskNo) {
    throw new Error('order confirmation response missing fulfillment handoff task identifiers')
  }

  return {
    taskId,
    taskNo,
    created: decisionPayload?.data?.fulfillmentTaskCreated === true
  }
}

async function expectAndAssignFocusedTask(
  page: Page,
  input: {
    adminToken: string
    mobileAdminToken: string
    mobileAdminAssignee: NonNullable<Awaited<ReturnType<typeof fetchMobileAdminAssignee>>>
    orderNo: string
    taskId: string
    taskNo: string
  }
) {
  await page.waitForURL((url) => {
    return (
      url.pathname === `/orders/${input.orderNo}` &&
      url.searchParams.get('taskId') === input.taskId &&
      url.searchParams.get('taskNo') === input.taskNo &&
      url.searchParams.get('autoAssign') === '1' &&
      url.searchParams.get('orderNo') === input.orderNo &&
      url.searchParams.get('tab') === 'fulfillment'
    )
  })

  const supplementForm = page.locator('article.fulfillment-form-card').filter({
    has: page.getByRole('heading', { name: '补录或改派执行人' })
  })
  const orderInput = supplementForm.getByRole('textbox', { name: '订单号' })
  await expect(orderInput).toHaveValue(input.orderNo)
  await expect(orderInput).toBeDisabled()

  const assigneeInput = supplementForm.getByRole('combobox', { name: '执行人' })
  await expect(assigneeInput).toHaveValue('')
  await expect(assigneeInput).toBeEnabled()

  await expect(page.locator('.el-loading-mask')).toBeHidden()
  const assigneeSelect = supplementForm.locator('.el-form-item').filter({ hasText: /^执行人/ }).locator('.el-select__wrapper')
  await expect(assigneeSelect).toHaveCount(1)
  await assigneeSelect.click()
  const assigneeOption = page.locator('.el-select-dropdown:visible .el-select-dropdown__item').filter({
    hasText: input.mobileAdminAssignee.phone
  })
  await expect(assigneeOption).toBeVisible()
  await assigneeOption.click()

  const assignRequest = page.waitForResponse((response) => {
    return (
      response.url().endsWith(`/api/admin/v1/fulfillment/tasks/${input.taskId}/assign`) &&
      response.request().method() === 'PUT'
    )
  })
  await page.getByRole('button', { name: '保存调整' }).click()

  const assignResponse = await assignRequest
  const assignPayload = await assignResponse.json()

  expect(assignPayload?.data?.id).toBe(input.taskId)
  expect(assignPayload?.data?.assigneeId).toBe(input.mobileAdminAssignee.id)
  expect(assignPayload?.data?.status?.code).toBe('pending')

  const taskRow = page.locator('.fulfillment-task-item').filter({ hasText: input.taskNo }).first()
  await expect(taskRow).toContainText(input.mobileAdminAssignee.nickname)
  await expect(taskRow).toContainText(MOBILE_ADMIN_PHONE)

  const adminTask = await fetchAdminTaskById(input.adminToken, input.taskId)
  expect(adminTask?.orderNo).toBe(input.orderNo)
  expect(adminTask?.assigneeId).toBe(input.mobileAdminAssignee.id)
  expect(adminTask?.assigneePhone).toBe(MOBILE_ADMIN_PHONE)
  expect(adminTask?.status?.code).toBe('pending')

  const opsTask = await fetchOpsWorkbenchTask(input.mobileAdminToken, input.taskId)
  expect(opsTask?.orderNo).toBe(input.orderNo)
  expect(opsTask?.taskType).toBe('pickup')
}

test('approval handoff redirects into order detail execution assign mode', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const mobileAdminSession = await login(MOBILE_ADMIN_PHONE)
  const mobileAdminAssignee = await fetchMobileAdminAssignee(adminSession.token)
  const order = await createTransferProofOrder(customerSession.token)

  if (!mobileAdminAssignee?.id) {
    throw new Error('missing seeded mobile admin assignee')
  }

  await seedAdminSession(page, adminSession)

  try {
    await approvePaymentReview(page, order.orderNo)
    const handoff = await confirmOrderFromDetail(page, order.orderNo)

    expect(handoff.created).toBe(true)

    await expectAndAssignFocusedTask(page, {
      adminToken: adminSession.token,
      mobileAdminToken: mobileAdminSession.token,
      mobileAdminAssignee,
      orderNo: order.orderNo,
      taskId: handoff.taskId,
      taskNo: handoff.taskNo
    })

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
