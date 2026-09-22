import fs from 'node:fs'
import path from 'node:path'
import { cleanupOwnerCarTestArtifacts } from '../../scripts/hosting-owner-car-test-cleanup.mjs'

const workspaceEnvPath = path.resolve(process.cwd(), '../.env')
const workspaceEnv = fs.existsSync(workspaceEnvPath) ? parseEnvFile(workspaceEnvPath) : {}
process.env.NODE_ENV ||= workspaceEnv.NODE_ENV || 'test'
process.env.TEST_DATABASE_URL ||= workspaceEnv.TEST_DATABASE_URL
process.env.DATABASE_URL ||= process.env.TEST_DATABASE_URL
process.env.ALLOW_TEST_DATA_MUTATION ||= workspaceEnv.ALLOW_TEST_DATA_MUTATION || 'true'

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

  if (!response.ok || payload?.code !== 0) {
    const message = payload?.message ?? `request failed: ${response.status}`
    throw new Error(message)
  }

  return payload
}

async function uploadAcceptancePhoto(url, headers) {
  const boundary = `----codex-smoke-${Date.now()}-${Math.random().toString(16).slice(2)}`
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="acceptance.png"\r\nContent-Type: image/png\r\n\r\n`),
    png,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ])
  const response = await fetch(url, { method: 'POST', headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` }, body: payload })
  const result = await response.json().catch(() => null)
  if (!response.ok || result?.code !== 0 || !result?.data?.id) throw new Error(result?.message ?? `acceptance photo upload failed: ${response.status}`)
  return result.data.id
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
      const returnTaskPayload = await requestJson(`${baseUrl}/admin/v1/fulfillment/tasks`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          orderNo: order.orderNo,
          taskType: 'return'
        })
      }).catch(() => null)
      const returnTaskId = returnTaskPayload?.data?.id
      if (returnTaskId) {
        await requestJson(`${baseUrl}/ops/v1/tasks/${returnTaskId}/status`, {
          method: 'PUT',
          headers: adminHeaders,
          body: JSON.stringify({
            status: 'completed',
            note: 'mobile-admin smoke cleanup return completion',
            completionResult: {
              resultType: 'cleanup',
              summary: 'mobile-admin smoke cleanup return completion'
            }
          })
        }).catch(() => null)
      }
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

async function cleanupOwnerCarSmokeArtifacts(baseUrl, adminHeaders, customerPhone) {
  await cleanupPendingOwnerCarApplications(baseUrl, adminHeaders, customerPhone)
  await cleanupOwnerCarTestArtifacts({
    customerPhone
  }).catch(() => null)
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

    if (actual < expected) {
      throw new Error(`${label} workbench summary ${key} expected at least ${expected}, got ${actual}`)
    }
  }
}

async function ensureActiveHostingVehicleBinding(customerAccountId) {
  const backendEnvPath = path.resolve(process.cwd(), '../backend/.env')
  const backendEnv = parseEnvFile(backendEnvPath)

  if (!process.env.DATABASE_URL && process.env.TEST_DATABASE_URL) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  } else if (!process.env.DATABASE_URL && backendEnv.DATABASE_URL) {
    process.env.DATABASE_URL = backendEnv.DATABASE_URL
  }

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

    await prisma.$executeRawUnsafe(`
      INSERT INTO "HostingVehicleBinding" (
        "id",
        "accountId",
        "vehicleId",
        "status",
        "sourceType",
        "plateNumber",
        "location",
        "insuranceStatus",
        "nextMaintenanceAt",
        "createdAt",
        "updatedAt"
      )
      VALUES (
        '${bindingId}',
        '${customerAccountId}',
        '${seedVehicle.id}',
        'active',
        'smoke',
        'SMOKE-${plateSuffix}',
        'mobile-admin-smoke',
        'valid',
        NOW() + INTERVAL '30 days',
        NOW(),
        NOW()
      )
      ON CONFLICT ("accountId", "vehicleId")
      DO UPDATE SET
        "status" = EXCLUDED."status",
        "sourceType" = EXCLUDED."sourceType",
        "plateNumber" = EXCLUDED."plateNumber",
        "location" = EXCLUDED."location",
        "insuranceStatus" = EXCLUDED."insuranceStatus",
        "nextMaintenanceAt" = EXCLUDED."nextMaintenanceAt",
        "updatedAt" = NOW()
    `)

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
  await cleanupOwnerCarSmokeArtifacts(normalizedBaseUrl, adminHeaders, customerPhone)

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

  const acceptancePath = `${normalizedBaseUrl}/ops/v1/tasks/${pickupTaskId}/acceptance`
  const photoPositions = ['front', 'rear', 'left', 'right', 'interior', 'dashboard']
  const acceptancePhotos = []
  for (const position of photoPositions) {
    const assetId = await uploadAcceptancePhoto(`${acceptancePath}/photos`, mobileAdminHeaders)
    acceptancePhotos.push({ assetId, position, remark: '移动管理端冒烟验收照片' })
  }
  const acceptanceContent = {
    templateVersion: 'vehicle-acceptance-v1',
    mileage: 12000,
    fuelPercent: 80,
    batteryPercent: 90,
    waterPercent: 80,
    checks: ['exterior', 'tyres', 'interior', 'equipment', 'inventory'].map((code) => ({ code, result: 'normal', remark: '' })),
    photos: acceptancePhotos,
    damages: [],
    conclusion: 'normal',
    remark: '移动管理端 smoke 完成统一取车验收'
  }
  const savedAcceptance = await requestJson(acceptancePath, {
    method: 'PUT',
    headers: mobileAdminHeaders,
    body: JSON.stringify({ expectedVersion: 0, content: acceptanceContent })
  })
  const acceptanceVersion = savedAcceptance?.data?.version
  const acceptanceRecord = await requestJson(acceptancePath, { headers: mobileAdminHeaders })
  const acceptanceHash = acceptanceRecord?.data?.record?.contentHash
  if (!acceptanceVersion || !acceptanceHash || (acceptanceRecord?.data?.readiness ?? []).length) throw new Error('mobile acceptance draft is not ready to freeze')
  await requestJson(`${acceptancePath}/freeze`, { method: 'POST', headers: mobileAdminHeaders, body: JSON.stringify({ expectedVersion: acceptanceVersion }) })
  const signature = { expectedVersion: acceptanceVersion, contentHash: acceptanceHash, confirmed: true, strokes: [Array.from({ length: 20 }, (_, index) => ({ x: index / 20, y: (index % 3) / 3 }))] }
  await requestJson(`${acceptancePath}/sign`, { method: 'POST', headers: mobileAdminHeaders, body: JSON.stringify(signature) })
  await requestJson(`${normalizedBaseUrl}/v1/vehicle-acceptances/${pickupTaskId}/sign`, { method: 'POST', headers: customerHeaders, body: JSON.stringify(signature) })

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

  const existingReturnTaskPayload = await requestJson(
    `${normalizedBaseUrl}/ops/v1/tasks?orderNo=${encodeURIComponent(orderNo)}&taskType=return&page=1&pageSize=20`,
    {
      headers: mobileAdminHeaders
    }
  )
  const existingReturnTask = Array.isArray(existingReturnTaskPayload?.data?.tasks)
    ? existingReturnTaskPayload.data.tasks.find((task) => ['pending', 'accepted', 'in_progress'].includes(getTaskStatusCode(task)))
    : null

  const returnTaskPayload = existingReturnTask
    ? { data: existingReturnTask }
    : await requestJson(`${normalizedBaseUrl}/admin/v1/fulfillment/tasks`, {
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

  if (getTaskStatusCode(returnTaskPayload?.data) === 'pending') {
    await requestJson(`${normalizedBaseUrl}/ops/v1/tasks/${returnTaskId}/status`, {
      method: 'PUT',
      headers: mobileAdminHeaders,
      body: JSON.stringify({
        status: 'accepted'
      })
    })
  }

  const returnAcceptancePath = `${normalizedBaseUrl}/ops/v1/tasks/${returnTaskId}/acceptance`
  const returnAcceptancePhotos = []
  for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard']) {
    const assetId = await uploadAcceptancePhoto(`${returnAcceptancePath}/photos`, mobileAdminHeaders)
    returnAcceptancePhotos.push({ assetId, position, remark: '移动管理端冒烟还车验收照片' })
  }
  const returnAcceptanceContent = {
    templateVersion: 'vehicle-acceptance-v1', mileage: 12080, fuelPercent: 80, batteryPercent: 90, waterPercent: 80,
    checks: ['exterior', 'tyres', 'interior', 'equipment', 'inventory'].map((code) => ({ code, result: 'normal', remark: '' })),
    photos: returnAcceptancePhotos, damages: [], conclusion: 'normal', remark: '移动管理端 smoke 完成统一还车验收'
  }
  const savedReturnAcceptance = await requestJson(returnAcceptancePath, { method: 'PUT', headers: mobileAdminHeaders, body: JSON.stringify({ expectedVersion: 0, content: returnAcceptanceContent }) })
  const returnAcceptanceRecord = await requestJson(returnAcceptancePath, { headers: mobileAdminHeaders })
  const returnAcceptanceVersion = savedReturnAcceptance?.data?.version
  const returnAcceptanceHash = returnAcceptanceRecord?.data?.record?.contentHash
  if (!returnAcceptanceVersion || !returnAcceptanceHash || (returnAcceptanceRecord?.data?.readiness ?? []).length) throw new Error('mobile return acceptance draft is not ready to freeze')
  await requestJson(`${returnAcceptancePath}/freeze`, { method: 'POST', headers: mobileAdminHeaders, body: JSON.stringify({ expectedVersion: returnAcceptanceVersion }) })
  const returnSignature = { expectedVersion: returnAcceptanceVersion, contentHash: returnAcceptanceHash, confirmed: true, strokes: [Array.from({ length: 20 }, (_, index) => ({ x: index / 20, y: (index % 3) / 3 }))] }
  await requestJson(`${returnAcceptancePath}/sign`, { method: 'POST', headers: mobileAdminHeaders, body: JSON.stringify(returnSignature) })
  await requestJson(`${normalizedBaseUrl}/v1/vehicle-acceptances/${returnTaskId}/sign`, { method: 'POST', headers: customerHeaders, body: JSON.stringify(returnSignature) })

  const completedOrderPayload = await requestJson(`${normalizedBaseUrl}/v1/orders/${encodeURIComponent(orderNo)}`, {
    headers: adminHeaders
  })

  const finalOrderStatus = getOrderStatusCode(completedOrderPayload?.data)
  if (finalOrderStatus !== 'completed') {
    throw new Error('return completion did not move order to completed')
  }

  const intakeModelsPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/vehicles/models?status=active&keyword=maxus-v90-living&page=1&pageSize=50`,
    { headers: adminHeaders }
  )
  const intakeModel = intakeModelsPayload?.data?.models?.find(
    (model) => model.code === 'maxus-v90-living' && model.status === 'active'
  )
  if (!intakeModel?.id) {
    throw new Error('移动管理端冒烟缺少有效的 maxus-v90-living 车型，请先准备隔离测试库种子数据')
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

  await requestJson(`${normalizedBaseUrl}/ops/v1/tasks/${verifyTaskId}/status`, {
    method: 'PUT',
    headers: mobileAdminHeaders,
    body: JSON.stringify({
      status: 'completed',
      note: 'owner-car verification finished in mobile-admin smoke',
      completionResult: {
        resultType: 'normal',
        summary: 'owner-car verification finished in mobile-admin smoke'
      },
      assetIntake: {
        modelCatalogId: intakeModel.id,
        vin: 'LFV3A24G9P3000001',
        licensePlate: 'ZJ-SMOKE-001',
        signatureAssetUrl: 'https://example.com/mobile-admin-smoke-signature.png',
        contractNo: `SMOKE-${ownerCarApplicationPayload.data.applicationNo}`,
        contractFileUrl: 'https://example.com/mobile-admin-smoke-contract.pdf',
        contractSignedAt: new Date().toISOString(),
        photos: ['https://example.com/mobile-admin-smoke-owner-photo-1.jpg']
      }
    })
  })

  const verifiedOwnerCarPayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/hosting/owner-car-applications?status=verified&page=1&pageSize=20`,
    {
      headers: adminHeaders
    }
  )

  const verifiedOwnerCarApplication = Array.isArray(verifiedOwnerCarPayload?.data?.applications)
    ? verifiedOwnerCarPayload.data.applications.find(
        (application) =>
          application.id === ownerCarApplicationPayload.data.id &&
          application.fulfillmentTaskId === verifyTaskId
      )
    : null

  if (
    !verifiedOwnerCarApplication ||
    verifiedOwnerCarApplication.fulfillmentTaskStatus !== 'completed' ||
    verifiedOwnerCarApplication.assetStatus !== 'onboarded'
  ) {
    throw new Error('owner-car application did not move to verified and onboarded after mobile completion')
  }

  const onboardedVehiclePayload = await requestJson(
    `${normalizedBaseUrl}/admin/v1/vehicles/${encodeURIComponent(verifiedOwnerCarApplication.vehicleId)}`,
    { headers: adminHeaders }
  )
  const onboardedVehicle = onboardedVehiclePayload?.data
  if (
    onboardedVehicle?.modelCatalogId !== intakeModel.id ||
    onboardedVehicle.name !== intakeModel.name ||
    onboardedVehicle.sourceType !== 'hosting' ||
    !onboardedVehicle.businessUses?.includes('hosting') ||
    !onboardedVehicle.businessUses?.includes('rental')
  ) {
    throw new Error('移动端托管入库结果未与所选车型及托管业务用途保持一致')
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
  await cleanupOwnerCarSmokeArtifacts(normalizedBaseUrl, adminHeaders, customerPhone).catch(() => null)
  await cleanupCustomerOrders(normalizedBaseUrl, customerHeaders, adminHeaders).catch(() => null)
}

if (caughtError) {
  throw caughtError
}

console.log(JSON.stringify(output, null, 2))
