import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeTransferRecipient } from '../../utils/transfer-recipient.ts'
import { remainingCashAmount } from '../../pages/order/payment-amount.ts'

test('cash payable deducts only the applied balance in cents', () => {
  assert.equal(remainingCashAmount(199.95, 0).toFixed(2), '199.95')
  assert.equal(remainingCashAmount(199.95, 120.03).toFixed(2), '79.92')
  assert.equal(remainingCashAmount(199.95, 199.95).toFixed(2), '0.00')
  assert.equal(remainingCashAmount(0.3, 0.2).toFixed(2), '0.10')
})

test('the payment confirmation and split request share the calculated cash amount', () => {
  const page = readFileSync(new URL('../../pages/order/pay.vue', import.meta.url), 'utf8')
  assert.match(page, /remainingCashAmount\(orderAmount\.value, deductionAmount\.value\)/)
  assert.match(page, /cashAmount = computed\(\(\) => externalAmount\.value\.toFixed\(2\)\)/)
  assert.match(page, /method: selectedPayment\.value as ExternalPaymentMethod, amount: externalAmount\.value/)
})

import {
  buildTransferProofRetryUrl,
  getTransferProofReviewSummary
} from '../../pages/order/payment-review.ts'

test('rejected transfer proof exposes retry action and audit remark', () => {
  const summary = getTransferProofReviewSummary({
    orderNo: 'ORD-REJECTED-001',
    totalAmount: 1880,
    actualAmount: 1880,
    transferProofSubmitted: true,
    paymentSummary: {
      paymentNo: 'PAY-001',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'failed',
      amount: 1880,
      reviewStatus: 'rejected',
      reviewRemark: '到账金额不匹配'
    },
    latestTransferProofReviewStatus: 'rejected',
    latestTransferProofReviewRemark: '到账金额不匹配'
  })

  assert.ok(summary)
  assert.equal(summary.kind, 'rejected')
  assert.equal(summary.title, '转账凭证审核未通过')
  assert.equal(summary.description, '订单已退回待支付，请根据审核意见重新上传转账凭证。')
  assert.equal(summary.remark, '到账金额不匹配')
  assert.equal(summary.actionText, '重新上传凭证')
  assert.equal(
    buildTransferProofRetryUrl({
      orderNo: 'ORD-REJECTED-001',
      totalAmount: 1880,
      actualAmount: 1880
    }),
    '/pages/order/transfer-pay?orderNo=ORD-REJECTED-001&amount=1880.00'
  )
})

test('pending transfer proof exposes waiting copy without retry action', () => {
  const summary = getTransferProofReviewSummary({
    orderNo: 'ORD-PENDING-001',
    totalAmount: 2560,
    actualAmount: 2560,
    transferProofSubmitted: true,
    paymentSummary: {
      paymentNo: 'PAY-002',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending',
      amount: 2560,
      reviewStatus: 'pending',
      reviewRemark: null
    },
    latestTransferProofReviewStatus: 'pending',
    latestTransferProofReviewRemark: null
  })

  assert.ok(summary)
  assert.equal(summary.kind, 'pending')
  assert.equal(summary.title, '转账凭证待审核')
  assert.equal(summary.actionText, null)
  assert.equal(summary.description, '已收到你的转账凭证，审核通过后订单会进入已支付待确认。')
})

test('approved transfer proof keeps canonical approval summary', () => {
  const summary = getTransferProofReviewSummary({
    orderNo: 'ORD-APPROVED-001',
    totalAmount: 1320,
    actualAmount: 1320,
    transferProofSubmitted: true,
    paymentSummary: {
      paymentNo: 'PAY-003',
      paymentMethod: 'bank_transfer',
      paymentStatus: 'success',
      amount: 1320,
      reviewStatus: 'approved',
      reviewRemark: '到账确认'
    },
    latestTransferProofReviewStatus: 'approved',
    latestTransferProofReviewRemark: '到账确认'
  })

  assert.ok(summary)
  assert.equal(summary.kind, 'approved')
  assert.equal(summary.title, '转账凭证审核已通过')
  assert.equal(summary.description, '订单已完成支付审核，等待平台确认订单后再衔接取车。')
  assert.equal(summary.remark, '到账确认')
  assert.equal(summary.actionText, null)
})
test('only explicit, complete transfer configuration enables bank transfer', () => {
  const recipient = { enabled: true, bankAccountName: ' 测试收款人 ', bankAccountNo: '00123', bankName: '测试银行' }
  assert.deepEqual(normalizeTransferRecipient(recipient), { ...recipient, bankAccountName: '测试收款人' })
  for (const unavailable of [null, { ...recipient, enabled: false }, { ...recipient, enabled: 'true' }, { ...recipient, bankName: ' ' }]) {
    assert.deepEqual(normalizeTransferRecipient(unavailable), { enabled: false, bankAccountName: '', bankAccountNo: '', bankName: '' })
  }
})
