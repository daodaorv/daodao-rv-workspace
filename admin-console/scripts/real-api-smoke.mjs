import { cleanupOwnerCarTestArtifacts } from '../../scripts/hosting-owner-car-test-cleanup.mjs'
import { submitTransferProof } from './transfer-proof-smoke.mjs'

const WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT = '确认通过提现审核'
const WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT = '确认驳回提现审核'
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
)

async function expectOnlinePaymentUnavailable(url, options) {
  const response = await fetch(url, { ...options, headers: { ...options.headers, 'content-type': 'application/json' } })
  const payload = await response.json()
  if (response.status !== 503 || payload.data !== null) throw new Error('unconfigured online payment must fail closed')
}

async function requestJson(url, options = {}) {
  const headers = {
    ...(options.headers ?? {})
  }

  if (typeof options.body !== 'undefined') {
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

  return payload
}

async function isBackendReady(origin) {
  try {
    const response = await fetch(`${origin}/ready`)
    return response.ok
  } catch {
    return false
  }
}

function requireIsolatedDatabaseName(databaseUrl, label) {
  let parsed
  try {
    parsed = new URL(databaseUrl)
  } catch {
    throw new Error(`${label} must be a valid MySQL URL for this test run`)
  }
  const databaseName = decodeURIComponent(parsed.pathname.slice(1))
  if (parsed.protocol !== 'mysql:' || !['127.0.0.1', 'localhost'].includes(parsed.hostname) || !/^daodao_test_run_[a-zA-Z0-9_-]+$/.test(databaseName)) {
    throw new Error(`${label} must target a daodao_test_run_* database`)
  }
  return databaseName
}

async function assertIsolatedSmokeTarget(baseUrl) {
  const testDatabaseUrl = process.env.TEST_DATABASE_URL
  const token = process.env.ISOLATED_TEST_TOKEN
  if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is required for PC smoke')
  const databaseName = requireIsolatedDatabaseName(testDatabaseUrl, 'TEST_DATABASE_URL')
  if (!token?.trim()) throw new Error('ISOLATED_TEST_TOKEN is required for PC smoke')
  if (process.env.DATABASE_URL !== testDatabaseUrl) {
    throw new Error('DATABASE_URL must equal TEST_DATABASE_URL for PC smoke cleanup')
  }
  if (!baseUrl) throw new Error('VITE_API_BASE_URL must explicitly target the isolated test backend')
  const target = new URL(baseUrl)
  if (
    target.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(target.hostname) ||
    !target.port || ['3001', '3201'].includes(target.port) ||
    target.pathname !== '/api' || target.search || target.hash || target.username || target.password
  ) {
    throw new Error('VITE_API_BASE_URL must target an independent loopback test backend /api')
  }
  if (!await isBackendReady(target.origin)) {
    throw new Error(`isolated backend not ready at ${target.origin}/ready`)
  }
  const response = await fetch(`${target.origin}/ready/identity`, {
    headers: { 'x-isolated-test-token': token },
    signal: AbortSignal.timeout(5000)
  })
  const payload = await response.json().catch(() => null)
  if (!response.ok || payload?.code !== 0 || payload?.data?.databaseName !== databaseName) {
    throw new Error('PC smoke backend database identity does not match TEST_DATABASE_URL')
  }
}

function getOrderStatusCode(order) {
  if (typeof order?.status === 'string') {
    return order.status
  }

  return order?.status?.code ?? ''
}

function getTaskStatusCode(task) {
  if (typeof task?.status === 'string') {
    return task.status
  }

  return task?.status?.code ?? ''
}

function findRecentTask(workbenchPayload, taskId) {
  return Array.isArray(workbenchPayload?.data?.recentTasks)
    ? workbenchPayload.data.recentTasks.find((task) => task.id === taskId)
    : null
}

function assertAdminWorkbenchSummary(workbenchPayload, label) {
  const summary = workbenchPayload?.data?.summary

  if (!summary) {
    throw new Error(`${label} admin workbench response missing summary`)
  }

  for (const key of ['total', 'pending', 'accepted', 'inProgress', 'completed', 'unassigned']) {
    if (typeof summary[key] !== 'number') {
      throw new Error(`${label} admin workbench summary missing numeric ${key}`)
    }
  }
}

const ADMIN_TOUR_CONTACT_PREFIX = 'admin-tour-smoke'
const OWNER_CAR_SEED_CASES = {
  pending: {
    id: 'owner_car_seed_pending',
    applicationNo: 'HOCSEEDPENDING',
    status: 'pending',
    fulfillmentTaskId: null,
    fulfillmentTaskNo: null,
    fulfillmentTaskStatus: null
  },
  verifyPending: {
    id: 'owner_car_seed_verify_pending',
    applicationNo: 'HOCSEEDVERIFY',
    status: 'verify_pending',
    fulfillmentTaskId: 'task_seed_hosting_verify_pending',
    fulfillmentTaskNo: 'TKSEEDVERIFY1',
    fulfillmentTaskStatus: 'pending'
  },
  verified: {
    id: 'owner_car_seed_verified',
    applicationNo: 'HOCSEEDVERIFIED',
    status: 'verified',
    fulfillmentTaskId: 'task_seed_hosting_verify_completed',
    fulfillmentTaskNo: 'TKSEEDVERIFIED',
    fulfillmentTaskStatus: 'completed'
  }
}

function formatDate(offsetDays, hour) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
}

function formatDateOnly(offsetDays) {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function formatDateFromParts(date, hour = '10') {
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
}

function parseDateOnly(value) {
  const date = new Date(`${value}T00:00:00`)

  if (Number.isNaN(date.getTime())) {
    throw new Error(`invalid date value: ${value}`)
  }

  return date
}

function addDays(date, offsetDays) {
  const result = new Date(date)
  result.setDate(result.getDate() + offsetDays)
  return result
}

function findAvailableSelfUseWindow(blockedRanges = [], startOffsetDays = 1, durationDays = 2, maxOffsetDays = 30) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  const normalizedBlockedRanges = blockedRanges
    .map((range) => {
      if (!range?.start || !range?.end) {
        return null
      }

      return {
        start: parseDateOnly(range.start),
        end: parseDateOnly(range.end)
      }
    })
    .filter(Boolean)

  for (let offset = startOffsetDays; offset <= maxOffsetDays; offset += 1) {
    const pickupDate = addDays(today, offset)
    const returnDate = addDays(pickupDate, durationDays)
    const conflicted = normalizedBlockedRanges.some((range) => pickupDate <= range.end && returnDate >= range.start)

    if (!conflicted) {
      return {
        pickupTime: formatDateFromParts(pickupDate, '10'),
        returnTime: formatDateFromParts(returnDate, '10'),
        rentalDays: durationDays
      }
    }
  }

  throw new Error('unable to find available self-use window for smoke')
}

async function login(baseUrl, phone, password) {
  const payload = await requestJson(`${baseUrl}/v1/auth/login`, {
    method: 'POST',
    body: JSON.stringify({ phone, password })
  })

  const token = payload?.data?.token
  if (!token) {
    throw new Error(`login response missing token for ${phone}`)
  }

  return token
}

async function fetchCustomerOrders(baseUrl, headers) {
  const ordersPayload = await requestJson(`${baseUrl}/v1/orders?page=1&pageSize=50`, {
    headers
  })

  return Array.isArray(ordersPayload?.data?.orders) ? ordersPayload.data.orders : []
}

async function cleanupCustomerOrders(baseUrl, headers) {
  const orders = await fetchCustomerOrders(baseUrl, headers)

  for (const order of orders) {
    const status = getOrderStatusCode(order)

    if (['pending', 'paid', 'confirmed', 'ready'].includes(status)) {
      await requestJson(`${baseUrl}/v1/orders/${order.id}/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ reason: 'admin-console smoke cleanup' })
      })
    }

    await requestJson(`${baseUrl}/v1/orders/${order.id}`, {
      method: 'DELETE',
      headers
    }).catch(() => null)
  }
}

async function cleanupPendingWithdrawals(baseUrl, adminHeaders) {
  const pendingPayload = await requestJson(`${baseUrl}/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const withdrawals = Array.isArray(pendingPayload?.data?.withdrawals) ? pendingPayload.data.withdrawals : []

  for (const withdrawal of withdrawals) {
    if (withdrawal?.applicant?.phone !== '13800000000') {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/wallet/withdrawals/${withdrawal.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT,
        remark: 'admin-console smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function fetchFirstHostingModelId(baseUrl) {
  const payload = await requestJson(`${baseUrl}/v1/hosting/models/popular`)
  const models = Array.isArray(payload?.data) ? payload.data : []
  return models[0]?.id ?? null
}

async function createHostingPurchaseApplication(baseUrl, customerHeaders, modelId) {
  return requestJson(`${baseUrl}/v1/hosting/new-car/apply`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      modelId,
      name: `管理端冒烟${Date.now().toString().slice(-6)}`,
      phone: '13800000000',
      city: '杭州',
      purchaseMethod: 'loan',
      budget: 28.8,
      remark: 'admin-console smoke hosting application'
    })
  })
}

async function createHostingOwnerCarApplication(baseUrl, customerHeaders) {
  const createUploadSession = (purpose) => requestJson(`${baseUrl}/v1/media-upload-sessions`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      domain: 'hosting',
      purpose,
      visibility: 'private'
    })
  })

  const uploadPrivateAsset = async (sessionId, filename) => {
    const formData = new FormData()
    formData.set('file', new Blob([VALID_PNG], { type: 'image/png' }), filename)
    const response = await fetch(
      `${baseUrl}/v1/media-upload-sessions/${encodeURIComponent(sessionId)}/assets`,
      {
        method: 'POST',
        headers: {
          Authorization: customerHeaders.Authorization
        },
        body: formData
      }
    )
    const payload = await response.json().catch(() => null)
    if (!response.ok || payload?.code !== 0 || typeof payload?.data?.assetId !== 'string') {
      throw new Error(payload?.message ?? `private media upload failed: ${response.status}`)
    }
    return payload.data.assetId
  }

  const suffix = Date.now().toString().slice(-6)
  const licenseSession = await createUploadSession('driver-license')
  const licenseAssetId = await uploadPrivateAsset(
    licenseSession.data.sessionId,
    `admin-console-owner-car-license-${suffix}.png`
  )
  const gallerySession = await createUploadSession('gallery')
  const photoAssetIds = [
    await uploadPrivateAsset(gallerySession.data.sessionId, `admin-console-owner-car-photo-1-${suffix}.png`),
    await uploadPrivateAsset(gallerySession.data.sessionId, `admin-console-owner-car-photo-2-${suffix}.png`)
  ]

  return requestJson(`${baseUrl}/v1/hosting/old-car/apply`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      licenseAssetId,
      photoAssetIds,
      licenseUploadSessionId: licenseSession.data.sessionId,
      photoUploadSessionId: gallerySession.data.sessionId,
      ownerName: `admin-console owner car ${Date.now().toString().slice(-6)}`,
      phone: '13800000000',
      cityId: '330100',
      storeId: 'store_hz_001'
    })
  })
}

async function cleanupPendingSelfUseRequests(baseUrl, adminHeaders) {
  const payload = await requestJson(`${baseUrl}/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(payload?.data?.applications) ? payload.data.applications : []

  for (const application of applications) {
    if (application?.applicant?.phone !== '13800000000') {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/self-use-requests/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'admin-console smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function fetchOwnerCarVerificationVehicle(baseUrl, adminHeaders, application) {
  const storeId = application.storeId
  const accountId = application.applicant?.id
  if (!storeId || !accountId) throw new Error('owner-car application missing store or applicant for vehicle selection')

  for (let page = 1; ; page++) {
    const query = new URLSearchParams({ storeId, businessForm: 'hosting', page: String(page), pageSize: '50' })
    const payload = await requestJson(`${baseUrl}/admin/v1/vehicles?${query}`, { headers: adminHeaders })
    const vehicles = payload?.data?.vehicles
    if (!Array.isArray(vehicles) || typeof payload?.data?.pagination?.total !== 'number') {
      throw new Error('admin vehicle list response invalid for owner-car verification')
    }
    const vehicle = vehicles.find(item => item?.id && item.storeId === storeId && item.status !== 'retired' &&
      typeof item.licensePlate === 'string' && item.licensePlate.trim() &&
      Array.isArray(item.businessForms) && item.businessForms.includes('hosting') &&
      Array.isArray(item.hostingBindings) && !item.hostingBindings.some(binding => binding.status === 'active' && binding.accountId !== accountId))
    if (vehicle) return { vehicleId: vehicle.id, licensePlate: vehicle.licensePlate }
    if (page * 50 >= payload.data.pagination.total) break
  }
  throw new Error(`no eligible hosting vehicle in store ${storeId} for owner-car verification`)
}

async function fetchAvailableSelfUseVehicleSeed(baseUrl, customerHeaders) {
  const vehiclesPayload = await requestJson(`${baseUrl}/v1/hosting/vehicles`, {
    headers: customerHeaders
  })
  const vehicles = Array.isArray(vehiclesPayload?.data) ? vehiclesPayload.data : []
  const candidateVehicle = vehicles.find((item) => item?.id && item?.status === 'idle') ?? vehicles.find((item) => item?.id)

  if (!candidateVehicle?.id) {
    throw new Error('hosting vehicles response missing active hosting vehicle for self-use')
  }

  const detailPayload = await requestJson(`${baseUrl}/v1/hosting/vehicles/${candidateVehicle.id}`, {
    headers: customerHeaders
  })
  const vehicleDetail = detailPayload?.data

  if (!vehicleDetail?.id || !vehicleDetail?.defaultStoreId) {
    throw new Error('hosting vehicle detail response missing self-use default store')
  }

  const window = findAvailableSelfUseWindow(vehicleDetail?.blockedRanges)

  return {
    vehicleId: vehicleDetail.id,
    pickupStoreId: vehicleDetail.defaultStoreId,
    returnStoreId: vehicleDetail.defaultStoreId,
    pickupTime: window.pickupTime,
    returnTime: window.returnTime,
    rentalDays: window.rentalDays
  }
}

async function createHostingSelfUseApplication(baseUrl, customerHeaders, vehicleSeed) {
  const basicInsuranceDailyFee = 50
  const serviceFee = 300
  const insuranceFee = basicInsuranceDailyFee * vehicleSeed.rentalDays
  const crossCityFee = 0

  return requestJson(`${baseUrl}/v1/hosting/self-use/apply`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      vehicleId: vehicleSeed.vehicleId,
      pickupStoreId: vehicleSeed.pickupStoreId,
      returnStoreId: vehicleSeed.returnStoreId,
      pickupTime: vehicleSeed.pickupTime,
      returnTime: vehicleSeed.returnTime,
      insurancePlan: 'basic',
      differentLocation: false,
      serviceFee,
      insuranceFee,
      crossCityFee,
      totalFee: serviceFee + insuranceFee + crossCityFee
    })
  })
}

async function cleanupPendingHostingApplications(baseUrl, adminHeaders) {
  const payload = await requestJson(`${baseUrl}/admin/v1/hosting/purchase-applications?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(payload?.data?.applications) ? payload.data.applications : []

  for (const application of applications) {
    if (application?.contactPhone !== '13800000000') {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/purchase-applications/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'admin-console smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingOwnerCarApplications(baseUrl, adminHeaders) {
  const payload = await requestJson(`${baseUrl}/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(payload?.data?.applications) ? payload.data.applications : []

  for (const application of applications) {
    if (application?.phone !== '13800000000') {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/owner-car-applications/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'admin-console smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function fetchOwnerCarApplicationsByStatus(baseUrl, adminHeaders, status) {
  const payload = await requestJson(
    `${baseUrl}/admin/v1/hosting/owner-car-applications?status=${status}&page=1&pageSize=50`,
    {
      headers: adminHeaders
    }
  )

  return Array.isArray(payload?.data?.applications) ? payload.data.applications : []
}

function assertOwnerCarApplicationMatchesSeed(application, expected, label) {
  if (!application) {
    throw new Error(`admin owner-car seed ${label} missing from ${expected.status} list`)
  }

  if (
    application.applicationNo !== expected.applicationNo ||
    application.status !== expected.status ||
    (application.fulfillmentTaskId ?? null) !== expected.fulfillmentTaskId ||
    (application.fulfillmentTaskNo ?? null) !== expected.fulfillmentTaskNo ||
    (application.fulfillmentTaskStatus ?? null) !== expected.fulfillmentTaskStatus
  ) {
    throw new Error(`admin owner-car seed ${label} payload invalid`)
  }
}

async function assertOwnerCarSeedVisibility(baseUrl, adminHeaders) {
  const pendingApplications = await fetchOwnerCarApplicationsByStatus(baseUrl, adminHeaders, 'pending')
  assertOwnerCarApplicationMatchesSeed(
    pendingApplications.find((item) => item.id === OWNER_CAR_SEED_CASES.pending.id),
    OWNER_CAR_SEED_CASES.pending,
    'pending'
  )

  const verifyPendingApplications = await fetchOwnerCarApplicationsByStatus(baseUrl, adminHeaders, 'verify_pending')
  assertOwnerCarApplicationMatchesSeed(
    verifyPendingApplications.find((item) => item.id === OWNER_CAR_SEED_CASES.verifyPending.id),
    OWNER_CAR_SEED_CASES.verifyPending,
    'verify_pending'
  )

  const verifiedApplications = await fetchOwnerCarApplicationsByStatus(baseUrl, adminHeaders, 'verified')
  assertOwnerCarApplicationMatchesSeed(
    verifiedApplications.find((item) => item.id === OWNER_CAR_SEED_CASES.verified.id),
    OWNER_CAR_SEED_CASES.verified,
    'verified'
  )
}

async function fetchFirstCrowdfundingModelId(baseUrl) {
  const payload = await requestJson(`${baseUrl}/v1/crowdfunding/models?page=1&pageSize=10`)
  const models = Array.isArray(payload?.data?.list) ? payload.data.list : []
  return models[0]?.id ?? null
}

async function createCrowdfundingProject(baseUrl, customerHeaders, modelId) {
  const suffix = Date.now().toString().slice(-6)

  return requestJson(`${baseUrl}/v1/crowdfunding/projects`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      modelId,
      title: `admin-console smoke crowdfunding ${suffix}`,
      description: 'admin-console smoke crowdfunding project',
      totalShares: 10,
      pricePerShare: 2.5,
      durationDays: 30,
      contactName: 'admin-console smoke initiator',
      contactPhone: '13800000000'
    })
  })
}

async function cleanupPendingCrowdfundingProjects(baseUrl, adminHeaders) {
  const payload = await requestJson(`${baseUrl}/admin/v1/crowdfunding/projects?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const projects = Array.isArray(payload?.data?.projects) ? payload.data.projects : []

  for (const project of projects) {
    if (!String(project?.title ?? '').startsWith('admin-console smoke crowdfunding')) {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/crowdfunding/projects/${project.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'admin-console smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function fetchFirstCampsiteSite(baseUrl) {
  const listPayload = await requestJson(`${baseUrl}/v1/campsites?page=1&pageSize=10`)
  const campsites = Array.isArray(listPayload?.data?.list) ? listPayload.data.list : []
  const firstCampsiteId = campsites[0]?.id

  if (!firstCampsiteId) {
    return null
  }

  const detailPayload = await requestJson(`${baseUrl}/v1/campsites/${firstCampsiteId}`)
  const siteTypes = Array.isArray(detailPayload?.data?.siteTypes) ? detailPayload.data.siteTypes : []
  const firstSiteType = siteTypes[0]

  if (!firstSiteType?.id) {
    return null
  }

  return {
    campsiteId: firstCampsiteId,
    campsiteName: detailPayload.data.name,
    siteTypeId: firstSiteType.id,
    siteTypeName: firstSiteType.name
  }
}

async function createCampsiteBooking(baseUrl, headers, campsiteId, siteTypeId, contactName) {
  return requestJson(`${baseUrl}/v1/campsites/bookings`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      campsiteId,
      siteTypeId,
      checkInDate: formatDateOnly(12),
      checkOutDate: formatDateOnly(13),
      guests: 2,
      contactName,
      contactPhone: '13800000000',
      remark: 'admin-console smoke campsite booking'
    })
  })
}

async function cleanupPendingCampsiteBookings(baseUrl, adminHeaders, contactNamePrefix = 'smoke-camp') {
  const payload = await requestJson(
    `${baseUrl}/admin/v1/campsites/bookings?status=pending_payment&page=1&pageSize=50`,
    {
      headers: adminHeaders
    }
  ).catch(() => null)

  const bookings = Array.isArray(payload?.data?.bookings) ? payload.data.bookings : []

  for (const booking of bookings) {
    if (!String(booking?.contactName ?? '').startsWith(contactNamePrefix)) {
      continue
    }

    await requestJson(`${baseUrl}/v1/campsites/bookings/${booking.orderNo}/cancel`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        reason: 'admin-console smoke cleanup cancel'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingTourBookings(baseUrl, adminHeaders, contactPrefix = ADMIN_TOUR_CONTACT_PREFIX) {
  const payload = await requestJson(`${baseUrl}/admin/v1/tours/bookings?status=pending_payment&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const bookings = Array.isArray(payload?.data?.bookings) ? payload.data.bookings : []

  for (const booking of bookings) {
    if (!String(booking?.contactName ?? '').startsWith(contactPrefix)) {
      continue
    }

    await requestJson(`${baseUrl}/v1/tours/bookings/${booking.orderNo}/cancel`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        reason: 'admin-console smoke cleanup cancel'
      })
    }).catch(() => null)
  }
}

async function fetchFirstTourBatch(baseUrl) {
  const listPayload = await requestJson(`${baseUrl}/v1/tours?page=1&pageSize=10`)
  const tours = Array.isArray(listPayload?.data?.list) ? listPayload.data.list : []
  const tourId = tours[0]?.id

  if (!tourId) {
    return null
  }

  const detailPayload = await requestJson(`${baseUrl}/v1/tours/${tourId}`)
  const batches = Array.isArray(detailPayload?.data?.batches) ? detailPayload.data.batches : []
  const batch = batches.find(
    (item) => item.status === 'recruiting' && Number(item.currentPeople ?? 0) < Number(item.maxPeople ?? 0)
  )

  if (!batch?.id) {
    return null
  }

  return {
    tourId,
    tourTitle: detailPayload.data.title,
    batchId: batch.id
  }
}

async function createCustomerOrder(baseUrl, headers, offsetDays = 5) {
  const payload = await requestJson(`${baseUrl}/v1/orders`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(offsetDays, '10'),
      returnTime: formatDate(offsetDays + 2, '10'),
      insuranceType: 'basic',
      remarks: 'admin-console smoke order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        driverLicense: 'DL-ADMIN-SMOKE-001'
      }
    })
  })

  const orderId = payload?.data?.id
  const orderNo = payload?.data?.orderNo
  if (!orderId || !orderNo) {
    throw new Error('order create response missing id or orderNo')
  }

  return {
    orderId,
    orderNo,
    actualAmount: payload?.data?.actualAmount
  }
}

async function reviewOrderTransferProof(baseUrl, adminHeaders, orderNo, action, remark) {
  return requestJson(`${baseUrl}/admin/v1/payments/review`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      orderNo,
      action,
      remark
    })
  })
}

async function reviewAdminOrderDecision(baseUrl, adminHeaders, orderNo, action, reason) {
  return requestJson(`${baseUrl}/admin/v1/orders/${encodeURIComponent(orderNo)}/decision`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action,
      ...(reason ? { reason } : {})
    })
  })
}

async function fetchOrderDetail(baseUrl, headers, orderNo) {
  return requestJson(`${baseUrl}/v1/orders/${encodeURIComponent(orderNo)}`, {
    headers
  })
}

async function fetchWalletSummary(baseUrl, headers) {
  return requestJson(`${baseUrl}/v1/users/wallet`, {
    headers
  })
}

async function fetchWalletTransactions(baseUrl, headers) {
  return requestJson(`${baseUrl}/v1/wallet/transactions?page=1&pageSize=20`, {
    headers
  })
}

async function fetchFulfillmentAssignees(baseUrl, adminHeaders) {
  return requestJson(`${baseUrl}/admin/v1/fulfillment/assignees`, {
    headers: adminHeaders
  })
}

async function assignFulfillmentTask(baseUrl, adminHeaders, taskId, assigneeId, dueAt) {
  return requestJson(`${baseUrl}/admin/v1/fulfillment/tasks/${encodeURIComponent(taskId)}/assign`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      assigneeId,
      ...(dueAt ? { dueAt } : {})
    })
  })
}

async function fetchAdminWorkbench(baseUrl, adminHeaders) {
  return requestJson(`${baseUrl}/admin/v1/workbench`, {
    headers: adminHeaders
  })
}

async function fetchOpsWorkbench(baseUrl, headers) {
  return requestJson(`${baseUrl}/ops/v1/workbench`, {
    headers
  })
}

const baseUrl = process.env.VITE_API_BASE_URL

if (!baseUrl) {
  throw new Error('VITE_API_BASE_URL must explicitly target the isolated test backend')
}

const normalizedBaseUrl = baseUrl.replace(/\/+$/, '')
let url

try {
  url = new URL(normalizedBaseUrl)
} catch (error) {
  throw new Error(`VITE_API_BASE_URL invalid: ${error.message}`)
}

if (!['http:', 'https:'].includes(url.protocol)) {
  throw new Error('VITE_API_BASE_URL must use http or https')
}

if (!normalizedBaseUrl.endsWith('/api')) {
  throw new Error('VITE_API_BASE_URL must end with /api')
}

await assertIsolatedSmokeTarget(normalizedBaseUrl)

const customerToken = await login(normalizedBaseUrl, '13800000000', 'Passw0rd!')
const adminToken = await login(normalizedBaseUrl, '13900000000', 'Passw0rd!')
const mobileAdminToken = await login(normalizedBaseUrl, '13700000000', 'Passw0rd!')
const customerHeaders = { Authorization: `Bearer ${customerToken}` }
const adminHeaders = { Authorization: `Bearer ${adminToken}` }
const mobileAdminHeaders = { Authorization: `Bearer ${mobileAdminToken}` }

await cleanupCustomerOrders(normalizedBaseUrl, customerHeaders)
await cleanupOwnerCarTestArtifacts()
await cleanupPendingWithdrawals(normalizedBaseUrl, adminHeaders)
await cleanupPendingHostingApplications(normalizedBaseUrl, adminHeaders)
await cleanupPendingOwnerCarApplications(normalizedBaseUrl, adminHeaders)
await cleanupPendingSelfUseRequests(normalizedBaseUrl, adminHeaders)
await cleanupPendingCrowdfundingProjects(normalizedBaseUrl, adminHeaders)
await cleanupPendingCampsiteBookings(normalizedBaseUrl, adminHeaders)
await cleanupPendingTourBookings(normalizedBaseUrl, adminHeaders)
await assertOwnerCarSeedVisibility(normalizedBaseUrl, adminHeaders)

const profilePayload = await requestJson(`${normalizedBaseUrl}/v1/users/profile`, {
  headers: adminHeaders
})
if (profilePayload?.data?.phone !== '13900000000') {
  throw new Error('profile response missing seeded admin account')
}

const citiesPayload = await requestJson(`${normalizedBaseUrl}/v1/stores/cities`, {
  headers: adminHeaders
})
if (!Array.isArray(citiesPayload?.data) || citiesPayload.data.length === 0) {
  throw new Error('cities response missing seed data')
}

const storesPayload = await requestJson(`${normalizedBaseUrl}/v1/stores`, {
  headers: adminHeaders
})
if (!Array.isArray(storesPayload?.data) || storesPayload.data.length === 0) {
  throw new Error('stores response missing seed data')
}

const hostingModelId = await fetchFirstHostingModelId(normalizedBaseUrl)
if (!hostingModelId) {
  throw new Error('hosting model response missing seeded model')
}

const hostingApplicationPayload = await createHostingPurchaseApplication(
  normalizedBaseUrl,
  customerHeaders,
  hostingModelId
)

if (hostingApplicationPayload?.data?.status !== 'pending' || hostingApplicationPayload?.data?.source !== 'new_car_apply') {
  throw new Error('hosting application create response invalid')
}

const pendingHostingApplicationsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/purchase-applications?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)

const pendingHostingApplications = Array.isArray(pendingHostingApplicationsPayload?.data?.applications)
  ? pendingHostingApplicationsPayload.data.applications
  : []
const pendingHostingApplication = pendingHostingApplications.find((item) => item.id === hostingApplicationPayload.data.id)

if (!pendingHostingApplication) {
  throw new Error('admin hosting application list response missing pending application')
}

const reviewedHostingApplicationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/purchase-applications/${hostingApplicationPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'approve',
      remark: 'admin-console smoke approve hosting application'
    })
  }
)

if (
  reviewedHostingApplicationPayload?.data?.status !== 'approved' ||
  reviewedHostingApplicationPayload?.data?.reviewRemark !== 'admin-console smoke approve hosting application'
) {
  throw new Error('admin hosting application review response invalid')
}

const rejectedHostingApplicationPayload = await createHostingPurchaseApplication(
  normalizedBaseUrl,
  customerHeaders,
  hostingModelId
)

if (
  rejectedHostingApplicationPayload?.data?.status !== 'pending' ||
  rejectedHostingApplicationPayload?.data?.source !== 'new_car_apply'
) {
  throw new Error('rejected hosting application create response invalid')
}

const pendingRejectedHostingApplicationsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/purchase-applications?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const pendingRejectedHostingApplications = Array.isArray(pendingRejectedHostingApplicationsPayload?.data?.applications)
  ? pendingRejectedHostingApplicationsPayload.data.applications
  : []
const pendingRejectedHostingApplication = pendingRejectedHostingApplications.find(
  (item) => item.id === rejectedHostingApplicationPayload.data.id
)

if (!pendingRejectedHostingApplication) {
  throw new Error('admin hosting pending list missing rejected-case application')
}

const reviewedRejectedHostingApplicationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/purchase-applications/${rejectedHostingApplicationPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'reject',
      remark: 'admin-console smoke reject hosting application'
    })
  }
)

if (
  reviewedRejectedHostingApplicationPayload?.data?.status !== 'rejected' ||
  reviewedRejectedHostingApplicationPayload?.data?.reviewRemark !== 'admin-console smoke reject hosting application'
) {
  throw new Error('admin hosting reject review response invalid')
}

const rejectedHostingApplicationsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/purchase-applications?status=rejected&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const rejectedHostingApplications = Array.isArray(rejectedHostingApplicationsPayload?.data?.applications)
  ? rejectedHostingApplicationsPayload.data.applications
  : []
const rejectedHostingApplication = rejectedHostingApplications.find(
  (item) => item.id === rejectedHostingApplicationPayload.data.id
)

if (
  !rejectedHostingApplication ||
  rejectedHostingApplication.status !== 'rejected' ||
  rejectedHostingApplication.reviewRemark !== 'admin-console smoke reject hosting application'
) {
  throw new Error('admin hosting rejected list missing reviewed application')
}

const ownerCarApplicationPayload = await createHostingOwnerCarApplication(normalizedBaseUrl, customerHeaders)

if (
  ownerCarApplicationPayload?.data?.status !== 'pending' ||
  ownerCarApplicationPayload?.data?.cityId !== '330100' ||
  ownerCarApplicationPayload?.data?.storeId !== 'store_hz_001'
) {
  throw new Error('owner-car application create response invalid')
}

const pendingOwnerCarApplicationsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const pendingOwnerCarApplications = Array.isArray(pendingOwnerCarApplicationsPayload?.data?.applications)
  ? pendingOwnerCarApplicationsPayload.data.applications
  : []
const pendingOwnerCarApplication = pendingOwnerCarApplications.find((item) => item.id === ownerCarApplicationPayload.data.id)

if (!pendingOwnerCarApplication) {
  throw new Error('admin owner-car application list response missing pending application')
}

const reviewedOwnerCarApplicationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications/${ownerCarApplicationPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'approve',
      remark: 'admin-console smoke approve owner-car application'
    })
  }
)

if (
  reviewedOwnerCarApplicationPayload?.data?.status !== 'verify_pending' ||
  reviewedOwnerCarApplicationPayload?.data?.reviewRemark !== 'admin-console smoke approve owner-car application' ||
  !reviewedOwnerCarApplicationPayload?.data?.fulfillmentTaskId ||
  !reviewedOwnerCarApplicationPayload?.data?.fulfillmentTaskNo ||
  reviewedOwnerCarApplicationPayload?.data?.fulfillmentTaskStatus !== 'pending'
) {
  throw new Error('admin owner-car application review response invalid')
}

const verifyPendingOwnerCarApplications = await fetchOwnerCarApplicationsByStatus(
  normalizedBaseUrl,
  adminHeaders,
  'verify_pending'
)
const verifyPendingOwnerCarApplication = verifyPendingOwnerCarApplications.find(
  (item) => item.id === ownerCarApplicationPayload.data.id
)

if (
  !verifyPendingOwnerCarApplication ||
  verifyPendingOwnerCarApplication.fulfillmentTaskId !== reviewedOwnerCarApplicationPayload.data.fulfillmentTaskId ||
  verifyPendingOwnerCarApplication.fulfillmentTaskStatus !== 'pending'
) {
  throw new Error('admin owner-car verify-pending list missing reviewed application task linkage')
}

const ownerCarVerificationTaskId = reviewedOwnerCarApplicationPayload.data.fulfillmentTaskId
const ownerCarVehicle = await fetchOwnerCarVerificationVehicle(normalizedBaseUrl, adminHeaders, verifyPendingOwnerCarApplication)
const ownerCarLicenseAssetId = ownerCarApplicationPayload.data.licenseAssetId
const ownerCarPhotoAssetIds = ownerCarApplicationPayload.data.photoAssetIds

if (
  typeof ownerCarLicenseAssetId !== 'string' ||
  !ownerCarLicenseAssetId ||
  !Array.isArray(ownerCarPhotoAssetIds) ||
  ownerCarPhotoAssetIds.length < 2
) {
  throw new Error('owner-car application response missing private media asset IDs')
}

const completedOwnerCarVerificationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/fulfillment/tasks/${ownerCarVerificationTaskId}/status`,
  {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      status: 'completed',
      note: 'admin-console smoke owner-car verification completed',
      assetIntake: {
        vehicleId: ownerCarVehicle.vehicleId,
        licensePlate: ownerCarVehicle.licensePlate,
        imageAssetId: ownerCarPhotoAssetIds[0],
        photoAssetIds: ownerCarPhotoAssetIds,
        signatureAssetId: ownerCarLicenseAssetId,
        contractNo: `ADMIN-SMOKE-${ownerCarApplicationPayload.data.applicationNo}`,
        contractFileAssetId: ownerCarLicenseAssetId,
        contractSignedAt: '2026-05-25T10:00:00.000Z',
        contractStartDate: '2026-05-25',
        contractEndDate: '2029-05-24',
        revenueSharePercent: 65,
        insuranceStatus: 'valid',
        operationCertificateNo: `AC-OP-${ownerCarApplicationPayload.data.applicationNo}`
      },
      completionResult: {
        resultType: 'pc_admin_owner_car_verification',
        summary: 'admin-console smoke owner-car verification completed',
        mileage: 12600,
        checklist: [
          {
            code: 'exterior',
            passed: true,
            assetIds: ownerCarPhotoAssetIds
          },
          {
            code: 'vehicle_signature',
            passed: true,
            remark: 'Vehicle and signature checked by PC admin smoke'
          }
        ],
        assetIds: ownerCarPhotoAssetIds
      }
    })
  }
)

if (
  completedOwnerCarVerificationPayload?.data?.id !== ownerCarVerificationTaskId ||
  completedOwnerCarVerificationPayload?.data?.status?.code !== 'completed' ||
  completedOwnerCarVerificationPayload?.data?.completionResult?.assetIntake?.assetStatus !== 'onboarded'
) {
  throw new Error('admin owner-car verification completion response invalid')
}

const verifiedOwnerCarApplications = await fetchOwnerCarApplicationsByStatus(
  normalizedBaseUrl,
  adminHeaders,
  'verified'
)
const verifiedOwnerCarApplication = verifiedOwnerCarApplications.find(
  (item) => item.id === ownerCarApplicationPayload.data.id
)

if (
  !verifiedOwnerCarApplication ||
  verifiedOwnerCarApplication.fulfillmentTaskId !== ownerCarVerificationTaskId ||
  verifiedOwnerCarApplication.fulfillmentTaskStatus !== 'completed' ||
  verifiedOwnerCarApplication.assetStatus !== 'onboarded' ||
  verifiedOwnerCarApplication.contractNo !== `ADMIN-SMOKE-${ownerCarApplicationPayload.data.applicationNo}`
) {
  throw new Error('admin owner-car verified list missing onboarded PC completion result')
}

const rejectedOwnerCarApplicationPayload = await createHostingOwnerCarApplication(normalizedBaseUrl, customerHeaders)

if (
  rejectedOwnerCarApplicationPayload?.data?.status !== 'pending' ||
  rejectedOwnerCarApplicationPayload?.data?.cityId !== '330100' ||
  rejectedOwnerCarApplicationPayload?.data?.storeId !== 'store_hz_001'
) {
  throw new Error('rejected owner-car application create response invalid')
}

const pendingRejectedOwnerCarApplicationsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const pendingRejectedOwnerCarApplications = Array.isArray(
  pendingRejectedOwnerCarApplicationsPayload?.data?.applications
)
  ? pendingRejectedOwnerCarApplicationsPayload.data.applications
  : []
const pendingRejectedOwnerCarApplication = pendingRejectedOwnerCarApplications.find(
  (item) => item.id === rejectedOwnerCarApplicationPayload.data.id
)

if (!pendingRejectedOwnerCarApplication) {
  throw new Error('admin owner-car pending list missing rejected-case application')
}

const reviewedRejectedOwnerCarApplicationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications/${rejectedOwnerCarApplicationPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'reject',
      remark: 'admin-console smoke reject owner-car application'
    })
  }
)

if (
  reviewedRejectedOwnerCarApplicationPayload?.data?.status !== 'rejected' ||
  reviewedRejectedOwnerCarApplicationPayload?.data?.reviewRemark !== 'admin-console smoke reject owner-car application'
) {
  throw new Error('admin owner-car reject review response invalid')
}

const rejectedOwnerCarApplicationsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications?status=rejected&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const rejectedOwnerCarApplications = Array.isArray(rejectedOwnerCarApplicationsPayload?.data?.applications)
  ? rejectedOwnerCarApplicationsPayload.data.applications
  : []
const rejectedOwnerCarApplication = rejectedOwnerCarApplications.find(
  (item) => item.id === rejectedOwnerCarApplicationPayload.data.id
)

if (
  !rejectedOwnerCarApplication ||
  rejectedOwnerCarApplication.status !== 'rejected' ||
  rejectedOwnerCarApplication.reviewRemark !== 'admin-console smoke reject owner-car application'
) {
  throw new Error('admin owner-car rejected list missing reviewed application')
}

const selfUseVehicleSeed = await fetchAvailableSelfUseVehicleSeed(normalizedBaseUrl, customerHeaders)
const selfUseApplicationPayload = await createHostingSelfUseApplication(
  normalizedBaseUrl,
  customerHeaders,
  selfUseVehicleSeed
)

if (
  selfUseApplicationPayload?.data?.status !== 'pending' ||
  !selfUseApplicationPayload?.data?.applicationNo ||
  selfUseApplicationPayload?.data?.vehicleId !== selfUseVehicleSeed.vehicleId
) {
  throw new Error('self-use application create response invalid')
}

const pendingSelfUseRequestsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const pendingSelfUseRequests = Array.isArray(pendingSelfUseRequestsPayload?.data?.applications)
  ? pendingSelfUseRequestsPayload.data.applications
  : []
const pendingSelfUseRequest = pendingSelfUseRequests.find((item) => item.id === selfUseApplicationPayload.data.id)

if (
  !pendingSelfUseRequest ||
  pendingSelfUseRequest.applicationNo !== selfUseApplicationPayload.data.applicationNo ||
  pendingSelfUseRequest.applicant?.phone !== '13800000000'
) {
  throw new Error('admin self-use request list response missing pending application')
}

const reviewedSelfUseApplicationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/self-use-requests/${selfUseApplicationPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'approve',
      remark: 'admin-console smoke approve self-use application'
    })
  }
)

if (
  reviewedSelfUseApplicationPayload?.data?.status !== 'approved' ||
  reviewedSelfUseApplicationPayload?.data?.reviewRemark !== 'admin-console smoke approve self-use application' ||
  !reviewedSelfUseApplicationPayload?.data?.orderNo ||
  !reviewedSelfUseApplicationPayload?.data?.fulfillmentTaskId ||
  !reviewedSelfUseApplicationPayload?.data?.fulfillmentTaskNo
) {
  throw new Error('admin self-use request review response invalid')
}

const customerOrdersBeforeRejectedSelfUse = await fetchCustomerOrders(normalizedBaseUrl, customerHeaders)
const customerOrderIdsBeforeRejectedSelfUse = customerOrdersBeforeRejectedSelfUse
  .map((order) => order?.id)
  .filter(Boolean)
  .sort()
  .join(',')

const rejectedSelfUseVehicleSeed = await fetchAvailableSelfUseVehicleSeed(normalizedBaseUrl, customerHeaders)
const rejectedSelfUseApplicationPayload = await createHostingSelfUseApplication(
  normalizedBaseUrl,
  customerHeaders,
  rejectedSelfUseVehicleSeed
)

if (
  rejectedSelfUseApplicationPayload?.data?.status !== 'pending' ||
  !rejectedSelfUseApplicationPayload?.data?.applicationNo ||
  rejectedSelfUseApplicationPayload?.data?.vehicleId !== rejectedSelfUseVehicleSeed.vehicleId
) {
  throw new Error('rejected self-use application create response invalid')
}

const pendingRejectedSelfUseRequestsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const pendingRejectedSelfUseRequests = Array.isArray(pendingRejectedSelfUseRequestsPayload?.data?.applications)
  ? pendingRejectedSelfUseRequestsPayload.data.applications
  : []
const pendingRejectedSelfUseRequest = pendingRejectedSelfUseRequests.find(
  (item) => item.id === rejectedSelfUseApplicationPayload.data.id
)

if (
  !pendingRejectedSelfUseRequest ||
  pendingRejectedSelfUseRequest.applicationNo !== rejectedSelfUseApplicationPayload.data.applicationNo ||
  pendingRejectedSelfUseRequest.applicant?.phone !== '13800000000'
) {
  throw new Error('admin self-use pending list missing rejected-case application')
}

const reviewedRejectedSelfUseApplicationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/self-use-requests/${rejectedSelfUseApplicationPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'reject',
      remark: 'admin-console smoke reject self-use application'
    })
  }
)

if (
  reviewedRejectedSelfUseApplicationPayload?.data?.status !== 'rejected' ||
  reviewedRejectedSelfUseApplicationPayload?.data?.reviewRemark !== 'admin-console smoke reject self-use application' ||
  reviewedRejectedSelfUseApplicationPayload?.data?.orderId !== null ||
  reviewedRejectedSelfUseApplicationPayload?.data?.orderNo !== null ||
  reviewedRejectedSelfUseApplicationPayload?.data?.fulfillmentTaskId !== null ||
  reviewedRejectedSelfUseApplicationPayload?.data?.fulfillmentTaskNo !== null
) {
  throw new Error('admin self-use reject review response invalid')
}

const rejectedSelfUseRequestsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/self-use-requests?status=rejected&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const rejectedSelfUseRequests = Array.isArray(rejectedSelfUseRequestsPayload?.data?.applications)
  ? rejectedSelfUseRequestsPayload.data.applications
  : []
const rejectedSelfUseRequest = rejectedSelfUseRequests.find(
  (item) => item.id === rejectedSelfUseApplicationPayload.data.id
)

if (
  !rejectedSelfUseRequest ||
  rejectedSelfUseRequest.status !== 'rejected' ||
  rejectedSelfUseRequest.reviewRemark !== 'admin-console smoke reject self-use application'
) {
  throw new Error('admin self-use rejected list missing reviewed application')
}

const customerOrdersAfterRejectedSelfUse = await fetchCustomerOrders(normalizedBaseUrl, customerHeaders)
const customerOrderIdsAfterRejectedSelfUse = customerOrdersAfterRejectedSelfUse
  .map((order) => order?.id)
  .filter(Boolean)
  .sort()
  .join(',')

if (customerOrderIdsAfterRejectedSelfUse !== customerOrderIdsBeforeRejectedSelfUse) {
  throw new Error('admin self-use reject should not create a new order')
}

const crowdfundingModelId = await fetchFirstCrowdfundingModelId(normalizedBaseUrl)
if (!crowdfundingModelId) {
  throw new Error('crowdfunding model response missing seeded model')
}

const crowdfundingProjectPayload = await createCrowdfundingProject(
  normalizedBaseUrl,
  customerHeaders,
  crowdfundingModelId
)

if (crowdfundingProjectPayload?.data?.status !== 'pending') {
  throw new Error('crowdfunding project create response invalid')
}

const pendingCrowdfundingProjectsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/crowdfunding/projects?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)

const pendingCrowdfundingProjects = Array.isArray(pendingCrowdfundingProjectsPayload?.data?.projects)
  ? pendingCrowdfundingProjectsPayload.data.projects
  : []
const pendingCrowdfundingProject = pendingCrowdfundingProjects.find((item) => item.id === crowdfundingProjectPayload.data.id)

if (!pendingCrowdfundingProject) {
  throw new Error('admin crowdfunding project list response missing pending project')
}

const reviewedCrowdfundingProjectPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/crowdfunding/projects/${crowdfundingProjectPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'approve',
      remark: 'admin-console smoke approve crowdfunding project'
    })
  }
)

if (
  reviewedCrowdfundingProjectPayload?.data?.status !== 'funding' ||
  reviewedCrowdfundingProjectPayload?.data?.reviewRemark !== 'admin-console smoke approve crowdfunding project'
) {
  throw new Error('admin crowdfunding project review response invalid')
}

const campsiteSeed = await fetchFirstCampsiteSite(normalizedBaseUrl)
if (!campsiteSeed) {
  throw new Error('campsite response missing seeded campsite and site type')
}

const adminCampsitesPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/campsites`, {
  headers: adminHeaders
})
const adminCampsites = Array.isArray(adminCampsitesPayload?.data) ? adminCampsitesPayload.data : []
if (!adminCampsites.some((item) => item.id === campsiteSeed.campsiteId)) {
  throw new Error('admin campsite list response missing seeded campsite')
}

const campsiteContactName = `smoke-camp-${Date.now().toString().slice(-6)}`
const campsiteBookingPayload = await createCampsiteBooking(
  normalizedBaseUrl,
  customerHeaders,
  campsiteSeed.campsiteId,
  campsiteSeed.siteTypeId,
  campsiteContactName
)

if (
  !campsiteBookingPayload?.data?.orderNo ||
  campsiteBookingPayload?.data?.status !== 'pending_payment'
) {
  throw new Error('campsite booking create response invalid')
}

const adminCampsiteBookingsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/campsites/bookings?status=pending_payment&campsiteId=${campsiteSeed.campsiteId}&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)

const adminCampsiteBookings = Array.isArray(adminCampsiteBookingsPayload?.data?.bookings)
  ? adminCampsiteBookingsPayload.data.bookings
  : []
const pendingCampsiteBooking = adminCampsiteBookings.find((item) => item.orderNo === campsiteBookingPayload.data.orderNo)

if (!pendingCampsiteBooking || pendingCampsiteBooking.contactName !== campsiteContactName) {
  throw new Error('admin campsite booking list response missing pending campsite booking')
}

const tourSeed = await fetchFirstTourBatch(normalizedBaseUrl)
if (!tourSeed) {
  throw new Error('tour response missing seeded route and recruitable batch')
}

const adminToursPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/tours`, {
  headers: adminHeaders
})
const adminTours = Array.isArray(adminToursPayload?.data) ? adminToursPayload.data : []
if (!adminTours.some((item) => item.id === tourSeed.tourId)) {
  throw new Error('admin tour list response missing seeded route')
}

const tourContactName = `${ADMIN_TOUR_CONTACT_PREFIX}-${Date.now().toString().slice(-6)}`
const tourBookingPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/bookings`, {
  method: 'POST',
  headers: customerHeaders,
  body: JSON.stringify({
    tourId: tourSeed.tourId,
    batchId: tourSeed.batchId,
    adults: 1,
    children: 0,
    contactName: tourContactName,
    contactPhone: '13800000000',
    idCard: '330102199001011234',
    emergencyContact: 'admin-tour-emergency',
    emergencyPhone: '13900000000',
    insurancePlanId: 'basic',
    insurancePlanName: 'basic'
  })
})

if (!tourBookingPayload?.data?.orderNo || tourBookingPayload?.data?.status !== 'pending_payment') {
  throw new Error('tour booking create response invalid')
}

await expectOnlinePaymentUnavailable(
  `${normalizedBaseUrl}/v1/tours/bookings/${tourBookingPayload.data.orderNo}/payments`,
  {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      paymentMethod: 'wechat',
      amount: tourBookingPayload.data.totalPrice
    })
  }
)

const adminTourBookingsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/tours/bookings?status=pending_payment&tourId=${tourSeed.tourId}&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const adminTourBookings = Array.isArray(adminTourBookingsPayload?.data?.bookings)
  ? adminTourBookingsPayload.data.bookings
  : []
const pendingTourBooking = adminTourBookings.find((item) => item.orderNo === tourBookingPayload.data.orderNo)

if (
  !pendingTourBooking ||
  pendingTourBooking.contactName !== tourContactName ||
  !['unpaid', 'pending'].includes(pendingTourBooking.paymentStatus) ||
  pendingTourBooking.tourTitle !== tourSeed.tourTitle
) {
  throw new Error('admin tour booking list response missing pending tour booking')
}

  const walletSummaryPayload = await fetchWalletSummary(normalizedBaseUrl, customerHeaders)

  const availableWalletBalance = Number(walletSummaryPayload?.data?.balance ?? 0)
  const approvedWithdrawalAmount = 100
  const rejectedWithdrawalAmount = 100

  if (availableWalletBalance < approvedWithdrawalAmount + rejectedWithdrawalAmount) {
    throw new Error('wallet balance is insufficient for admin-console smoke withdrawal review')
  }

  const approvedWalletWithdrawalPayload = await requestJson(`${normalizedBaseUrl}/v1/wallet/withdraw`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      amount: approvedWithdrawalAmount,
      accountType: 'wechat',
      accountInfo: 'wechat-13800000000'
    })
  })

  if (!approvedWalletWithdrawalPayload?.data?.id || approvedWalletWithdrawalPayload?.data?.status !== 'pending') {
    throw new Error('approved wallet withdraw response invalid')
  }

  const adminApprovedWithdrawalListPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=20`,
    {
      headers: adminHeaders
    }
  )

  const pendingApprovedWithdrawal = Array.isArray(adminApprovedWithdrawalListPayload?.data?.withdrawals)
    ? adminApprovedWithdrawalListPayload.data.withdrawals.find((item) => item.id === approvedWalletWithdrawalPayload.data.id)
    : null

  if (!pendingApprovedWithdrawal) {
    throw new Error('admin withdrawal list response missing pending approved wallet withdrawal')
  }

  const approvedWithdrawalReviewPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/wallet/withdrawals/${approvedWalletWithdrawalPayload.data.id}/review`,
    {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'approve',
        secondConfirmText: WALLET_WITHDRAWAL_APPROVE_SECOND_CONFIRM_TEXT,
        remark: 'admin-console smoke approve wallet withdrawal'
      })
    }
  )

  if (
    approvedWithdrawalReviewPayload?.data?.status !== 'approved' ||
    approvedWithdrawalReviewPayload?.data?.restoredAmount !== 0
  ) {
    throw new Error('admin approved wallet withdrawal review response invalid')
  }

  const approvedWalletSummaryPayload = await fetchWalletSummary(normalizedBaseUrl, customerHeaders)
  if (
    approvedWalletSummaryPayload?.data?.balance !== availableWalletBalance - approvedWithdrawalAmount ||
    approvedWalletSummaryPayload?.data?.frozenAmount !== 0
  ) {
    throw new Error('approved wallet summary response invalid')
  }

  const approvedWalletTransactionsPayload = await fetchWalletTransactions(normalizedBaseUrl, customerHeaders)
  const approvedWithdrawalTransaction = Array.isArray(approvedWalletTransactionsPayload?.data?.list)
    ? approvedWalletTransactionsPayload.data.list.find(
        (item) =>
          item.relatedId === approvedWalletWithdrawalPayload.data.id &&
          item.source === 'WITHDRAWAL' &&
          item.status === 'success'
      )
    : null

  if (!approvedWithdrawalTransaction) {
    throw new Error('approved wallet transaction response missing successful withdrawal record')
  }

  const rejectedWalletWithdrawalPayload = await requestJson(`${normalizedBaseUrl}/v1/wallet/withdraw`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      amount: rejectedWithdrawalAmount,
      accountType: 'wechat',
      accountInfo: 'wechat-13800000000'
    })
  })

  if (!rejectedWalletWithdrawalPayload?.data?.id || rejectedWalletWithdrawalPayload?.data?.status !== 'pending') {
    throw new Error('rejected wallet withdraw response invalid')
  }

  const adminRejectedWithdrawalListPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=20`,
    {
      headers: adminHeaders
    }
  )

  const pendingRejectedWithdrawal = Array.isArray(adminRejectedWithdrawalListPayload?.data?.withdrawals)
    ? adminRejectedWithdrawalListPayload.data.withdrawals.find((item) => item.id === rejectedWalletWithdrawalPayload.data.id)
    : null

  if (!pendingRejectedWithdrawal) {
    throw new Error('admin withdrawal list response missing pending rejected wallet withdrawal')
  }

  const rejectedWithdrawalPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/wallet/withdrawals/${rejectedWalletWithdrawalPayload.data.id}/review`,
    {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT,
        remark: 'admin-console smoke reject wallet withdrawal'
      })
    }
  )

  if (
    rejectedWithdrawalPayload?.data?.status !== 'rejected' ||
    rejectedWithdrawalPayload?.data?.restoredAmount !== rejectedWithdrawalAmount
  ) {
    throw new Error('admin rejected wallet withdrawal review response invalid')
  }

const { orderId, orderNo } = await createCustomerOrder(normalizedBaseUrl, customerHeaders, 5)

const approvedProofOrder = await createCustomerOrder(normalizedBaseUrl, customerHeaders, 9)
const approvedProofSubmission = await submitTransferProof({
  baseUrl: normalizedBaseUrl,
  authorization: customerHeaders.Authorization,
  orderNo: approvedProofOrder.orderNo,
  remark: 'admin-console smoke approved transfer proof',
  filename: 'admin-console-smoke-approved-proof.png',
  pngBytes: VALID_PNG
})
const approvedProofReviewPayload = await reviewOrderTransferProof(
  normalizedBaseUrl,
  adminHeaders,
  approvedProofOrder.orderNo,
  'approve',
  'admin-console smoke approve transfer proof'
)

if (
  approvedProofReviewPayload?.data?.paymentStatus !== 'success' ||
  approvedProofReviewPayload?.data?.orderStatus !== 'paid' ||
  approvedProofReviewPayload?.data?.fulfillmentTaskId !== null ||
  approvedProofReviewPayload?.data?.fulfillmentTaskNo !== null
) {
  throw new Error('approved transfer proof review response invalid')
}

const approvedProofDetailPayload = await fetchOrderDetail(normalizedBaseUrl, adminHeaders, approvedProofOrder.orderNo)

  if (
    approvedProofDetailPayload?.data?.orderNo !== approvedProofOrder.orderNo ||
    getOrderStatusCode(approvedProofDetailPayload?.data) !== 'paid' ||
    approvedProofDetailPayload?.data?.paymentSummary?.paymentStatus !== 'success' ||
  approvedProofDetailPayload?.data?.paymentSummary?.reviewStatus !== 'approved' ||
  approvedProofDetailPayload?.data?.paymentSummary?.reviewRemark !== 'admin-console smoke approve transfer proof' ||
  approvedProofDetailPayload?.data?.latestTransferProofReviewStatus !== 'approved' ||
  approvedProofDetailPayload?.data?.transferProofs?.[0]?.reviewStatus !== 'approved'
  ) {
    throw new Error('approved transfer proof order detail response invalid')
  }

  const approvedProofDecisionPayload = await reviewAdminOrderDecision(
    normalizedBaseUrl,
    adminHeaders,
    approvedProofOrder.orderNo,
    'approve'
  )
  const approvedProofTaskId = approvedProofDecisionPayload?.data?.fulfillmentTaskId
  const approvedProofTaskNo = approvedProofDecisionPayload?.data?.fulfillmentTaskNo

  if (
    approvedProofDecisionPayload?.data?.status !== 'confirmed' ||
    approvedProofDecisionPayload?.data?.fulfillmentTaskCreated !== true ||
    !approvedProofTaskId ||
    !approvedProofTaskNo
  ) {
    throw new Error('approved transfer proof order decision response invalid')
  }

  const assigneePayload = await fetchFulfillmentAssignees(normalizedBaseUrl, adminHeaders)
  const mobileAdminAssignee = Array.isArray(assigneePayload?.data)
    ? assigneePayload.data.find((item) => item.phone === '13700000000')
    : null

  if (!mobileAdminAssignee?.id) {
    throw new Error('fulfillment assignee response missing seeded mobile admin')
  }

  const assignedApprovedProofTaskPayload = await assignFulfillmentTask(
    normalizedBaseUrl,
    adminHeaders,
    approvedProofTaskId,
    mobileAdminAssignee.id,
    formatDate(12, '18')
  )

  if (
    assignedApprovedProofTaskPayload?.data?.id !== approvedProofTaskId ||
    assignedApprovedProofTaskPayload?.data?.assigneeId !== mobileAdminAssignee.id ||
    assignedApprovedProofTaskPayload?.data?.status?.code !== 'pending'
  ) {
    throw new Error('approved transfer proof task assign response invalid')
  }

  const adminWorkbenchPayload = await fetchAdminWorkbench(normalizedBaseUrl, adminHeaders)
  assertAdminWorkbenchSummary(adminWorkbenchPayload, 'assigned approved transfer proof')
  const adminWorkbenchTask = findRecentTask(adminWorkbenchPayload, approvedProofTaskId)

  if (
    !adminWorkbenchTask ||
    adminWorkbenchTask.orderNo !== approvedProofOrder.orderNo ||
    adminWorkbenchTask.taskType !== 'pickup' ||
    adminWorkbenchTask.assigneeId !== mobileAdminAssignee.id ||
    getTaskStatusCode(adminWorkbenchTask) !== 'pending'
  ) {
    throw new Error('admin workbench response missing assigned approved transfer proof pickup task')
  }

  const opsWorkbenchPayload = await fetchOpsWorkbench(normalizedBaseUrl, mobileAdminHeaders)
  const assignedApprovedProofTask = Array.isArray(opsWorkbenchPayload?.data?.recentTasks)
    ? opsWorkbenchPayload.data.recentTasks.find(
        (task) =>
          task.id === approvedProofTaskId &&
          task.orderNo === approvedProofOrder.orderNo &&
          task.taskType === 'pickup'
      )
    : null

  if (!assignedApprovedProofTask) {
    throw new Error('ops workbench response missing assigned approved transfer proof pickup task')
  }

const rejectedProofOrder = await createCustomerOrder(normalizedBaseUrl, customerHeaders, 13)
const rejectedProofSubmission = await submitTransferProof({
  baseUrl: normalizedBaseUrl,
  authorization: customerHeaders.Authorization,
  orderNo: rejectedProofOrder.orderNo,
  remark: 'admin-console smoke rejected transfer proof',
  filename: 'admin-console-smoke-rejected-proof.png',
  pngBytes: VALID_PNG
})
const rejectedProofReviewRemark = 'admin-console smoke reject mismatch'
const rejectedProofReviewPayload = await reviewOrderTransferProof(
  normalizedBaseUrl,
  adminHeaders,
  rejectedProofOrder.orderNo,
  'reject',
  rejectedProofReviewRemark
)

if (
  rejectedProofReviewPayload?.data?.paymentStatus !== 'failed' ||
  rejectedProofReviewPayload?.data?.orderStatus !== 'pending'
) {
  throw new Error('rejected transfer proof review response invalid')
}

const rejectedProofDetailPayload = await fetchOrderDetail(normalizedBaseUrl, adminHeaders, rejectedProofOrder.orderNo)

if (
  rejectedProofDetailPayload?.data?.orderNo !== rejectedProofOrder.orderNo ||
  getOrderStatusCode(rejectedProofDetailPayload?.data) !== 'pending' ||
  rejectedProofDetailPayload?.data?.paymentSummary?.paymentStatus !== 'failed' ||
  rejectedProofDetailPayload?.data?.paymentSummary?.reviewStatus !== 'rejected' ||
  rejectedProofDetailPayload?.data?.paymentSummary?.reviewRemark !== rejectedProofReviewRemark ||
  rejectedProofDetailPayload?.data?.latestTransferProofReviewStatus !== 'rejected' ||
  rejectedProofDetailPayload?.data?.latestTransferProofReviewRemark !== rejectedProofReviewRemark ||
  rejectedProofDetailPayload?.data?.transferProofs?.[0]?.reviewStatus !== 'rejected'
) {
  throw new Error('rejected transfer proof order detail response invalid')
}

const resubmittedProofSubmission = await submitTransferProof({
  baseUrl: normalizedBaseUrl,
  authorization: customerHeaders.Authorization,
  orderNo: rejectedProofOrder.orderNo,
  remark: 'admin-console smoke resubmitted transfer proof',
  filename: 'admin-console-smoke-resubmitted-proof.png',
  pngBytes: VALID_PNG
})

if (
  resubmittedProofSubmission?.payload?.data?.status !== 'submitted' ||
  resubmittedProofSubmission?.payload?.data?.paymentNo === rejectedProofSubmission?.payload?.data?.paymentNo
) {
  throw new Error('resubmitted transfer proof response invalid')
}

const resubmittedProofDetailPayload = await fetchOrderDetail(normalizedBaseUrl, adminHeaders, rejectedProofOrder.orderNo)

if (
  getOrderStatusCode(resubmittedProofDetailPayload?.data) !== 'paid' ||
  resubmittedProofDetailPayload?.data?.paymentSummary?.paymentStatus !== 'pending' ||
  resubmittedProofDetailPayload?.data?.paymentSummary?.reviewStatus !== 'pending' ||
  resubmittedProofDetailPayload?.data?.latestTransferProofReviewStatus !== 'pending' ||
  resubmittedProofDetailPayload?.data?.latestTransferProofReviewRemark !== null ||
  !Array.isArray(resubmittedProofDetailPayload?.data?.transferProofs) ||
  resubmittedProofDetailPayload.data.transferProofs.length < 2 ||
  resubmittedProofDetailPayload.data.transferProofs[0]?.reviewStatus !== 'pending' ||
  resubmittedProofDetailPayload.data.transferProofs[1]?.reviewStatus !== 'rejected'
) {
  throw new Error('resubmitted transfer proof order detail response invalid')
}

const approvedResubmittedProofReviewPayload = await reviewOrderTransferProof(
  normalizedBaseUrl,
  adminHeaders,
  rejectedProofOrder.orderNo,
  'approve',
  'admin-console smoke resubmitted approve'
)

if (
  approvedResubmittedProofReviewPayload?.data?.paymentStatus !== 'success' ||
  approvedResubmittedProofReviewPayload?.data?.orderStatus !== 'paid' ||
  approvedResubmittedProofReviewPayload?.data?.fulfillmentTaskId !== null ||
  approvedResubmittedProofReviewPayload?.data?.fulfillmentTaskNo !== null
) {
  throw new Error('resubmitted transfer proof approve response invalid')
}

const approvedResubmittedProofDetailPayload = await fetchOrderDetail(
  normalizedBaseUrl,
  adminHeaders,
  rejectedProofOrder.orderNo
)

if (
  getOrderStatusCode(approvedResubmittedProofDetailPayload?.data) !== 'paid' ||
  approvedResubmittedProofDetailPayload?.data?.paymentSummary?.paymentStatus !== 'success' ||
  approvedResubmittedProofDetailPayload?.data?.paymentSummary?.reviewStatus !== 'approved' ||
  approvedResubmittedProofDetailPayload?.data?.paymentSummary?.reviewRemark !==
    'admin-console smoke resubmitted approve' ||
  approvedResubmittedProofDetailPayload?.data?.latestTransferProofReviewStatus !== 'approved' ||
  approvedResubmittedProofDetailPayload?.data?.latestTransferProofReviewRemark !==
    'admin-console smoke resubmitted approve' ||
  approvedResubmittedProofDetailPayload?.data?.transferProofs?.[0]?.reviewStatus !== 'approved' ||
  approvedResubmittedProofDetailPayload?.data?.transferProofs?.[1]?.reviewStatus !== 'rejected'
) {
  throw new Error('approved resubmitted transfer proof order detail response invalid')
}

const approvedResubmittedProofDecisionPayload = await reviewAdminOrderDecision(
  normalizedBaseUrl,
  adminHeaders,
  rejectedProofOrder.orderNo,
  'approve'
)
const approvedResubmittedProofTaskNo = approvedResubmittedProofDecisionPayload?.data?.fulfillmentTaskNo

if (
  approvedResubmittedProofDecisionPayload?.data?.status !== 'confirmed' ||
  approvedResubmittedProofDecisionPayload?.data?.fulfillmentTaskCreated !== true ||
  !approvedResubmittedProofDecisionPayload?.data?.fulfillmentTaskId ||
  !approvedResubmittedProofTaskNo
) {
  throw new Error('approved resubmitted transfer proof order decision response invalid')
}

const ordersPayload = await requestJson(`${normalizedBaseUrl}/v1/orders?page=1&pageSize=50`, {
  headers: adminHeaders
})
const orders = Array.isArray(ordersPayload?.data?.orders) ? ordersPayload.data.orders : []

if (
  !orders.some((order) => order.orderNo === orderNo) ||
  !orders.some(
    (order) =>
      order.orderNo === approvedProofOrder.orderNo &&
      order.transferProofCount > 0 &&
      order.latestTransferProofReviewStatus === 'approved'
  ) ||
  !orders.some(
    (order) =>
      order.orderNo === rejectedProofOrder.orderNo &&
      order.transferProofCount >= 2 &&
      order.latestTransferProofReviewStatus === 'approved'
  )
) {
  throw new Error('admin order list response missing transfer proof review summaries')
}

if (
  !Array.isArray(approvedResubmittedProofDetailPayload?.data?.transferProofs) ||
  approvedResubmittedProofDetailPayload.data.transferProofs.length < 2
) {
  throw new Error('admin order detail response missing resubmitted transfer proof history')
}

const statusesPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/statuses`, {
  headers: adminHeaders
})
const statuses = Array.isArray(statusesPayload?.data) ? statusesPayload.data : []
if (!statuses.some((item) => item.code === 'ready')) {
  throw new Error('order statuses response missing canonical ready status')
}

const cancelPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${orderId}/cancel`, {
  method: 'POST',
  headers: adminHeaders,
  body: JSON.stringify({ reason: 'admin-console smoke cancel' })
})
if (cancelPayload?.data?.status !== 'cancelled') {
  throw new Error('admin cancel response invalid')
}

const deletePayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${orderId}`, {
  method: 'DELETE',
  headers: adminHeaders
})
if (deletePayload?.data?.success !== true) {
  throw new Error('admin delete response invalid')
}

await cleanupCustomerOrders(normalizedBaseUrl, customerHeaders)
await cleanupPendingWithdrawals(normalizedBaseUrl, adminHeaders)
await cleanupPendingHostingApplications(normalizedBaseUrl, adminHeaders)
await cleanupPendingOwnerCarApplications(normalizedBaseUrl, adminHeaders)
await cleanupOwnerCarTestArtifacts()
await cleanupPendingSelfUseRequests(normalizedBaseUrl, adminHeaders)
await cleanupPendingCrowdfundingProjects(normalizedBaseUrl, adminHeaders)
await cleanupPendingCampsiteBookings(normalizedBaseUrl, adminHeaders)
await cleanupPendingTourBookings(normalizedBaseUrl, adminHeaders)

console.log(
  JSON.stringify(
    {
      baseUrl: normalizedBaseUrl,
      profilePhone: profilePayload.data.phone,
      cityCount: citiesPayload.data.length,
      storeCount: storesPayload.data.length,
      hostingApplicationNo: hostingApplicationPayload.data.applicationNo,
      hostingReviewStatus: reviewedHostingApplicationPayload.data.status,
      rejectedHostingApplicationNo: rejectedHostingApplicationPayload.data.applicationNo,
      rejectedHostingReviewStatus: reviewedRejectedHostingApplicationPayload.data.status,
      ownerCarApplicationNo: ownerCarApplicationPayload.data.applicationNo,
      ownerCarReviewStatus: reviewedOwnerCarApplicationPayload.data.status,
      ownerCarVerifyTaskNo: reviewedOwnerCarApplicationPayload.data.fulfillmentTaskNo,
      ownerCarVerifiedStatus: verifiedOwnerCarApplication.status,
      ownerCarVerifiedAssetStatus: verifiedOwnerCarApplication.assetStatus,
      rejectedOwnerCarApplicationNo: rejectedOwnerCarApplicationPayload.data.applicationNo,
      rejectedOwnerCarReviewStatus: reviewedRejectedOwnerCarApplicationPayload.data.status,
      ownerCarSeedPendingNo: OWNER_CAR_SEED_CASES.pending.applicationNo,
      ownerCarSeedVerifyPendingTaskNo: OWNER_CAR_SEED_CASES.verifyPending.fulfillmentTaskNo,
      ownerCarSeedVerifiedTaskNo: OWNER_CAR_SEED_CASES.verified.fulfillmentTaskNo,
      selfUseApplicationNo: selfUseApplicationPayload.data.applicationNo,
      selfUseReviewStatus: reviewedSelfUseApplicationPayload.data.status,
      selfUseOrderNo: reviewedSelfUseApplicationPayload.data.orderNo,
      selfUseFulfillmentTaskNo: reviewedSelfUseApplicationPayload.data.fulfillmentTaskNo,
      rejectedSelfUseApplicationNo: rejectedSelfUseApplicationPayload.data.applicationNo,
      rejectedSelfUseReviewStatus: reviewedRejectedSelfUseApplicationPayload.data.status,
      crowdfundingProjectNo: crowdfundingProjectPayload.data.projectNo,
      crowdfundingReviewStatus: reviewedCrowdfundingProjectPayload.data.status,
      campsiteCount: adminCampsites.length,
      campsiteBookingOrderNo: campsiteBookingPayload.data.orderNo,
      campsiteBookingStatus: pendingCampsiteBooking.status,
      tourId: tourSeed.tourId,
      tourBookingNo: tourBookingPayload.data.orderNo,
      onlinePaymentAvailable: false,
      tourPaymentStatus: tourPaymentStatusPayload.data.status,
      adminVisibleTourBookings: adminTourBookings.length,
      orderNo,
        approvedProofOrderNo: approvedProofOrder.orderNo,
        approvedProofPaymentNo: approvedProofSubmission.payload.data.paymentNo,
        approvedProofTaskNo,
        approvedProofTaskAssigneePhone: mobileAdminAssignee.phone,
        adminWorkbenchPending: adminWorkbenchPayload.data.summary.pending,
        adminWorkbenchUnassigned: adminWorkbenchPayload.data.summary.unassigned,
        adminWorkbenchRecentTaskNo: adminWorkbenchTask.taskNo,
        rejectedProofOrderNo: rejectedProofOrder.orderNo,
        rejectedProofPaymentNo: rejectedProofSubmission.payload.data.paymentNo,
        rejectedProofReviewStatus: rejectedProofDetailPayload.data.paymentSummary.reviewStatus,
        resubmittedProofPaymentNo: resubmittedProofSubmission.payload.data.paymentNo,
        resubmittedProofTaskNo: approvedResubmittedProofTaskNo,
        approvedWalletWithdrawalNo: approvedWalletWithdrawalPayload.data.withdrawalNo,
        rejectedWalletWithdrawalNo: rejectedWalletWithdrawalPayload.data.withdrawalNo,
        approvedProofAssetId: approvedProofSubmission.proofAssetId,
        rejectedProofAssetId: rejectedProofSubmission.proofAssetId,
        resubmittedProofAssetId: resubmittedProofSubmission.proofAssetId,
        adminVisibleOrders: orders.length
    },
    null,
    2
  )
)
