import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const EXPECTED_MANUAL_TEST_ORDER_DATA = Object.freeze({
  rental: Object.freeze([
    ['TEST-ORDER-001', 'pending'],
    ['TEST-ORDER-002', 'pending'],
    ['TEST-ORDER-003', 'paid'],
    ['TEST-ORDER-004', 'confirmed'],
    ['TEST-ORDER-005', 'ready'],
    ['TEST-ORDER-006', 'in_use'],
    ['TEST-ORDER-007', 'completed'],
    ['TEST-ORDER-008', 'cancelled'],
    ['TEST-ORDER-009', 'refunded'],
    ['TEST-ORDER-010', 'confirmed'],
    ['TEST-ORDER-011', 'paid'],
    ['TEST-ORDER-012', 'paid']
  ]),
  campsite: Object.freeze([
    ['TEST-CAMP-ORDER-001', 'paid'],
    ['TEST-CAMP-ORDER-002', 'pending_payment'],
    ['TEST-CAMP-ORDER-003', 'confirmed'],
    ['TEST-CAMP-ORDER-004', 'checked_in'],
    ['TEST-CAMP-ORDER-005', 'checked_out'],
    ['TEST-CAMP-ORDER-006', 'completed']
  ]),
  tour: Object.freeze([
    ['TEST-TOUR-ORDER-001', 'paid'],
    ['TEST-TOUR-ORDER-002', 'pending_payment'],
    ['TEST-TOUR-ORDER-003', 'cancelled'],
    ['TEST-TOUR-ORDER-004', 'confirmed'],
    ['TEST-TOUR-ORDER-005', 'departed'],
    ['TEST-TOUR-ORDER-006', 'completed']
  ])
})

function trimTrailingSlash(value) {
  return String(value ?? '').replace(/\/+$/, '')
}

function getCliOption(name) {
  const flag = `--${name}`
  const prefix = `${flag}=`
  const index = process.argv.indexOf(flag)
  if (index >= 0) {
    return process.argv[index + 1]
  }

  const match = process.argv.find((arg) => arg.startsWith(prefix))
  return match ? match.slice(prefix.length) : undefined
}

function unwrapCollection(payload, collectionKey) {
  const data = payload?.data ?? payload
  const collection = data?.[collectionKey]

  if (!Array.isArray(collection)) {
    throw new Error(`manual test data verification expected data.${collectionKey} to be an array`)
  }

  return collection
}

function normalizeRecordOrderNo(record) {
  return typeof record?.orderNo === 'string'
    ? record.orderNo
    : typeof record?.order_no === 'string'
      ? record.order_no
      : typeof record?.order_sn === 'string'
        ? record.order_sn
        : ''
}

function normalizeRecordStatus(record) {
  if (typeof record?.status === 'string') {
    return record.status
  }

  if (record?.status && typeof record.status === 'object' && typeof record.status.code === 'string') {
    return record.status.code
  }

  if (typeof record?.statusCode === 'string') {
    return record.statusCode
  }

  return ''
}

export function assertExpectedRecordsInApiPayload({ label, payload, collectionKey, expected }) {
  const collection = unwrapCollection(payload, collectionKey)
  const actualByOrderNo = new Map()

  for (const record of collection) {
    const orderNo = normalizeRecordOrderNo(record)
    if (orderNo) {
      actualByOrderNo.set(orderNo, normalizeRecordStatus(record))
    }
  }

  const missing = []
  const statusMismatches = []

  for (const [orderNo, expectedStatus] of expected) {
    if (!actualByOrderNo.has(orderNo)) {
      missing.push(orderNo)
      continue
    }

    const actualStatus = actualByOrderNo.get(orderNo)
    if (actualStatus !== expectedStatus) {
      statusMismatches.push(`${orderNo}:${actualStatus || '<empty>'}->${expectedStatus}`)
    }
  }

  if (missing.length > 0) {
    throw new Error(`${label} manual test data missing expected orders: ${missing.join(', ')}`)
  }

  if (statusMismatches.length > 0) {
    throw new Error(`${label} manual test data status mismatch: ${statusMismatches.join(', ')}`)
  }

  return {
    label,
    total: collection.length,
    matched: expected.length,
    orderNos: expected.map(([orderNo]) => orderNo)
  }
}

async function requestJson(url, init) {
  const response = await fetch(url, init)
  const text = await response.text()
  let payload

  try {
    payload = JSON.parse(text)
  } catch {
    throw new Error(`request did not return JSON: ${url} -> ${response.status} ${text.slice(0, 200)}`)
  }

  if (!response.ok || payload.code !== 0) {
    throw new Error(`request failed: ${url} -> ${response.status} ${payload.message ?? text.slice(0, 200)}`)
  }

  return payload
}

async function login(apiBaseUrl, phone, password) {
  const payload = await requestJson(`${apiBaseUrl}/v1/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json'
    },
    body: JSON.stringify({ phone, password })
  })

  const token = payload?.data?.token
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error('manual test data verification login did not return a token')
  }

  return token
}

export async function verifyManualTestOrderData(options = {}) {
  const apiBaseUrl = trimTrailingSlash(
    options.apiBaseUrl ??
      process.env.TEST_ORDER_API_BASE_URL ??
      process.env.API_BASE_URL ??
      'http://127.0.0.1:3001/api'
  )
  const phone = String(options.phone ?? process.env.TEST_ORDER_ADMIN_PHONE ?? '13900000000')
  const password = String(options.password ?? process.env.TEST_ORDER_ADMIN_PASSWORD ?? 'Passw0rd!')
  const token = await login(apiBaseUrl, phone, password)
  const headers = {
    authorization: `Bearer ${token}`
  }

  const [rentalPayload, campsitePayload, tourPayload] = await Promise.all([
    requestJson(`${apiBaseUrl}/v1/orders?page=1&pageSize=50`, { headers }),
    requestJson(`${apiBaseUrl}/admin/v1/campsites/bookings?page=1&pageSize=50`, { headers }),
    requestJson(`${apiBaseUrl}/admin/v1/tours/bookings?page=1&pageSize=50`, { headers })
  ])

  return {
    status: 'manual-test-order-data-verified',
    apiBaseUrl,
    checks: [
      assertExpectedRecordsInApiPayload({
        label: 'rental',
        payload: rentalPayload,
        collectionKey: 'orders',
        expected: EXPECTED_MANUAL_TEST_ORDER_DATA.rental
      }),
      assertExpectedRecordsInApiPayload({
        label: 'campsite',
        payload: campsitePayload,
        collectionKey: 'bookings',
        expected: EXPECTED_MANUAL_TEST_ORDER_DATA.campsite
      }),
      assertExpectedRecordsInApiPayload({
        label: 'tour',
        payload: tourPayload,
        collectionKey: 'bookings',
        expected: EXPECTED_MANUAL_TEST_ORDER_DATA.tour
      })
    ]
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.cwd(), process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  verifyManualTestOrderData({
    apiBaseUrl: getCliOption('api-base-url'),
    phone: getCliOption('phone'),
    password: getCliOption('password')
  })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2))
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    })
}
