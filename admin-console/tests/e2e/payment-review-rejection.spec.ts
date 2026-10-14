import { expect, test } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3001/api'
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
      returnTime: formatDate(13, '10'),
      insuranceType: 'basic',
      remarks: 'playwright payment review rejection order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        driverLicense: 'DL-PLAYWRIGHT-REJECT-001'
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
    await page.goto('/orders/review')

    const reviewRow = page.locator('tr').filter({ hasText: order.orderNo }).first()
    await expect(reviewRow).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      if (!(response.url().endsWith('/api/admin/v1/payments/review') && response.request().method() === 'POST')) {
        return false
      }

      const payload = response.request().postDataJSON() as { orderNo?: string; action?: string; remark?: string }
      return (
        payload.orderNo === order.orderNo && payload.action === 'reject' && payload.remark === rejectRemark
      )
    })

    await reviewRow.getByRole('button', { name: '驳回' }).click()
    const messageBox = page.locator('.el-message-box')
    await expect(messageBox).toBeVisible()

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
  } finally {
    await cleanupOrder(customerSession.token, order.id)
  }
})
