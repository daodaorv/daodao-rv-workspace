import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildAftersaleSummaryCard,
  buildAftersaleTimelineCard
} from '../../pages/order/aftersale-summary.ts'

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
      status: 'paid'
    },
    {
      title: '事故申报已提交',
      description: '前保险杠剐蹭，等待售后处理。',
      occurredAt: '2026-05-06 08:00',
      amountText: '',
      status: 'processing'
    }
  ])

  const serialized = JSON.stringify(card)
  assert.equal(serialized.includes('BANK-SECRET-REF'), false)
  assert.equal(serialized.includes('6222000000000000'), false)
  assert.equal(serialized.includes('payment-proof.pdf'), false)
})

test('empty aftersale timeline does not render a card', () => {
  assert.equal(buildAftersaleTimelineCard(null), null)
  assert.equal(buildAftersaleTimelineCard([]), null)
})
