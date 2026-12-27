import test from 'node:test'
import assert from 'node:assert/strict'
import { withIsolatedFixture } from './isolated-fixture.mjs'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

const VALID_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

assert.ok(baseUrl, 'MINIPROGRAM_TEST_BASE_URL is required')

const WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT = '确认驳回提现审核'
const RENTAL_INSURANCE_PLAN_NAME = '测试租赁基础险'
const RENTAL_ADDITIONAL_SERVICE = {
  id: 'gps_navigation',
  name: 'GPS导航',
  quantity: 1,
  perDay: true,
  price: 20
}

function getOrderStatusCode(order) {
  if (typeof order?.status === 'string') {
    return order.status
  }

  return order?.status?.code ?? ''
}

function formatDate(offsetDays, hour) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
}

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

async function requestJsonAllowFailure(url, options = {}) {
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

  return {
    status: response.status,
    ok: response.ok,
    payload
  }
}

async function listVehiclesAcrossPages(queryString) {
  const firstPagePayload = await requestJson(`/v1/vehicles?${queryString}&page=1&pageSize=50`)
  const firstPageList = Array.isArray(firstPagePayload?.data?.list) ? firstPagePayload.data.list : []
  const total = Number(firstPagePayload?.data?.total ?? 0)
  const pageSize = Number(firstPagePayload?.data?.pageSize ?? 50) || 50
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const vehicles = [...firstPageList]

  for (let page = 2; page <= totalPages; page += 1) {
    const payload = await requestJson(`/v1/vehicles?${queryString}&page=${page}&pageSize=50`)
    const list = Array.isArray(payload?.data?.list) ? payload.data.list : []
    vehicles.push(...list)
  }

  return {
    vehicles,
    total,
    pageSize
  }
}

async function uploadAsset(url, headers, filename, content) {
  const formData = new FormData()
  const uploadContent = typeof content === 'string' ? VALID_PNG : content
  formData.set('file', new Blob([uploadContent], { type: 'image/png' }), filename.replace(/\.[^.]+$/u, '.png'))

  const response = await fetch(`${baseUrl}${url}`, {
    method: 'POST',
    headers: {
      Authorization: headers.Authorization
    },
    body: formData
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0 || !payload?.data?.assetId) {
    const message = payload?.message ?? `upload failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data
}

async function login(phone) {
  const payload = await requestJson('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      phone,
      password: 'Passw0rd!'
    })
  })

  assert.equal(typeof payload.data.token, 'string')
  assert.equal(typeof payload.data.refreshToken, 'string')
  assert.equal(payload.data.user.phone, phone)

  return payload.data.token
}

async function cleanupOrders(headers) {
  const ordersPayload = await requestJson('/v1/orders?visibility=visible&page=1&pageSize=50', {
    headers
  })
  const orders = Array.isArray(ordersPayload?.data?.orders) ? ordersPayload.data.orders : []

  for (const order of orders) {
    const status = getOrderStatusCode(order)

    if (['pending', 'paid', 'confirmed', 'ready'].includes(status)) {
      await requestJson(`/v1/orders/${order.id}/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ reason: 'miniprogram contract cleanup' })
      }).catch(() => null)
    }

    await requestJson(`/v1/orders/${order.id}/hide`, {
      method: 'POST',
      headers
    }).catch(() => null)
  }
}

async function cleanupPendingWithdrawals(adminHeaders) {
  const pendingPayload = await requestJson('/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=50', {
    headers: adminHeaders
  }).catch(() => null)

  const withdrawals = Array.isArray(pendingPayload?.data?.withdrawals) ? pendingPayload.data.withdrawals : []

  for (const withdrawal of withdrawals) {
    if (withdrawal?.applicant?.phone !== '13800000000') {
      continue
    }

    await requestJson(`/admin/v1/wallet/withdrawals/${withdrawal.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT,
        remark: 'contract cleanup reject'
      })
    }).catch(() => null)
  }
}

async function createOrder(headers, offsetDays, remark) {
  const returnTime = formatDate(offsetDays + 2, '10')
  const fixture = await withIsolatedFixture(baseUrl, async tx => {
    const account = await tx.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const notice = await tx.rentalRuleDocument.findUniqueOrThrow({ where: { productType: 'vehicle' } })
    const assets = await Promise.all(['front', 'back'].map(side => tx.fileAsset.create({ data: {
      kind: 'image', url: '', path: side + '.png', filename: side + '.png', mimeType: 'image/png',
      size: VALID_PNG.length, uploadedBy: account.id, storageProvider: 'oss',
      objectKey: 'private/users/' + account.id + '/driver-license/' + crypto.randomUUID() + '.png'
    } })))
    const session = await tx.driverLicenseOcrSession.create({ data: {
      accountId: account.id, name: '张三', licenseNo: '330102199001011234', carClass: 'C1',
      frontAssetId: assets[0].id, backAssetId: assets[1].id,
      validTo: new Date(new Date(returnTime).getTime() + 86400000), expiresAt: new Date(Date.now() + 600000)
    } })
    return { ocrToken: session.id, rentalNoticeVersion: notice.version }
  })
  const payload = await requestJson('/v1/orders', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(offsetDays, '10'),
      returnTime,
      rentalNoticeVersion: fixture.rentalNoticeVersion,
      rentalNoticeAccepted: true,
      insuranceType: 'basic',
      insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
      additionalServices: [RENTAL_ADDITIONAL_SERVICE],
      remarks: remark,
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        ocrToken: fixture.ocrToken
      }
    })
  })

  assert.equal(typeof payload.data.id, 'string')
  assert.equal(typeof payload.data.orderNo, 'string')
  assert.equal(getOrderStatusCode(payload.data), 'pending')
  assert.equal(payload.data.insurancePlan.name, RENTAL_INSURANCE_PLAN_NAME)
  assert.deepEqual(payload.data.additionalServices[0], {
    id: 'gps_navigation',
    name: 'GPS导航',
    quantity: 1,
    perDay: true,
    price: 20,
    totalPrice: 40,
    maxDays: null,
    billableDays: 2
  })

  return payload.data
}

test('miniprogram P0 real API contract stays aligned with backend', async (t) => {
  const token = await login('13800000000')
  const adminToken = await login('13900000000')
  const headers = {
    'x-contract-test': process.env.MINIPROGRAM_CONTRACT_NAMESPACE ?? 'manual',
    Authorization: `Bearer ${token}`
  }
  const adminHeaders = {
    Authorization: `Bearer ${adminToken}`
  }

  await cleanupOrders(headers)
  await cleanupPendingWithdrawals(adminHeaders)

  try {
    await t.test('auth and profile payloads expose fields used by miniprogram', async () => {
      const loginPayload = await requestJson('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          phone: '13800000000',
          password: 'Passw0rd!'
        })
      })

      assert.equal(loginPayload.data.user.phone, '13800000000')
      assert.equal(typeof loginPayload.data.user.id, 'string')
      assert.equal(typeof loginPayload.data.user.nickname, 'string')
      assert.equal(typeof loginPayload.data.user.avatar, 'string')
      assert.ok(Array.isArray(loginPayload.data.user.roles))

      const refreshPayload = await requestJson('/v1/auth/refresh-token', {
        method: 'POST',
        body: JSON.stringify({
          refreshToken: loginPayload.data.refreshToken
        })
      })

      assert.equal(typeof refreshPayload.data.token, 'string')
      assert.equal(typeof refreshPayload.data.refreshToken, 'string')

      const profilePayload = await requestJson('/v1/users/profile', {
        headers
      })

      assert.equal(profilePayload.data.phone, '13800000000')
      assert.equal(typeof profilePayload.data.nickname, 'string')
      assert.equal(typeof profilePayload.data.avatar, 'string')
      assert.ok(Array.isArray(profilePayload.data.roles))
    })

    await t.test('stores and vehicles keep the fields consumed by booking and detail pages', async () => {
      const citiesPayload = await requestJson('/v1/stores/cities')
      assert.ok(Array.isArray(citiesPayload.data))
      assert.ok(citiesPayload.data.some((city) => city.id === '330100'))
      assert.equal(typeof citiesPayload.data[0].name, 'string')
      assert.equal(typeof citiesPayload.data[0].storeCount, 'number')

      const storesPayload = await requestJson('/v1/stores?cityId=330100')
      assert.ok(Array.isArray(storesPayload.data))
      const store = storesPayload.data.find((item) => item.id === 'store_hz_001')
      assert.ok(store)
      assert.equal(store.cityId, '330100')
      assert.equal(typeof store.cityName, 'string')
      assert.equal(typeof store.address, 'string')
      assert.equal(typeof store.businessHours, 'string')
      assert.equal(typeof store.vehicleCount, 'number')

      const storeDetailPayload = await requestJson('/v1/stores/store_hz_001')
      assert.equal(storeDetailPayload.data.id, 'store_hz_001')
      assert.ok(Array.isArray(storeDetailPayload.data.images))
      assert.ok(Array.isArray(storeDetailPayload.data.facilities))
      assert.ok(Array.isArray(storeDetailPayload.data.services))

      const vehicleListQuery = 'cityId=330100&storeId=store_hz_001&startDate=2026-04-20&endDate=2026-04-22'
      const vehiclesPayload = await listVehiclesAcrossPages(vehicleListQuery)
      assert.ok(Array.isArray(vehiclesPayload.vehicles))
      assert.ok(vehiclesPayload.total > 0)
      const vehicle = vehiclesPayload.vehicles.find((item) => item.id === 'vehicle_001')
      assert.ok(vehicle)
      assert.equal(typeof vehicle.name, 'string')
      assert.equal(typeof vehicle.image, 'string')
      assert.ok(Array.isArray(vehicle.images))
      assert.ok(Array.isArray(vehicle.features))
      assert.equal(vehicle.priceUnavailable, true)
      assert.equal(vehicle.rentalPricing, null)
      assert.equal(typeof vehicle.storeId, 'string')
      assert.equal(typeof vehicle.storeName, 'string')

      const detailPayload = await requestJson('/v1/vehicles/vehicle_001')
      assert.equal(detailPayload.data.id, 'vehicle_001')
      assert.equal(detailPayload.data.richContent?.schema, 'daodaorv.rich-content')
      assert.ok(Array.isArray(detailPayload.data.gallery))
      assert.ok(Array.isArray(detailPayload.data.equipment))
      assert.equal(typeof detailPayload.data.specifications?.seats, 'number')
      assert.equal(typeof detailPayload.data.insurance?.basic, 'number')
      assert.ok(Array.isArray(detailPayload.data.services))
    })

    await t.test('favorites and inventory lock responses stay compatible with vehicle pages', async () => {
      const favoriteOnPayload = await requestJson('/v1/vehicles/vehicle_001/favorite', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ favorited: true })
      })
      assert.equal(favoriteOnPayload.data.favorited, true)

      const favoritesPayload = await requestJson('/v1/vehicles/favorites?page=1&pageSize=10', {
        headers
      })
      assert.ok(Array.isArray(favoritesPayload.data.list))
      assert.ok(favoritesPayload.data.list.some((item) => item.vehicleId === 'vehicle_001'))

      const favoriteOffPayload = await requestJson('/v1/vehicles/vehicle_001/favorite', {
        method: 'PUT',
        headers,
        body: JSON.stringify({ favorited: false })
      })
      assert.equal(favoriteOffPayload.data.favorited, false)

      await assert.rejects(requestJson('/v1/vehicles/lock', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          vehicleId: 'vehicle_001',
          orderNo: 'MINIPROGRAM_CONTRACT_LOCK',
          startDate: '2026-04-20',
          endDate: '2026-04-22'
        })
      }), /无权锁定该订单车辆/)

      const lockPayload = await requestJson('/v1/vehicles/lock', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          vehicleId: 'vehicle_001',
          startDate: '2026-04-20',
          endDate: '2026-04-22'
        })
      })
      assert.equal(typeof lockPayload.data.lockId, 'string')
      assert.equal(typeof lockPayload.data.expiresAt, 'string')

      const unlockPayload = await requestJson('/v1/vehicles/unlock', {
        method: 'POST',
        headers,
        body: JSON.stringify({ lockId: lockPayload.data.lockId })
      })
      assert.equal(unlockPayload.data.unlocked, true)
      assert.equal(typeof unlockPayload.data.unlockedAt, 'string')
    })

    await t.test('orders keep canonical status objects and list/detail fields used by miniprogram pages', async () => {
      await withIsolatedFixture(baseUrl, async tx => {
        const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_001' } })
        assert.ok(vehicle.brandModelProfileId)
        const defaults = { active: true, reason: '小程序租赁契约', createdById: 'test' }
        await tx.vehicleRentalPriceRule.create({ data: {
          ...defaults, name: '小程序测试门店价', kind: 'replacement', amountCents: 68000,
          targets: { create: { targetKey: 'mini-p0-store', storeId: vehicle.storeId, brandModelProfileId: vehicle.brandModelProfileId } }
        } })
        await tx.vehicleRentalPriceRule.create({ data: {
          ...defaults, name: '小程序测试车辆差额', kind: 'vehicle_add', amountCents: 0,
          targets: { create: { targetKey: 'mini-p0-vehicle', vehicleId: vehicle.id } }
        } })
      })
      const pricePayload = await requestJson('/v1/orders/calculate-price', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          vehicleId: 'vehicle_001',
          pickupTime: '2026-04-20 10:00:00',
          returnTime: '2026-04-22 10:00:00',
          insuranceType: 'basic',
          insurancePlanName: RENTAL_INSURANCE_PLAN_NAME,
          additionalServices: [RENTAL_ADDITIONAL_SERVICE]
        })
      })
      assert.equal(typeof pricePayload.data.totalAmount, 'number')
      assert.equal(typeof pricePayload.data.depositAmount, 'number')
      assert.equal(pricePayload.data.insuranceFee, 100)
      assert.equal(pricePayload.data.serviceFee, 40)
      assert.equal(pricePayload.data.insurancePlan.name, RENTAL_INSURANCE_PLAN_NAME)
      assert.deepEqual(pricePayload.data.additionalServices[0], {
        id: 'gps_navigation',
        name: 'GPS导航',
        quantity: 1,
        perDay: true,
        price: 20,
        totalPrice: 40,
        maxDays: null,
        billableDays: 2,
        feeSnapshot: {
          feeId: 'fee_rental_service_gps_navigation',
          code: 'rental-service-gps-navigation',
          version: 1,
          pricingUnit: 'per_day',
          priceCents: 2000,
          maxDays: null,
          rentalDays: 2,
          billableDays: 2,
          quantity: 1,
          amountCents: 4000
        }
      })

      const createdOrder = await createOrder(headers, 5, 'miniprogram contract order')

      const ordersPayload = await requestJson('/v1/orders?page=1&pageSize=20', {
        headers
      })
      assert.ok(Array.isArray(ordersPayload.data.orders))
      assert.ok(ordersPayload.data.orders.some((item) => item.orderNo === createdOrder.orderNo))
      const listedOrder = ordersPayload.data.orders.find((item) => item.orderNo === createdOrder.orderNo)
      assert.equal(listedOrder.insurancePlan.name, RENTAL_INSURANCE_PLAN_NAME)
      assert.equal(listedOrder.additionalServices[0].name, 'GPS导航')
      assert.equal(typeof ordersPayload.data.pagination.total, 'number')

      const detailPayload = await requestJson(`/v1/orders/${createdOrder.orderNo}`, {
        headers
      })
      assert.equal(detailPayload.data.orderNo, createdOrder.orderNo)
      assert.equal(detailPayload.data.status.code, 'pending')
      assert.equal(typeof detailPayload.data.status.name, 'string')
      assert.equal(detailPayload.data.vehicle.id, 'vehicle_001')
      assert.equal(detailPayload.data.pickupStore.id, 'store_hz_001')
      assert.equal(detailPayload.data.returnStore.id, 'store_hz_001')
      assert.equal(typeof detailPayload.data.actualAmount, 'number')
      assert.equal(typeof detailPayload.data.totalAmount, 'number')
      assert.equal(detailPayload.data.insurancePlan.id, 'basic')
      assert.equal(detailPayload.data.insurancePlan.name, RENTAL_INSURANCE_PLAN_NAME)
      assert.deepEqual(detailPayload.data.additionalServices[0], {
        id: 'gps_navigation',
        name: 'GPS导航',
        quantity: 1,
        perDay: true,
        price: 20,
        totalPrice: 40,
        maxDays: null,
        billableDays: 2
      })

      const statusesPayload = await requestJson('/v1/orders/statuses', {
        headers
      })
      assert.ok(Array.isArray(statusesPayload.data))
      assert.ok(statusesPayload.data.some((item) => item.code === 'ready'))
      assert.ok(statusesPayload.data.some((item) => item.code === 'in_use'))

      const readyDetailPayload = await requestJson(`/v1/orders/${createdOrder.orderNo}`, {
        headers
      })
      assert.equal(readyDetailPayload.data.status.code, 'pending')

      const cancelableOrder = await createOrder(headers, 9, 'miniprogram contract cancel order')

      const cancelPayload = await requestJson(`/v1/orders/${cancelableOrder.id}/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ reason: 'contract cancel' })
      })
      assert.equal(cancelPayload.data.success, true)
      assert.equal(cancelPayload.data.status, 'cancelled')

      const hidePayload = await requestJson(`/v1/orders/${cancelableOrder.id}/hide`, {
        method: 'POST',
        headers
      })
      assert.equal(hidePayload.data.id, cancelableOrder.id)
      assert.equal(hidePayload.data.hidden, true)
      assert.equal(typeof hidePayload.data.customerHiddenAt, 'string')

      const visibleOrdersPayload = await requestJson('/v1/orders?visibility=visible&page=1&pageSize=50', {
        headers
      })
      assert.equal(
        visibleOrdersPayload.data.orders.some((item) => item.id === cancelableOrder.id),
        false
      )

      const hiddenOrdersPayload = await requestJson('/v1/orders?visibility=hidden&page=1&pageSize=50', {
        headers
      })
      assert.ok(hiddenOrdersPayload.data.orders.some((item) => item.id === cancelableOrder.id))

      const unhidePayload = await requestJson(`/v1/orders/${cancelableOrder.id}/unhide`, {
        method: 'POST',
        headers
      })
      assert.deepEqual(unhidePayload.data, {
        id: cancelableOrder.id,
        hidden: false,
        customerHiddenAt: null
      })

      const restoredOrdersPayload = await requestJson('/v1/orders?visibility=visible&page=1&pageSize=50', {
        headers
      })
      assert.ok(restoredOrdersPayload.data.orders.some((item) => item.id === cancelableOrder.id))
    })

    await t.test('daily value fees expose exact capped-day quote snapshots below at and above the cap', async () => {
      const listed = await requestJson('/admin/v1/value-fees?businessLine=rental&page=1&pageSize=50', { headers: adminHeaders })
      const insurance = listed.data.items.find(item => item.code === 'rental-insurance-basic')
      const service = listed.data.items.find(item => item.code === 'rental-service-gps-navigation')
      assert.ok(insurance, 'seeded basic insurance must exist')
      assert.ok(service, 'seeded GPS service must exist')
      const writeFee = async (fee, changes) => {
        const current = await requestJson(`/admin/v1/value-fees/${fee.id}`, { headers: adminHeaders })
        const fields = ['code', 'name', 'description', 'businessLine', 'feeType', 'quantityUnit', 'pricingUnit', 'priceCents', 'scopeType', 'scope', 'required', 'defaultSelected', 'sort', 'maxQuantity', 'excludeFromCommission', 'maxDays']
        const body = Object.fromEntries(fields.map(key => [key, key === 'description' ? fee[key] ?? '' : fee[key]]))
        return requestJson(`/admin/v1/value-fees/${fee.id}`, {
          method: 'PATCH', headers: adminHeaders,
          body: JSON.stringify({ ...body, ...changes, version: current.data.version })
        })
      }
      try {
        await writeFee(insurance, { priceCents: 5000, maxDays: 5 })
        const updatedService = await writeFee(service, { priceCents: 5000, maxDays: 5 })
        for (const [days, billableDays, amount] of [[3, 3, 150], [5, 5, 250], [9, 5, 250]]) {
          const quote = await requestJson('/v1/orders/calculate-price', {
            method: 'POST', headers,
            body: JSON.stringify({ vehicleId: 'vehicle_001', pickupTime: '2026-06-10 10:00:00',
              returnTime: `2026-06-${10 + days} 10:00:00`, insuranceType: 'basic',
              additionalServices: [RENTAL_ADDITIONAL_SERVICE] })
          })
          assert.equal(quote.data.insuranceFee, amount)
          assert.equal(quote.data.serviceFee, amount)
          assert.deepEqual(quote.data.additionalServices[0], {
            id: 'gps_navigation', name: 'GPS导航', quantity: 1, perDay: true, price: 50,
            totalPrice: amount, maxDays: 5, billableDays,
            feeSnapshot: {
              feeId: service.id, code: 'rental-service-gps-navigation', version: updatedService.data.version,
              pricingUnit: 'per_day', priceCents: 5000, maxDays: 5,
              rentalDays: days, billableDays, quantity: 1, amountCents: amount * 100
            }
          })
        }
      } finally {
        await writeFee(insurance, {})
        await writeFee(service, {})
      }
    })

    await t.test('payments, transfer proof, and uploads keep the P0 transaction chain aligned', async () => {
      await withIsolatedFixture(baseUrl, async tx => {
        const { tsImport } = await import('../../../backend/node_modules/tsx/dist/esm/api/index.mjs')
        const { sealSystemConfig } = await tsImport('../../../backend/src/services/system-settings-service.ts', import.meta.url)
        const payment = sealSystemConfig('payment', { enabled: true, bankAccountName: '测试收款户名', bankAccountNo: 'TEST-ACCOUNT', bankName: '测试银行' })
        await tx.systemConfig.upsert({
          where: { category: 'payment' },
          create: { category: 'payment', value: payment },
          update: { value: payment }
        })
        const account = await tx.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
        const amount = 500000
        const lot = await tx.walletFundingLot.create({ data: {
          accountId: account.id, fundingType: 'commission', sourceType: 'mini_contract_fixture', sourceId: crypto.randomUUID(),
          originalAmount: amount, remainingAmount: amount, withdrawableAmount: amount
        } })
        await tx.walletFundingMovement.create({ data: {
          accountId: account.id, lotId: lot.id, movementType: 'credit', amount, description: '小程序契约测试可提现分润'
        } })
        await tx.account.update({ where: { id: account.id }, data: { balance: { increment: amount } } })
      })
      const uploadAvatarUrl = await uploadAsset(
        '/v1/upload/avatar',
        headers,
        'miniprogram-avatar.txt',
        'miniprogram avatar upload contract'
      )
      assert.match(uploadAvatarUrl.url, /^https?:\/\//u)
      assert.equal(typeof uploadAvatarUrl.assetId, 'string')

      const uploadDriverLicenseUrl = await uploadAsset(
        '/v1/upload/driver-license',
        headers,
        'miniprogram-driver-license.txt',
        'miniprogram driver license upload contract'
      )
      assert.equal(uploadDriverLicenseUrl.url, '')
      assert.equal(typeof uploadDriverLicenseUrl.assetId, 'string')
      const uploadRatingImageUrl = await uploadAsset(
        '/v1/ratings/upload-image',
        headers,
        'miniprogram-rating-image.txt',
        'miniprogram rating image upload contract'
      )
      assert.match(uploadRatingImageUrl.url, /^https?:\/\//u)
      assert.equal(typeof uploadRatingImageUrl.assetId, 'string')

      const walletPayload = await requestJson('/v1/users/wallet', {
        headers
      })
      assert.equal(typeof walletPayload.data.balance, 'number')
      assert.equal(typeof walletPayload.data.frozenAmount, 'number')

      const walletTransactionsPayload = await requestJson('/v1/wallet/transactions?page=1&pageSize=20', {
        headers
      })
      assert.ok(Array.isArray(walletTransactionsPayload.data.list))
      assert.equal(typeof walletTransactionsPayload.data.total, 'number')

      const paymentPassword = '482615'
      await requestJson('/v1/auth/payment-password', {
        method: 'POST',
        headers,
        body: JSON.stringify({ newPassword: paymentPassword })
      })
      const withdrawalPayload = await requestJson('/v1/wallet/withdraw', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          amount: 100,
          accountType: 'wechat',
          accountInfo: 'wechat-13800000000',
          paymentPassword
        })
      })
      assert.equal(typeof withdrawalPayload.data.id, 'string')
      assert.equal(withdrawalPayload.data.status, 'pending')
      assert.equal(withdrawalPayload.data.accountType, 'wechat')

      const pendingWalletPayload = await requestJson('/v1/users/wallet', {
        headers
      })
      assert.ok(pendingWalletPayload.data.frozenAmount >= 100)

      const pendingTransactionsPayload = await requestJson('/v1/wallet/transactions?page=1&pageSize=20', {
        headers
      })
      assert.ok(
        pendingTransactionsPayload.data.list.some(
          (item) =>
            item.relatedId === withdrawalPayload.data.id &&
            item.source === 'WITHDRAWAL' &&
            item.status === 'pending'
        )
      )

      const rejectWithdrawalPayload = await requestJson(
        `/admin/v1/wallet/withdrawals/${withdrawalPayload.data.id}/review`,
        {
          method: 'POST',
          headers: adminHeaders,
          body: JSON.stringify({
            action: 'reject',
            secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT,
            remark: 'contract reject wallet withdrawal'
          })
        }
      )
      assert.equal(rejectWithdrawalPayload.data.status, 'rejected')
      assert.equal(rejectWithdrawalPayload.data.restoredAmount, 100)

      const settledWalletPayload = await requestJson('/v1/users/wallet', {
        headers
      })
      assert.equal(settledWalletPayload.data.frozenAmount, 0)

      const settledTransactionsPayload = await requestJson('/v1/wallet/transactions?page=1&pageSize=20', {
        headers
      })
      assert.ok(
        settledTransactionsPayload.data.list.some(
          (item) =>
            item.relatedId === withdrawalPayload.data.id &&
            item.source === 'WITHDRAWAL' &&
            item.status === 'rejected'
        )
      )
      assert.ok(
        settledTransactionsPayload.data.list.some(
          (item) => item.source === 'REFUND' && item.description === '提现驳回退回余额'
        )
      )

      const balanceOrder = await createOrder(headers, 13, 'miniprogram contract balance payment')
      const balancePaymentPayload = await requestJson('/v1/payments', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderId: balanceOrder.id,
          orderNo: balanceOrder.orderNo,
          paymentMethod: 'balance',
          paymentPassword,
          amount: balanceOrder.actualAmount
        })
      })
      assert.equal(typeof balancePaymentPayload.data.paymentNo, 'string')
      assert.equal(balancePaymentPayload.data.status, 'success')
      assert.equal(balancePaymentPayload.data.method, 'balance')

      const balanceStatusPayload = await requestJson(`/v1/payments/${balancePaymentPayload.data.paymentNo}/status`, {
        headers
      })
      assert.equal(balanceStatusPayload.data.status, 'success')
      assert.equal(balanceStatusPayload.data.orderNo, balanceOrder.orderNo)

      const paidDetailPayload = await requestJson(`/v1/orders/${balanceOrder.orderNo}`, {
        headers
      })
      assert.equal(paidDetailPayload.data.status.code, 'paid')
      assert.equal(paidDetailPayload.data.paymentSummary.paymentStatus, 'success')

      const channelOrder = await createOrder(headers, 17, 'miniprogram contract channel payment')
      const channelPaymentPayload = await requestJsonAllowFailure('/v1/payments', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderId: channelOrder.id,
          orderNo: channelOrder.orderNo,
          paymentMethod: 'wechat',
          amount: channelOrder.actualAmount
        })
      })
      assert.ok([200, 503].includes(channelPaymentPayload.status))
      if (channelPaymentPayload.status === 503) {
        assert.equal(channelPaymentPayload.payload.data, null)
      } else {
        assert.equal(channelPaymentPayload.payload.code, 0)
      }

      const proofOrder = await createOrder(headers, 21, 'miniprogram contract transfer proof')
      const uploadedProofUrl = await uploadAsset(
        `/v1/payments/transfer-proof/upload?orderNo=${encodeURIComponent(proofOrder.orderNo)}`,
        headers,
        'miniprogram-transfer-proof.txt',
        'miniprogram transfer proof upload contract'
      )
      assert.equal(uploadedProofUrl.url, '')

      const transferProofPayload = await requestJson('/v1/payments/transfer-proof', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderNo: proofOrder.orderNo,
          assetIds: [uploadedProofUrl.assetId],
          remark: 'miniprogram contract transfer proof'
        })
      })
      assert.equal(transferProofPayload.data.status, 'submitted')
      assert.equal(transferProofPayload.data.orderNo, proofOrder.orderNo)
      assert.equal(typeof transferProofPayload.data.paymentNo, 'string')

      const proofDetailPayload = await requestJson(`/v1/orders/${proofOrder.orderNo}`, {
        headers
      })
      assert.equal(proofDetailPayload.data.status.code, 'pending')
      assert.equal(proofDetailPayload.data.transferProofSubmitted, true)
      assert.equal(proofDetailPayload.data.paymentSummary.paymentMethod, 'bank_transfer')
      assert.equal(proofDetailPayload.data.paymentSummary.paymentStatus, 'pending')
      assert.equal(proofDetailPayload.data.latestTransferProofReviewStatus, 'pending')
      assert.ok(Array.isArray(proofDetailPayload.data.transferProofs))
      assert.ok(proofDetailPayload.data.transferProofs.length > 0)
      assert.deepEqual(proofDetailPayload.data.transferProofs[0].assetIds, [uploadedProofUrl.assetId])
      assert.equal('imageUrls' in proofDetailPayload.data.transferProofs[0], false)
      assert.equal(proofDetailPayload.data.transferProofs[0].remark, 'miniprogram contract transfer proof')
      assert.equal(proofDetailPayload.data.transferProofs[0].reviewStatus, 'pending')

      const approveProofPayload = await requestJson('/admin/v1/payments/review', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          orderNo: proofOrder.orderNo,
          action: 'approve',
          remark: 'contract approve'
        })
      })
      assert.equal(approveProofPayload.data.paymentStatus, 'success')
      assert.equal(approveProofPayload.data.orderStatus, 'paid')
      assert.equal(approveProofPayload.data.fulfillmentTaskId, null)

      const approvedProofDetailPayload = await requestJson(`/v1/orders/${proofOrder.orderNo}`, {
        headers
      })
      assert.equal(approvedProofDetailPayload.data.status.code, 'paid')
      assert.equal(approvedProofDetailPayload.data.paymentSummary.paymentStatus, 'success')
      assert.equal(approvedProofDetailPayload.data.paymentSummary.reviewStatus, 'approved')
      assert.equal(approvedProofDetailPayload.data.transferProofs[0].reviewStatus, 'approved')
      assert.equal(approvedProofDetailPayload.data.transferProofs[0].reviewRemark, 'contract approve')

      const confirmProofOrderPayload = await requestJson(`/admin/v1/orders/${proofOrder.orderNo}/decision`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'approve'
        })
      })
      assert.equal(confirmProofOrderPayload.data.status, 'ready')
      assert.equal(confirmProofOrderPayload.data.fulfillmentTaskCreated, true)
      assert.equal(typeof confirmProofOrderPayload.data.fulfillmentTaskId, 'string')
      assert.equal(typeof confirmProofOrderPayload.data.fulfillmentTaskNo, 'string')

      const rejectedProofOrder = await createOrder(headers, 25, 'miniprogram contract rejected transfer proof')
      const rejectedProofUrl = await uploadAsset(
        `/v1/payments/transfer-proof/upload?orderNo=${encodeURIComponent(rejectedProofOrder.orderNo)}`,
        headers,
        'miniprogram-transfer-proof-rejected.txt',
        'miniprogram transfer proof rejected contract'
      )

      const rejectedInitialProofPayload = await requestJson('/v1/payments/transfer-proof', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderNo: rejectedProofOrder.orderNo,
          assetIds: [rejectedProofUrl.assetId],
          remark: 'miniprogram contract rejected proof'
        })
      })

      const rejectProofPayload = await requestJson('/admin/v1/payments/review', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          orderNo: rejectedProofOrder.orderNo,
          action: 'reject',
          remark: '到账金额不匹配'
        })
      })
      assert.equal(rejectProofPayload.data.paymentStatus, 'failed')
      assert.equal(rejectProofPayload.data.orderStatus, 'pending')

      const rejectedProofDetailPayload = await requestJson(`/v1/orders/${rejectedProofOrder.orderNo}`, {
        headers
      })
      assert.equal(rejectedProofDetailPayload.data.status.code, 'pending')
      assert.equal(rejectedProofDetailPayload.data.paymentSummary.paymentStatus, 'failed')
      assert.equal(rejectedProofDetailPayload.data.paymentSummary.reviewStatus, 'rejected')
      assert.equal(rejectedProofDetailPayload.data.transferProofs[0].reviewStatus, 'rejected')
      assert.equal(rejectedProofDetailPayload.data.transferProofs[0].reviewRemark, '到账金额不匹配')

      const resubmittedProofUrl = await uploadAsset(
        `/v1/payments/transfer-proof/upload?orderNo=${encodeURIComponent(rejectedProofOrder.orderNo)}`,
        headers,
        'miniprogram-transfer-proof-resubmit.txt',
        'miniprogram transfer proof resubmit contract'
      )

      const resubmittedProofPayload = await requestJson('/v1/payments/transfer-proof', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          orderNo: rejectedProofOrder.orderNo,
          assetIds: [resubmittedProofUrl.assetId],
          remark: 'miniprogram contract resubmitted proof'
        })
      })
      assert.equal(resubmittedProofPayload.data.status, 'submitted')
      assert.equal(resubmittedProofPayload.data.orderNo, rejectedProofOrder.orderNo)
      assert.equal(typeof resubmittedProofPayload.data.paymentNo, 'string')
      assert.notEqual(resubmittedProofPayload.data.paymentNo, rejectedInitialProofPayload.data.paymentNo)

      const resubmittedProofDetailPayload = await requestJson(`/v1/orders/${rejectedProofOrder.orderNo}`, {
        headers
      })
      assert.equal(resubmittedProofDetailPayload.data.status.code, 'pending')
      assert.equal(resubmittedProofDetailPayload.data.paymentSummary.paymentStatus, 'pending')
      assert.equal(resubmittedProofDetailPayload.data.paymentSummary.reviewStatus, 'pending')
      assert.equal(resubmittedProofDetailPayload.data.latestTransferProofReviewStatus, 'pending')
      assert.equal(resubmittedProofDetailPayload.data.latestTransferProofReviewRemark, null)
      assert.equal(resubmittedProofDetailPayload.data.transferProofs.length, 2)
      assert.equal(resubmittedProofDetailPayload.data.transferProofs[0].remark, 'miniprogram contract resubmitted proof')
      assert.equal(resubmittedProofDetailPayload.data.transferProofs[0].reviewStatus, 'pending')
      assert.equal(resubmittedProofDetailPayload.data.transferProofs[1].reviewStatus, 'rejected')
      assert.equal(resubmittedProofDetailPayload.data.transferProofs[1].reviewRemark, '到账金额不匹配')

      const approveResubmittedProofPayload = await requestJson('/admin/v1/payments/review', {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          orderNo: rejectedProofOrder.orderNo,
          action: 'approve',
          remark: 'second contract approve'
        })
      })
      assert.equal(approveResubmittedProofPayload.data.paymentStatus, 'success')
      assert.equal(approveResubmittedProofPayload.data.orderStatus, 'paid')
      assert.equal(approveResubmittedProofPayload.data.fulfillmentTaskId, null)

      const approvedResubmittedProofDetailPayload = await requestJson(`/v1/orders/${rejectedProofOrder.orderNo}`, {
        headers
      })
      assert.equal(approvedResubmittedProofDetailPayload.data.status.code, 'paid')
      assert.equal(approvedResubmittedProofDetailPayload.data.paymentSummary.paymentStatus, 'success')
      assert.equal(approvedResubmittedProofDetailPayload.data.paymentSummary.reviewStatus, 'approved')
      assert.equal(approvedResubmittedProofDetailPayload.data.paymentSummary.reviewRemark, 'second contract approve')
      assert.equal(approvedResubmittedProofDetailPayload.data.transferProofs[0].reviewStatus, 'approved')
      assert.equal(approvedResubmittedProofDetailPayload.data.transferProofs[0].reviewRemark, 'second contract approve')
      assert.equal(approvedResubmittedProofDetailPayload.data.transferProofs[1].reviewStatus, 'rejected')

      const confirmResubmittedProofOrderPayload = await requestJson(`/admin/v1/orders/${rejectedProofOrder.orderNo}/decision`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          action: 'approve'
        })
      })
      assert.equal(confirmResubmittedProofOrderPayload.data.status, 'ready')
      assert.equal(confirmResubmittedProofOrderPayload.data.fulfillmentTaskCreated, true)
      assert.equal(typeof confirmResubmittedProofOrderPayload.data.fulfillmentTaskId, 'string')
    })

    await t.test('share poster, ranking, and error reporting stay on real backend contracts', async () => {
      const shareRecordPayload = await requestJson('/v1/share/record', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          scene: 'vehicle',
          method: 'mini_program',
          businessId: 'vehicle_001',
          shareTime: '2026-05-08T10:00:00.000Z'
        })
      })
      assert.equal(shareRecordPayload.data.scene, 'vehicle')
      assert.equal(shareRecordPayload.data.method, 'mini_program')

      const posterPayload = await requestJsonAllowFailure('/v1/share/poster', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          scene: 'vehicle',
          businessId: 'vehicle_001',
          page: '/pages/vehicle/detail',
          title: '小程序契约海报',
          subtitle: '真实后端生成',
          imageUrl: 'https://assets.example.com/contract-vehicle.jpg',
          price: '¥680/天',
          width: 750
        })
      })
      assert.equal(posterPayload.status, 503)
      const capabilities = await requestJson('/v1/share/capabilities', { headers })
      assert.equal(capabilities.data.poster, false)
      assert.equal(posterPayload.payload.message, '服务暂不可用，请稍后再试')

      const rankingsPayload = await requestJson('/v1/share/rankings?page=1&pageSize=10', {
        headers
      })
      assert.ok(Array.isArray(rankingsPayload.data.list))
      assert.ok(rankingsPayload.data.list.some((item) => item.userId && item.rank > 0 && item.shareCount > 0))
      assert.equal(typeof rankingsPayload.data.total, 'number')
      assert.ok(rankingsPayload.data.myRank === null || typeof rankingsPayload.data.myRank === 'number')

      const errorReportPayload = await requestJson('/v1/logs/error', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          level: 'ERROR',
          message: '小程序契约错误上报',
          data: {
            source: 'contract'
          },
          timestamp: '2026-05-08T10:05:00.000Z',
          pagePath: '/pages/vehicle/detail'
        })
      })
      assert.equal(errorReportPayload.data.received, true)
      assert.equal(errorReportPayload.data.level, 'ERROR')
    })
  } finally {
    await cleanupOrders(headers)
  }
})
