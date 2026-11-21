import { withIsolatedFixture } from './isolated-fixture.mjs'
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
  const insurancePlan = {
    id: 'standard',
    name: '高原安心险'
  }
  const additionalService = {
    id: 'equipment_pack',
    name: '随车装备包',
    quantity: 1,
    perPerson: false,
    price: 168
  }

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
      children: 0,
      insurancePlanId: insurancePlan.id,
      insurancePlanName: insurancePlan.name,
      additionalServices: [additionalService]
    })
  })

  assert.equal(typeof pricePayload.data.totalPrice, 'number')
  assert.equal(pricePayload.data.servicesFee, 168)
  assert.ok(Array.isArray(pricePayload.data.breakdown))
  assert.ok(pricePayload.data.breakdown.some((item) => item.name === `附加服务 - ${additionalService.name}`))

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
      insurancePlanId: insurancePlan.id,
      insurancePlanName: insurancePlan.name,
      additionalServices: [additionalService]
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
  assert.equal(bookingDetailPayload.data.insurancePlan.id, insurancePlan.id)
  assert.equal(bookingDetailPayload.data.insurancePlan.name, insurancePlan.name)
  assert.equal(bookingDetailPayload.data.insurancePlan.fee, 120)
  assert.equal(bookingDetailPayload.data.insurancePlanId, insurancePlan.id)
  assert.ok(Array.isArray(bookingDetailPayload.data.additionalServices))
  assert.deepEqual(bookingDetailPayload.data.additionalServices[0], {
    ...additionalService,
    totalPrice: 168
  })
  assert.equal(bookingDetailPayload.data.tourFeeDetails.insuranceFee, 120)
  assert.equal(bookingDetailPayload.data.tourFeeDetails.servicesFee, 168)

  const paymentPassword = '482615'
  await requestJson('/v1/auth/payment-password', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ newPassword: paymentPassword })
  })
  await withIsolatedFixture(baseUrl, async tx => {
    const account = await tx.account.findUniqueOrThrow({ where: { phone: '13600000000' } })
    const cents = Math.round(amount * 100)
    const lot = await tx.walletFundingLot.create({ data: {
      accountId: account.id, fundingType: 'recharge_principal', sourceType: 'booking_contract_fixture',
      sourceId: crypto.randomUUID(), originalAmount: cents, remainingAmount: cents
    } })
    await tx.walletFundingMovement.create({ data: {
      accountId: account.id, lotId: lot.id, movementType: 'credit', amount: cents, description: '预订契约测试充值本金'
    } })
    await tx.account.update({ where: { id: account.id }, data: { balance: { increment: cents } } })
  })
  const createPaymentPayload = await requestJson(`/v1/tours/bookings/${orderNo}/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      paymentMethod: 'balance',
      paymentPassword,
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
  const adminBooking = adminBookingsPayload.data.bookings.find((item) => item.orderNo === orderNo)
  assert.equal(adminBooking.insurancePlan.id, insurancePlan.id)
  assert.equal(adminBooking.insurancePlan.name, insurancePlan.name)
  assert.equal(adminBooking.insuranceFee, 120)
  assert.equal(adminBooking.servicesFee, 168)
  assert.deepEqual(adminBooking.additionalServices[0], {
    ...additionalService,
    totalPrice: 168
  })
})
