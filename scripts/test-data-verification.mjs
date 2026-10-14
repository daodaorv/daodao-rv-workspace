import { verifyTestDataBackendIdentity } from './test-data-verification-guard.mjs'

await verifyTestDataBackendIdentity()

const apiBase = process.env.TEST_API_BASE_URL
const password = process.env.TEST_ACCOUNT_PASSWORD || 'Passw0rd!'

async function request(path, options = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`${path} failed: ${response.status} ${JSON.stringify(body)}`)
  }
  return body?.data ?? body
}

async function login(phone) {
  const data = await request('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ phone, password })
  })
  if (!data?.token) {
    throw new Error(`login returned no token for ${phone}`)
  }
  return data.token
}

const customerToken = await login('13800000000')
const adminToken = await login('13900000000')
const mobileToken = await login('13700000000')

const checks = []

checks.push(['customer orders', await request('/v1/orders?page=1&pageSize=10', {
  headers: { Authorization: `Bearer ${customerToken}` }
})])
checks.push(['admin finance report', await request('/admin/v1/finance/operating-report?from=2026-06-01&to=2026-06-30', {
  headers: { Authorization: `Bearer ${adminToken}` }
})])
checks.push(['admin inventory calendar', await request('/admin/v1/vehicles/inventory-calendar?startDate=2026-05-18&endDate=2026-05-23', {
  headers: { Authorization: `Bearer ${adminToken}` }
})])
checks.push(['ops workbench', await request('/ops/v1/workbench', {
  headers: { Authorization: `Bearer ${mobileToken}` }
})])
checks.push(['ops tasks', await request('/ops/v1/tasks?page=1&pageSize=20', {
  headers: { Authorization: `Bearer ${mobileToken}` }
})])

for (const [name, data] of checks) {
  if (data == null) throw new Error(`${name} returned empty data`)
  console.log(`ok: ${name}`)
}

console.log('test data verification passed.')
