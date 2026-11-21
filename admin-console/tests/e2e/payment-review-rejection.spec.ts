import { prepareRentalFixture } from './rental-fixture'
import { expect, test } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const TEST_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

interface LoginPayload {
  token: string
  refreshToken: string
  user: {
    id: string
    nickname: string
    phone: string
  }
}

interface ReviewTransferProofResult {
  orderNo: string
  action: 'approve' | 'reject'
  paymentNo: string
  paymentStatus: string
  orderStatus: string
  fulfillmentTaskId?: string | null
  fulfillmentTaskNo?: string | null
}

interface PaymentSummary {
  reviewStatus?: string | null
  reviewRemark?: string | null
}

interface TransferProofRecord {
  reviewStatus?: string | null
  reviewRemark?: string | null
}

interface OrderDetailPayload {
  id: string
  orderNo: string
  paymentSummary?: PaymentSummary | null
  latestTransferProofReviewStatus?: string | null
  latestTransferProofReviewRemark?: string | null
  transferProofs?: TransferProofRecord[]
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
    headers: { 'x-contract-test': 'pc-e2e-payment-rejection' },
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
    'playwright-payment-review-rejection-proof.png'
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
  const returnTime = formatDate(13, '10')
  const fixture = await prepareRentalFixture(returnTime, CUSTOMER_PHONE)
  const order = await requestJson<{ id: string; orderNo: string }>(`${API_BASE_URL}/v1/orders`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(11, '10'),
      returnTime,
      rentalNoticeVersion: fixture.rentalNoticeVersion,
      rentalNoticeAccepted: true,
      insuranceType: 'basic',
      remarks: 'playwright payment review rejection order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken: fixture.ocrToken
      }
    })
  })

  const proofAssetId = await uploadTransferProofFile(customerToken, order.orderNo)

  await requestJson(`${API_BASE_URL}/v1/payments/transfer-proof`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      orderNo: order.orderNo,
      assetIds: [proofAssetId],
      remark: 'playwright payment review rejection proof'
    })
  })

  return order
}

async function fetchOrderDetail(adminToken: string, orderNo: string) {
  return requestJson<OrderDetailPayload>(`${API_BASE_URL}/v1/orders/${orderNo}`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })
}

async function cleanupOrder(token: string, orderId: string) {
  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      reason: 'playwright payment review rejection cleanup'
    })
  }).catch(() => null)

  await requestJson(`${API_BASE_URL}/v1/orders/${orderId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${token}`
    }
  }).catch(() => null)
}

test('rejection keeps the order pending and records the review remark', async ({ page }) => {
  test.setTimeout(60_000)
  const rejectRemark = `playwright reject ${Date.now()}`
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const order = await createTransferProofOrder(customerSession.token)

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
    await page.goto('/orders')
    await expect(page.getByRole('heading', { name: '租赁订单处理台' })).toBeVisible()
    const listRow = page.getByRole('row').filter({ hasText: order.orderNo }).first()
    await expect(listRow).toBeVisible()
    const listScroller = page.locator('.el-table__body-wrapper .el-scrollbar__wrap').first()
    for (const width of [320, 375, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
      if (width <= 768) {
        await expect.poll(() => listScroller.evaluate(element => {
          element.scrollLeft = element.scrollWidth
          return element.scrollLeft
        })).toBeGreaterThan(0)
      }
    }
    const messageBox = page.locator('.el-message-box')
    const checkPromptViewport = async () => {
      for (const width of [320, 375, 768, 1280]) {
        await page.setViewportSize({ width, height: 900 })
        for (const target of [messageBox, messageBox.locator('.el-message-box__btns .el-button--primary')]) {
          await expect.poll(async () => {
            const box = await target.boundingBox()
            return box ? Math.max(-box.x, box.x + box.width - width) : Infinity
          }).toBeLessThanOrEqual(1)
        }
        await expect.poll(() => messageBox.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
      }
    }
    const cancelOrderButton = listRow.getByRole('button', { name: '取消', exact: true })
    await cancelOrderButton.scrollIntoViewIfNeeded()
    await cancelOrderButton.focus()
    await cancelOrderButton.press('Enter')
    await expect(messageBox).toContainText('取消订单')
    await checkPromptViewport()
    await page.keyboard.press('Escape')
    await expect(messageBox).toBeHidden()
    await expect(cancelOrderButton).toBeFocused()

    await page.goto('/orders/review')
    const reviewRow = page.locator('tr').filter({ hasText: order.orderNo }).first()
    await expect(reviewRow).toBeVisible()

    const approveButton = reviewRow.getByRole('button', { name: '审核通过' })
    await approveButton.focus()
    await approveButton.press('Enter')
    await expect(messageBox).toBeVisible()
    await checkPromptViewport()
    await page.keyboard.press('Escape')
    await expect(messageBox).toBeHidden()
    await expect(approveButton).toBeEnabled()

    const reviewRequest = page.waitForResponse((response) => {
      if (!(response.url().endsWith('/api/admin/v1/payments/review') && response.request().method() === 'POST')) {
        return false
      }

      const payload = response.request().postDataJSON() as { orderNo?: string; action?: string; remark?: string }
      return (
        payload.orderNo === order.orderNo && payload.action === 'reject' && payload.remark === rejectRemark
      )
    })

    await reviewRow.getByRole('button', { name: '驳回' }).press('Enter')
    await expect(messageBox).toBeVisible()
    await checkPromptViewport()

    const remarkInput = messageBox.locator('.el-message-box__input input, .el-message-box__input textarea').first()
    await expect(remarkInput).toBeVisible()
    await remarkInput.fill(rejectRemark)
    await messageBox.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = (await reviewResponse.json()) as { data?: ReviewTransferProofResult }

    expect(reviewPayload.data?.orderNo).toBe(order.orderNo)
    expect(reviewPayload.data?.action).toBe('reject')
    expect(reviewPayload.data?.paymentStatus).toBe('failed')
    expect(reviewPayload.data?.orderStatus).toBe('pending')
    expect(reviewPayload.data?.fulfillmentTaskId ?? null).toBeNull()
    expect(reviewPayload.data?.fulfillmentTaskNo ?? null).toBeNull()

    await expect(page.locator('.el-message--success')).toContainText('凭证已驳回')
    await expect(page).toHaveURL(/\/orders\/review$/)
    await expect(reviewRow).toContainText('审核驳回')
    await expect(reviewRow).toContainText('已驳回')
    await expect(reviewRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(reviewRow.getByRole('button', { name: '驳回' })).toHaveCount(0)

    await page.reload()

    const reloadedReviewRow = page.locator('tr').filter({ hasText: order.orderNo }).first()
    await expect(reloadedReviewRow).toBeVisible()
    await expect(reloadedReviewRow).toContainText('审核驳回')
    await expect(reloadedReviewRow).toContainText('已驳回')
    await expect(reloadedReviewRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(reloadedReviewRow.getByRole('button', { name: '驳回' })).toHaveCount(0)

    const orderDetail = await fetchOrderDetail(adminSession.token, order.orderNo)

    expect(orderDetail.orderNo).toBe(order.orderNo)
    expect(orderDetail.paymentSummary?.reviewStatus).toBe('rejected')
    expect(orderDetail.paymentSummary?.reviewRemark).toBe(rejectRemark)
    expect(orderDetail.latestTransferProofReviewStatus).toBe('rejected')
    expect(orderDetail.latestTransferProofReviewRemark).toBe(rejectRemark)
    expect(orderDetail.transferProofs?.[0]?.reviewStatus).toBe('rejected')
    expect(orderDetail.transferProofs?.[0]?.reviewRemark).toBe(rejectRemark)
    if (process.env.ADMIN_CONSOLE_E2E_ISOLATED === '1') {
      await page.goto('/orders')
      await expect(listRow).toContainText('凭证已驳回')
      await cleanupOrder(customerSession.token, order.id)
      await page.goto('/orders')
      const archive = listRow.getByRole('button', { name: '归档', exact: true })
      await archive.scrollIntoViewIfNeeded()
      await archive.focus()
      await archive.press('Enter')
      await expect(messageBox).toContainText('归档订单')
      await checkPromptViewport()
      await page.keyboard.press('Escape')
      await expect(messageBox).toBeHidden()
      await expect(archive).toBeFocused()

      await requestJson(`${API_BASE_URL}/admin/v1/orders/${order.id}/archive`, {
        method: 'POST', headers: { Authorization: `Bearer ${adminSession.token}` },
        body: JSON.stringify({ reason: '隔离归档确认框视口验收' })
      })
      const archivedFilter = page.getByRole('radio', { name: '已归档', exact: true })
      await archivedFilter.press('Space')
      await expect(archivedFilter).toBeChecked()
      const restore = listRow.getByRole('button', { name: '恢复', exact: true })
      await restore.scrollIntoViewIfNeeded()
      await restore.focus()
      await restore.press('Enter')
      await expect(messageBox).toContainText('恢复订单')
      await checkPromptViewport()
      await page.keyboard.press('Escape')
      await expect(messageBox).toBeHidden()
      await expect(restore).toBeFocused()
    }
  } finally {
    await cleanupOrder(customerSession.token, order.id)
  }
})
