import fs from 'node:fs'
import path from 'node:path'
import { runWithCleanup } from './real-api-smoke-lib.mjs'

function parseEnvFile(filePath) {
  const env = {}
  const source = fs.readFileSync(filePath, 'utf8')

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    const separatorIndex = line.indexOf('=')
    if (separatorIndex === -1) {
      continue
    }

    const key = line.slice(0, separatorIndex).trim()
    const value = line.slice(separatorIndex + 1).trim()
    env[key] = value
  }

  return env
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

  if (!response.ok) {
    const message = payload?.message ?? `request failed: ${response.status}`
    throw new Error(message)
  }

  return payload
}

async function uploadAsset(baseUrl, headers, url, filename, content, extraFormData = {}) {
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

async function uploadTransferProofFile(baseUrl, headers) {
  return uploadAsset(
    baseUrl,
    headers,
    '/v1/payments/transfer-proof/upload',
    'miniprogram-smoke-proof.txt',
    'miniprogram smoke transfer proof'
  )
}

function getOrderStatusCode(order) {
  if (typeof order?.status === 'string') {
    return order.status
  }

  return order?.status?.code ?? ''
}

const MINIPROGRAM_TOUR_CONTACT_PREFIX = 'miniprogram-tour-smoke'
const WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT = '确认驳回提现审核'

async function cleanupOrders(baseUrl, headers) {
  const ordersPayload = await requestJson(`${baseUrl}/v1/orders?visibility=visible&page=1&pageSize=50`, {
    headers
  })

  const orders = Array.isArray(ordersPayload?.data?.orders) ? ordersPayload.data.orders : []

  for (const order of orders) {
    const status = getOrderStatusCode(order)

    if (['pending', 'paid', 'confirmed', 'ready'].includes(status)) {
      await requestJson(`${baseUrl}/v1/orders/${order.id}/cancel`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ reason: 'smoke cleanup' })
      })
    }

    if (['cancelled', 'completed', 'refunded'].includes(status) || ['pending', 'paid', 'confirmed', 'ready'].includes(status)) {
      await requestJson(`${baseUrl}/v1/orders/${order.id}/hide`, {
        method: 'POST',
        headers
      }).catch(() => null)
    }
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
        remark: 'miniprogram smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingHostingApplications(baseUrl, adminHeaders) {
  const pendingPayload = await requestJson(`${baseUrl}/admin/v1/hosting/purchase-applications?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(pendingPayload?.data?.applications) ? pendingPayload.data.applications : []

  for (const application of applications) {
    if (application?.contactPhone !== '13800000000') {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/purchase-applications/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'miniprogram smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingOwnerCarApplications(baseUrl, adminHeaders) {
  const pendingPayload = await requestJson(`${baseUrl}/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(pendingPayload?.data?.applications) ? pendingPayload.data.applications : []

  for (const application of applications) {
    if (application?.phone !== '13800000000') {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/owner-car-applications/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'miniprogram smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingSelfUseRequests(baseUrl, adminHeaders) {
  const pendingPayload = await requestJson(`${baseUrl}/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(pendingPayload?.data?.applications) ? pendingPayload.data.applications : []

  for (const application of applications) {
    if (application?.applicant?.phone !== '13800000000') {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/self-use-requests/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'miniprogram smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingCrowdfundingProjects(baseUrl, adminHeaders) {
  const pendingPayload = await requestJson(`${baseUrl}/admin/v1/crowdfunding/projects?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const projects = Array.isArray(pendingPayload?.data?.projects) ? pendingPayload.data.projects : []

  for (const project of projects) {
    if (!String(project?.title ?? '').startsWith('miniprogram smoke crowdfunding')) {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/crowdfunding/projects/${project.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'miniprogram smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingTourBookings(baseUrl, adminHeaders, contactPrefix = MINIPROGRAM_TOUR_CONTACT_PREFIX) {
  const pendingPayload = await requestJson(`${baseUrl}/admin/v1/tours/bookings?status=pending_payment&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const bookings = Array.isArray(pendingPayload?.data?.bookings) ? pendingPayload.data.bookings : []

  for (const booking of bookings) {
    if (!String(booking?.contactName ?? '').startsWith(contactPrefix)) {
      continue
    }

    await requestJson(`${baseUrl}/v1/tours/bookings/${booking.orderNo}/cancel`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        reason: 'miniprogram smoke cleanup cancel'
      })
    }).catch(() => null)
  }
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

async function isBackendReady(origin) {
  try {
    const response = await fetch(`${origin}/ready`)
    return response.ok
  } catch {
    return false
  }
}

async function login(baseUrl, phone) {
  const payload = await requestJson(`${baseUrl}/v1/auth/login`, {
    method: 'POST',
    body: JSON.stringify({
      phone,
      password: 'Passw0rd!'
    })
  })

  const token = payload?.data?.token
  if (!token) {
    throw new Error(`login response missing token for ${phone}`)
  }

  return token
}

const root = process.cwd()
const envPath = path.join(root, '.env')
const env = parseEnvFile(envPath)
const baseUrl = process.env.VITE_API_BASE_URL ?? env.VITE_API_BASE_URL

if (!baseUrl) {
  throw new Error('VITE_API_BASE_URL missing in miniprogram/.env')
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

const requireRealApi = process.env.MINIPROGRAM_REQUIRE_REAL_API === '1'
const ready = await isBackendReady(url.origin)

if (!ready) {
  if (requireRealApi) {
    throw new Error(`backend not ready at ${url.origin}/ready`)
  }

  console.log(
    JSON.stringify(
      {
        skipped: true,
        reason: 'backend-not-ready',
        readyUrl: `${url.origin}/ready`
      },
      null,
      2
    )
  )
  process.exit(0)
}

const token = await login(normalizedBaseUrl, '13800000000')
const adminToken = await login(normalizedBaseUrl, '13900000000')
const authHeaders = {
  Authorization: `Bearer ${token}`
}
const adminHeaders = {
  Authorization: `Bearer ${adminToken}`
}

const summary = await runWithCleanup({
  cleanup: async () => {
    await cleanupOrders(normalizedBaseUrl, authHeaders)
    await cleanupPendingWithdrawals(normalizedBaseUrl, adminHeaders)
    await cleanupPendingHostingApplications(normalizedBaseUrl, adminHeaders)
    await cleanupPendingOwnerCarApplications(normalizedBaseUrl, adminHeaders)
    await cleanupPendingSelfUseRequests(normalizedBaseUrl, adminHeaders)
    await cleanupPendingCrowdfundingProjects(normalizedBaseUrl, adminHeaders)
    await cleanupPendingTourBookings(normalizedBaseUrl, adminHeaders)
  },
  run: async () => {
const profilePayload = await requestJson(`${normalizedBaseUrl}/v1/users/profile`, {
  headers: authHeaders
})

if (profilePayload?.data?.phone !== '13800000000') {
  throw new Error('profile response missing seeded customer account')
}

const citiesPayload = await requestJson(`${normalizedBaseUrl}/v1/stores/cities`)
if (!Array.isArray(citiesPayload?.data) || citiesPayload.data.length === 0) {
  throw new Error('cities response missing seed data')
}

const storesPayload = await requestJson(`${normalizedBaseUrl}/v1/stores?cityId=330100`)
const stores = storesPayload?.data ?? []
if (!Array.isArray(stores) || stores.length === 0) {
  throw new Error('stores response missing Hangzhou seed data')
}

const hostingModelsPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/models/popular`)
const hostingModels = Array.isArray(hostingModelsPayload?.data) ? hostingModelsPayload.data : []
const hostingModel = hostingModels[0]

if (!hostingModel?.id) {
  throw new Error('hosting model list response missing seeded model')
}

const hostingModelDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/models/${hostingModel.id}`)
if (
  hostingModelDetailPayload?.data?.id !== hostingModel.id ||
  !Array.isArray(hostingModelDetailPayload?.data?.images) ||
  typeof hostingModelDetailPayload?.data?.hostingInfo?.minMonthlyIncome !== 'number'
) {
  throw new Error('hosting model detail response invalid')
}

const hostingApplicationPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/new-car/apply`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    modelId: hostingModel.id,
    name: '小程序购车托管用户',
    phone: '13800000000',
    city: '杭州',
    purchaseMethod: 'loan',
    budget: 28.5,
    remark: 'miniprogram smoke hosting application'
  })
})

if (
  hostingApplicationPayload?.data?.status !== 'pending' ||
  hostingApplicationPayload?.data?.source !== 'new_car_apply' ||
  hostingApplicationPayload?.data?.modelId !== hostingModel.id
) {
  throw new Error('hosting new-car application response invalid')
}

const hostingBookingPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/models/booking`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    modelId: hostingModel.id,
    name: '小程序车型预约用户',
    phone: '13800000000',
    city: '杭州',
    remark: 'miniprogram smoke hosting booking'
  })
})

if (
  hostingBookingPayload?.data?.status !== 'pending' ||
  hostingBookingPayload?.data?.source !== 'model_booking' ||
  hostingBookingPayload?.data?.city !== '杭州'
) {
  throw new Error('hosting model booking response invalid')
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

if (
  !pendingHostingApplications.some((item) => item.id === hostingApplicationPayload.data.id) ||
  !pendingHostingApplications.some((item) => item.id === hostingBookingPayload.data.id)
) {
  throw new Error('admin hosting pending list missing miniprogram applications')
}

const hostingOwnerCarStoresPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/stores?cityId=330100`)
const hostingOwnerCarStores = Array.isArray(hostingOwnerCarStoresPayload?.data) ? hostingOwnerCarStoresPayload.data : []
const hostingOwnerCarStore = hostingOwnerCarStores.find((item) => item.id === 'store_hz_001')

if (!hostingOwnerCarStore?.id || hostingOwnerCarStore.cityId !== '330100') {
  throw new Error('hosting owner-car stores response missing Hangzhou seed store')
}

const ownerCarLicenseUrl = await uploadAsset(
  normalizedBaseUrl,
  authHeaders,
  '/v1/upload/driver-license',
  'miniprogram-owner-car-license.txt',
  'miniprogram smoke owner car license',
  { side: 'front' }
)
const ownerCarPhoto1 = await uploadAsset(
  normalizedBaseUrl,
  authHeaders,
  '/v1/community/upload/image',
  'miniprogram-owner-car-photo-1.txt',
  'miniprogram smoke owner car photo 1'
)
const ownerCarPhoto2 = await uploadAsset(
  normalizedBaseUrl,
  authHeaders,
  '/v1/community/upload/image',
  'miniprogram-owner-car-photo-2.txt',
  'miniprogram smoke owner car photo 2'
)

const ownerCarApplicationPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/old-car/apply`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    licenseImage: ownerCarLicenseUrl,
    photos: [ownerCarPhoto1, ownerCarPhoto2],
    ownerName: '小程序自有车托管用户',
    phone: '13800000000',
    cityId: '330100',
    storeId: 'store_hz_001'
  })
})

if (
  ownerCarApplicationPayload?.data?.status !== 'pending' ||
  ownerCarApplicationPayload?.data?.phone !== '13800000000' ||
  ownerCarApplicationPayload?.data?.cityId !== '330100' ||
  ownerCarApplicationPayload?.data?.storeId !== 'store_hz_001' ||
  ownerCarApplicationPayload?.data?.applicant?.phone !== '13800000000'
) {
  throw new Error('owner-car application response invalid')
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

if (!pendingOwnerCarApplications.some((item) => item.id === ownerCarApplicationPayload.data.id)) {
  throw new Error('admin owner-car pending list missing miniprogram application')
}

const selfUseVehicleSeed = await fetchAvailableSelfUseVehicleSeed(normalizedBaseUrl, authHeaders)
const selfUseApplicationPayload = await createHostingSelfUseApplication(
  normalizedBaseUrl,
  authHeaders,
  selfUseVehicleSeed
)

if (
  selfUseApplicationPayload?.data?.status !== 'pending' ||
  !selfUseApplicationPayload?.data?.id ||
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
  throw new Error('admin self-use pending list missing miniprogram application')
}

const reviewedSelfUseApplicationPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/hosting/self-use-requests/${selfUseApplicationPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'approve',
      remark: 'miniprogram smoke approve self-use application'
    })
  }
)

if (
  reviewedSelfUseApplicationPayload?.data?.status !== 'approved' ||
  reviewedSelfUseApplicationPayload?.data?.reviewRemark !== 'miniprogram smoke approve self-use application' ||
  reviewedSelfUseApplicationPayload?.data?.orderStatus !== 'ready' ||
  !reviewedSelfUseApplicationPayload?.data?.orderNo ||
  !reviewedSelfUseApplicationPayload?.data?.fulfillmentTaskId ||
  !reviewedSelfUseApplicationPayload?.data?.fulfillmentTaskNo
) {
  throw new Error('admin self-use review response invalid')
}

const selfUseOrderDetailPayload = await requestJson(
  `${normalizedBaseUrl}/v1/orders/${encodeURIComponent(reviewedSelfUseApplicationPayload.data.orderNo)}`,
  {
    headers: authHeaders
  }
)

if (
  selfUseOrderDetailPayload?.data?.orderNo !== reviewedSelfUseApplicationPayload.data.orderNo ||
  getOrderStatusCode(selfUseOrderDetailPayload?.data) !== 'ready'
) {
  throw new Error('self-use order detail response invalid')
}

const selfUseOrderId = selfUseOrderDetailPayload?.data?.id
if (!selfUseOrderId) {
  throw new Error('self-use order detail response missing order id')
}

const selfUseOrderCancelPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${selfUseOrderId}/cancel`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({ reason: 'miniprogram smoke cleanup self-use order' })
})

if (selfUseOrderCancelPayload?.data?.success !== true) {
  throw new Error('self-use order cancel response invalid')
}

const selfUseOrderHidePayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${selfUseOrderId}/hide`, {
  method: 'POST',
  headers: authHeaders
})

if (
  selfUseOrderHidePayload?.data?.id !== selfUseOrderId ||
  selfUseOrderHidePayload?.data?.hidden !== true ||
  typeof selfUseOrderHidePayload?.data?.customerHiddenAt !== 'string'
) {
  throw new Error('self-use order hide response invalid')
}

const hostingIncomeSummaryPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/income`, {
  headers: authHeaders
})

if (
  typeof hostingIncomeSummaryPayload?.data?.totalIncome !== 'number' ||
  typeof hostingIncomeSummaryPayload?.data?.todayPending !== 'number' ||
  typeof hostingIncomeSummaryPayload?.data?.monthEstimate !== 'number' ||
  typeof hostingIncomeSummaryPayload?.data?.availableBalance !== 'number' ||
  typeof hostingIncomeSummaryPayload?.data?.frozenBalance !== 'number'
) {
  throw new Error('hosting income summary response invalid')
}

const hostingIncomeDetailPayload = await requestJson(
  `${normalizedBaseUrl}/v1/hosting/income/detail?vehicleId=${encodeURIComponent(selfUseVehicleSeed.vehicleId)}&page=1&pageSize=20`,
  {
    headers: authHeaders
  }
)

if (
  typeof hostingIncomeDetailPayload?.data?.summary?.totalIncome !== 'number' ||
  typeof hostingIncomeDetailPayload?.data?.summary?.availableBalance !== 'number' ||
  typeof hostingIncomeDetailPayload?.data?.summary?.frozenBalance !== 'number' ||
  !Array.isArray(hostingIncomeDetailPayload?.data?.incomeRecords) ||
  !Array.isArray(hostingIncomeDetailPayload?.data?.withdrawRecords) ||
  hostingIncomeDetailPayload?.data?.pagination?.current !== 1 ||
  hostingIncomeDetailPayload?.data?.pagination?.pageSize !== 20
) {
  throw new Error('hosting income detail response invalid')
}

const hostingIncomeBaselineAvailableBalance = Number(hostingIncomeSummaryPayload.data.availableBalance)
const hostingIncomeBaselineFrozenBalance = Number(hostingIncomeSummaryPayload.data.frozenBalance)
const hostingWithdrawAmount = 100

if (hostingIncomeBaselineAvailableBalance < hostingWithdrawAmount) {
  throw new Error('hosting income available balance is insufficient for smoke withdraw')
}

const hostingWithdrawPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/withdraw`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    amount: hostingWithdrawAmount,
    method: 'wechat',
    account: 'hosting-wechat-13800000000',
    accountName: 'miniprogram hosting smoke'
  })
})

if (
  !hostingWithdrawPayload?.data?.id ||
  !hostingWithdrawPayload?.data?.withdrawalNo ||
  hostingWithdrawPayload?.data?.status !== 'pending' ||
  hostingWithdrawPayload?.data?.accountType !== 'wechat'
) {
  throw new Error('hosting withdraw response invalid')
}

const pendingHostingIncomeDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/income/detail?page=1&pageSize=20`, {
  headers: authHeaders
})
const pendingHostingWithdrawRecords = Array.isArray(pendingHostingIncomeDetailPayload?.data?.withdrawRecords)
  ? pendingHostingIncomeDetailPayload.data.withdrawRecords
  : []
const pendingHostingWithdrawRecord = pendingHostingWithdrawRecords.find((item) => item.id === hostingWithdrawPayload.data.id)

if (
  !pendingHostingWithdrawRecord ||
  pendingHostingWithdrawRecord.status !== 'pending' ||
  pendingHostingWithdrawRecord.amount !== hostingWithdrawAmount ||
  Number(pendingHostingIncomeDetailPayload?.data?.summary?.availableBalance ?? NaN) !==
    hostingIncomeBaselineAvailableBalance - hostingWithdrawAmount ||
  Number(pendingHostingIncomeDetailPayload?.data?.summary?.frozenBalance ?? NaN) !==
    hostingIncomeBaselineFrozenBalance + hostingWithdrawAmount
) {
  throw new Error('hosting withdraw detail linkage invalid')
}

const pendingHostingWithdrawalsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const pendingHostingWithdrawals = Array.isArray(pendingHostingWithdrawalsPayload?.data?.withdrawals)
  ? pendingHostingWithdrawalsPayload.data.withdrawals
  : []
const pendingHostingWithdrawal = pendingHostingWithdrawals.find((item) => item.id === hostingWithdrawPayload.data.id)

if (
  !pendingHostingWithdrawal ||
  pendingHostingWithdrawal.withdrawalNo !== hostingWithdrawPayload.data.withdrawalNo ||
  pendingHostingWithdrawal.amount !== hostingWithdrawAmount ||
  pendingHostingWithdrawal.accountType !== 'wechat' ||
  pendingHostingWithdrawal.applicant?.phone !== '13800000000'
) {
  throw new Error('admin wallet pending list missing hosting withdraw request')
}

const rejectedHostingWithdrawPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/wallet/withdrawals/${hostingWithdrawPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'reject',
      secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT,
      remark: 'miniprogram smoke reject hosting withdraw'
    })
  }
)

if (
  rejectedHostingWithdrawPayload?.data?.status !== 'rejected' ||
  rejectedHostingWithdrawPayload?.data?.restoredAmount !== hostingWithdrawAmount
) {
  throw new Error('hosting withdraw review response invalid')
}

const settledHostingIncomeSummaryPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/income`, {
  headers: authHeaders
})

if (
  Number(settledHostingIncomeSummaryPayload?.data?.availableBalance ?? NaN) !== hostingIncomeBaselineAvailableBalance ||
  Number(settledHostingIncomeSummaryPayload?.data?.frozenBalance ?? NaN) !== hostingIncomeBaselineFrozenBalance
) {
  throw new Error('hosting income summary did not settle after hosting withdraw rejection')
}

const crowdfundingModelsPayload = await requestJson(`${normalizedBaseUrl}/v1/crowdfunding/models?page=1&pageSize=10`)
const crowdfundingModels = Array.isArray(crowdfundingModelsPayload?.data?.list)
  ? crowdfundingModelsPayload.data.list
  : []
const crowdfundingModel = crowdfundingModels[0]

if (!crowdfundingModel?.id) {
  throw new Error('crowdfunding model list response missing seeded model')
}

const crowdfundingProjectPayload = await requestJson(`${normalizedBaseUrl}/v1/crowdfunding/projects`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    modelId: crowdfundingModel.id,
    title: `miniprogram smoke crowdfunding ${Date.now().toString().slice(-6)}`,
    description: 'miniprogram smoke crowdfunding project',
    totalShares: 10,
    pricePerShare: 2.5,
    durationDays: 30,
    contactName: '小程序众筹发起人',
    contactPhone: '13800000000'
  })
})

if (
  crowdfundingProjectPayload?.data?.status !== 'pending' ||
  crowdfundingProjectPayload?.data?.model?.id !== crowdfundingModel.id
) {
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

if (!pendingCrowdfundingProjects.some((item) => item.id === crowdfundingProjectPayload.data.id)) {
  throw new Error('admin crowdfunding pending list missing created project')
}

const approveCrowdfundingProjectPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/crowdfunding/projects/${crowdfundingProjectPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'approve',
      remark: 'miniprogram smoke approve'
    })
  }
)

if (approveCrowdfundingProjectPayload?.data?.status !== 'funding') {
  throw new Error('admin crowdfunding review response invalid')
}

const crowdfundingProjectDetailPayload = await requestJson(
  `${normalizedBaseUrl}/v1/crowdfunding/projects/${crowdfundingProjectPayload.data.id}`
)
const crowdfundingRiskDisclosure = crowdfundingProjectDetailPayload?.data?.riskDisclosure

if (
  crowdfundingRiskDisclosure?.version !== 'crowdfunding-risk-v1' ||
  !Array.isArray(crowdfundingRiskDisclosure?.suitabilityQuestions)
) {
  throw new Error('crowdfunding project risk disclosure response invalid')
}

const crowdfundingParticipationPayload = await requestJson(`${normalizedBaseUrl}/v1/crowdfunding/participate`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    projectId: crowdfundingProjectPayload.data.id,
    shareCount: 2,
    contactName: '小程序众筹认购人',
    contactPhone: '13800000000',
    remark: 'miniprogram smoke subscribe',
    riskDisclosureVersion: crowdfundingRiskDisclosure.version,
    riskConfirmed: true,
    riskConfirmText: crowdfundingRiskDisclosure.requiredConfirmText,
    suitabilityAnswers: crowdfundingRiskDisclosure.suitabilityQuestions.map((question) => ({
      questionId: question.id,
      answer: question.requiredAnswer
    }))
  })
})

if (
  crowdfundingParticipationPayload?.data?.projectId !== crowdfundingProjectPayload.data.id ||
  crowdfundingParticipationPayload?.data?.shareCount !== 2 ||
  crowdfundingParticipationPayload?.data?.riskDisclosureVersion !== 'crowdfunding-risk-v1'
) {
  throw new Error('crowdfunding participation response invalid')
}

const myCrowdfundingProjectsPayload = await requestJson(`${normalizedBaseUrl}/v1/crowdfunding/my-projects`, {
  headers: authHeaders
})
const myCrowdfundingProjects = Array.isArray(myCrowdfundingProjectsPayload?.data) ? myCrowdfundingProjectsPayload.data : []

if (!myCrowdfundingProjects.some((item) => item.id === crowdfundingProjectPayload.data.id && item.myShares >= 2)) {
  throw new Error('my crowdfunding projects response missing created project')
}

const myCrowdfundingSharesPayload = await requestJson(`${normalizedBaseUrl}/v1/crowdfunding/my-shares`, {
  headers: authHeaders
})
const myCrowdfundingShares = Array.isArray(myCrowdfundingSharesPayload?.data) ? myCrowdfundingSharesPayload.data : []
const smokeCrowdfundingShare = myCrowdfundingShares.find(
  (item) => item.projectId === crowdfundingProjectPayload.data.id && item.shares >= 2
)

if (!smokeCrowdfundingShare) {
  throw new Error('my crowdfunding shares response missing subscribed project')
}

const smokeCrowdfundingShareDetailPayload = await requestJson(
  `${normalizedBaseUrl}/v1/crowdfunding/shares/${smokeCrowdfundingShare.id}`,
  {
    headers: authHeaders
  }
)
const smokeCrowdfundingExitRuleDisclosure = smokeCrowdfundingShareDetailPayload?.data?.exitRuleDisclosure

if (
  smokeCrowdfundingExitRuleDisclosure?.version !== 'crowdfunding-exit-v1' ||
  smokeCrowdfundingExitRuleDisclosure?.requiredConfirmText !== '我已阅读并理解众筹份额转让规则'
) {
  throw new Error('crowdfunding share exit rule disclosure response invalid')
}

const crowdfundingStatsPayload = await requestJson(`${normalizedBaseUrl}/v1/crowdfunding/statistics`, {
  headers: authHeaders
})

if (
  typeof crowdfundingStatsPayload?.data?.projectCount !== 'number' ||
  typeof crowdfundingStatsPayload?.data?.totalShares !== 'number' ||
  typeof crowdfundingStatsPayload?.data?.totalInvestment !== 'number'
) {
  throw new Error('crowdfunding statistics response invalid')
}

const toursPayload = await requestJson(`${normalizedBaseUrl}/v1/tours?page=1&pageSize=10`)
const tours = Array.isArray(toursPayload?.data?.list) ? toursPayload.data.list : []
const tour = tours[0]

if (!tour?.id) {
  throw new Error('tour list response missing seeded route')
}

const tourDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/${tour.id}`)
const tourBatches = Array.isArray(tourDetailPayload?.data?.batches) ? tourDetailPayload.data.batches : []
const recruitableTourBatch = tourBatches.find(
  (item) => item.status === 'recruiting' && Number(item.currentPeople ?? 0) < Number(item.maxPeople ?? 0)
)

if (tourDetailPayload?.data?.id !== tour.id || !recruitableTourBatch?.id) {
  throw new Error('tour detail response missing recruitable batch')
}

const tourBatchListPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/${tour.id}/batches`)
const listedTourBatches = Array.isArray(tourBatchListPayload?.data) ? tourBatchListPayload.data : []

if (!listedTourBatches.some((item) => item.id === recruitableTourBatch.id)) {
  throw new Error('tour batch list response missing recruitable batch')
}

const tourAvailabilityPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/check-availability`, {
  method: 'POST',
  body: JSON.stringify({
    tourId: tour.id,
    batchId: recruitableTourBatch.id,
    people: 1
  })
})

if (
  typeof tourAvailabilityPayload?.data?.available !== 'boolean' ||
  typeof tourAvailabilityPayload?.data?.remainingSeats !== 'number' ||
  tourAvailabilityPayload.data.available !== true
) {
  throw new Error('tour availability response invalid')
}

const tourPricePayload = await requestJson(`${normalizedBaseUrl}/v1/tours/calculate-price`, {
  method: 'POST',
  body: JSON.stringify({
    tourId: tour.id,
    batchId: recruitableTourBatch.id,
    adults: 1,
    children: 0
  })
})

if (
  typeof tourPricePayload?.data?.totalPrice !== 'number' ||
  tourPricePayload.data.totalPrice <= 0 ||
  !Array.isArray(tourPricePayload?.data?.breakdown)
) {
  throw new Error('tour price calculation response invalid')
}

const tourContactName = `${MINIPROGRAM_TOUR_CONTACT_PREFIX}-${Date.now().toString().slice(-6)}`
const tourBookingPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/bookings`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    tourId: tour.id,
    batchId: recruitableTourBatch.id,
    adults: 1,
    children: 0,
    contactName: tourContactName,
    contactPhone: '13800000000',
    idCard: '330102199001011234',
    emergencyContact: 'miniprogram-tour-emergency',
    emergencyPhone: '13900000000',
    insurancePlanId: 'basic',
    insurancePlanName: 'basic'
  })
})

const tourBookingNo = tourBookingPayload?.data?.orderNo
if (!tourBookingNo || tourBookingPayload?.data?.status !== 'pending_payment') {
  throw new Error('tour booking create response invalid')
}

const tourBookingDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/bookings/${tourBookingNo}`, {
  headers: authHeaders
})

if (
  tourBookingDetailPayload?.data?.orderNo !== tourBookingNo ||
  tourBookingDetailPayload?.data?.orderType !== 'tour' ||
  tourBookingDetailPayload?.data?.batch?.id !== recruitableTourBatch.id
) {
  throw new Error('tour booking detail response invalid')
}

const tourPaymentPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/bookings/${tourBookingNo}/payments`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    paymentMethod: 'wechat',
    amount: tourBookingPayload.data.totalPrice
  })
})

const tourPaymentNo = tourPaymentPayload?.data?.paymentNo
if (
  !tourPaymentNo ||
  tourPaymentPayload?.data?.status !== 'pending' ||
  tourPaymentPayload?.data?.paymentParams?.mockMode !== 'status_refresh'
) {
  throw new Error('tour payment create response invalid')
}

const tourPaymentStatusPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/payments/${tourPaymentNo}/status`, {
  headers: authHeaders
})

if (
  tourPaymentStatusPayload?.data?.orderNo !== tourBookingNo ||
  tourPaymentStatusPayload?.data?.status !== 'pending'
) {
  throw new Error('tour payment status response invalid')
}

const adminTourBookingsPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/tours/bookings?status=pending_payment&page=1&pageSize=20`,
  {
    headers: adminHeaders
  }
)
const adminTourBookings = Array.isArray(adminTourBookingsPayload?.data?.bookings)
  ? adminTourBookingsPayload.data.bookings
  : []
const pendingTourBooking = adminTourBookings.find((item) => item.orderNo === tourBookingNo)

if (
  !pendingTourBooking ||
  pendingTourBooking.contactName !== tourContactName ||
  pendingTourBooking.paymentStatus !== 'pending'
) {
  throw new Error('admin tour booking list response missing pending booking')
}

const cancelledTourBookingPayload = await requestJson(`${normalizedBaseUrl}/v1/tours/bookings/${tourBookingNo}/cancel`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    reason: 'miniprogram tour smoke cancel'
  })
})

if (cancelledTourBookingPayload?.data?.status !== 'cancelled') {
  throw new Error('tour booking cancel response invalid')
}

const vehiclesPayload = await requestJson(
  `${normalizedBaseUrl}/v1/vehicles?cityId=330100&storeId=store_hz_001&page=1&pageSize=10`
)
const vehicles = vehiclesPayload?.data?.list ?? []
const targetVehicle = vehicles.find((item) => item.id === 'vehicle_001')

if (!targetVehicle) {
  throw new Error('vehicles response missing vehicle_001')
}

const detailPayload = await requestJson(`${normalizedBaseUrl}/v1/vehicles/vehicle_001`)
if (detailPayload?.data?.id !== 'vehicle_001') {
  throw new Error('vehicle detail response missing vehicle_001')
}

const favoriteOnPayload = await requestJson(`${normalizedBaseUrl}/v1/vehicles/vehicle_001/favorite`, {
  method: 'POST',
  headers: authHeaders
  ,
  body: JSON.stringify({})
})

if (favoriteOnPayload?.data?.favorited !== true) {
  throw new Error('favorite toggle-on response invalid')
}

const favoritesPayload = await requestJson(`${normalizedBaseUrl}/v1/vehicles/favorites?page=1&limit=10`, {
  headers: authHeaders
})

const favoriteList = favoritesPayload?.data?.list ?? []
if (!Array.isArray(favoriteList) || !favoriteList.some((item) => item.vehicleId === 'vehicle_001')) {
  throw new Error('favorites response missing vehicle_001')
}

const favoriteOffPayload = await requestJson(`${normalizedBaseUrl}/v1/vehicles/vehicle_001/favorite`, {
  method: 'POST',
  headers: authHeaders
  ,
  body: JSON.stringify({})
})

if (favoriteOffPayload?.data?.favorited !== false) {
  throw new Error('favorite toggle-off response invalid')
}

const smokeScheduleBaseOffsetDays = 40 + new Date().getHours() * 60 + new Date().getMinutes()
const smokeLockOrderNo = `MINIPROGRAM_SMOKE_LOCK_${Date.now().toString().slice(-6)}`

const lockPayload = await requestJson(`${normalizedBaseUrl}/v1/vehicles/lock`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    vehicleId: 'vehicle_001',
    startDate: formatDateOnly(0),
    endDate: formatDateOnly(2),
    orderNo: smokeLockOrderNo
  })
})

const lockId = lockPayload?.data?.lockId
if (!lockId) {
  throw new Error('vehicle lock response missing lockId')
}

const unlockPayload = await requestJson(`${normalizedBaseUrl}/v1/vehicles/unlock`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({ lockId })
})

if (unlockPayload?.data?.unlocked !== true) {
  throw new Error('vehicle unlock response invalid')
}

const pricePayload = await requestJson(`${normalizedBaseUrl}/v1/orders/calculate-price`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    vehicleId: 'vehicle_001',
    pickupDate: formatDateOnly(0),
    returnDate: formatDateOnly(2),
    insuranceType: 'basic'
  })
})

if (!pricePayload?.data?.totalAmount || pricePayload.data.totalAmount <= 0) {
  throw new Error('order price calculation response invalid')
}

function formatDateOnly(offsetDays) {
  const date = new Date()
  date.setDate(date.getDate() + smokeScheduleBaseOffsetDays + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd}`
}

function formatDate(offsetDays, hour) {
  const date = new Date()
  date.setDate(date.getDate() + smokeScheduleBaseOffsetDays + offsetDays)
  const yyyy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yyyy}-${mm}-${dd} ${hour}:00:00`
}

const createOrderPayload = (offsetDays = 5) =>
  requestJson(`${normalizedBaseUrl}/v1/orders`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001',
      returnStoreId: 'store_hz_001',
      pickupTime: formatDate(offsetDays, '10'),
      returnTime: formatDate(offsetDays + 2, '10'),
      insuranceType: 'basic',
      remarks: 'miniprogram smoke order',
      contactInfo: {
        name: '张三',
        phone: '13800000000',
        idCard: '330102199001011234',
        driverLicense: 'DL-MP-SMOKE-001'
      }
    })
  })

const orderCreatePayload = await createOrderPayload(5)
const orderId = orderCreatePayload?.data?.id
const orderNo = orderCreatePayload?.data?.orderNo

if (!orderId || !orderNo) {
  throw new Error('order create response missing id or orderNo')
}

const ordersPayload = await requestJson(`${normalizedBaseUrl}/v1/orders`, {
  headers: authHeaders
})

const orderList = ordersPayload?.data?.orders ?? []
if (!Array.isArray(orderList) || !orderList.some((item) => item.orderNo === orderNo)) {
  throw new Error('order list response missing created order')
}

const orderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${orderNo}`, {
  headers: authHeaders
})

if (orderDetailPayload?.data?.orderNo !== orderNo) {
  throw new Error('order detail response missing created order')
}

const walletPayload = await requestJson(`${normalizedBaseUrl}/v1/users/wallet`, {
  headers: authHeaders
})

if (Number(walletPayload?.data?.balance ?? 0) <= 0) {
  throw new Error('wallet response missing usable balance')
}

const walletTransactionsPayload = await requestJson(`${normalizedBaseUrl}/v1/wallet/transactions?page=1&pageSize=20`, {
  headers: authHeaders
})

if (!Array.isArray(walletTransactionsPayload?.data?.list)) {
  throw new Error('wallet transactions response invalid')
}

const withdrawalPayload = await requestJson(`${normalizedBaseUrl}/v1/wallet/withdraw`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    amount: 100,
    accountType: 'wechat',
    accountInfo: 'wechat-13800000000'
  })
})

if (!withdrawalPayload?.data?.id || withdrawalPayload?.data?.status !== 'pending') {
  throw new Error('wallet withdraw response invalid')
}

const pendingWalletPayload = await requestJson(`${normalizedBaseUrl}/v1/users/wallet`, {
  headers: authHeaders
})

if (Number(pendingWalletPayload?.data?.frozenAmount ?? 0) < 100) {
  throw new Error('wallet frozen amount did not reflect pending withdrawal')
}

const rejectedWithdrawalPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/wallet/withdrawals/${withdrawalPayload.data.id}/review`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'reject',
      secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT,
      remark: 'miniprogram smoke reject wallet withdrawal'
    })
  }
)

if (rejectedWithdrawalPayload?.data?.status !== 'rejected' || rejectedWithdrawalPayload?.data?.restoredAmount !== 100) {
  throw new Error('wallet withdrawal review response invalid')
}

const settledWalletPayload = await requestJson(`${normalizedBaseUrl}/v1/users/wallet`, {
  headers: authHeaders
})

if (Number(settledWalletPayload?.data?.frozenAmount ?? 0) !== 0) {
  throw new Error('wallet frozen amount should be zero after rejected withdrawal')
}

const orderStatusesPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/statuses`, {
  headers: authHeaders
})

const orderStatuses = orderStatusesPayload?.data ?? []
if (!Array.isArray(orderStatuses) || !orderStatuses.some((item) => item.code === 'ready')) {
  throw new Error('order statuses response missing canonical ready status')
}

const channelOrderCreatePayload = await createOrderPayload(9)
const channelOrderId = channelOrderCreatePayload?.data?.id
const channelOrderNo = channelOrderCreatePayload?.data?.orderNo

if (!channelOrderId || !channelOrderNo) {
  throw new Error('channel order create response missing id or orderNo')
}

const channelPaymentPayload = await requestJson(`${normalizedBaseUrl}/v1/payments`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    orderId: channelOrderId,
    orderNo: channelOrderNo,
    paymentMethod: 'wechat',
    amount: channelOrderCreatePayload.data.actualAmount
  })
})

const channelPaymentNo = channelPaymentPayload?.data?.paymentNo
if (
  !channelPaymentNo ||
  channelPaymentPayload?.data?.status !== 'pending' ||
  channelPaymentPayload?.data?.paymentParams?.mockMode !== 'status_refresh'
) {
  throw new Error('channel payment create response invalid')
}

const channelPaymentStatusPayload = await requestJson(
  `${normalizedBaseUrl}/v1/payments/${channelPaymentNo}/status`,
  {
    headers: authHeaders
  }
)

if (channelPaymentStatusPayload?.data?.status !== 'pending') {
  throw new Error('channel payment status response invalid')
}

const transferOrderCreatePayload = await createOrderPayload(13)
const transferOrderId = transferOrderCreatePayload?.data?.id
const transferOrderNo = transferOrderCreatePayload?.data?.orderNo

if (!transferOrderId || !transferOrderNo) {
  throw new Error('transfer proof order create response missing id or orderNo')
}

const uploadedProofUrl = await uploadTransferProofFile(normalizedBaseUrl, authHeaders)

const transferProofPayload = await requestJson(`${normalizedBaseUrl}/v1/payments/transfer-proof`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    orderNo: transferOrderNo,
    imageUrls: [uploadedProofUrl],
    remark: 'miniprogram smoke transfer proof'
  })
})

if (transferProofPayload?.data?.status !== 'submitted') {
  throw new Error('transfer proof submit response invalid')
}

const transferOrderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${transferOrderNo}`, {
  headers: authHeaders
})

if (
  getOrderStatusCode(transferOrderDetailPayload?.data) !== 'paid' ||
  transferOrderDetailPayload?.data?.transferProofSubmitted !== true ||
  transferOrderDetailPayload?.data?.paymentSummary?.paymentMethod !== 'bank_transfer' ||
  transferOrderDetailPayload?.data?.paymentSummary?.paymentStatus !== 'pending' ||
  !Array.isArray(transferOrderDetailPayload?.data?.transferProofs) ||
  transferOrderDetailPayload.data.transferProofs.length === 0
) {
  throw new Error('transfer proof order detail response invalid')
}

const transferReviewPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/payments/review`, {
  method: 'POST',
  headers: adminHeaders,
  body: JSON.stringify({
    orderNo: transferOrderNo,
    action: 'approve',
    remark: 'miniprogram smoke payment review'
  })
})

if (
  transferReviewPayload?.data?.paymentStatus !== 'success' ||
  transferReviewPayload?.data?.orderStatus !== 'paid' ||
  transferReviewPayload?.data?.fulfillmentTaskId !== null
) {
  throw new Error('transfer proof review response invalid')
}

const reviewedTransferOrderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${transferOrderNo}`, {
  headers: authHeaders
})

if (
  getOrderStatusCode(reviewedTransferOrderDetailPayload?.data) !== 'paid' ||
  reviewedTransferOrderDetailPayload?.data?.paymentSummary?.paymentStatus !== 'success' ||
  reviewedTransferOrderDetailPayload?.data?.paymentSummary?.reviewStatus !== 'approved' ||
  reviewedTransferOrderDetailPayload?.data?.transferProofs?.[0]?.reviewStatus !== 'approved'
) {
  throw new Error('transfer proof reviewed order detail response invalid')
}

const confirmedTransferOrderPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/orders/${transferOrderNo}/decision`, {
  method: 'POST',
  headers: adminHeaders,
  body: JSON.stringify({
    action: 'approve'
  })
})

if (
  confirmedTransferOrderPayload?.data?.status !== 'confirmed' ||
  confirmedTransferOrderPayload?.data?.fulfillmentTaskCreated !== true ||
  !confirmedTransferOrderPayload?.data?.fulfillmentTaskId ||
  !confirmedTransferOrderPayload?.data?.fulfillmentTaskNo
) {
  throw new Error('transfer proof confirmed order response invalid')
}

const rejectedTransferOrderCreatePayload = await createOrderPayload(21)
const rejectedTransferOrderId = rejectedTransferOrderCreatePayload?.data?.id
const rejectedTransferOrderNo = rejectedTransferOrderCreatePayload?.data?.orderNo

if (!rejectedTransferOrderId || !rejectedTransferOrderNo) {
  throw new Error('rejected transfer proof order create response missing id or orderNo')
}

const rejectedUploadedProofUrl = await uploadTransferProofFile(normalizedBaseUrl, authHeaders)

const rejectedTransferProofPayload = await requestJson(`${normalizedBaseUrl}/v1/payments/transfer-proof`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    orderNo: rejectedTransferOrderNo,
    imageUrls: [rejectedUploadedProofUrl],
    remark: 'miniprogram smoke rejected transfer proof'
  })
})

if (rejectedTransferProofPayload?.data?.status !== 'submitted') {
  throw new Error('rejected transfer proof submit response invalid')
}

const rejectedTransferReviewPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/payments/review`, {
  method: 'POST',
  headers: adminHeaders,
  body: JSON.stringify({
    orderNo: rejectedTransferOrderNo,
    action: 'reject',
    remark: 'smoke reject mismatch'
  })
})

if (
  rejectedTransferReviewPayload?.data?.paymentStatus !== 'failed' ||
  rejectedTransferReviewPayload?.data?.orderStatus !== 'pending'
) {
  throw new Error('rejected transfer proof review response invalid')
}

const rejectedTransferOrderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${rejectedTransferOrderNo}`, {
  headers: authHeaders
})

if (
  getOrderStatusCode(rejectedTransferOrderDetailPayload?.data) !== 'pending' ||
  rejectedTransferOrderDetailPayload?.data?.paymentSummary?.paymentStatus !== 'failed' ||
  rejectedTransferOrderDetailPayload?.data?.paymentSummary?.reviewStatus !== 'rejected' ||
  rejectedTransferOrderDetailPayload?.data?.latestTransferProofReviewRemark !== 'smoke reject mismatch' ||
  rejectedTransferOrderDetailPayload?.data?.transferProofs?.[0]?.reviewStatus !== 'rejected'
) {
  throw new Error('rejected transfer proof order detail response invalid')
}

const resubmittedUploadedProofUrl = await uploadTransferProofFile(normalizedBaseUrl, authHeaders)

const resubmittedTransferProofPayload = await requestJson(`${normalizedBaseUrl}/v1/payments/transfer-proof`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    orderNo: rejectedTransferOrderNo,
    imageUrls: [resubmittedUploadedProofUrl],
    remark: 'miniprogram smoke resubmitted transfer proof'
  })
})

if (
  resubmittedTransferProofPayload?.data?.status !== 'submitted' ||
  resubmittedTransferProofPayload?.data?.paymentNo === rejectedTransferProofPayload?.data?.paymentNo
) {
  throw new Error('resubmitted transfer proof response invalid')
}

const resubmittedTransferOrderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${rejectedTransferOrderNo}`, {
  headers: authHeaders
})

if (
  getOrderStatusCode(resubmittedTransferOrderDetailPayload?.data) !== 'paid' ||
  resubmittedTransferOrderDetailPayload?.data?.paymentSummary?.paymentStatus !== 'pending' ||
  resubmittedTransferOrderDetailPayload?.data?.paymentSummary?.reviewStatus !== 'pending' ||
  resubmittedTransferOrderDetailPayload?.data?.latestTransferProofReviewStatus !== 'pending' ||
  resubmittedTransferOrderDetailPayload?.data?.latestTransferProofReviewRemark !== null ||
  !Array.isArray(resubmittedTransferOrderDetailPayload?.data?.transferProofs) ||
  resubmittedTransferOrderDetailPayload.data.transferProofs.length < 2 ||
  resubmittedTransferOrderDetailPayload.data.transferProofs[0]?.reviewStatus !== 'pending' ||
  resubmittedTransferOrderDetailPayload.data.transferProofs[1]?.reviewStatus !== 'rejected'
) {
  throw new Error('resubmitted transfer proof order detail response invalid')
}

const approvedResubmittedTransferReviewPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/payments/review`, {
  method: 'POST',
  headers: adminHeaders,
  body: JSON.stringify({
    orderNo: rejectedTransferOrderNo,
    action: 'approve',
    remark: 'miniprogram smoke resubmitted approve'
  })
})

if (
  approvedResubmittedTransferReviewPayload?.data?.paymentStatus !== 'success' ||
  approvedResubmittedTransferReviewPayload?.data?.orderStatus !== 'paid' ||
  approvedResubmittedTransferReviewPayload?.data?.fulfillmentTaskId !== null
) {
  throw new Error('resubmitted transfer proof approve response invalid')
}

const approvedResubmittedTransferOrderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${rejectedTransferOrderNo}`, {
  headers: authHeaders
})

if (
  getOrderStatusCode(approvedResubmittedTransferOrderDetailPayload?.data) !== 'paid' ||
  approvedResubmittedTransferOrderDetailPayload?.data?.paymentSummary?.paymentStatus !== 'success' ||
  approvedResubmittedTransferOrderDetailPayload?.data?.paymentSummary?.reviewStatus !== 'approved' ||
  approvedResubmittedTransferOrderDetailPayload?.data?.paymentSummary?.reviewRemark !== 'miniprogram smoke resubmitted approve' ||
  approvedResubmittedTransferOrderDetailPayload?.data?.transferProofs?.[0]?.reviewStatus !== 'approved' ||
  approvedResubmittedTransferOrderDetailPayload?.data?.transferProofs?.[1]?.reviewStatus !== 'rejected'
) {
  throw new Error('approved resubmitted transfer proof order detail response invalid')
}

const confirmedResubmittedTransferOrderPayload = await requestJson(
  `${normalizedBaseUrl}/admin/v1/orders/${rejectedTransferOrderNo}/decision`,
  {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      action: 'approve'
    })
  }
)

if (
  confirmedResubmittedTransferOrderPayload?.data?.status !== 'confirmed' ||
  confirmedResubmittedTransferOrderPayload?.data?.fulfillmentTaskCreated !== true ||
  !confirmedResubmittedTransferOrderPayload?.data?.fulfillmentTaskId
) {
  throw new Error('confirmed resubmitted transfer proof order response invalid')
}

const cancelOrderPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${orderId}/cancel`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({ reason: 'smoke cancel' })
})

if (cancelOrderPayload?.data?.success !== true) {
  throw new Error('order cancel response invalid')
}

const hideOrderPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${orderId}/hide`, {
  method: 'POST',
  headers: authHeaders
})

if (
  hideOrderPayload?.data?.id !== orderId ||
  hideOrderPayload?.data?.hidden !== true ||
  typeof hideOrderPayload?.data?.customerHiddenAt !== 'string'
) {
  throw new Error('order hide response invalid')
}

const statusUpdateCreatePayload = await createOrderPayload(17)
const statusUpdateOrderId = statusUpdateCreatePayload?.data?.id
const statusUpdateOrderNo = statusUpdateCreatePayload?.data?.orderNo

if (!statusUpdateOrderId || !statusUpdateOrderNo) {
  throw new Error('second order create response missing id or orderNo')
}

const statusUpdatePaymentPayload = await requestJson(`${normalizedBaseUrl}/v1/payments`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({
    orderId: statusUpdateOrderId,
    orderNo: statusUpdateOrderNo,
    paymentMethod: 'balance',
    amount: statusUpdateCreatePayload.data.actualAmount
  })
})

if (statusUpdatePaymentPayload?.data?.status !== 'success') {
  throw new Error('order payment response invalid before order decision')
}

const statusUpdateDecisionPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/orders/${statusUpdateOrderNo}/decision`, {
  method: 'POST',
  headers: adminHeaders,
  body: JSON.stringify({
    action: 'approve'
  })
})

if (
  statusUpdateDecisionPayload?.data?.status !== 'confirmed' ||
  !statusUpdateDecisionPayload?.data?.fulfillmentTaskId
) {
  throw new Error('order decision response invalid')
}

const updatedOrderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${statusUpdateOrderNo}`, {
  headers: authHeaders
})

if (getOrderStatusCode(updatedOrderDetailPayload?.data) !== 'confirmed') {
  throw new Error('updated order detail response missing confirmed status')
}

await requestJson(`${normalizedBaseUrl}/v1/orders/${statusUpdateOrderId}/cancel`, {
  method: 'POST',
  headers: authHeaders,
  body: JSON.stringify({ reason: 'smoke cleanup' })
})

const statusUpdateHidePayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${statusUpdateOrderId}/hide`, {
  method: 'POST',
  headers: authHeaders
})

if (
  statusUpdateHidePayload?.data?.id !== statusUpdateOrderId ||
  statusUpdateHidePayload?.data?.hidden !== true ||
  typeof statusUpdateHidePayload?.data?.customerHiddenAt !== 'string'
) {
  throw new Error('status update order hide response invalid')
}

    return {
      baseUrl: normalizedBaseUrl,
      profilePhone: profilePayload.data.phone,
      cityCount: citiesPayload.data.length,
      storeCount: stores.length,
      hostingModelId: hostingModel.id,
      hostingApplicationNo: hostingApplicationPayload.data.applicationNo,
      hostingBookingNo: hostingBookingPayload.data.applicationNo,
      ownerCarApplicationNo: ownerCarApplicationPayload.data.applicationNo,
      selfUseApplicationNo: selfUseApplicationPayload.data.applicationNo,
      selfUseReviewStatus: reviewedSelfUseApplicationPayload.data.status,
      selfUseOrderNo: reviewedSelfUseApplicationPayload.data.orderNo,
      selfUseFulfillmentTaskNo: reviewedSelfUseApplicationPayload.data.fulfillmentTaskNo,
      hostingIncomeTotal: hostingIncomeSummaryPayload.data.totalIncome,
      hostingWithdrawNo: hostingWithdrawPayload.data.withdrawalNo,
      hostingWithdrawReviewStatus: rejectedHostingWithdrawPayload.data.status,
      crowdfundingProjectNo: crowdfundingProjectPayload.data.projectNo,
      crowdfundingReviewStatus: approveCrowdfundingProjectPayload.data.status,
      crowdfundingSubscriptionNo: crowdfundingParticipationPayload.data.subscriptionNo,
      crowdfundingStatsProjectCount: crowdfundingStatsPayload.data.projectCount,
      crowdfundingStatsTotalInvestment: crowdfundingStatsPayload.data.totalInvestment,
      tourId: tour.id,
      tourBatchId: recruitableTourBatch.id,
      tourBookingNo,
      tourPaymentNo,
      tourPaymentStatus: tourPaymentStatusPayload.data.status,
      tourCancelledStatus: cancelledTourBookingPayload.data.status,
      vehicleCount: vehicles.length,
      detailVehicleId: detailPayload.data.id,
      favoriteCount: favoriteList.length,
      lockId,
      orderNo,
      channelOrderNo,
      channelPaymentNo,
      transferOrderNo,
      rejectedTransferOrderNo,
      walletWithdrawalNo: withdrawalPayload.data.withdrawalNo,
      uploadedProofUrl,
      updatedOrderNo: statusUpdateOrderNo
    }
  }
})

console.log(JSON.stringify(summary, null, 2))
