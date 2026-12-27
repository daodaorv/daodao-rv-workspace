import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import { buildEvidence, evidenceRestriction } from '../utils/guarantee-evidence.mjs'
import { retryKeys, permitted } from '../utils/enterprise-guarantee.ts'
const sub = { status: 'fulfilled', canRecordGuaranteeEvidence: true, evidenceTypes: ['vehicle', 'traffic'] }
const form = { guaranteeType: 'vehicle', recordNo: ' A ', disputesClosed: false, checkedAt: '2026-12-10 09:00', returnedAt: '2026-11-10 08:00' }
test('仅本店已履约子单可补录，跨店、缺权、缺完整取消证据不可放行', () => {
  assert.match(evidenceRestriction({ ...sub, canRecordGuaranteeEvidence: false }), /跨店/)
  assert.match(evidenceRestriction({ ...sub, status: 'cancelled' }), /缺完整取消证据不免验/)
  assert.match(evidenceRestriction({ ...sub, status: 'ready' }), /未履约/)
  assert.ok(evidenceRestriction({ status: 'fulfilled' }))
  assert.throws(() => buildEvidence({ ...sub, evidenceTypes: ['traffic'] }, form))
  assert.throws(() => buildEvidence(sub, { ...form, returnedAt: '2026-02-30 09:00' }))
})
test('车辆必带实际还车，违章首次补录可带还车，已登记不可覆盖', () => {
  const vehicle = buildEvidence(sub, form)
  assert.deepEqual(vehicle, { guaranteeType: 'vehicle', recordNo: 'A', checkedAt: '2026-12-10T01:00:00.000Z', returnedAt: '2026-11-10T00:00:00.000Z', disputesClosed: false })
  const traffic = { ...form, guaranteeType: 'traffic' }
  assert.equal(buildEvidence(sub, traffic).returnedAt, vehicle.returnedAt)
  const recorded = { ...sub, actualReturnedAt: '2026-11-09T00:00:00.000Z' }
  assert.equal(buildEvidence(recorded, form).returnedAt, recorded.actualReturnedAt)
  assert.equal('returnedAt' in buildEvidence(recorded, traffic), false)
})
function api(path, name) {
  const source = readFileSync(new URL(path, import.meta.url), 'utf8').replace(/^import .*$/gm, '').replaceAll('export ', '')
  return runInNewContext(stripTypeScriptTypes(source) + `\n;${name}`, { request: (...args) => JSON.parse(JSON.stringify(args)) })
}
test('门店与小程序请求路径、分、版本、密码、授权编号和重试键', () => {
  const keys = retryKeys()
  const fields = buildEvidence(sub, form)
  const idempotencyKey = keys.forRequest('a/b', 'evidence', fields)
  assert.equal(keys.forRequest('a/b', 'evidence', fields), idempotencyKey)
  assert.match(idempotencyKey, /^.{8,100}$/)
  const evidence = api('../utils/enterprise-orders.js', 'submitGuaranteeEvidence')
  const data = { ...fields, idempotencyKey }
  assert.deepEqual(evidence('a/b', data), ['/ops/v1/enterprise-sub-orders/a%2Fb/guarantee-evidence', { method: 'POST', data, showPermissionAndNotFoundMessages: true }])
  const owner = api('../../miniprogram/api/enterprise.ts', 'writeEnterpriseGuarantee')
  for (const action of ['pay-wallet', 'authorize', 'revoke']) {
    const data = { version: 3, idempotencyKey, ...(action === 'revoke' ? { authorizationId: 'auth' } : { confirmedAmount: 150001, paymentPassword: '000000' }) }
    assert.deepEqual(owner('a/b', { action, data }), [{ url: `/v1/enterprise-guarantees/a%2Fb/${action}`, method: 'POST', data }])
  }
})
test('非主单账号受限，本人自付超额无需复核，超时保键，冲突后换键', async () => {
  const raw = readFileSync(new URL('../../miniprogram/components/enterprise-guarantee/enterprise-guarantee.vue', import.meta.url), 'utf8')
  const script = raw.split('<script setup lang="ts">')[1].split('</script>')[0].replace(/^import .*$/gm, '')
  const pool = { id: 'g', version: 2, amount: 150001, guaranteeType: 'vehicle', manualReview: false, allowedActions: ['pay-wallet', 'authorize'] }
  const calls = [], props = { pool, accountId: 'owner' }
  let user = 'other', statusCode = 0
  const page = runInNewContext(stripTypeScriptTypes(script) + '\n;({submit, password, notice, stale})', {
    defineProps: () => props, defineEmits: () => () => {}, ref: value => ({ value }), watch() {}, computed: get => ({ get value() { return get() } }),
    getCurrentUser: () => ({ id: user }), retryKeys, permitted, money: () => '¥1500.01', uni: { showModal: options => { assert.match(options.content, /本人自付无需复核/); options.success({ confirm: true }) } },
    writeEnterpriseGuarantee: async (_, request) => { calls.push(request.data); throw { statusCode } }
  })
  const send = () => { page.password.value = '000000'; return page.submit('pay-wallet') }
  await send(); await page.submit('authorize'); assert.equal(calls.length, 0)
  user = 'owner'; await send(); await send(); assert.equal(calls[0].idempotencyKey, calls[1].idempotencyKey)
  assert.equal(page.password.value, ''); assert.equal(calls[0].confirmedAmount, 150001)
  statusCode = 409; await send(); assert.equal(page.stale.value, true); page.stale.value = false; await send()
  assert.notEqual(calls[2].idempotencyKey, calls[3].idempotencyKey)
})
test('门店提交超时重试保键，重复点击只提交一次，冲突刷新换键', async () => {
  const source = readFileSync(new URL('../pages/enterprise-orders/GuaranteeEvidence.vue', import.meta.url), 'utf8')
  const script = source.split('<script setup>')[1].split('</script>')[0].replace(/^import .*$/gm, '')
  const calls = [], props = { sub: { ...sub, id: 's' }, refresh: async () => { props.sub = { ...props.sub }; changed() } }
  let changed, statusCode = 0, confirmation
  const page = runInNewContext(script + '\n;({ submit, form, message })', {
    defineProps: () => props, defineEmits: () => () => {}, ref: value => ({ value }), reactive: value => value,
    computed: get => ({ get value() { return get() } }), watch: (_, cb) => { changed = cb },
    buildEvidence, evidenceRestriction, retryKeys, uni: { showModal: options => { confirmation = options.content; options.success({ confirm: true }) } },
    submitGuaranteeEvidence: async (_, data) => {
      calls.push(data)
      if (statusCode === 200) return { id: 's', manualReview: true, message: '保证金已结清，迟报转人工处理' }
      throw Object.assign(Error('连接失败'), { statusCode })
    }
  })
  Object.assign(page.form.value, form)
  await Promise.all([page.submit(), page.submit()]); assert.equal(calls.length, 1)
  statusCode = 409; await page.submit(); assert.equal(calls[1].idempotencyKey, calls[0].idempotencyKey)
  assert.match(page.message.value, /新请求编号/)
  await page.submit(); assert.notEqual(calls[1].idempotencyKey, calls[2].idempotencyKey)
  assert.equal(calls[2].recordNo, 'A')
  const before = props.sub
  statusCode = 200; await page.submit()
  assert.match(confirmation, /确认转人工追踪，不会直接扣款/)
  assert.match(page.message.value, /保证金已结清，迟报转人工处理。凭证和资金未变动/)
  assert.notEqual(props.sub, before)
  assert.ok(evidenceRestriction({ ...sub, canRecordGuaranteeEvidence: false, evidenceTypes: [] }))
  assert.throws(() => buildEvidence({ ...sub, evidenceTypes: ['vehicle'] }, { ...form, guaranteeType: 'traffic' }))
})

test('待复核本人仍可按授权撤销或自付，门店不能执行任何资金动作', () => {
  const pool = { id: 'pool', amount: 150001, version: 1, authorizationId: 'a', authorizationStatus: 'pending_review', manualReview: true, guaranteeType: 'vehicle', status: 'pending', allowedActions: ['pay-wallet', 'revoke'] }
  for (const action of pool.allowedActions) {
    assert.equal(permitted(pool, action, 'owner'), true)
    assert.equal(permitted({ ...pool, allowedActions: [] }, action, 'owner'), false)
  }
  for (const action of ['pay-wallet', 'authorize', 'revoke', 'review', 'deduct', 'report', 'settle']) {
    assert.equal(permitted({ ...pool, allowedActions: [action] }, action, 'store'), false)
  }
  const apiSource = readFileSync(new URL('../utils/enterprise-orders.js', import.meta.url), 'utf8')
  assert.doesNotMatch(apiSource, /enterprise-guarantees\//)
})
