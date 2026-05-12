import fs from 'node:fs'
import path from 'node:path'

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

function readBackendEnv() {
  const backendEnvPath = path.resolve(process.cwd(), '../backend/.env')

  if (fs.existsSync(backendEnvPath)) {
    return parseEnvFile(backendEnvPath)
  }

  return {}
}

function normalizeSmokeDatabaseUrl(databaseUrl) {
  return databaseUrl.replace('@localhost:', '@127.0.0.1:')
}

function configureSmokeDatabaseUrl() {
  const backendEnv = readBackendEnv()
  const databaseUrl = process.env.MOBILE_ADMIN_SMOKE_DATABASE_URL ?? process.env.DATABASE_URL ?? backendEnv.DATABASE_URL

  if (!databaseUrl) {
    throw new Error('mobile-admin smoke requires DATABASE_URL or MOBILE_ADMIN_SMOKE_DATABASE_URL for Prisma seed helpers')
  }

  process.env.DATABASE_URL = normalizeSmokeDatabaseUrl(databaseUrl)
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

const OWNER_CAR_SEED_VERIFY_TASK = {
  id: 'task_seed_hosting_verify_pending',
  taskNo: 'TKSEEDVERIFY1',
  taskType: 'hosting_verify',
  applicationNo: 'HOCSEEDVERIFY',
  remarks: 'hosting-owner-car:HOCSEEDVERIFY'
}

function formatDateFromParts(date, hour) {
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

  return {
    token,
    userId: payload?.data?.user?.id ?? null
  }
}

async function cleanupCustomerOrders(baseUrl, customerHeaders, adminHeaders) {
  const ordersPayload = await requestJson(`${baseUrl}/v1/orders?page=1&pageSize=50`, {
    headers: customerHeaders
  })
  const orders = Array.isArray(ordersPayload?.data?.orders) ? ordersPayload.data.orders : []

  for (const order of orders) {
    const status = getOrderStatusCode(order)

    if (status === 'in_use') {
      await requestJson(`${baseUrl}/v1/orders/${encodeURIComponent(order.orderNo)}/status`, {
        method: 'PUT',
        headers: adminHeaders,
        body: JSON.stringify({ status: 'completed' })
      }).catch(() => null)
    } else if (['pending', 'paid', 'confirmed', 'ready'].includes(status)) {
      await requestJson(`${baseUrl}/v1/orders/${order.id}/cancel`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ reason: 'mobile-admin smoke cleanup' })
      }).catch(() => null)
    }

    await requestJson(`${baseUrl}/v1/orders/${order.id}`, {
      method: 'DELETE',
      headers: adminHeaders
    }).catch(() => null)
  }
}

async function cleanupPendingSelfUseRequests(baseUrl, adminHeaders, customerPhone) {
  const payload = await requestJson(`${baseUrl}/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(payload?.data?.applications) ? payload.data.applications : []

  for (const application of applications) {
    if (application?.applicant?.phone !== customerPhone) {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/self-use-requests/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'mobile-admin smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function cleanupPendingOwnerCarApplications(baseUrl, adminHeaders, customerPhone) {
  const payload = await requestJson(`${baseUrl}/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=50`, {
    headers: adminHeaders
  }).catch(() => null)

  const applications = Array.isArray(payload?.data?.applications) ? payload.data.applications : []

  for (const application of applications) {
    if (application?.phone !== customerPhone) {
      continue
    }

    await requestJson(`${baseUrl}/admin/v1/hosting/owner-car-applications/${application.id}/review`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'reject',
        remark: 'mobile-admin smoke cleanup reject'
      })
    }).catch(() => null)
  }
}

async function assertSeedOwnerCarVerifyTaskVisible(baseUrl, mobileAdminHeaders) {
  const payload = await requestJson(`${baseUrl}/ops/v1/tasks?taskType=hosting_verify&status=pending&page=1&pageSize=50`, {
    headers: mobileAdminHeaders
  })
  const tasks = Array.isArray(payload?.data?.tasks) ? payload.data.tasks : []
  const seedTask = tasks.find((task) => task.id === OWNER_CAR_SEED_VERIFY_TASK.id)
  const seedTaskStatus = typeof seedTask?.status === 'string' ? seedTask.status : seedTask?.status?.code

  if (
    !seedTask ||
    seedTask.taskNo !== OWNER_CAR_SEED_VERIFY_TASK.taskNo ||
    seedTask.taskType !== OWNER_CAR_SEED_VERIFY_TASK.taskType ||
    seedTaskStatus !== 'pending' ||
    seedTask.applicationNo !== OWNER_CAR_SEED_VERIFY_TASK.applicationNo ||
    seedTask.remarks !== OWNER_CAR_SEED_VERIFY_TASK.remarks
  ) {
    throw new Error('ops task list response missing seeded owner-car verification task')
  }

  return seedTask
}

function findRecentTask(workbenchPayload, taskId) {
  return Array.isArray(workbenchPayload?.data?.recentTasks)
    ? workbenchPayload.data.recentTasks.find((task) => task.id === taskId)
    : null
}

function assertWorkbenchSummaryDelta(workbenchPayload, baselineSummary, delta, label) {
  const summary = workbenchPayload?.data?.summary

  if (!summary) {
    throw new Error(`${label} workbench response missing summary`)
  }

  for (const [key, value] of Object.entries(delta)) {
    const actual = summary[key]
    const expected = baselineSummary[key] + value

    if (actual !== expected) {
      throw new Error(`${label} workbench summary ${key} expected ${expected}, got ${actual}`)
    }
  }
}

async function ensurePcAdminSmokePermissions() {
  configureSmokeDatabaseUrl()

  const { PrismaClient } = await import('../../backend/node_modules/@prisma/client/index.js')
  const prisma = new PrismaClient()

  try {
    const pcAdminRole = await prisma.adminRolePermission.findUnique({
      where: { roleCode: 'pc_admin' }
    })
    const permissions = Array.isArray(pcAdminRole?.permissions) ? pcAdminRole.permissions : []
    const nextPermissions = Array.from(new Set([...permissions, 'dashboard.view', 'orders.view', 'orders.detail', 'orders.manage', 'fulfillment.dispatch', 'hosting.owner_car.review', 'hosting.self_use.review', 'hosting.operations.manage']))

    await prisma.adminRolePermission.upsert({
      where: { roleCode: 'pc_admin' },
      update: {
        roleName: pcAdminRole?.roleName ?? 'PC 管理员',
        roleType: pcAdminRole?.roleType ?? 'admin',
        permissions: nextPermissions
      },
      create: {
        roleCode: 'pc_admin',
        roleName: 'PC 管理员',
        roleType: 'admin',
        permissions: nextPermissions
      }
    })
  } finally {
    await prisma.$disconnect()
  }
}

async function ensureActiveHostingVehicleBinding(customerAccountId) {
  configureSmokeDatabaseUrl()

  const { PrismaClient } = await import('../../backend/node_modules/@prisma/client/index.js')
  const prisma = new PrismaClient()

  try {
    const existingBinding = await prisma.hostingVehicleBinding.findFirst({
      where: {
        accountId: customerAccountId,
        status: 'active'
      },
      select: {
        vehicleId: true
      }
    })

    if (existingBinding?.vehicleId) {
      return existingBinding.vehicleId
    }

    const seedVehicle = await prisma.vehicle.findFirst({
      where: {
        status: 'available'
      },
      orderBy: {
        id: 'asc'
      },
      select: {
        id: true,
        storeId: true
      }
    })

    if (!seedVehicle?.id) {
      throw new Error('no available vehicle found to seed hosting binding')
    }

    const bindingId = `mobile_admin_smoke_${customerAccountId.slice(-8)}_${seedVehicle.id}`.replace(/[^a-zA-Z0-9_]/g, '_')
    const plateSuffix = seedVehicle.id.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-6) || 'SMOKE1'

    await prisma.hostingVehicleBinding.upsert({
      where: {
        accountId_vehicleId: {
          accountId: customerAccountId,
          vehicleId: seedVehicle.id
        }
      },
      update: {
        status: 'active',
        sourceType: 'smoke',
        plateNumber: `SMOKE-${plateSuffix}`,
        location: 'mobile-admin-smoke',
        insuranceStatus: 'valid',
        nextMaintenanceAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      },
      create: {
        id: bindingId,
        accountId: customerAccountId,
        vehicleId: seedVehicle.id,
        status: 'active',
        sourceType: 'smoke',
        plateNumber: `SMOKE-${plateSuffix}`,
        location: 'mobile-admin-smoke',
        insuranceStatus: 'valid',
        nextMaintenanceAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      }
    })

    return seedVehicle.id
  } finally {
    await prisma.$disconnect()
  }
}

async function fetchAvailableSelfUseVehicleSeed(baseUrl, customerHeaders, customerAccountId) {
  const readVehicles = async () => {
    const vehiclesPayload = await requestJson(`${baseUrl}/v1/hosting/vehicles`, {
      headers: customerHeaders
    })
    return Array.isArray(vehiclesPayload?.data) ? vehiclesPayload.data : []
  }

  let vehicles = await readVehicles()
  let candidateVehicle = vehicles.find((item) => item?.id && item?.status === 'idle') ?? vehicles.find((item) => item?.id)

  if (!candidateVehicle?.id && customerAccountId) {
    await ensureActiveHostingVehicleBinding(customerAccountId)
    vehicles = await readVehicles()
    candidateVehicle = vehicles.find((item) => item?.id && item?.status === 'idle') ?? vehicles.find((item) => item?.id)
  }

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

const root = process.cwd()
const envPath = path.join(root, '.env')
const env = parseEnvFile(envPath)
const baseUrl = process.env.VITE_API_BASE_URL ?? env.VITE_API_BASE_URL

if (!baseUrl) {
  throw new Error('VITE_API_BASE_URL missing in mobile-admin/.env')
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

const requireRealApi = process.env.MOBILE_ADMIN_REQUIRE_REAL_API === '1'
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

const customerPhone = '13800000000'
const adminPhone = '13900000000'
const mobileAdminPhone = '13700000000'

await ensurePcAdminSmokePermissions()

const customerSession = await login(normalizedBaseUrl, customerPhone, 'Passw0rd!')
const adminSession = await login(normalizedBaseUrl, adminPhone, 'Passw0rd!')
const mobileAdminSession = await login(normalizedBaseUrl, mobileAdminPhone, 'Passw0rd!')
const customerHeaders = { Authorization: `Bearer ${customerSession.token}` }
const adminHeaders = { Authorization: `Bearer ${adminSession.token}` }
const mobileAdminHeaders = { Authorization: `Bearer ${mobileAdminSession.token}` }

let output = null
let caughtError = null

try {
  await cleanupCustomerOrders(normalizedBaseUrl, customerHeaders, adminHeaders)
  await cleanupPendingSelfUseRequests(normalizedBaseUrl, adminHeaders, customerPhone)
  await cleanupPendingOwnerCarApplications(normalizedBaseUrl, adminHeaders, customerPhone)

  const profilePayload = await requestJson(`${normalizedBaseUrl}/v1/users/profile`, {
    headers: mobileAdminHeaders
  })
  if (profilePayload?.data?.phone !== mobileAdminPhone) {
    throw new Error('profile response missing seeded mobile admin account')
  }

  const seedOwnerCarVerifyTask = await assertSeedOwnerCarVerifyTaskVisible(normalizedBaseUrl, mobileAdminHeaders)
  const baselineOpsWorkbenchPayload = await requestJson(`${normalizedBaseUrl}/ops/v1/workbench`, {
    headers: mobileAdminHeaders
  })
  const baselineOpsWorkbenchSummary = baselineOpsWorkbenchPayload?.data?.summary
  if (!baselineOpsWorkbenchSummary) {
    throw new Error('baseline ops workbench response missing summary')
  }

  const adminWorkbenchPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/workbench`, {
    headers: adminHeaders
  })
  if (!adminWorkbenchPayload?.data?.summary) {
    throw new Error('admin workbench response missing summary')
  }

  const assigneePayload = await requestJson(`${normalizedBaseUrl}/admin/v1/fulfillment/assignees`, {
    headers: adminHeaders
  })
  const mobileAdminAssignee = Array.isArray(assigneePayload?.data)
    ? assigneePayload.data.find((item) => item.phone === mobileAdminPhone)
    : null

  if (!mobileAdminAssignee?.id) {
    throw new Error('admin assignee response missing seeded mobile admin')
  }

  const selfUseVehicleSeed = await fetchAvailableSelfUseVehicleSeed(
    normalizedBaseUrl,
    customerHeaders,
    customerSession.userId
  )
  const selfUseApplicationPayload = await createHostingSelfUseApplication(
    normalizedBaseUrl,
    customerHeaders,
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
    pendingSelfUseRequest.applicant?.phone !== customerPhone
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
        remark: 'mobile-admin smoke approve self-use'
      })
    }
  )

  if (
    reviewedSelfUseApplicationPayload?.data?.status !== 'approved' ||
    reviewedSelfUseApplicationPayload?.data?.reviewRemark !== 'mobile-admin smoke approve self-use' ||
    reviewedSelfUseApplicationPayload?.data?.orderStatus !== 'ready' ||
    !reviewedSelfUseApplicationPayload?.data?.orderNo ||
    !reviewedSelfUseApplicationPayload?.data?.fulfillmentTaskId ||
    !reviewedSelfUseApplicationPayload?.data?.fulfillmentTaskNo
  ) {
    throw new Error('admin self-use review response invalid')
  }

  const orderNo = reviewedSelfUseApplicationPayload.data.orderNo
  const pickupTaskId = reviewedSelfUseApplicationPayload.data.fulfillmentTaskId

  const pickupTaskPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/fulfillment/tasks/${pickupTaskId}/assign`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      assigneeId: mobileAdminAssignee.id,
      dueAt: selfUseVehicleSeed.pickupTime
    })
  })

  const opsWorkbenchPayload = await requestJson(`${normalizedBaseUrl}/ops/v1/workbench`, {
    headers: mobileAdminHeaders
  })
  assertWorkbenchSummaryDelta(
    opsWorkbenchPayload,
    baselineOpsWorkbenchSummary,
    {
      total: 1,
      pending: 1,
      accepted: 0,
      inProgress: 0,
      completed: 0
    },
    'pending pickup'
  )

  if (
    !Array.isArray(opsWorkbenchPayload?.data?.recentTasks) ||
    !opsWorkbenchPayload.data.recentTasks.some(
      (task) => task.id === pickupTaskId && task.orderNo === orderNo && task.taskType === 'pickup'
    )
  ) {
    throw new Error('ops workbench response missing dispatched pickup task')
  }

  const workbenchPickupTask = opsWorkbenchPayload.data.recentTasks.find((task) => task.id === pickupTaskId)
  if (workbenchPickupTask?.remarks !== `hosting-self-use:${selfUseApplicationPayload.data.applicationNo}`) {
    throw new Error('ops workbench response missing hosting self-use remark marker')
  }
  if (getTaskStatusCode(workbenchPickupTask) !== 'pending') {
    throw new Error('ops workbench response pickup task is not pending after dispatch')
  }

  const opsTaskListPayload = await requestJson(`${normalizedBaseUrl}/ops/v1/tasks?status=pending&page=1&pageSize=20`, {
    headers: mobileAdminHeaders
  })

  const pendingPickupTask = Array.isArray(opsTaskListPayload?.data?.tasks)
    ? opsTaskListPayload.data.tasks.find((task) => task.id === pickupTaskId && task.taskType === 'pickup')
    : null

  if (
    !Array.isArray(opsTaskListPayload?.data?.tasks) ||
    !pendingPickupTask
  ) {
    throw new Error('ops task list response missing pickup task')
  }

  if (pendingPickupTask.remarks !== `hosting-self-use:${selfUseApplicationPayload.data.applicationNo}`) {
    throw new Error('ops task list response missing hosting self-use remark marker')
  }

  await requestJson(`${normalizedBaseUrl}/ops/v1/tasks/${pickupTaskId}/status`, {
    method: 'PUT',
    headers: mobileAdminHeaders,
    body: JSON.stringify({
      status: 'accepted'
    })
  })

  const acceptedOpsWorkbenchPayload = await requestJson(`${normalizedBaseUrl}/ops/v1/workbench`, {
    headers: mobileAdminHeaders
  })
  assertWorkbenchSummaryDelta(
    acceptedOpsWorkbenchPayload,
    baselineOpsWorkbenchSummary,
    {
      total: 1,
      pending: 0,
      accepted: 1,
      inProgress: 0,
      completed: 0
    },
    'accepted pickup'
  )
  const acceptedWorkbenchPickupTask = findRecentTask(acceptedOpsWorkbenchPayload, pickupTaskId)
  if (getTaskStatusCode(acceptedWorkbenchPickupTask) !== 'accepted') {
    throw new Error('ops workbench response pickup task is not accepted after mobile accept')
  }

  await requestJson(`${normalizedBaseUrl}/ops/v1/tasks/${pickupTaskId}/status`, {
    method: 'PUT',
    headers: mobileAdminHeaders,
    body: JSON.stringify({
      status: 'completed',
      note: 'pickup finished in mobile-admin smoke'
    })
  })

  const completedOpsWorkbenchPayload = await requestJson(`${normalizedBaseUrl}/ops/v1/workbench`, {
    headers: mobileAdminHeaders
  })
  assertWorkbenchSummaryDelta(
    completedOpsWorkbenchPayload,
    baselineOpsWorkbenchSummary,
    {
      total: 1,
      pending: 0,
      accepted: 0,
      inProgress: 0,
      completed: 1
    },
    'completed pickup'
  )
  const completedWorkbenchPickupTask = findRecentTask(completedOpsWorkbenchPayload, pickupTaskId)
  if (getTaskStatusCode(completedWorkbenchPickupTask) !== 'completed') {
    throw new Error('ops workbench response pickup task is not completed after mobile completion')
  }

  const inUseOrderDetailPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${encodeURIComponent(orderNo)}`, {
    headers: mobileAdminHeaders
  })

  if (getOrderStatusCode(inUseOrderDetailPayload?.data) !== 'in_use') {
    throw new Error('pickup completion did not move order to in_use')
  }

  const returnTaskPayload = await requestJson(`${normalizedBaseUrl}/admin/v1/fulfillment/tasks`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({
      orderNo,
      taskType: 'return',
      assigneeId: mobileAdminAssignee.id,
      dueAt: selfUseVehicleSeed.returnTime
    })
  })

  const returnTaskId = returnTaskPayload?.data?.id
  if (!returnTaskId || !returnTaskPayload?.data?.taskNo) {
    throw new Error('return task response missing task id or taskNo')
  }

  const returnTaskListPayload = await requestJson(`${normalizedBaseUrl}/ops/v1/tasks?status=pending&page=1&pageSize=20`, {
    headers: mobileAdminHeaders
  })

  if (
    !Array.isArray(returnTaskListPayload?.data?.tasks) ||
    !returnTaskListPayload.data.tasks.some((task) => task.id === returnTaskId && task.taskType === 'return')
  ) {
    throw new Error('ops task list response missing return task')
  }

  await requestJson(`${normalizedBaseUrl}/ops/v1/tasks/${returnTaskId}/status`, {
    method: 'PUT',
    headers: mobileAdminHeaders,
    body: JSON.stringify({
      status: 'accepted'
    })
  })

  await requestJson(`${normalizedBaseUrl}/ops/v1/tasks/${returnTaskId}/status`, {
    method: 'PUT',
    headers: mobileAdminHeaders,
    body: JSON.stringify({
      status: 'completed',
      note: 'return finished in mobile-admin smoke'
    })
  })

  const completedOrderPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${encodeURIComponent(orderNo)}`, {
    headers: adminHeaders
  })

  const finalOrderStatus = getOrderStatusCode(completedOrderPayload?.data)
  if (finalOrderStatus !== 'completed') {
    throw new Error('return completion did not move order to completed')
  }

  const ownerCarApplicationPayload = await requestJson(`${normalizedBaseUrl}/v1/hosting/old-car/apply`, {
    method: 'POST',
    headers: customerHeaders,
    body: JSON.stringify({
      licenseImage: 'https://example.com/mobile-admin-smoke-owner-license.jpg',
      photos: [
        'https://example.com/mobile-admin-smoke-owner-photo-1.jpg',
        'https://example.com/mobile-admin-smoke-owner-photo-2.jpg'
      ],
      ownerName: 'mobile admin smoke owner',
      phone: customerPhone,
      cityId: '330100',
      storeId: 'store_hz_001'
    })
  })

  const reviewedOwnerCarPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications/${ownerCarApplicationPayload.data.id}/review`,
    {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        action: 'approve',
        remark: 'mobile-admin smoke owner-car approved'
      })
    }
  )

  const verifyTaskId = reviewedOwnerCarPayload?.data?.fulfillmentTaskId
  if (
    reviewedOwnerCarPayload?.data?.status !== 'verify_pending' ||
    !verifyTaskId ||
    reviewedOwnerCarPayload?.data?.fulfillmentTaskStatus !== 'pending'
  ) {
    throw new Error('owner-car review did not create a pending hosting verification task')
  }

  await requestJson(`${normalizedBaseUrl}/admin/v1/fulfillment/tasks/${verifyTaskId}/assign`, {
    method: 'PUT',
    headers: adminHeaders,
    body: JSON.stringify({
      assigneeId: mobileAdminAssignee.id
    })
  })

  const verifyTaskListPayload = await requestJson(
    `${normalizedBaseUrl}/ops/v1/tasks?taskType=hosting_verify&status=pending&page=1&pageSize=20`,
    {
      headers: mobileAdminHeaders
    }
  )

  const pendingVerifyTask = Array.isArray(verifyTaskListPayload?.data?.tasks)
    ? verifyTaskListPayload.data.tasks.find((task) => task.id === verifyTaskId)
    : null

  if (
    !pendingVerifyTask ||
    pendingVerifyTask.applicationNo !== ownerCarApplicationPayload.data.applicationNo ||
    pendingVerifyTask.remarks !== `hosting-owner-car:${ownerCarApplicationPayload.data.applicationNo}`
  ) {
    throw new Error('ops task list response missing owner-car verification task')
  }

  const ownerCarAssetIntake = {
    vin: `SMOKEVIN${Date.now()}`,
    licensePlate: `浙A${String(Date.now()).slice(-5)}`,
    vehicleName: 'mobile-admin smoke owner hosted RV',
    brand: 'Daodao Smoke',
    model: 'Owner Hosted',
    vehicleStatus: 'available',
    dailyPriceCents: 88000,
    seats: 4,
    beds: 2,
    transmission: 'automatic',
    fuelType: 'gasoline',
    image: 'https://example.com/mobile-admin-smoke-owner-photo-1.jpg',
    photos: [
      'https://example.com/mobile-admin-smoke-owner-photo-1.jpg',
      'https://example.com/mobile-admin-smoke-owner-photo-2.jpg'
    ],
    signatureAssetUrl: 'https://example.com/mobile-admin-smoke-owner-signature.png',
    contractNo: `HC-SMOKE-${Date.now()}`,
    contractFileUrl: 'https://example.com/mobile-admin-smoke-owner-contract.pdf',
    contractSignedAt: new Date().toISOString(),
    revenueSharePercent: 15,
    insuranceStatus: 'valid'
  }

  await requestJson(`${normalizedBaseUrl}/ops/v1/tasks/${verifyTaskId}/status`, {
    method: 'PUT',
    headers: mobileAdminHeaders,
    body: JSON.stringify({
      status: 'completed',
      note: 'owner-car verification finished in mobile-admin smoke',
      completionResult: {
        resultType: 'verified',
        summary: 'owner-car verification finished in mobile-admin smoke',
        attachments: ownerCarAssetIntake.photos,
        checklist: [
          {
            code: 'asset_intake',
            label: '托管资产入库',
            passed: true,
            attachments: ownerCarAssetIntake.photos
          }
        ]
      },
      assetIntake: ownerCarAssetIntake
    })
  })

  const verifiedOwnerCarPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications?status=verified&page=1&pageSize=20`,
    {
      headers: adminHeaders
    }
  )

  if (
    !Array.isArray(verifiedOwnerCarPayload?.data?.applications) ||
    !verifiedOwnerCarPayload.data.applications.some(
      (application) =>
        application.id === ownerCarApplicationPayload.data.id &&
        application.fulfillmentTaskId === verifyTaskId &&
        application.fulfillmentTaskStatus === 'completed' &&
        application.assetStatus === 'onboarded' &&
        application.vin === ownerCarAssetIntake.vin
    )
  ) {
    throw new Error('owner-car application did not move to verified after mobile completion')
  }

  output = {
    baseUrl: normalizedBaseUrl,
    profilePhone: profilePayload.data.phone,
    adminWorkbenchTotal: adminWorkbenchPayload.data.summary.total,
    selfUseApplicationNo: selfUseApplicationPayload.data.applicationNo,
    selfUseReviewStatus: reviewedSelfUseApplicationPayload.data.status,
    selfUseOrderNo: orderNo,
    pickupTaskNo: pickupTaskPayload.data.taskNo,
    pickupWorkbenchPending: opsWorkbenchPayload.data.summary.pending,
    pickupWorkbenchAccepted: acceptedOpsWorkbenchPayload.data.summary.accepted,
    pickupWorkbenchCompleted: completedOpsWorkbenchPayload.data.summary.completed,
    returnTaskNo: returnTaskPayload.data.taskNo,
    ownerCarApplicationNo: ownerCarApplicationPayload.data.applicationNo,
    ownerCarReviewStatus: reviewedOwnerCarPayload.data.status,
    ownerCarVerifyTaskNo: reviewedOwnerCarPayload.data.fulfillmentTaskNo,
    ownerCarSeedVerifyTaskNo: seedOwnerCarVerifyTask.taskNo,
    ownerCarVerifiedStatus: 'verified',
    finalOrderStatus
  }
} catch (error) {
  caughtError = error
} finally {
  await cleanupPendingSelfUseRequests(normalizedBaseUrl, adminHeaders, customerPhone).catch(() => null)
  await cleanupPendingOwnerCarApplications(normalizedBaseUrl, adminHeaders, customerPhone).catch(() => null)
  await cleanupCustomerOrders(normalizedBaseUrl, customerHeaders, adminHeaders).catch(() => null)
}

if (caughtError) {
  throw caughtError
}

console.log(JSON.stringify(output, null, 2))
