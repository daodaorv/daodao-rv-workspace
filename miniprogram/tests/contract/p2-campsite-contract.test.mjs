import test from 'node:test'
import assert from 'node:assert/strict'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

assert.ok(baseUrl, 'MINIPROGRAM_TEST_BASE_URL is required')

async function requestJson(url, options = {}) {
  const headers = {
    'x-contract-test': process.env.MINIPROGRAM_CONTRACT_NAMESPACE ?? 'manual',
    ...(options.headers ?? {})
  }

  if (typeof options.body !== 'undefined') {
    headers['content-type'] = 'application/json'
  }

  const response = await fetch(`${baseUrl}${url}`, {
    ...options,
    headers
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0) {
    const message = payload?.message ?? `request failed: ${response.status}`
    throw new Error(message)
  }

  return payload
}

async function login(phone = '13800000000') {
  const payload = await requestJson('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      phone,
      password: 'Passw0rd!'
    })
  })

  return payload.data.token
}

test('miniprogram P2 campsite contract stays aligned with backend', async () => {
  const token = await login()

  const listPayload = await requestJson('/v1/campsites?page=1&pageSize=10')
  assert.ok(Array.isArray(listPayload.data.list))
  assert.ok(listPayload.data.list.length > 0)

  const campsite = listPayload.data.list[0]
  assert.equal(typeof campsite.id, 'string')
  assert.equal(typeof campsite.name, 'string')
  assert.equal(typeof campsite.price, 'number')

  const detailPayload = await requestJson(`/v1/campsites/${campsite.id}`)
  assert.equal(detailPayload.data.id, campsite.id)
  assert.ok(Array.isArray(detailPayload.data.siteTypes))
  assert.ok(detailPayload.data.siteTypes.length > 0)

  const siteType = detailPayload.data.siteTypes[0]
  const createBookingPayload = await requestJson('/v1/campsites/bookings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      campsiteId: campsite.id,
      siteTypeId: siteType.id,
      checkInDate: '2026-05-20',
      checkOutDate: '2026-05-22',
      guests: 2,
      contactName: '小程序营地用户',
      contactPhone: '13800000000',
      insurancePlanId: 'basic',
      insurancePlanName: '基础露营险'
    })
  })

  assert.equal(createBookingPayload.data.status, 'pending_payment')
  assert.equal(typeof createBookingPayload.data.orderNo, 'string')
  assert.equal(typeof createBookingPayload.data.totalPrice, 'number')

  const orderNo = createBookingPayload.data.orderNo
  const amount = createBookingPayload.data.totalPrice

  const bookingDetailPayload = await requestJson(`/v1/campsites/bookings/${orderNo}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })

  assert.equal(bookingDetailPayload.data.orderType, 'campsite')
  assert.equal(bookingDetailPayload.data.orderNo, orderNo)
  assert.equal(bookingDetailPayload.data.nights, 2)
  assert.equal(bookingDetailPayload.data.siteType.id, siteType.id)

  const createPaymentPayload = await requestJson(`/v1/campsites/bookings/${orderNo}/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      paymentMethod: 'balance',
      amount
    })
  })

  assert.equal(createPaymentPayload.data.status, 'success')
  assert.equal(createPaymentPayload.data.paymentMethod, 'balance')

  const paymentStatusPayload = await requestJson(
    `/v1/campsites/payments/${createPaymentPayload.data.paymentNo}/status`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  )

  assert.equal(paymentStatusPayload.data.orderNo, orderNo)
  assert.equal(paymentStatusPayload.data.status, 'success')

  const secondBookingPayload = await requestJson('/v1/campsites/bookings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      campsiteId: campsite.id,
      siteTypeId: siteType.id,
      checkInDate: '2026-05-24',
      checkOutDate: '2026-05-25',
      guests: 2,
      contactName: '小程序营地取消用户',
      contactPhone: '13800000000'
    })
  })

  const cancelPayload = await requestJson(`/v1/campsites/bookings/${secondBookingPayload.data.orderNo}/cancel`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      reason: 'contract cancel'
    })
  })

  assert.equal(cancelPayload.data.success, true)
  assert.equal(cancelPayload.data.status, 'cancelled')
})
