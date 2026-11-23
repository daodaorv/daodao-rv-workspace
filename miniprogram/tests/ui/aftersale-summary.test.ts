import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'

import {
  buildAftersaleSummaryCard,
  buildAftersaleTimelineCard,
  canStartGuaranteePayment,
  canStartIncidentPayment,
  getAdditionalChargeStatusText,
  getGuaranteeStatusText,
  getGuaranteeTypeText,
  getIncidentPaymentStatusText
} from '../../pages/order/aftersale-summary.ts'

test('additional charge confirmation and wallet payment apply the server result without a detail reload', async () => {
  const source = readFileSync(new URL('../../pages/order/detail.vue', import.meta.url), 'utf8')
  const actions = source.match(/function applyAdditionalChargeStatus[\s\S]*?(?=\n(?:const|async function|function) (?!applyAdditionalChargeStatus|confirmAdditionalCharge|submitAdditionalChargePayment))/)?.[0]
  assert.ok(actions)
  const charge = { id: 'charge-a', status: 'pending_confirmation', amount: 100, reason: '费用测试' }
  const other = { ...charge, id: 'charge-b' }
  const additionalCharges = { value: [charge, other] }
  const additionalChargePassword = { value: '123456' }
  const payingAdditionalChargeId = { value: charge.id }
  const toasts: string[] = []
  const state = runInNewContext(`${stripTypeScriptTypes(actions)}\n;({confirmAdditionalCharge, submitAdditionalChargePayment})`, {
    additionalCharges, additionalChargePassword, payingAdditionalChargeId, additionalChargeBusy: { value: false },
    confirmRentalAdditionalCharge: async (id: string) => ({ data: { id, status: 'pending_payment' } }),
    payRentalAdditionalCharge: async (id: string) => ({ data: { id, status: 'paid' } }),
    uni: { showModal: async () => ({ confirm: true }), showToast: ({ title }: { title: string }) => toasts.push(title) }
  })
  await state.submitAdditionalChargePayment(charge)
  assert.equal(additionalCharges.value[0].status, 'pending_confirmation')
  await state.confirmAdditionalCharge(charge)
  assert.equal(additionalCharges.value[0].status, 'pending_payment')
  payingAdditionalChargeId.value = other.id
  await state.submitAdditionalChargePayment(additionalCharges.value[0])
  assert.equal(additionalCharges.value[0].status, 'pending_payment')
  payingAdditionalChargeId.value = charge.id
  await state.submitAdditionalChargePayment(additionalCharges.value[0])
  assert.equal(additionalCharges.value[0].status, 'paid')
  assert.equal(additionalCharges.value[1], other)
  assert.equal(additionalChargePassword.value, '')
  assert.equal(payingAdditionalChargeId.value, '')
  assert.deepEqual(toasts, ['附加费用支付成功'])
})

test('keeps vehicle and violation deposits distinct from unrecognized guarantee records', () => {
  assert.equal(getGuaranteeTypeText('rental_deposit'), '车辆保证金')
  assert.equal(getGuaranteeTypeText('violation_deposit'), '违章保证金')
  assert.equal(getGuaranteeTypeText('unknown'), '保证金类型待核查')
  assert.equal(getGuaranteeStatusText('refund_pending'), '原路退款处理中')
  assert.equal(getGuaranteeStatusText('__proto__'), '保证金状态待核查')
})

test('requires backend approval and a recognized payable deposit status before starting payment', () => {
  const item = { guaranteeType: 'violation_deposit', status: 'unpaid', canPay: true }
  assert.equal(canStartGuaranteePayment(item), true)
  assert.equal(canStartGuaranteePayment({ ...item, status: 'pending' }), true)
  assert.equal(canStartGuaranteePayment({ ...item, canPay: false }), false)
  assert.equal(canStartGuaranteePayment({ ...item, status: 'frozen' }), false)
  assert.equal(canStartGuaranteePayment({ ...item, status: 'unknown' }), false)
  assert.equal(canStartGuaranteePayment({ ...item, guaranteeType: 'unknown' }), false)
})

test('distinguishes an expired top-up from an unknown deadline or an unresolved payment', () => {
  const now = Date.parse('2026-11-20T12:00:00Z')
  const item = { status: 'pending', expiresAt: '2026-11-20T12:00:00Z' }
  assert.equal(getIncidentPaymentStatusText(item, now), '已失效')
  assert.equal(getIncidentPaymentStatusText({ ...item, pendingPaymentNo: 'test' }, now), '在线付款待核验')
  assert.equal(getIncidentPaymentStatusText({ ...item, expiresAt: 'unknown' }, now), '补款状态待核查')
  assert.equal(getIncidentPaymentStatusText({ ...item, status: '__proto__' }, now), '补款状态待核查')
})

test('keeps additional charge states readable without exposing unknown codes', () => {
  assert.equal(getAdditionalChargeStatusText('pending_confirmation'), '待确认')
  assert.equal(getAdditionalChargeStatusText('pending_payment'), '待支付')
  assert.equal(getAdditionalChargeStatusText('paid'), '已支付')
  assert.equal(getAdditionalChargeStatusText('unmapped'), '费用状态待核查')
})

test('prevents starting incident payments at the exact deadline', () => {
  const expiresAt = '2026-11-19T01:00:00.000Z'
  const deadline = Date.parse(expiresAt)
  assert.equal(canStartIncidentPayment('settled_pending_payment', { status: 'pending', expiresAt }, deadline - 1), true)
  assert.equal(canStartIncidentPayment('settled_pending_payment', { status: 'pending', expiresAt }, deadline), false)
  assert.equal(canStartIncidentPayment('settled_pending_payment', { status: 'paid', expiresAt }, deadline - 1), false)
  assert.equal(canStartIncidentPayment('settled_pending_payment', { status: 'pending', expiresAt: 'invalid' }, deadline), false)
  for (const status of ['pending', 'in_use', 'completed', 'cancelled', 'refunded', 'unknown_status', undefined]) {
    assert.equal(canStartIncidentPayment(status, { status: 'pending', expiresAt }, deadline - 1), false, String(status))
  }
})

test('uses Chinese fallback labels for uncatalogued aftersale codes', () => {
  const card = buildAftersaleSummaryCard({
    hasAftersale: true,
    renewals: { latest: { status: 'awaiting_new_review', requestedDays: 2, totalAmount: 100 } },
    incidents: { latest: { reportType: '__proto__', status: 'new_incident_status' } },
    resolutions: { latest: { claimStatus: 'constructor' } }
  } as Parameters<typeof buildAftersaleSummaryCard>[0])

  assert.deepEqual(card?.rows, [
    { label: '续租申请', value: '续租状态待核查，2天，¥100.00' },
    { label: '异常申报', value: '异常状态待核查' },
    { label: '理赔/赔付', value: '理赔状态待核查' }
  ])
})

test('builds customer-visible aftersale summary rows', () => {
  const card = buildAftersaleSummaryCard({
    hasAftersale: true,
    renewals: {
      total: 1,
      pendingCount: 0,
      approvedCount: 1,
      rejectedCount: 0,
      latest: {
        extensionNo: 'RNORDERDETAIL01',
        requestedDays: 2,
        status: 'approved',
        totalAmount: 1000,
        createdAt: '2026-05-06T08:00:00.000Z'
      }
    },
    incidents: {
      total: 1,
      statusCounts: { processing: 1 },
      latest: {
        reportNo: 'IRORDERDETAIL01',
        reportType: 'accident',
        status: 'processing',
        createdAt: '2026-05-06T08:10:00.000Z'
      }
    },
    resolutions: {
      total: 1,
      statusCounts: { settled: 1 },
      totalApprovedClaimAmount: 600,
      totalCompensationAmount: 120,
      totalDeductGuaranteeAmount: 50,
      latest: {
        resolutionNo: 'RSORDERDETAIL01',
        responsibility: 'shared',
        claimStatus: 'approved',
        compensationType: 'wallet_credit',
        compensationAmount: 120,
        resolution: '已确认保险理赔，平台补偿将按处理结果发放。',
        status: 'settled',
        updatedAt: '2026-05-06T08:20:00.000Z',
        payeeAccountNo: '6222000000000000'
      }
    },
    expenses: {
      total: 1,
      pendingCount: 0,
      approvedCount: 1,
      rejectedCount: 0,
      approvedAmount: 380,
      taxAmount: 12,
      paymentProofAttachments: ['https://example.com/internal/payment-proof.pdf']
    },
    guarantees: {
      total: 1,
      frozenAmount: 1500,
      deductedAmount: 50,
      releasedAmount: 450
    },
    vendorSettlements: {
      total: 1,
      paidCount: 1,
      payableAmount: 380,
      paidAmount: 380,
      paymentReferenceNo: 'BANK-SECRET-REF'
    }
  } as any)

  assert.ok(card)
  assert.equal(card.title, '售后进展')
  assert.deepEqual(card.rows, [
    { label: '续租申请', value: '已通过，2天，¥1000.00' },
    { label: '异常申报', value: '事故处理中' },
    { label: '理赔/赔付', value: '理赔通过，补偿¥120.00' },
    { label: '费用审核', value: '已审核¥380.00，税额¥12.00' },
    { label: '保证金', value: '冻结¥1500.00，扣减¥50.00，释放¥450.00' },
    { label: '处理进度', value: '售后费用已处理¥380.00' }
  ])
  const serialized = JSON.stringify(card)
  assert.equal(serialized.includes('6222000000000000'), false)
  assert.equal(serialized.includes('BANK-SECRET-REF'), false)
  assert.equal(serialized.includes('payment-proof.pdf'), false)
})

test('empty aftersale summary does not render a card', () => {
  assert.equal(buildAftersaleSummaryCard(null), null)
  assert.equal(buildAftersaleSummaryCard({ hasAftersale: false } as any), null)
})

test('builds customer-visible labels for expanded incident types', () => {
  const cases = [
    { reportType: 'rescue', expected: '救援处理中' },
    { reportType: 'violation', expected: '违章处理中' },
    { reportType: 'dispute', expected: '争议处理中' }
  ]

  for (const item of cases) {
    const card = buildAftersaleSummaryCard({
      hasAftersale: true,
      incidents: {
        total: 1,
        statusCounts: { processing: 1 },
        latest: {
          reportNo: 'IRORDERDETAIL02',
          reportType: item.reportType,
          status: 'processing',
          createdAt: '2026-05-06T08:10:00.000Z'
        }
      }
    } as any)

    assert.ok(card)
    assert.deepEqual(card.rows, [
      { label: '异常申报', value: item.expected }
    ])
  }
})

test('distinguishes order lifecycle from renewal payment status', () => {
  const fields = { title: '进展', occurredAt: '2026-05-06T14:00:00.000Z' }
  const card = buildAftersaleTimelineCard([
    { ...fields, id: '1', category: 'order_status', status: 'paid' },
    { ...fields, id: '2', category: 'renewal', status: 'paid' },
    { ...fields, id: '3', category: 'renewal', status: 'pending_payment' },
    { ...fields, id: '4', category: 'vendor_settlement', status: 'not_a_public_status' }
  ])
  assert.deepEqual(card?.items.map(item => item.status), ['已支付，待确认', '已支付', '待支付', '待核查'])
})

test('builds sanitized aftersale timeline card', () => {
  const card = buildAftersaleTimelineCard([
    {
      id: 'vendor-settlement-1',
      category: 'vendor_settlement',
      title: '售后费用已处理',
      description: '售后费用已完成处理。',
      status: 'paid',
      occurredAt: '2026-05-06T14:00:00.000Z',
      amount: 380,
      meta: {
        settlementNo: 'VSORDERDETAIL01',
        paymentReferenceNo: 'BANK-SECRET-REF',
        payeeAccountNo: '6222000000000000'
      }
    },
    {
      id: 'incident-1',
      category: 'incident_reported',
      title: '事故申报已提交',
      description: '前保险杠剐蹭，等待售后处理。',
      status: 'processing',
      occurredAt: '2026-05-06T08:00:00.000Z',
      meta: {
        reportNo: 'IRORDERDETAIL01',
        paymentProofAttachments: ['https://example.com/internal/payment-proof.pdf']
      }
    }
  ] as any)

  assert.ok(card)
  assert.equal(card.title, '售后时间线')
  assert.deepEqual(card.items, [
    {
      title: '售后费用已处理',
      description: '售后费用已完成处理。',
      occurredAt: '2026-05-06 14:00',
      amountText: '¥380.00',
      status: '已支付'
    },
    {
      title: '事故申报已提交',
      description: '前保险杠剐蹭，等待售后处理。',
      occurredAt: '2026-05-06 08:00',
      amountText: '',
      status: '处理中'
    }
  ])

  const serialized = JSON.stringify(card)
  assert.equal(serialized.includes('BANK-SECRET-REF'), false)
  assert.equal(serialized.includes('6222000000000000'), false)
  assert.equal(serialized.includes('payment-proof.pdf'), false)
})

test('shows only public cancellation reasons without changing unrelated events', () => {
  const entry = { title: '订单状态更新', occurredAt: '2026-05-06T14:00:00.000Z', category: 'order_status', status: 'cancelled' }
  const card = buildAftersaleTimelineCard([
    { ...entry, id: '1', description: 'admin-console detail cancel' },
    { ...entry, id: '2', description: 'PC 管理端取消订单' },
    { ...entry, id: '3', description: '已与客户沟通，改期后重新预订' },
    { ...entry, id: '4', description: '用户拒绝提车：内部交接记录' },
    { ...entry, id: '5', description: 'new_refund_reason' },
    { ...entry, id: '6', category: 'renewal', description: '续租待支付' }
  ])
  assert.deepEqual(card?.items.map(item => item.description), [
    '管理员取消', '管理员取消', '', '拒绝取车', '退款原因待核查', '续租待支付'
  ])
})

test('empty aftersale timeline does not render a card', () => {
  assert.equal(buildAftersaleTimelineCard(null), null)
  assert.equal(buildAftersaleTimelineCard([]), null)
})
