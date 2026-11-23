import { expect, test, type Page, type Response } from '@playwright/test'
import { prepareRentalFixture } from './rental-fixture'
import { resolveAdminE2ETarget } from '../../../scripts/admin-e2e-target.mjs'

const e2eTarget = resolveAdminE2ETarget(process.env)
const API_BASE_URL = e2eTarget.apiBaseUrl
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
  const returnTime = formatDate(pickupOffsetDays + 2, '10')
  const fixture = await prepareRentalFixture(returnTime, CUSTOMER_PHONE)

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
      returnTime,
      rentalNoticeVersion: fixture.rentalNoticeVersion,
      rentalNoticeAccepted: true,
      insuranceType: 'basic',
      remarks: 'playwright payment review handoff order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken: fixture.ocrToken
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

  const initialViewport = page.viewportSize()
  const tableScroll = page.locator('.el-table__body-wrapper .el-scrollbar__wrap')
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    if (width <= 768) {
      await expect.poll(() => tableScroll.evaluate(el => el.scrollWidth - el.clientWidth)).toBeGreaterThan(0)
      const pageX = await page.evaluate(() => window.scrollX)
      await tableScroll.evaluate(el => { el.scrollLeft = el.scrollWidth })
      await expect.poll(() => tableScroll.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
      expect(await page.evaluate(() => window.scrollX)).toBe(pageX)
      await tableScroll.evaluate(el => { el.scrollLeft = 0 })
    }
  }
  if (initialViewport) await page.setViewportSize(initialViewport)
  const proofButton = reviewRow.getByRole('button', { name: '查看凭证' })
  await proofButton.focus()
  await page.keyboard.press('Enter')
  const proofDialog = page.getByRole('dialog', { name: '转账凭证资料' })
  await expect(proofDialog.getByText('审核状态：待审核')).toBeVisible()
  await expect(proofDialog.getByRole('img', { name: '转账凭证' })).toBeVisible()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 })
    await expect.poll(async () => {
      const bounds = await proofDialog.boundingBox()
      return bounds !== null && bounds.x >= -1 && bounds.x + bounds.width <= width + 1
    }, { message: `转账凭证弹窗在 ${width}px 应完全处于视口内` }).toBe(true)
    await expect.poll(() => proofDialog.locator('.el-dialog__body').evaluate((body) => body.scrollWidth - body.clientWidth), {
      message: `转账凭证内容在 ${width}px 不应横向溢出`
    }).toBeLessThanOrEqual(1)
  }
  if (initialViewport) await page.setViewportSize(initialViewport)
  await page.keyboard.press('Escape')
  await expect(proofDialog).toBeHidden()
  await expect(proofButton).toBeFocused()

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
  const trigger = page.getByRole('button', { name: '确认订单' })
  const dialog = page.locator('.el-message-box')
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  const originalViewport = page.viewportSize()!
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: originalViewport.height })
    await expect.poll(async () => {
      const box = await dialog.boundingBox()
      return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
    }).toBeLessThanOrEqual(1)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  }
  await page.setViewportSize(originalViewport)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(trigger).toBeEnabled()
  const rejectTrigger = page.getByRole('button', { name: '拒绝订单', exact: true })
  const rejection = page.getByRole('dialog', { name: '拒绝订单', exact: true })
  const cancelledWrites: string[] = []
  const recordDecision = (request: import('@playwright/test').Request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/decision')) cancelledWrites.push(request.url())
  }
  page.on('request', recordDecision)
  await rejectTrigger.press('Enter')
  await expect(rejection.getByRole('textbox')).toBeVisible()
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: originalViewport.height })
    for (const control of [rejection, rejection.getByRole('textbox'), ...await rejection.getByRole('button').all()]) {
      await expect.poll(async () => {
        const box = await control.boundingBox()
        return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
      }).toBeLessThanOrEqual(1)
    }
  }
  await page.keyboard.press('Escape')
  await expect(rejection).toBeHidden()
  await expect(rejectTrigger).toBeFocused()
  expect(cancelledWrites).toHaveLength(0)
  page.off('request', recordDecision)
  await page.setViewportSize(originalViewport)
  const decisionRequest = page.waitForResponse((response) => {
    return /\/api\/admin\/v1\/orders\/[^/]+\/decision$/.test(response.url()) && response.request().method() === 'POST'
  })

  await trigger.click()
  await expect(dialog).toBeVisible()
  await page.locator('.el-message-box__btns .el-button--primary').click()

  const decisionResponse = await decisionRequest
  const decisionPayload = await decisionResponse.json()
  const taskId = decisionPayload?.data?.fulfillmentTaskId as string | undefined
  const taskNo = decisionPayload?.data?.fulfillmentTaskNo as string | undefined

  expect(decisionPayload?.data?.orderNo).toBe(orderNo)
  expect(decisionPayload?.data?.status).toBe('ready')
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
  const saveAdjustment = supplementForm.getByRole('button', { name: '保存调整' })
  const assigneeDropdown = page.locator('.el-select-dropdown:visible')
  const assigneeOption = assigneeDropdown.locator('.el-select-dropdown__item').filter({
    hasText: input.mobileAdminAssignee.phone
  })
  const reassignViewport = page.viewportSize()
  try {
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await assigneeInput.press('ArrowDown')
      await expect(assigneeOption).toBeVisible()
      for (const control of [
        supplementForm,
        orderInput,
        supplementForm.getByRole('combobox', { name: '记录类型' }),
        assigneeInput,
        supplementForm.getByPlaceholder('选填', { exact: true }),
        assigneeDropdown,
        saveAdjustment,
        supplementForm.getByRole('button', { name: '取消', exact: true })
      ]) {
        await expect.poll(async () => {
          const bounds = await control.boundingBox()
          return bounds !== null && bounds.x >= -1 && bounds.x + bounds.width <= width + 1
        }, { message: `改派控件 ${control} 在 ${width}px 不应横向越界` }).toBe(true)
      }
      await page.keyboard.press('Escape')
      await expect(assigneeDropdown).toBeHidden()
      await expect(assigneeInput).toBeFocused()
    }

    await assigneeInput.fill(input.mobileAdminAssignee.phone)
    await expect(assigneeOption).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await expect(assigneeDropdown).toBeHidden()
    await expect(supplementForm.locator('.el-select__selected-item').filter({ hasText: input.mobileAdminAssignee.phone })).toBeVisible()
  } finally {
    if (reassignViewport) await page.setViewportSize(reassignViewport)
  }

  const assignRequest = page.waitForResponse((response) => {
    return (
      response.url().endsWith(`/api/admin/v1/fulfillment/tasks/${input.taskId}/assign`) &&
      response.request().method() === 'PUT'
    )
  })
  await saveAdjustment.press('Enter')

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

  const evidenceButton = taskRow.getByRole('button', { name: /录入交付资料|继续填写资料/ })
  const evidenceDialog = page.getByRole('dialog', { name: /资料填报/ })
  const originalViewport = page.viewportSize()
  try {
    await evidenceButton.focus()
    await page.keyboard.press('Enter')
    await expect(evidenceDialog).toBeVisible()
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(async () => {
        const bounds = await evidenceDialog.boundingBox()
        return bounds !== null && bounds.x >= -1 && bounds.x + bounds.width <= width + 1
      }, { message: `交付资料弹窗在 ${width}px 应完全处于视口内` }).toBe(true)
      await expect.poll(() => evidenceDialog.locator('.el-dialog__body').evaluate(body => body.scrollWidth - body.clientWidth), {
        message: `交付资料弹窗内容在 ${width}px 不应横向溢出`
      }).toBeLessThanOrEqual(1)
    }
    await page.keyboard.press('Escape')
    await expect(evidenceDialog).toBeHidden()
    await expect(evidenceButton).toBeFocused()
  } finally {
    if (originalViewport) await page.setViewportSize(originalViewport)
  }
}

test('approval handoff redirects into order detail execution assign mode', async ({ page }) => {
  test.setTimeout(90_000)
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
    const priceTrigger = page.getByRole('button', { name: '修改订单价格', exact: true })
    const priceDialog = page.getByRole('dialog', { name: '修改订单价格' })
    const amountInput = priceDialog.getByPlaceholder('新的应付金额（元）')
    const priceViewport = page.viewportSize()
    let priceWrites = 0
    page.on('request', request => {
      if (request.method() === 'PATCH' && /\/orders\/[^/]+\/amount$/.test(request.url())) priceWrites++
    })
    await priceTrigger.press('Enter')
    await expect(priceDialog).toBeVisible()
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      for (const element of [priceDialog, amountInput]) {
        await expect.poll(async () => {
          const bounds = await element.boundingBox()
          return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
        }).toBeLessThanOrEqual(1)
      }
    }
    await page.keyboard.press('Escape')
    await expect(priceDialog).toBeHidden()
    await priceTrigger.press('Enter')
    await expect(amountInput).toHaveValue(/\d/)
    await amountInput.press('Enter')
    const reasonDialog = page.getByRole('dialog', { name: '改价原因', exact: true })
    const reasonInput = reasonDialog.getByPlaceholder('例如：调整租金或保险方案')
    await expect(reasonInput).toBeVisible()
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      for (const element of [reasonDialog, reasonInput]) {
        await expect.poll(async () => {
          const bounds = await element.boundingBox()
          return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
        }).toBeLessThanOrEqual(1)
      }
    }
    await reasonInput.press('Escape')
    await expect(reasonDialog).toBeHidden()
    expect(priceWrites).toBe(0)
    if (priceViewport) await page.setViewportSize(priceViewport)
    const handoff = await confirmOrderFromDetail(page, order.orderNo)

    expect(handoff.created).toBe(true)
    const guaranteeSection = page.locator('section').filter({ has: page.getByRole('heading', { name: '保证金明细', exact: true }) })
    for (const title of ['车辆保证金台账', '违章保证金台账']) {
      const ledger = guaranteeSection.locator('.el-descriptions').filter({ hasText: title })
      await expect(ledger).toBeVisible()
      for (const label of ['应缴', '已缴', '冻结中', '已释放', '已扣减', '待补缴']) {
        await expect(ledger.getByText(label, { exact: true })).toBeVisible()
      }
      const required = await ledger.getByText('应缴', { exact: true }).locator('xpath=following-sibling::td[1]').innerText()
      expect(required).toMatch(/\d/)
      await expect(ledger.getByText('待补缴', { exact: true }).locator('xpath=following-sibling::td[1]')).toHaveText(required)
    }
    const originalViewport = page.viewportSize()
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
        message: `订单详情在 ${width}px 不应横向溢出`
      }).toBeLessThanOrEqual(1)
    }
    if (originalViewport) await page.setViewportSize(originalViewport)

    await expectAndAssignFocusedTask(page, {
      adminToken: adminSession.token,
      mobileAdminToken: mobileAdminSession.token,
      mobileAdminAssignee,
      orderNo: order.orderNo,
      taskId: handoff.taskId,
      taskNo: handoff.taskNo
    })

    // Exercise the UI-only cancellation path without advancing real handoff state.
    const detailRoute = `**/api/admin/v1/orders/${encodeURIComponent(order.orderNo)}`
    let uiOrderStatus: 'in_use' | 'completed' | 'paid' = 'in_use'
    let uiArchived = false
    await page.route(detailRoute, async route => {
      const response = await route.fetch()
      const payload = await response.json()
      const status = payload.data.status
      const name = { in_use: '使用中', completed: '已完成', paid: '已付款' }[uiOrderStatus]
      payload.data.status = status && typeof status === 'object' ? { ...status, code: uiOrderStatus, name } : uiOrderStatus
      payload.data.archivedAt = uiArchived ? '2026-11-19T00:00:00Z' : null
      payload.data.archiveCapabilities = {
        canArchive: uiOrderStatus === 'completed' && !uiArchived,
        canUnarchive: uiArchived
      }
      payload.data.refundSummary = {
        totalAmount: 3500, succeededAmount: 2000, processingAmount: 1500, latestStatus: 'unknown_status',
        settlement: { depositAmount: 1000, benefitRefundAmount: 0, benefitRefundStatus: 'completed', settlementStatus: 'processing' },
        items: [
          { refundNo: 'REFUND-FIXTURE-1', amount: 2000, status: 'succeeded', reason: 'inventory_refusal', createdAt: '2026-11-19T00:00:00Z' },
          { refundNo: 'REFUND-FIXTURE-2', amount: 1000, status: 'unknown_status', reason: '现场录入的退款说明', createdAt: '2026-11-19T00:00:00Z' },
          { refundNo: 'REFUND-FIXTURE-3', amount: 500, status: 'processing', reason: 'new_refund_reason', createdAt: '2026-11-19T00:00:00Z' }
        ]
      }
      payload.data.additionalCharges = [
        { id: 'fixture-paid', amount: 1250, reason: '已支付清洁费用', status: 'paid' },
        { id: 'fixture-unknown', amount: 500, reason: '待核对清洁费用', status: 'constructor' }
      ]
      await route.fulfill({ response, json: payload })
    })
    let chargeWrites = 0
    await page.route('**/additional-charges', async route => {
      if (route.request().method() !== 'POST') return route.fallback()
      chargeWrites++
      await route.abort()
    })
    await page.goto(`/orders/${order.orderNo}`)
    await expect(page.getByRole('row').filter({ hasText: '已支付清洁费用' }).getByRole('cell', { name: '已支付', exact: true })).toBeVisible()
    await expect(page.getByRole('row').filter({ hasText: '待核对清洁费用' })).toContainText('费用状态待核查')
    const refund = page.locator('section.detail-section').filter({ has: page.getByRole('heading', { name: '退款摘要', exact: true }) })
    await expect(refund.getByText('已返还', { exact: true })).toBeVisible()
    await expect(refund.getByText('结算处理中', { exact: true })).toBeVisible()
    await expect(refund.getByRole('row').filter({ hasText: 'REFUND-FIXTURE-1' })).toContainText('库存确认未通过')
    await expect(refund.getByRole('row').filter({ hasText: 'REFUND-FIXTURE-2' })).toContainText('退款状态待核查')
    await expect(refund.getByRole('row').filter({ hasText: 'REFUND-FIXTURE-2' })).toContainText('现场录入的退款说明')
    await expect(refund.getByRole('row').filter({ hasText: 'REFUND-FIXTURE-3' })).toContainText('退款原因待核查')
    await expect(refund).not.toContainText('new_refund_reason')
    const scrollSelector = '.el-table__body-wrapper .el-scrollbar__wrap'
    const chargeScroller = page.getByRole('region', { name: '租赁附加费用表格' })
    const localScrollers = [
      refund.locator(scrollSelector),
      chargeScroller
    ]
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
        message: `退款摘要在 ${width}px 不应导致页面横向溢出`
      }).toBeLessThanOrEqual(1)
      if (width <= 375) {
        for (const scroller of localScrollers) {
          await expect.poll(() => scroller.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0)
          const originalPageX = await page.evaluate(() => window.scrollX)
          await scroller.evaluate(element => { element.scrollLeft = element.scrollWidth })
          await expect.poll(() => scroller.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
          expect(await page.evaluate(() => window.scrollX)).toBe(originalPageX)
          await scroller.evaluate(element => { element.scrollLeft = 0 })
        }
        const originalPageX = await page.evaluate(() => window.scrollX)
        await chargeScroller.focus()
        await expect(chargeScroller).toBeFocused()
        await page.keyboard.press('ArrowRight')
        await expect.poll(() => chargeScroller.evaluate(el => el.scrollLeft)).toBeGreaterThan(0)
        expect(await page.evaluate(() => window.scrollX)).toBe(originalPageX)
        await chargeScroller.evaluate(el => { el.scrollLeft = 0 })
      }
    }
    const chargeTrigger = page.getByRole('button', { name: '新增附加费用' })
    await chargeTrigger.press('Enter')
    for (const title of ['新增附加费用', '附加费用说明']) {
      const prompt = page.getByRole('dialog', { name: title, exact: true })
      const input = prompt.getByRole('textbox')
      await expect(input).toBeVisible()
      for (const width of [320, 375, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        for (const element of [prompt, input]) {
          await expect.poll(async () => {
            const box = await element.boundingBox()
            return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
          }).toBeLessThanOrEqual(1)
        }
      }
      if (title === '新增附加费用') {
        await input.fill('12.50')
        await input.press('Enter')
      } else {
        await input.press('Escape')
        await expect(prompt).toBeHidden()
      }
    }
    expect(chargeWrites).toBe(0)
    if (originalViewport) await page.setViewportSize(originalViewport)
    uiOrderStatus = 'completed'
    const completedDetail = page.waitForResponse(response =>
      new URL(response.url()).pathname === `/api/admin/v1/orders/${encodeURIComponent(order.orderNo)}` && response.ok())
    await page.reload()
    await completedDetail
    await expect(page.getByRole('heading', { name: '保证金明细', exact: true })).toBeVisible()
    await expect(chargeTrigger).toHaveCount(0)
    const lifecycleWriteRoute = /\/api\/admin\/v1\/orders\/[^/]+\/(cancel|archive|unarchive)$/
    const lifecycleWrites: string[] = []
    await page.route(lifecycleWriteRoute, async route => {
      lifecycleWrites.push(route.request().url())
      await route.abort()
    })
    for (const scenario of [
      { title: '归档订单', status: 'completed', archived: false, input: true },
      { title: '恢复订单', status: 'completed', archived: true, input: false },
      { title: '取消订单', status: 'paid', archived: false, input: false }
    ] as const) {
      uiOrderStatus = scenario.status
      uiArchived = scenario.archived
      await page.reload()
      const trigger = page.getByRole('button', { name: scenario.title, exact: true })
      const dialogTitle = scenario.title === '取消订单' ? '确认取消并处理退款' : scenario.title
      const dialog = page.locator('.el-message-box').filter({ has: page.getByText(dialogTitle, { exact: true }) })
      await expect(trigger).toBeEnabled()
      await trigger.scrollIntoViewIfNeeded()
      await trigger.focus()
      await page.keyboard.press('Enter')
      await expect(dialog).toBeVisible()
      const controls = [dialog, ...await dialog.getByRole('button').all()]
      if (scenario.input) controls.push(dialog.getByPlaceholder('例如：订单已闭环，转入历史记录'))
      for (const width of [320, 375, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        for (const control of controls) {
          await expect.poll(async () => {
            const box = await control.boundingBox()
            return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
          }, { message: `${scenario.title}在 ${width}px 不应超出视口` }).toBeLessThanOrEqual(1)
        }
      }
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(trigger).toBeFocused()
    }
    expect(lifecycleWrites).toEqual([])
    if (originalViewport) await page.setViewportSize(originalViewport)
    await page.unroute(lifecycleWriteRoute)
    await page.unroute(detailRoute)
    await page.unroute('**/additional-charges')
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

    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), {
        message: `支付审核页面在 ${width}px 不应横向溢出`
      }).toBeLessThanOrEqual(1)
    }
  } finally {
    await cleanupOrder(customerSession.token, order.id)
  }
})

test('order detail direct execution assignment supports keyboard at four viewport widths', async ({ page }) => {
  test.setTimeout(90_000)
  const admin = await login(ADMIN_PHONE)
  const customer = await login(CUSTOMER_PHONE)
  const assignee = await fetchMobileAdminAssignee(admin.token)
  if (!assignee?.id) throw new Error('missing seeded mobile admin assignee')
  const order = await createTransferProofOrder(customer.token)
  try {
    await seedAdminSession(page, admin)
    await approvePaymentReview(page, order.orderNo)
    const { taskId } = await confirmOrderFromDetail(page, order.orderNo)
    await page.goto(`/orders/${order.orderNo}?tab=fulfillment`)
    const form = page.locator('article.fulfillment-form-card').filter({
      has: page.getByRole('heading', { name: '指派执行车辆和现场人员' })
    })
    const vehicle = form.getByRole('combobox', { name: '执行车辆' })
    const person = form.getByRole('combobox', { name: '现场人员' })
    const save = form.getByRole('button', { name: '确认指派', exact: true })
    const writes: unknown[] = []
    const isAssignment = (req: { method(): string; url(): string }) => req.method() === 'PUT' && new URL(req.url()).pathname.endsWith('/fulfillment-assignment')
    page.on('request', req => { if (isAssignment(req)) writes.push(req.postDataJSON()) })
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await person.press('ArrowDown')
      const options = page.getByRole('listbox').filter({ visible: true })
      await expect(options).toBeVisible()
      for (const element of [form, vehicle, person, save, options]) {
        await expect.poll(async () => {
          const bounds = await element.boundingBox()
          return bounds ? Math.max(-bounds.x, bounds.x + bounds.width - width) : Infinity
        }, { message: `直接指派控件 ${element} 在 ${width}px 不应横向越界` }).toBeLessThanOrEqual(1)
      }
      await page.keyboard.press('Escape')
      await expect(options).toHaveCount(0)
      await expect(person).toBeFocused()
    }
    expect(writes).toEqual([])
    await person.pressSequentially(assignee.phone)
    await expect(page.getByRole('option').filter({ hasText: assignee.phone })).toBeVisible()
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    const persisted = page.waitForResponse(response => isAssignment(response.request()))
    await save.press('Enter')
    expect((await persisted).ok()).toBe(true)
    expect(writes).toEqual([expect.objectContaining({ assigneeId: assignee.id, vehicleId: expect.any(String) })])
    await expect.poll(() => fetchAdminTaskById(admin.token, taskId)).toEqual(expect.objectContaining({ orderNo: order.orderNo, assigneeId: assignee.id }))
    const acceptance = `**/api/admin/v1/fulfillment/tasks/${taskId}/acceptance`
    const acceptanceWrites: string[] = []
    page.on('request', request => {
      const path = new URL(request.url()).pathname
      if (path.includes(`/fulfillment/tasks/${taskId}/acceptance`) && request.method() !== 'GET') acceptanceWrites.push(path)
    })
    const content = { mileage: 100, checks: [], damages: [], photos: [{ assetId: 'photo-fixture', position: 'front', remark: '' }], conclusion: 'normal' }
    await page.route(acceptance, route => route.fulfill({ json: { code: 0, data: {
      taskNo: '验收测试任务', action: 'pickup', editable: false, readiness: [], template: content,
      record: { version: 1, content, status: 'completed' }
    } } }))
    await page.route(`${acceptance}/photos/photo-fixture`, route => route.fulfill({
      contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=', 'base64')
    }))
    await page.route(`${acceptance}/print?*`, route => route.fulfill({ json: { code: 0, data: { html: `<!doctype html><html lang="zh-CN"><body>${new URL(route.request().url()).searchParams.get('format') === 'thermal80' ? '80mm' : 'A4'}验收单预览</body></html>` } } }))
    await page.getByRole('button', { name: '统一验收资料' }).first().press('Enter')
    const editor = page.getByRole('dialog', { name: '订单节点验收资料' })
    const photo = editor.getByRole('button', { name: '查看照片' })
    const print = editor.getByRole('button', { name: 'A4完整验收单' })
    const thermal = editor.getByRole('button', { name: '80mm热敏交接摘要' })
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      for (const [trigger, title] of [[photo, '验收照片'], [print, '打印预览（打印不会完成订单）'], [thermal, '打印预览（打印不会完成订单）']] as const) {
        await trigger.press('Enter')
        const dialog = page.getByRole('dialog', { name: title, exact: true })
        await expect(dialog).toBeVisible()
        if (title === '验收照片') {
          const image = dialog.getByRole('img', { name: '车辆验收照片' })
          await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0)
        } else {
          const paper = trigger === thermal ? '80mm验收单预览' : 'A4验收单预览'
          await expect(dialog.frameLocator('iframe').getByText(paper, { exact: true })).toBeVisible()
        }
        await expect.poll(async () => {
          const box = await dialog.boundingBox()
          return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
        }).toBeLessThanOrEqual(1)
        await expect.poll(() => dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()
        await expect(editor).toBeVisible()
        await expect(trigger).toBeFocused()
      }
    }
    expect(acceptanceWrites).toEqual([])
  } finally {
    await cleanupOrder(customer.token, order.id)
  }
})
