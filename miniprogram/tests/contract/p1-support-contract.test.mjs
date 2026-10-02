import test from 'node:test'
import assert from 'node:assert/strict'

const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL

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

test('miniprogram P1 support contract stays aligned with backend', async () => {
  const token = await login()
  const headers = {
    'x-contract-test': process.env.MINIPROGRAM_CONTRACT_NAMESPACE ?? 'manual',
    Authorization: `Bearer ${token}`
  }

  const storeDetailPayload = await requestJson('/v1/stores/store_hz_001')
  assert.equal(storeDetailPayload.data.id, 'store_hz_001')
  assert.equal(typeof storeDetailPayload.data.openingDate, 'string')
  assert.equal(typeof storeDetailPayload.data.reviewCount, 'number')
  assert.ok(Array.isArray(storeDetailPayload.data.images))
  assert.ok(Array.isArray(storeDetailPayload.data.facilities))
  assert.ok(Array.isArray(storeDetailPayload.data.services))

  const rentalRulesPayload = await requestJson('/v1/rules/rental?productType=vehicle')
  assert.equal(rentalRulesPayload.data.productType, 'vehicle')
  assert.equal(typeof rentalRulesPayload.data.version, 'string')
  assert.ok(Array.isArray(rentalRulesPayload.data.sections))
  assert.ok(rentalRulesPayload.data.sections.length > 0)
  assert.equal(typeof rentalRulesPayload.data.sections[0].id, 'string')
  assert.equal(typeof rentalRulesPayload.data.sections[0].title, 'string')

  const contactsPayload = await requestJson('/v1/contacts', { headers })
  assert.ok(Array.isArray(contactsPayload.data))
  assert.ok(contactsPayload.data.length > 0)
  assert.equal(typeof contactsPayload.data[0].id, 'string')
  assert.equal(typeof contactsPayload.data[0].name, 'string')
  assert.equal(typeof contactsPayload.data[0].phone, 'string')
  assert.equal(typeof contactsPayload.data[0].driverLicenseNo, 'string')
  assert.equal(typeof contactsPayload.data[0].driverLicenseFront, 'string')
  assert.equal(typeof contactsPayload.data[0].driverLicenseBack, 'string')
  assert.equal(typeof contactsPayload.data[0].isDefault, 'boolean')
})
