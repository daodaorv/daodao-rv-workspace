import { expect, test, type Page } from '@playwright/test'
import { fundWalletFixture } from './rental-fixture'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const TOUR_CONTACT_PREFIX = 'pw-tour'
const PAID_STATUS_LABEL = '\u5df2\u652f\u4ed8'
const CANCELLED_STATUS_LABEL = '\u5df2\u53d6\u6d88'
const TOUR_TEST_BALANCE = 2_000_000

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
    headers: { 'x-contract-test': 'pc-e2e-tour-bookings' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function registerTourCustomer() {
  const phone = `136${Date.now().toString().slice(-8)}`
  const challenge = await requestJson<{ code: string }>(`${API_BASE_URL}/v1/auth/send-code`, {
    method: 'POST',
    headers: { 'x-contract-test': 'pc-e2e-tour-bookings' },
    body: JSON.stringify({ phone, type: 'register' })
  })
  const session = await requestJson<LoginPayload>(`${API_BASE_URL}/v1/auth/register`, {
    method: 'POST',
    body: JSON.stringify({
      phone,
      code: challenge.code,
      password: DEFAULT_PASSWORD,
      nickname: `tour-${phone.slice(-4)}`
    })
  })

  await fundWalletFixture(phone, TOUR_TEST_BALANCE)

  return {
    phone,
    session
  }
}

async function seedAdminSession(page: Page, session: LoginPayload) {
  await page.addInitScript(
    ({ storageKey, authSession }) => {
      localStorage.setItem(storageKey, JSON.stringify(authSession))
    },
    {
      storageKey: AUTH_STORAGE_KEY,
      authSession: {
        token: session.token,
        refreshToken: session.refreshToken,
        profile: session.user
      }
    }
  )
}

async function fetchFirstTourBatch() {
  const listPayload = await requestJson<{
    list: Array<{ id: string; price: number }>
  }>(`${API_BASE_URL}/v1/tours?page=1&pageSize=10`)
  const cheapestTour = [...listPayload.list].sort((left, right) => left.price - right.price)[0]
  const tourId = cheapestTour?.id

  if (!tourId) {
    return null
  }

  const detailPayload = await requestJson<{
    title: string
    batches: Array<{ id: string; departureDate: string }>
  }>(`${API_BASE_URL}/v1/tours/${tourId}`)
  const batch = detailPayload.batches[0]

  if (!batch?.id) {
    return null
  }

  return {
    tourId,
    tourTitle: detailPayload.title,
    batchId: batch.id,
    batchDate: batch.departureDate
  }
}

async function createTourBooking(
  customerToken: string,
  customerPhone: string,
  tourId: string,
  batchId: string,
  contactName: string
) {
  return requestJson<{
    orderNo: string
    status: string
    totalPrice: number
  }>(`${API_BASE_URL}/v1/tours/bookings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      tourId,
      batchId,
      adults: 1,
      children: 0,
      contactName,
      contactPhone: customerPhone,
      idCard: '330102199001011234',
      emergencyContact: 'tour-emergency-contact',
      emergencyPhone: '13900000000',
      remark: 'playwright tour booking'
    })
  })
}

async function payTourBooking(customerToken: string, bookingNo: string, amount: number) {
  const paymentPassword = '482615'
  await requestJson(`${API_BASE_URL}/v1/auth/payment-password`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ oldPassword: paymentPassword, newPassword: paymentPassword })
  })
  return requestJson<{
    paymentNo: string
    orderNo: string
    status: string
    paymentMethod: string
  }>(`${API_BASE_URL}/v1/tours/bookings/${bookingNo}/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      paymentMethod: 'balance',
      paymentPassword,
      amount
    })
  })
}

async function cancelTourBooking(customerToken: string, bookingNo: string) {
  return requestJson<{
    success: boolean
    orderNo: string
    status: string
  }>(`${API_BASE_URL}/v1/tours/bookings/${bookingNo}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      reason: 'playwright cancel tour booking'
    })
  })
}

async function cleanupPendingTourBookings(adminToken: string) {
  const payload = await requestJson<{
    bookings: Array<{
      orderNo: string
      contactName: string
    }>
  }>(`${API_BASE_URL}/admin/v1/tours/bookings?status=pending_payment&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => ({ bookings: [] }))

  for (const booking of payload.bookings) {
    if (!booking.contactName.startsWith(TOUR_CONTACT_PREFIX)) {
      continue
    }

    await requestJson(`${API_BASE_URL}/v1/tours/bookings/${booking.orderNo}/cancel`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        reason: 'playwright cleanup cancel'
      })
    }).catch(() => null)
  }
}

async function fetchAdminBookingByStatus(
  adminToken: string,
  status: 'paid' | 'cancelled',
  orderNo: string
) {
  const payload = await requestJson<{
    bookings: Array<{
      orderNo: string
      status: string
      paymentStatus: string
      paymentMethod?: string
      contactName: string
      tourTitle: string
    }>
  }>(`${API_BASE_URL}/admin/v1/tours/bookings?status=${status}&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.bookings.find((item) => item.orderNo === orderNo) ?? null
}

async function switchStatusFilter(page: Page, status: 'paid' | 'cancelled') {
  const statusLabel = status === 'paid' ? PAID_STATUS_LABEL : CANCELLED_STATUS_LABEL

  await page.locator('.page__filters .el-select').first().click()
  await page
    .locator('.el-select-dropdown:visible .el-select-dropdown__item')
    .filter({ hasText: statusLabel })
    .click()
  await expect(page.locator('.page__filters .el-select').first()).toContainText(statusLabel)
}

test('tour bookings page keeps paid booking visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customer = await registerTourCustomer()
  const tourBatch = await fetchFirstTourBatch()

  if (!tourBatch) {
    throw new Error('missing seeded tour and batch')
  }

  await cleanupPendingTourBookings(adminSession.token)
  const contactName = `${TOUR_CONTACT_PREFIX}-paid-${Date.now().toString().slice(-6)}`
  const booking = await createTourBooking(customer.session.token, customer.phone, tourBatch.tourId, tourBatch.batchId, contactName)
  const payment = await payTourBooking(customer.session.token, booking.orderNo, booking.totalPrice)

  await seedAdminSession(page, adminSession)

  try {
    await page.goto('/tour/bookings')
    await switchStatusFilter(page, 'paid')

    const row = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(row).toBeVisible()
    await expect(row).toContainText(tourBatch.tourTitle)
    await expect(row).toContainText(contactName)
    await expect(row).toContainText(payment.paymentMethod)

    await page.reload()
    await switchStatusFilter(page, 'paid')

    const reloadedRow = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(reloadedRow).toBeVisible()
    await expect(reloadedRow).toContainText(tourBatch.tourTitle)
    await expect(reloadedRow).toContainText(contactName)
    await expect(reloadedRow).toContainText(payment.paymentMethod)

    const paidBooking = await fetchAdminBookingByStatus(adminSession.token, 'paid', booking.orderNo)
    expect(paidBooking).toMatchObject({
      orderNo: booking.orderNo,
      status: 'paid',
      paymentStatus: 'success',
      paymentMethod: 'balance',
      contactName
    })
  } finally {
    await cleanupPendingTourBookings(adminSession.token)
  }
})

test('tour bookings page keeps cancelled booking visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customer = await registerTourCustomer()
  const tourBatch = await fetchFirstTourBatch()

  if (!tourBatch) {
    throw new Error('missing seeded tour and batch')
  }

  await cleanupPendingTourBookings(adminSession.token)
  const contactName = `${TOUR_CONTACT_PREFIX}-cancelled-${Date.now().toString().slice(-6)}`
  const booking = await createTourBooking(customer.session.token, customer.phone, tourBatch.tourId, tourBatch.batchId, contactName)
  const cancelled = await cancelTourBooking(customer.session.token, booking.orderNo)

  await seedAdminSession(page, adminSession)

  try {
    await page.goto('/tour/bookings')
    await switchStatusFilter(page, 'cancelled')

    const row = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(row).toBeVisible()
    await expect(row).toContainText(tourBatch.tourTitle)
    await expect(row).toContainText(contactName)

    await page.reload()
    await switchStatusFilter(page, 'cancelled')

    const reloadedRow = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(reloadedRow).toBeVisible()
    await expect(reloadedRow).toContainText(tourBatch.tourTitle)
    await expect(reloadedRow).toContainText(contactName)

    const cancelledBooking = await fetchAdminBookingByStatus(adminSession.token, 'cancelled', booking.orderNo)
    expect(cancelled.orderNo).toBe(booking.orderNo)
    expect(cancelledBooking).toMatchObject({
      orderNo: booking.orderNo,
      status: 'cancelled',
      paymentStatus: 'unpaid',
      contactName
    })
  } finally {
    await cleanupPendingTourBookings(adminSession.token)
  }
})
