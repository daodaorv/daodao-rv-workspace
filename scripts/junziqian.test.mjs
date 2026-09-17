import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { buildJunziqianAuth, JunziqianReadClient, parseJunziqianSignStatus, verifyJunziqianCallback } from '../backend/src/lib/junziqian.ts'

const credentials = { appKey: 'unit-test-key', appSecret: 'unit-test-secret' }
const now = 1_800_000_000_000
function callback(overrides = {}) {
  const fields = { method: 'sign.status', version: '1.0.0', data: '{ "applyNo": "APLtest", "signStatus": 1 }', timestamp: String(now), appkey: credentials.appKey, ...overrides }
  const sign = createHash('sha1').update(`data${fields.data}method${fields.method}version${fields.version}timestamp${fields.timestamp}appKey${fields.appkey}appSecret${credentials.appSecret}`).digest('hex')
  return new URLSearchParams({ ...fields, sign })
}

test('request signing follows literal provider order, milliseconds and sha256', () => {
  const nonce = '0123456789abcdef0123456789abcdef'
  const result = buildJunziqianAuth(credentials, now, nonce)
  assert.equal(result.sign, createHash('sha256').update(`nonce${nonce}ts1800000000000app_keyunit-test-keyapp_secretunit-test-secret`).digest('hex'))
  assert.equal(result.encry_method, 'sha256')
  assert.equal(result.ts, String(now))
  assert.notEqual(buildJunziqianAuth(credentials).nonce, buildJunziqianAuth(credentials).nonce)
  assert.throws(() => buildJunziqianAuth(credentials, now, 'bad'))
  assert.throws(() => buildJunziqianAuth({ appKey: '', appSecret: '' }))
})

test('callback signs exact original data string, not reserialized JSON', () => {
  const form = callback()
  assert.ok(verifyJunziqianCallback(form.toString(), credentials, now))
  form.set('data', JSON.stringify(JSON.parse(form.get('data'))))
  assert.equal(verifyJunziqianCallback(form.toString(), credentials, now), null)
})

test('callback rejects bad signatures, wrong application, duplicate keys, missing fields and extra keys', () => {
  for (const alter of [
    form => form.set('sign', '0'.repeat(40)),
    form => form.set('sign', 'not hex'),
    form => form.set('appkey', 'other-key'),
    form => form.append('data', '{}'),
    form => form.delete('method'),
    form => form.set('untrusted', '1')
  ]) {
    const form = callback(); alter(form)
    assert.equal(verifyJunziqianCallback(form.toString(), credentials, now), null)
  }
})

test('callback window permits normal 3-minute retries but rejects stale/future/invalid times', () => {
  assert.ok(verifyJunziqianCallback(callback().toString(), credentials, now + 9 * 60_000))
  assert.equal(verifyJunziqianCallback(callback().toString(), credentials, now + 16 * 60_000), null)
  assert.equal(verifyJunziqianCallback(callback().toString(), credentials, now - 120_000), null)
  assert.equal(verifyJunziqianCallback(callback({ timestamp: 'bad' }).toString(), credentials, now), null)
  assert.equal(verifyJunziqianCallback(callback().toString(), credentials, now, -1), null)
})

test('callback deduplication fingerprint is stable; actual durable dedup is not implemented here', () => {
  assert.equal(verifyJunziqianCallback(callback().toString(), credentials, now).eventKey,
    verifyJunziqianCallback(callback().toString(), credentials, now).eventKey)
})

test('signed does not mean preserved; unknown provider states fail closed', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(parseJunziqianSignStatus), ['unsigned', 'signed', 'refused', 'preserved', 'invalidated'])
  for (const value of [5, -1, 1.5, '1', null]) assert.throws(() => parseJunziqianSignStatus(value))
})

test('read client uses form POST, no query secrets, redirect rejection and whole-contract status', async () => {
  const calls = []
  const client = new JunziqianReadClient({ ...credentials, fetcher: async (url, init) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/status') ? 3 : undefined }))
  } })
  await client.ping()
  assert.equal(await client.signStatus('APLtest'), 'preserved')
  assert.equal(calls[0].url, 'https://api.sandbox.junziqian.com/v2/ping')
  assert.equal(calls[0].init.redirect, 'error')
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.body.get('app_secret'), null)
  assert.equal(calls[1].init.body.get('fullName'), null)
  assert.equal(calls[1].init.body.get('applyNo'), 'APLtest')
  assert.ok(calls[0].init.signal instanceof AbortSignal)
})

test('errors never expose provider response or fetch causes and never auto-retry', async () => {
  for (const fetcher of [
    async () => new Response(JSON.stringify({ success: false, msg: 'private identity unit-test-secret', resultCode: 'unit-test-secret' })),
    async () => { throw new Error('unit-test-secret') },
    async () => new Response('not json'),
    async () => new Response('{}'),
    async () => new Response('{"success":"true"}'),
    async () => new Response('error', { status: 503 })
  ]) {
    let count = 0
    const client = new JunziqianReadClient({ ...credentials, fetcher: (...args) => { count++; return fetcher(...args) } })
    await assert.rejects(client.ping(), error => !String(error).includes('unit-test-secret') && !error.cause)
    assert.equal(count, 1)
  }
})

test('rejects untrusted hosts, redirects-as-config, credentials-in-url and invalid timeout', () => {
  for (const serviceUrl of ['http://api.sandbox.junziqian.com', 'https://evil.example', 'https://api.sandbox.junziqian.com@evil.example', 'https://api.sandbox.junziqian.com/path']) {
    assert.throws(() => new JunziqianReadClient({ ...credentials, serviceUrl }))
  }
  assert.throws(() => new JunziqianReadClient({ ...credentials, timeoutMs: 0 }))
})

test('organization query validates input, response and maps status without exposing provider message', async () => {
  for (const [status, expected] of [[0, 'pending'], [1, 'approved'], [2, 'rejected']]) {
    const client = new JunziqianReadClient({ ...credentials, fetcher: async () => new Response(JSON.stringify({ success: true, data: { status } })) })
    assert.equal(await client.organizationAuditStatus('test@example.invalid'), expected)
    await assert.rejects(client.organizationAuditStatus('bad'))
    await assert.rejects(client.signStatus('bad'))
  }
  const client = new JunziqianReadClient({ ...credentials, fetcher: async () => new Response('{"success":true,"data":{"status":9}}') })
  await assert.rejects(client.organizationAuditStatus('test@example.invalid'))
})
