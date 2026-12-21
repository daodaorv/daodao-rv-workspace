import test from 'node:test'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import { convertKeysToCamel } from '../../utils/case-converter.ts'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { enterpriseGuaranteeTypeLabel, enterpriseRentalStatusLabel } from '../../../mobile-admin/utils/enterprise-rental-labels.mjs'

import {
  buildEnterpriseBookingPayload,
  ENTERPRISE_BOOKING_SCENARIOS,
  ENTERPRISE_SETTLEMENT_METHODS,
  getEnterpriseScenarioLabel
} from '../../utils/enterprise.ts'

const miniprogramRoot = existsSync(join(process.cwd(), 'pages.json'))
  ? process.cwd()
  : join(process.cwd(), 'miniprogram')

test('企业主单列表经过真实字段转换后保留子单数量', () => {
  const result = convertKeysToCamel({ items: [0, 2].map(subOrderCount => ({ subOrderCount, _count: { subOrders: subOrderCount } })) })
  assert.deepEqual(result.items, [{ subOrderCount: 0, Count: { subOrders: 0 } }, { subOrderCount: 2, Count: { subOrders: 2 } }])
})

test('customer enterprise detail maps known and unknown order, guarantee and invoice codes', () => {
  const detail = readFileSync(join(miniprogramRoot, 'pages/business/enterprise/detail.vue'), 'utf8')
  for (const [category, expression, value, expected] of [
    ['master', 'order.status', 'settled', '已结算'],
    ['subOrder', 'item.status', 'suspended', '已暂停'],
    ['inventory', 'item.inventoryStatus', 'confirmed', '库存已确认'],
    ['guarantee', 'item.status', 'frozen', '已冻结'],
    ['invoice', 'invoice.status', 'issued', '已开票']
  ] as const) {
    assert.ok(detail.includes(`{{ enterpriseRentalStatusLabel('${category}', ${expression}) }}`))
    assert.equal(enterpriseRentalStatusLabel(category, value), expected)
    assert.equal(enterpriseRentalStatusLabel(category, 'future_status'), '状态待核查')
  }
  assert.ok(detail.includes('{{ enterpriseGuaranteeTypeLabel(item.guaranteeType) }}'))
  assert.equal(enterpriseGuaranteeTypeLabel('vehicle'), '车辆保证金')
  assert.equal(enterpriseGuaranteeTypeLabel('future_type'), '保证金类型待核查')
})

test('enterprise booking constants stay within current business scope', () => {
  assert.deepEqual(ENTERPRISE_BOOKING_SCENARIOS, [
    'enterprise_rental',
    'team_building',
    'event_support',
    'long_term_contract'
  ])
  assert.deepEqual(ENTERPRISE_SETTLEMENT_METHODS, [
    'offline_bank_transfer',
    'platform_balance',
    'monthly_settlement'
  ])
  assert.equal(getEnterpriseScenarioLabel('team_building'), '团建活动')
})

test('buildEnterpriseBookingPayload trims input and keeps readiness flags explicit', () => {
  assert.deepEqual(
    buildEnterpriseBookingPayload({
      companyName: ' 叨叨企业 ',
      contactName: ' 王经理 ',
      contactPhone: ' 13800000000 ',
      businessScenario: 'team_building',
      vehicleCount: '4' as never,
      attendeeCount: 30,
      startTime: ' 2026-08-01T09:00:00.000Z ',
      endTime: ' 2026-08-03T18:00:00.000Z ',
      pickupCity: ' 杭州 ',
      itinerary: ' 莫干山团建 ',
      budgetAmount: '68000' as never,
      contractRequired: true,
      invoiceRequired: true,
      creditRequired: true,
      settlementMethod: 'monthly_settlement'
    }),
    {
      companyName: '叨叨企业',
      contactName: '王经理',
      contactPhone: '13800000000',
      businessScenario: 'team_building',
      vehicleCount: 4,
      attendeeCount: 30,
      startTime: '2026-08-01T09:00:00.000Z',
      endTime: '2026-08-03T18:00:00.000Z',
      pickupCity: '杭州',
      itinerary: '莫干山团建',
      budgetAmount: 68000,
      contractRequired: true,
      invoiceRequired: true,
      creditRequired: true,
      settlementMethod: 'monthly_settlement'
    }
  )
})

test('buildEnterpriseBookingPayload rejects missing required fields before request', () => {
  assert.throws(
    () => buildEnterpriseBookingPayload({ companyName: '叨叨企业' }),
    /请补齐企业名称、联系人、手机号和用车时间/
  )
})

test('enterprise booking page is registered and reachable from homepage services', () => {
  const pagesJson = JSON.parse(readFileSync(join(miniprogramRoot, 'pages.json'), 'utf8'))
  const businessPackage = pagesJson.subPackages.find((item: any) => item.root === 'pages/business')
  assert.ok(businessPackage)
  assert.ok(
    businessPackage.pages.some((page: any) => page.path === 'enterprise/booking'),
    'pages/business/enterprise/booking should be registered'
  )

  const serviceGridSource = readFileSync(join(miniprogramRoot, 'components/business/ServiceGrid.vue'), 'utf8')
  assert.match(serviceGridSource, /企业团建/)
  assert.match(serviceGridSource, /\/pages\/business\/enterprise\/booking/)
})

for (const status of ['quoted', 'pending_payment']) {
  test('企业钱包确认时绑定主单和整数分，切换订单取消支付 ' + status, async () => {
    const source = readFileSync(join(miniprogramRoot, 'pages/business/enterprise/detail.vue'), 'utf8')
      .split('<script setup lang="ts">')[1].split('</script>')[0].replace(/^import .*$/gm, '')
    const calls: unknown[][] = []
    let confirm!: () => void
    const page = runInNewContext(stripTypeScriptTypes(source) + '\n;({ order, orderId, payByWallet })', {
      ref: (value: unknown) => ({ value }), computed: (get: () => unknown) => ({ get value() { return get() } }),
      onLoad: () => {}, isLoggedIn: () => false,
      payEnterpriseMasterOrderByWallet: (...args: unknown[]) => calls.push(args),
      uni: { showToast: () => {}, showModal: ({ title, success }: { title: string; success: (result: object) => void }) => {
        assert.ok(title.includes('¥12.34'))
        confirm = () => success({ confirm: true, content: '123456' })
      } }
    })
    page.orderId.value = 'a'
    page.order.value = { id: 'a', status, actualAmount: 1234, paidAmount: 0 }
    const paying = page.payByWallet()
    page.order.value.actualAmount = 1500
    confirm()
    await paying
    assert.deepEqual(calls, [['a', '123456', 1234]])
    page.order.value.actualAmount = 1234
    const switching = page.payByWallet()
    page.order.value.id = 'b'
    confirm()
    await switching
    assert.equal(calls.length, 1)
  })
}
