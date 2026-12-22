import test from 'node:test'
import assert from 'node:assert/strict'
import { withIsolatedFixture } from './isolated-fixture.mjs'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

const VALID_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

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

async function uploadAsset(url, headers, filename, content, extraFormData = {}) {
  const formData = new FormData()
  const uploadContent = typeof content === 'string' ? VALID_PNG : content
  formData.set('file', new Blob([uploadContent], { type: 'image/png' }), filename.replace(/\.[^.]+$/u, '.png'))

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

  if (!response.ok || payload?.code !== 0 || !payload?.data?.assetId) {
    const message = payload?.message ?? `upload failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data
}

async function createHostingUploadSession(headers, purpose) {
  const payload = await requestJson('/v1/media-upload-sessions', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      domain: 'hosting',
      purpose,
      visibility: 'private'
    })
  })

  assert.equal(typeof payload.data.sessionId, 'string')
  assert.ok(payload.data.sessionId.length > 0)
  return payload.data
}

test('miniprogram P2 hosting contracts stay aligned with backend', async () => {
  const token = await login()
  const adminToken = await login('13900000000')
  const headers = {
    'x-contract-test': process.env.MINIPROGRAM_CONTRACT_NAMESPACE ?? 'manual',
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
  assert.deepEqual(Object.keys(modelDetailPayload.data.hostingInfo), ['insurance'])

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
  const licenseUploadSession = await createHostingUploadSession(headers, 'driver-license')
  const licenseAsset = await uploadAsset(
    `/v1/media-upload-sessions/${encodeURIComponent(licenseUploadSession.sessionId)}/assets`,
    headers,
    'miniprogram-old-car-license.txt',
    'miniprogram old car license upload contract'
  )
  assert.equal(typeof licenseAsset.assetId, 'string')
  assert.equal(licenseAsset.url || '', '')

  const photoUploadSession = await createHostingUploadSession(headers, 'gallery')
  const firstPhoto = await uploadAsset(
    `/v1/media-upload-sessions/${encodeURIComponent(photoUploadSession.sessionId)}/assets`,
    headers,
    'miniprogram-old-car-photo-1.txt',
    'miniprogram old car photo 1 upload contract'
  )
  const secondPhoto = await uploadAsset(
    `/v1/media-upload-sessions/${encodeURIComponent(photoUploadSession.sessionId)}/assets`,
    headers,
    'miniprogram-old-car-photo-2.txt',
    'miniprogram old car photo 2 upload contract'
  )
  assert.equal(typeof firstPhoto.assetId, 'string')
  assert.equal(typeof secondPhoto.assetId, 'string')
  assert.equal(firstPhoto.url || '', '')
  assert.equal(secondPhoto.url || '', '')

  const privateAssetResponse = await fetch(`${baseUrl}/v1/media-assets/${encodeURIComponent(licenseAsset.assetId)}/content`, {
    headers: { Authorization: headers.Authorization }
  })
  assert.equal(privateAssetResponse.status, 200)
  assert.equal(privateAssetResponse.headers.get('content-type'), 'image/png')
  assert.equal(Buffer.from(await privateAssetResponse.arrayBuffer()).length, VALID_PNG.length)

  const ownerCarPayload = await requestJson('/v1/hosting/old-car/apply', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      licenseAssetId: licenseAsset.assetId,
      photoAssetIds: [firstPhoto.assetId, secondPhoto.assetId],
      licenseUploadSessionId: licenseUploadSession.sessionId,
      photoUploadSessionId: photoUploadSession.sessionId,
      revenueSharePercent: 30,
      ownerName: 'Alice Owner',
      phone: '13800000000',
      cityId: '330100',
      storeId: 'store_hz_001'
    })
  })

  assert.equal(ownerCarPayload.data.revenueSharePercent, 30)
  assert.equal(ownerCarPayload.data.ownerName, 'Alice Owner')
  assert.equal(ownerCarPayload.data.phone, '13800000000')
  assert.equal(ownerCarPayload.data.cityId, '330100')
  assert.equal(ownerCarPayload.data.storeId, 'store_hz_001')
  assert.equal(typeof ownerCarPayload.data.cityName, 'string')
  assert.ok(ownerCarPayload.data.cityName.length > 0)
  assert.equal(typeof ownerCarPayload.data.storeName, 'string')
  assert.ok(ownerCarPayload.data.storeName.length > 0)
  assert.equal(ownerCarPayload.data.status, 'pending')
  assert.equal(ownerCarPayload.data.licenseAssetId, licenseAsset.assetId)
  assert.deepEqual(ownerCarPayload.data.photoAssetIds, [firstPhoto.assetId, secondPhoto.assetId])
  assert.equal('licenseImage' in ownerCarPayload.data, false)
  assert.equal('photos' in ownerCarPayload.data, false)
  assert.equal(typeof ownerCarPayload.data.id, 'string')
  assert.equal(typeof ownerCarPayload.data.applicationNo, 'string')
  assert.equal(typeof ownerCarPayload.data.createdAt, 'string')
  assert.equal(ownerCarPayload.data.applicant?.phone, '13800000000')
})

test('miniprogram P2 hosting operations overview stays aligned with backend', async () => {
  const token = await login()
  const adminToken = await login('13900000000')
  const headers = {
    'x-contract-test': process.env.MINIPROGRAM_CONTRACT_NAMESPACE ?? 'manual',
    Authorization: `Bearer ${token}`
  }

  const incomeDetailPayload = await requestJson('/v1/hosting/income/detail?page=1&pageSize=20', {
    headers
  })

  assert.equal(typeof incomeDetailPayload.data.summary.totalIncome, 'number')
  assert.ok(Array.isArray(incomeDetailPayload.data.incomeRecords))
  assert.ok(Array.isArray(incomeDetailPayload.data.withdrawRecords))
  assert.equal(typeof incomeDetailPayload.data.pagination.current, 'number')

  const paymentPassword = '482615'
  await withIsolatedFixture(baseUrl, async tx => {
    const account = await tx.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const amount = 10000
    const lot = await tx.walletFundingLot.create({ data: {
      accountId: account.id, fundingType: 'commission', sourceType: 'hosting_contract_fixture', sourceId: crypto.randomUUID(),
      originalAmount: amount, remainingAmount: amount, withdrawableAmount: amount
    } })
    await tx.walletFundingMovement.create({ data: {
      accountId: account.id, lotId: lot.id, movementType: 'credit', amount, description: '托管契约测试可提现分润'
    } })
    await tx.account.update({ where: { id: account.id }, data: { balance: { increment: amount } } })
  })
  await requestJson('/v1/auth/payment-password', {
    method: 'POST',
    headers,
    body: JSON.stringify({ oldPassword: paymentPassword, newPassword: paymentPassword })
  })
  const hostingWithdrawPayload = await requestJson('/v1/hosting/withdraw', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      amount: 100,
      method: 'wechat',
      account: 'contract-hosting-wechat-13800000000',
      accountName: 'contract hosting owner',
      paymentPassword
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
