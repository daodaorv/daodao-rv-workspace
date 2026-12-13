import { rentalLifecycleStatuses } from '../utils/rental-contract.mjs'

const required = process.env.MOBILE_ADMIN_REQUIRE_REAL_API === '1'
if (!required) {
  console.log(JSON.stringify({ skipped: true, reason: 'real-api-smoke-requires-isolated-runner' }))
} else {
  const { assertSafeIsolatedDatabaseName } = await import('../../scripts/isolated-http-test.lib.mjs')
  const baseUrl = String(process.env.MOBILE_ADMIN_TEST_BASE_URL ?? '').replace(/\/+$/, '')
  let target
  try {
    target = new URL(baseUrl)
  } catch {
    throw new Error('MOBILE_ADMIN_TEST_BASE_URL must be a valid isolated API URL')
  }
  if (target.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(target.hostname) ||
      ['3001', '3201', process.env.BACKEND_PORT].includes(target.port) || target.pathname !== '/api') {
    throw new Error('mobile real API smoke requires an isolated loopback backend, not the development backend')
  }
  if (String(process.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '') !== baseUrl) {
    throw new Error('mobile API target must match the isolated backend URL')
  }

  let databaseUrl
  try {
    databaseUrl = new URL(process.env.TEST_DATABASE_URL)
  } catch {
    throw new Error('mobile real API smoke requires TEST_DATABASE_URL')
  }
  if (!['127.0.0.1', 'localhost'].includes(databaseUrl.hostname)) {
    throw new Error('mobile real API smoke requires a local temporary database')
  }
  const databaseName = decodeURIComponent(databaseUrl.pathname.split('/').filter(Boolean).at(-1) ?? '')
  assertSafeIsolatedDatabaseName(databaseName)
  const token = process.env.ISOLATED_TEST_TOKEN
  if (!token) throw new Error('mobile real API smoke requires an isolated test token')

  const readyUrl = `${target.origin}/ready`
  const ready = await fetch(readyUrl, { signal: AbortSignal.timeout(5_000) })
  if (!ready.ok) throw new Error(`backend not ready at ${readyUrl}`)

  const identity = await fetch(`${target.origin}/ready/identity`, {
    headers: { 'x-isolated-test-token': token },
    signal: AbortSignal.timeout(5_000)
  })
  const payload = await identity.json()
  if (!identity.ok || payload?.data?.databaseName !== databaseName) {
    throw new Error('mobile backend database identity does not match the temporary database')
  }

  const unauthenticatedFees = await fetch(`${target}/ops/v1/value-fees?businessLine=rental&page=1&pageSize=1`, {
    signal: AbortSignal.timeout(5_000)
  })
  if (unauthenticatedFees.status !== 401) throw new Error(`mobile value-fees unauthenticated guard failed: ${unauthenticatedFees.status}`)

  const login = await fetch(`${target}/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone: '13900000000', password: 'Passw0rd!' }),
    signal: AbortSignal.timeout(5_000)
  })
  if (!login.ok) throw new Error(`mobile smoke login failed: ${login.status}`)
  const loginPayload = await login.json()
  const accessToken = loginPayload?.data?.token
  if (!accessToken) throw new Error('mobile smoke login did not return an access token')
  const fees = await fetch(`${target}/ops/v1/value-fees?businessLine=rental&status=active&page=1&pageSize=20`, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(5_000)
  })
  if (!fees.ok) throw new Error(`mobile value-fees read failed: ${fees.status}`)
  const feePayload = await fees.json()
  const fee = feePayload?.data?.items?.[0]
  if (!fee) throw new Error('mobile smoke expected at least one rental value fee')
  const updatePayload = {
    version: fee.version, code: fee.code, name: fee.name, description: fee.description ?? '', businessLine: fee.businessLine,
    feeType: fee.feeType, pricingUnit: fee.pricingUnit, priceCents: fee.priceCents,
    scope: fee.scope ?? {},
    scopeType: fee.scopeType ?? 'platform',
    quantityUnit: fee.quantityUnit,
    maxQuantity: fee.maxQuantity,
    excludeFromCommission: fee.excludeFromCommission,
    required: fee.required,
    defaultSelected: fee.defaultSelected,
    maxDays: fee.maxDays
  }
  const firstUpdate = await fetch(`${target}/ops/v1/value-fees/${encodeURIComponent(fee.id)}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(updatePayload), signal: AbortSignal.timeout(5_000)
  })
  if (!firstUpdate.ok) throw new Error(`mobile value-fees update failed: ${firstUpdate.status}`)
  const staleUpdate = await fetch(`${target}/ops/v1/value-fees/${encodeURIComponent(fee.id)}`, {
    method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${accessToken}` },
    body: JSON.stringify(updatePayload), signal: AbortSignal.timeout(5_000)
  })
  if (staleUpdate.status !== 409) throw new Error(`mobile value-fees stale version guard failed: ${staleUpdate.status}`)

  const staffLogin = await fetch(`${target}/v1/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ phone: '13700000000', password: 'Passw0rd!' }),
    signal: AbortSignal.timeout(5_000)
  })
  const staffToken = staffLogin.ok ? (await staffLogin.json())?.data?.token : null
  if (!staffToken) throw new Error(`mobile staff login failed: ${staffLogin.status}`)
  const staffHeaders = { authorization: `Bearer ${staffToken}` }
  const workspaceResponse = await fetch(`${target}/v1/auth/workspace`, { headers: staffHeaders, signal: AbortSignal.timeout(5_000) })
  const workspace = workspaceResponse.ok ? (await workspaceResponse.json()).data : null
  if (workspace?.scope !== 'store' || !workspace.stores.some(store => store.id === 'store_hz_001')) throw new Error('测试员工缺少杭州门店授权')
  const selection = await fetch(`${target}/v1/auth/workspace`, {
    method: 'PUT', headers: { ...staffHeaders, 'content-type': 'application/json' },
    body: JSON.stringify({ storeId: 'store_hz_001' }), signal: AbortSignal.timeout(5_000)
  })
  if (!selection.ok || (await selection.json()).data.currentStoreId !== 'store_hz_001') throw new Error('测试员工选择工作门店失败')
  const workbench = await fetch(`${target}/ops/v1/workbench`, {
    headers: { authorization: `Bearer ${staffToken}` }, signal: AbortSignal.timeout(5_000)
  })
  const workbenchData = workbench.ok ? (await workbench.json())?.data : null
  if (!Number.isInteger(workbenchData?.summary?.pending) || !Array.isArray(workbenchData?.notifications)) {
    throw new Error(`mobile staff workbench response invalid: ${workbench.status}`)
  }

  const profileResponse = await fetch(`${target}/v1/users/profile`, { headers: staffHeaders, signal: AbortSignal.timeout(5_000) })
  const profile = profileResponse.ok ? (await profileResponse.json()).data : null
  if (profile?.userType !== 'staff') {
    throw new Error(`门店员工身份不符：${profileResponse.status}`)
  }
  const platformOfficePaths = [
    '/enterprise-bookings/master-orders', '/orders/incidents/reconciliation/export',
    '/mall/consignment-mandates', '/sales-orders'
  ]
  for (const path of platformOfficePaths) {
    const response = await fetch(`${target}/ops/v1${path}`, { headers: staffHeaders, signal: AbortSignal.timeout(5_000) })
    if (response.status !== 403) throw new Error(`门店员工访问平台业务 ${path} 应被拒绝，实际为 ${response.status}`)
  }
  const staffFees = await fetch(`${target}/ops/v1/value-fees?businessLine=rental&pageSize=50`, {
    headers: staffHeaders, signal: AbortSignal.timeout(5_000)
  })
  const staffCatalog = staffFees.ok ? (await staffFees.json()).data : null
  const platformFee = staffCatalog?.items.find(item => item.scopeType === 'platform')
  if (staffCatalog?.scopeType !== 'store' || staffCatalog.storeId !== 'store_hz_001' || !platformFee || platformFee.actions.length) {
    throw new Error('门店员工应可查询平台费用，并且只能查看该费用')
  }
  const calendarResponse = await fetch(`${target}/ops/v1/vehicles/inventory-calendar?startDate=2026-09-10&endDate=2026-09-12`, {
    headers: staffHeaders, signal: AbortSignal.timeout(5_000)
  })
  if (calendarResponse.status !== 403) throw new Error(`无车辆管理权限的员工访问车辆日历应返回 403，实际为 ${calendarResponse.status}`)
  const ordersResponse = await fetch(`${target}/ops/v1/rental-orders?page=1&pageSize=20`, {
    headers: staffHeaders, signal: AbortSignal.timeout(5_000)
  })
  const orders = ordersResponse.ok ? (await ordersResponse.json())?.data?.orders : null
  const storeId = 'store_hz_001'
  if (!Array.isArray(orders) || orders.length === 0 || orders.some(order =>
    order.pickupStoreId !== storeId && order.returnStoreId !== storeId
  )) throw new Error(`mobile staff rental orders missing or outside the seeded store: ${ordersResponse.status}`)
  if (orders.some(order => !rentalLifecycleStatuses.includes(order.status))) {
    throw new Error('门店订单列表返回了租赁契约未定义的状态')
  }

  const order = orders[0]
  const detailResponse = await fetch(`${target}/ops/v1/rental-orders/${encodeURIComponent(order.id)}`, {
    headers: staffHeaders, signal: AbortSignal.timeout(5_000)
  })
  const detail = detailResponse.ok ? (await detailResponse.json())?.data : null
  if (detail?.id !== order.id || detail.orderNo !== order.orderNo || Object.hasOwn(detail, 'contactPhone') ||
      (detail.contactPhoneMasked !== null && !/^\d{3}\*{4}\d{4}$/.test(detail.contactPhoneMasked))) {
    throw new Error(`mobile staff rental detail or phone masking invalid: ${detailResponse.status}`)
  }

  console.log(JSON.stringify({ ready: true, readyUrl, databaseName, valueFeeCount: feePayload?.data?.items?.length ?? 0, storeOrderCount: orders.length, orderDetailVerified: true }))
}
