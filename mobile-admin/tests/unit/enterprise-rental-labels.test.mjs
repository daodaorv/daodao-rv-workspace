import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { enterpriseGuaranteeTypeLabel, enterpriseRentalStatusLabel as label } from '../../utils/enterprise-rental-labels.mjs'

test('enterprise rental statuses are scoped to each field, including schema defaults', () => {
  for (const [category, status, expected] of [
    ['master', 'draft', '草稿'], ['master', 'settled', '已结算'], ['master', 'partially_fulfilled', '部分履约'], ['subOrder', 'ready', '待履约'], ['subOrder', 'suspended', '已暂停'],
    ['contract', 'pending', '待签署'], ['payment', 'UNPAID', '待支付'], ['invoice', 'pending', '待开票'],
    ['inventory', 'confirmed', '库存已确认'], ['guarantee', 'partially_deducted', '部分扣减']
  ]) assert.equal(label(category, status), expected)
  for (const value of ['__proto__', 'future_status', null]) assert.equal(label('master', value), '状态待核查')
})

test('enterprise order page uses the display mapping without replacing the action status gates', () => {
  const page = readFileSync(new URL('../../pages/enterprise-orders/index.vue', import.meta.url), 'utf8')
  for (const [category, field] of Object.entries({ master: 'item.status', contract: 'selected.contractStatus', payment: 'selected.paymentStatus', invoice: 'selected.invoiceStatus', subOrder: 'sub.status', inventory: 'sub.inventoryStatus', guarantee: 'guarantee.status' })) {
    assert.ok(page.includes(`{{ enterpriseRentalStatusLabel('${category}', ${field}) }}`))
  }
  assert.ok(page.includes("sub.inventoryStatus === 'confirmed'"))
  assert.match(page, /@click="fulfill\(sub\.id\)"/)
})

test('enterprise admin wallet payment and invoice are read-only', () => {
  const page = readFileSync(new URL('../../pages/enterprise-orders/index.vue', import.meta.url), 'utf8')
  const api = readFileSync(new URL('../../utils/enterprise-orders-api.mjs', import.meta.url), 'utf8')
  assert.match(page, /<text v-if="hasPendingGuarantee"[^>]*>后台余额支付未开放<\/text>/)
  assert.match(page, /guaranteeLedgers\.some\(row => row\.status === 'pending'\)/)
  assert.match(page, /<text[^>]+>后台开票未开放<\/text>/)
  assert.doesNotMatch(page, /payPendingGuarantees|issueInvoice|payEnterpriseGuarantee|createEnterpriseInvoice|生成统一发票/)
  assert.doesNotMatch(api, /pay-wallet|\/invoice\b/)
  assert.match(api, /\/fulfill\b/)
})

test('enterprise guarantee types distinguish vehicle, traffic and unknown', () => {
  assert.equal(enterpriseGuaranteeTypeLabel('vehicle'), '车辆保证金')
  assert.equal(enterpriseGuaranteeTypeLabel('traffic'), '违章保证金')
  for (const value of ['__proto__', 'future_guarantee', null]) assert.equal(enterpriseGuaranteeTypeLabel(value), '保证金类型待核查')
  const page = readFileSync(new URL('../../pages/enterprise-orders/index.vue', import.meta.url), 'utf8')
  assert.ok(page.includes('{{ enterpriseGuaranteeTypeLabel(guarantee.guaranteeType) }}'))
})
