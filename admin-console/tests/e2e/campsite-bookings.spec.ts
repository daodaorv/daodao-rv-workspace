import { expect, test, type Page } from '@playwright/test'
import { fundWalletFixture } from './rental-fixture'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const CAMPSITE_CONTACT_PREFIX = 'pw-camp'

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

function formatDateOnly(offsetDays: number) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

async function login(phone: string) {
  return requestJson<LoginPayload>(`${API_BASE_URL}/v1/auth/login`, {
    method: 'POST',
    headers: { 'x-contract-test': 'pc-e2e-campsite-bookings' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function fetchFirstCampsiteSite() {
  const listPayload = await requestJson<{
    list: Array<{ id: string }>
  }>(`${API_BASE_URL}/v1/campsites?page=1&pageSize=10`)
  const campsiteId = listPayload.list[0]?.id

  if (!campsiteId) {
    return null
  }

  const detailPayload = await requestJson<{
    name: string
    siteTypes: Array<{ id: string; name: string }>
  }>(`${API_BASE_URL}/v1/campsites/${campsiteId}`)
  const siteType = detailPayload.siteTypes[0]

  if (!siteType?.id) {
    return null
  }

  return {
    campsiteId,
    campsiteName: detailPayload.name,
    siteTypeId: siteType.id
  }
}

async function createCampsiteBooking(
  customerToken: string,
  campsiteId: string,
  siteTypeId: string,
  contactName: string
) {
  return requestJson<{
    orderNo: string
    status: string
    totalPrice: number
  }>(`${API_BASE_URL}/v1/campsites/bookings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      campsiteId,
      siteTypeId,
      checkInDate: formatDateOnly(14),
      checkOutDate: formatDateOnly(15),
      guests: 2,
      contactName,
      contactPhone: CUSTOMER_PHONE,
      remark: 'playwright campsite booking'
    })
  })
}

async function payCampsiteBooking(customerToken: string, bookingNo: string, amount: number) {
  const paymentPassword = '482615'
  await requestJson(`${API_BASE_URL}/v1/auth/payment-password`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${customerToken}` },
    body: JSON.stringify({ oldPassword: paymentPassword, newPassword: paymentPassword })
  })
  await fundWalletFixture(CUSTOMER_PHONE, Math.round(amount * 100))

  return requestJson<{
    paymentNo: string
    orderNo: string
    status: string
    paymentMethod: string
  }>(`${API_BASE_URL}/v1/campsites/bookings/${bookingNo}/payments`, {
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

async function cancelCampsiteBooking(customerToken: string, bookingNo: string) {
  return requestJson<{
    success: boolean
    orderNo: string
    status: string
  }>(`${API_BASE_URL}/v1/campsites/bookings/${bookingNo}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      reason: 'playwright cancel campsite booking'
    })
  })
}

async function cleanupPendingCampsiteBookings(adminToken: string) {
  const payload = await requestJson<{
    bookings: Array<{
      orderNo: string
      contactName: string
    }>
  }>(`${API_BASE_URL}/admin/v1/campsites/bookings?status=pending_payment&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => ({ bookings: [] }))

  for (const booking of payload.bookings) {
    if (!booking.contactName.startsWith(CAMPSITE_CONTACT_PREFIX)) {
      continue
    }

    await requestJson(`${API_BASE_URL}/v1/campsites/bookings/${booking.orderNo}/cancel`, {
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
    }>
  }>(`${API_BASE_URL}/admin/v1/campsites/bookings?status=${status}&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.bookings.find((item) => item.orderNo === orderNo) ?? null
}

async function switchStatusFilter(page: Page, status: 'paid' | 'cancelled') {
  const statusLabel =
    status === 'paid'
      ? '已支付'
      : '已取消'

  await page.locator('.page__filters .el-select').first().click()
  await page
    .locator('.el-select-dropdown:visible .el-select-dropdown__item')
    .filter({ hasText: statusLabel })
    .click()
  await expect(page.locator('.page__filters .el-select').first()).toContainText(statusLabel)
}

test('campsite bookings page keeps paid booking visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const campsiteSite = await fetchFirstCampsiteSite()

  if (!campsiteSite) {
    throw new Error('missing seeded campsite and site type')
  }

  await cleanupPendingCampsiteBookings(adminSession.token)
  const contactName = `${CAMPSITE_CONTACT_PREFIX}-paid-${Date.now().toString().slice(-6)}`
  const booking = await createCampsiteBooking(
    customerSession.token,
    campsiteSite.campsiteId,
    campsiteSite.siteTypeId,
    contactName
  )
  const payment = await payCampsiteBooking(customerSession.token, booking.orderNo, booking.totalPrice)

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
    await page.goto('/campsite/bookings')
    await switchStatusFilter(page, 'paid')

    const row = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(row).toBeVisible()
    await expect(row).toContainText(campsiteSite.campsiteName)
    await expect(row).toContainText(contactName)
    await expect(row).toContainText(payment.paymentMethod)

    await page.reload()
    await switchStatusFilter(page, 'paid')

    const reloadedRow = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(reloadedRow).toBeVisible()
    await expect(reloadedRow).toContainText(campsiteSite.campsiteName)
    await expect(reloadedRow).toContainText(contactName)
    await expect(reloadedRow).toContainText(payment.paymentMethod)

    const paidBooking = await fetchAdminBookingByStatus(adminSession.token, 'paid', booking.orderNo)
    expect(paidBooking?.status).toBe('paid')
    expect(paidBooking?.paymentStatus).toBe('success')
  } finally {
    await cleanupPendingCampsiteBookings(adminSession.token)
  }
})

test('campsite bookings page keeps cancelled booking visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const campsiteSite = await fetchFirstCampsiteSite()

  if (!campsiteSite) {
    throw new Error('missing seeded campsite and site type')
  }

  await cleanupPendingCampsiteBookings(adminSession.token)
  const contactName = `${CAMPSITE_CONTACT_PREFIX}-cancelled-${Date.now().toString().slice(-6)}`
  const booking = await createCampsiteBooking(
    customerSession.token,
    campsiteSite.campsiteId,
    campsiteSite.siteTypeId,
    contactName
  )
  const cancelled = await cancelCampsiteBooking(customerSession.token, booking.orderNo)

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
    await page.goto('/campsite/bookings')
    await switchStatusFilter(page, 'cancelled')

    const row = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(row).toBeVisible()
    await expect(row).toContainText(campsiteSite.campsiteName)
    await expect(row).toContainText(contactName)

    await page.reload()
    await switchStatusFilter(page, 'cancelled')

    const reloadedRow = page.locator('tr').filter({ hasText: booking.orderNo }).first()
    await expect(reloadedRow).toBeVisible()
    await expect(reloadedRow).toContainText(campsiteSite.campsiteName)
    await expect(reloadedRow).toContainText(contactName)

    const cancelledBooking = await fetchAdminBookingByStatus(adminSession.token, 'cancelled', booking.orderNo)
    expect(cancelled.orderNo).toBe(booking.orderNo)
    expect(cancelledBooking?.status).toBe('cancelled')
    expect(cancelledBooking?.paymentStatus).toBe('unpaid')
  } finally {
    await cleanupPendingCampsiteBookings(adminSession.token)
  }
})
