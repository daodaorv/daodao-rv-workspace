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

async function uploadAsset(url, headers, filename, content, extraFormData = {}) {
  const formData = new FormData()
  formData.set('file', new Blob([content], { type: 'text/plain' }), filename)

  for (const [key, value] of Object.entries(extraFormData)) {
    formData.set(key, value)
  }

  const response = await fetch(`${baseUrl}${url}`, {
    method: 'POST',
    headers: {
      Authorization: headers.Authorization
    },
    body: formData
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0 || !payload?.data?.url) {
    const message = payload?.message ?? `upload failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data.url
}

function formatDateTime(offsetDays, hour = '10') {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}T${hour}:00:00+08:00`
}

test('miniprogram P2 hosting contracts stay aligned with backend', async () => {
  const token = await login()
  const adminToken = await login('13900000000')
  const headers = {
    Authorization: `Bearer ${token}`
  }

  const modelListPayload = await requestJson('/v1/hosting/models/popular')
  assert.ok(Array.isArray(modelListPayload.data))
  assert.ok(modelListPayload.data.length > 0)
  assert.equal(typeof modelListPayload.data[0].id, 'string')
  assert.equal(typeof modelListPayload.data[0].name, 'string')
  assert.equal(typeof modelListPayload.data[0].brand, 'string')
  assert.equal(typeof modelListPayload.data[0].price, 'number')

  const modelId = modelListPayload.data[0].id
  const modelDetailPayload = await requestJson(`/v1/hosting/models/${modelId}`)
  assert.equal(modelDetailPayload.data.id, modelId)
  assert.ok(Array.isArray(modelDetailPayload.data.images))
  assert.equal(typeof modelDetailPayload.data.hostingInfo.minMonthlyIncome, 'number')

  const applicationPayload = await requestJson('/v1/hosting/new-car/apply', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      modelId,
      name: 'Mini Program Buyer',
      phone: '13800000000'
    })
  })

  assert.equal(applicationPayload.data.source, 'new_car_apply')
  assert.equal(applicationPayload.data.status, 'pending')
  assert.equal(applicationPayload.data.modelId, modelId)

  const bookingPayload = await requestJson('/v1/hosting/models/booking', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      modelId,
      name: 'Mini Program Booker',
      phone: '13800000000',
      city: 'Hangzhou',
      remark: 'contract follow-up'
    })
  })

  assert.equal(bookingPayload.data.source, 'model_booking')
  assert.equal(bookingPayload.data.status, 'pending')

  const reviewPayload = await requestJson(
    `/admin/v1/hosting/purchase-applications/${applicationPayload.data.id}/review`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        action: 'approve',
        remark: 'contract approved'
      })
    }
  )

  assert.equal(reviewPayload.data.id, applicationPayload.data.id)
  assert.equal(reviewPayload.data.status, 'approved')
  assert.equal(reviewPayload.data.reviewRemark, 'contract approved')

  const hostingStoresPayload = await requestJson('/v1/hosting/stores?cityId=330100')
  assert.ok(Array.isArray(hostingStoresPayload.data))
  const hostingStore = hostingStoresPayload.data.find((item) => item.id === 'store_hz_001')
  assert.ok(hostingStore)
  assert.equal(hostingStore.cityId, '330100')
  assert.equal(typeof hostingStore.name, 'string')
  assert.equal(typeof hostingStore.address, 'string')
  assert.ok(Array.isArray(hostingStore.images))

  const hostingIncomePayload = await requestJson('/v1/hosting/income', {
    headers
  })
  assert.equal(typeof hostingIncomePayload.data.totalIncome, 'number')
  assert.equal(typeof hostingIncomePayload.data.todayPending, 'number')
  assert.equal(typeof hostingIncomePayload.data.monthEstimate, 'number')
  assert.equal(typeof hostingIncomePayload.data.availableBalance, 'number')
  assert.equal(typeof hostingIncomePayload.data.frozenBalance, 'number')

  const hostingVehiclesPayload = await requestJson('/v1/hosting/vehicles', {
    headers
  })
  assert.ok(Array.isArray(hostingVehiclesPayload.data))
  assert.ok(hostingVehiclesPayload.data.length > 0)

  const hostingVehicle = hostingVehiclesPayload.data[0]
  assert.equal(typeof hostingVehicle.id, 'string')
  assert.equal(typeof hostingVehicle.totalIncome, 'number')
  assert.equal(typeof hostingVehicle.location, 'string')
  assert.equal(typeof hostingVehicle.defaultStoreId, 'string')

  const hostingVehicleDetailPayload = await requestJson(`/v1/hosting/vehicles/${hostingVehicle.id}`, {
    headers
  })
  assert.equal(hostingVehicleDetailPayload.data.id, hostingVehicle.id)
  assert.ok(Array.isArray(hostingVehicleDetailPayload.data.blockedRanges))
  assert.equal(typeof hostingVehicleDetailPayload.data.defaultStoreId, 'string')

  const selfUsePayload = await requestJson('/v1/hosting/self-use/apply', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      vehicleId: hostingVehicle.id,
      pickupStoreId: hostingVehicle.defaultStoreId || 'store_hz_001',
      returnStoreId: hostingVehicle.defaultStoreId || 'store_hz_001',
      pickupTime: formatDateTime(40, '10'),
      returnTime: formatDateTime(42, '10'),
      insurancePlan: 'basic',
      differentLocation: false,
      serviceFee: 300,
      insuranceFee: 100,
      crossCityFee: 0,
      totalFee: 400
    })
  })

  assert.equal(selfUsePayload.data.vehicleId, hostingVehicle.id)
  assert.equal(selfUsePayload.data.status, 'pending')
  assert.equal(typeof selfUsePayload.data.applicationNo, 'string')

  const pendingSelfUsePayload = await requestJson('/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=20', {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })
  assert.ok(Array.isArray(pendingSelfUsePayload.data.applications))
  assert.ok(pendingSelfUsePayload.data.applications.some((item) => item.id === selfUsePayload.data.id))

  const reviewedSelfUsePayload = await requestJson(
    `/admin/v1/hosting/self-use-requests/${selfUsePayload.data.id}/review`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        action: 'approve',
        remark: 'contract approve self-use'
      })
    }
  )

  assert.equal(reviewedSelfUsePayload.data.id, selfUsePayload.data.id)
  assert.equal(reviewedSelfUsePayload.data.status, 'approved')
  assert.equal(reviewedSelfUsePayload.data.reviewRemark, 'contract approve self-use')
  assert.equal(typeof reviewedSelfUsePayload.data.orderNo, 'string')
  assert.equal(typeof reviewedSelfUsePayload.data.fulfillmentTaskId, 'string')

  const licenseImage = await uploadAsset(
    '/v1/upload/driver-license',
    headers,
    'miniprogram-old-car-license.txt',
    'miniprogram old car license upload contract',
    { side: 'front' }
  )
  assert.match(licenseImage, /\/uploads\/driver-license\//)

  const firstPhoto = await uploadAsset(
    '/v1/community/upload/image',
    headers,
    'miniprogram-old-car-photo-1.txt',
    'miniprogram old car photo 1 upload contract'
  )
  const secondPhoto = await uploadAsset(
    '/v1/community/upload/image',
    headers,
    'miniprogram-old-car-photo-2.txt',
    'miniprogram old car photo 2 upload contract'
  )
  assert.match(firstPhoto, /\/uploads\//)
  assert.match(secondPhoto, /\/uploads\//)

  const ownerCarPayload = await requestJson('/v1/hosting/old-car/apply', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      licenseImage,
      photos: [firstPhoto, secondPhoto],
      ownerName: 'Alice Owner',
      phone: '13800000000',
      cityId: '330100',
      storeId: 'store_hz_001'
    })
  })

  assert.equal(ownerCarPayload.data.ownerName, 'Alice Owner')
  assert.equal(ownerCarPayload.data.phone, '13800000000')
  assert.equal(ownerCarPayload.data.cityId, '330100')
  assert.equal(ownerCarPayload.data.storeId, 'store_hz_001')
  assert.equal(typeof ownerCarPayload.data.cityName, 'string')
  assert.ok(ownerCarPayload.data.cityName.length > 0)
  assert.equal(typeof ownerCarPayload.data.storeName, 'string')
  assert.ok(ownerCarPayload.data.storeName.length > 0)
  assert.equal(ownerCarPayload.data.status, 'pending')
  assert.equal(ownerCarPayload.data.licenseImage, licenseImage)
  assert.deepEqual(ownerCarPayload.data.photos, [firstPhoto, secondPhoto])
  assert.equal(typeof ownerCarPayload.data.id, 'string')
  assert.equal(typeof ownerCarPayload.data.applicationNo, 'string')
  assert.equal(typeof ownerCarPayload.data.createdAt, 'string')
  assert.equal(ownerCarPayload.data.applicant?.phone, '13800000000')
})

test('miniprogram P2 hosting operations overview stays aligned with backend', async () => {
  const token = await login()
  const adminToken = await login('13900000000')
  const headers = {
    Authorization: `Bearer ${token}`
  }

  const incomeDetailPayload = await requestJson('/v1/hosting/income/detail?page=1&pageSize=20', {
    headers
  })

  assert.equal(typeof incomeDetailPayload.data.summary.totalIncome, 'number')
  assert.ok(Array.isArray(incomeDetailPayload.data.incomeRecords))
  assert.ok(Array.isArray(incomeDetailPayload.data.withdrawRecords))
  assert.equal(typeof incomeDetailPayload.data.pagination.current, 'number')

  const hostingWithdrawPayload = await requestJson('/v1/hosting/withdraw', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      amount: 100,
      method: 'wechat',
      account: 'contract-hosting-wechat-13800000000',
      accountName: 'contract hosting owner'
    })
  })

  assert.equal(hostingWithdrawPayload.data.amount, 100)
  assert.equal(hostingWithdrawPayload.data.accountType, 'wechat')
  assert.equal(hostingWithdrawPayload.data.status, 'pending')

  const adminPendingPayload = await requestJson('/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=20', {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  assert.ok(Array.isArray(adminPendingPayload.data.withdrawals))
  assert.ok(
    adminPendingPayload.data.withdrawals.some((item) => item.id === hostingWithdrawPayload.data.id)
  )
})
