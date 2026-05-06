import test from 'node:test'
import assert from 'node:assert/strict'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

assert.ok(baseUrl, 'MINIPROGRAM_TEST_BASE_URL is required')

async function requestJson(url, options = {}) {
  const headers = {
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

test('miniprogram P2 tourism contract stays aligned with backend', async () => {
  const token = await login('13600000000')
  const adminToken = await login('13900000000')

  const listPayload = await requestJson('/v1/tours?page=1&pageSize=10')
  assert.ok(Array.isArray(listPayload.data.list))
  assert.ok(listPayload.data.list.length > 0)

  const tour =
    listPayload.data.list.find((item) => Number(item.price) > 0 && Number(item.price) <= 4900) ||
    listPayload.data.list[0]
  assert.equal(typeof tour.id, 'string')
  assert.equal(typeof tour.title, 'string')
  assert.equal(typeof tour.price, 'number')

  const detailPayload = await requestJson(`/v1/tours/${tour.id}`)
  assert.equal(detailPayload.data.id, tour.id)
  assert.ok(Array.isArray(detailPayload.data.batches))
  assert.ok(detailPayload.data.batches.length > 0)

  const batch = detailPayload.data.batches[0]

  const availabilityPayload = await requestJson('/v1/tours/check-availability', {
    method: 'POST',
    body: JSON.stringify({
      tourId: tour.id,
      batchId: batch.id,
      people: 1
    })
  })

  assert.equal(typeof availabilityPayload.data.available, 'boolean')
  assert.equal(typeof availabilityPayload.data.remainingSeats, 'number')

  const pricePayload = await requestJson('/v1/tours/calculate-price', {
    method: 'POST',
    body: JSON.stringify({
      tourId: tour.id,
      batchId: batch.id,
      adults: 1,
      children: 0
    })
  })

  assert.equal(typeof pricePayload.data.totalPrice, 'number')
  assert.ok(Array.isArray(pricePayload.data.breakdown))

  const createBookingPayload = await requestJson('/v1/tours/bookings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      tourId: tour.id,
      batchId: batch.id,
      adults: 1,
      children: 0,
      contactName: '小程序旅游用户',
      contactPhone: '13600000000',
      idCard: '330102199001011234',
      emergencyContact: '紧急联系人',
      emergencyPhone: '13800000000',
      insurancePlanId: 'basic',
      insurancePlanName: '基础出行险'
    })
  })

  assert.equal(createBookingPayload.data.status, 'pending_payment')
  assert.equal(typeof createBookingPayload.data.orderNo, 'string')
  assert.equal(typeof createBookingPayload.data.totalPrice, 'number')

  const orderNo = createBookingPayload.data.orderNo
  const amount = createBookingPayload.data.totalPrice

  const bookingDetailPayload = await requestJson(`/v1/tours/bookings/${orderNo}`, {
    headers: {
      Authorization: `Bearer ${token}`
    }
  })

  assert.equal(bookingDetailPayload.data.orderType, 'tour')
  assert.equal(bookingDetailPayload.data.orderNo, orderNo)
  assert.equal(bookingDetailPayload.data.batch.id, batch.id)
  assert.equal(bookingDetailPayload.data.guests, 1)

  const createPaymentPayload = await requestJson(`/v1/tours/bookings/${orderNo}/payments`, {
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
    `/v1/tours/payments/${createPaymentPayload.data.paymentNo}/status`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  )

  assert.equal(paymentStatusPayload.data.orderNo, orderNo)
  assert.equal(paymentStatusPayload.data.status, 'success')

  const secondBookingPayload = await requestJson('/v1/tours/bookings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      tourId: tour.id,
      batchId: batch.id,
      adults: 1,
      children: 0,
      contactName: '小程序旅游取消用户',
      contactPhone: '13600000000',
      idCard: '330102199001011234',
      emergencyContact: '紧急联系人',
      emergencyPhone: '13800000000'
    })
  })

  const cancelPayload = await requestJson(`/v1/tours/bookings/${secondBookingPayload.data.orderNo}/cancel`, {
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

  const adminBookingsPayload = await requestJson('/admin/v1/tours/bookings?page=1&pageSize=20', {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  assert.ok(Array.isArray(adminBookingsPayload.data.bookings))
  assert.ok(adminBookingsPayload.data.bookings.some((item) => item.orderNo === orderNo))
})
