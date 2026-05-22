import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildTransferPayUrl,
  getPaymentReviewBanner,
  getPaymentReviewListSummary,
  isTransferProofRejected
} from '../../utils/paymentReview.ts'

test('rejected transfer proof exposes review remark and resubmit action', () => {
  const banner = getPaymentReviewBanner({
    orderNo: 'ORD-REJECTED-001',
    actualAmount: 1280,
    paymentSummary: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'failed',
      reviewStatus: 'rejected',
      reviewRemark: '到账金额不匹配'
    },
    transferProofSubmitted: true,
    latestTransferProofReviewStatus: 'rejected',
    latestTransferProofReviewRemark: '到账金额不匹配'
  })

  assert.deepEqual(banner, {
    stage: 'rejected',
    tone: 'warning',
    title: '转账凭证审核未通过',
    description: '订单已退回待支付，请根据审核意见重新上传转账凭证。',
    remark: '到账金额不匹配',
    actionText: '重新上传凭证'
  })
  assert.equal(isTransferProofRejected({
    paymentSummary: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'failed',
      reviewStatus: 'rejected'
    },
    latestTransferProofReviewStatus: 'rejected'
  }), true)
  assert.equal(getPaymentReviewListSummary({
    paymentSummary: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'failed',
      reviewStatus: 'rejected'
    },
    latestTransferProofReviewStatus: 'rejected',
    latestTransferProofReviewRemark: '到账金额不匹配'
  }), '凭证已驳回：到账金额不匹配')
})

test('pending transfer proof exposes review-in-progress banner', () => {
  const banner = getPaymentReviewBanner({
    orderNo: 'ORD-PENDING-001',
    paymentSummary: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending',
      reviewStatus: 'pending'
    },
    transferProofSubmitted: true,
    latestTransferProofReviewStatus: 'pending'
  })

  assert.deepEqual(banner, {
    stage: 'pending',
    tone: 'info',
    title: '转账凭证待审核',
    description: '已收到你的转账凭证，审核通过后订单会进入已支付待确认。',
    remark: '',
    actionText: ''
  })
  assert.equal(getPaymentReviewListSummary({
    paymentSummary: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'pending',
      reviewStatus: 'pending'
    },
    transferProofSubmitted: true,
    latestTransferProofReviewStatus: 'pending'
  }), '转账凭证待审核')
})

test('approved transfer proof keeps a success banner without follow-up action', () => {
  const banner = getPaymentReviewBanner({
    orderNo: 'ORD-APPROVED-001',
    paymentSummary: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'success',
      reviewStatus: 'approved'
    },
    transferProofSubmitted: true,
    latestTransferProofReviewStatus: 'approved'
  })

  assert.deepEqual(banner, {
    stage: 'approved',
    tone: 'success',
    title: '转账凭证审核已通过',
    description: '订单已完成支付审核，等待平台确认订单后再衔接取车。',
    remark: '',
    actionText: ''
  })
  assert.equal(getPaymentReviewListSummary({
    paymentSummary: {
      paymentMethod: 'bank_transfer',
      paymentStatus: 'success',
      reviewStatus: 'approved'
    },
    transferProofSubmitted: true,
    latestTransferProofReviewStatus: 'approved'
  }), '')
})

test('non-transfer-payment orders do not render transfer-proof review banners', () => {
  assert.equal(getPaymentReviewBanner({
    orderNo: 'ORD-WECHAT-001',
    paymentSummary: {
      paymentMethod: 'wechat',
      paymentStatus: 'success'
    }
  }), null)
  assert.equal(getPaymentReviewListSummary({
    paymentSummary: {
      paymentMethod: 'wechat',
      paymentStatus: 'success'
    }
  }), '')
  assert.equal(isTransferProofRejected({
    paymentSummary: {
      paymentMethod: 'wechat',
      paymentStatus: 'failed'
    }
  }), false)
})

test('transfer pay path keeps order number and amount in query string', () => {
  assert.equal(
    buildTransferPayUrl({
      orderNo: 'ORD 2026/04/19',
      amount: 1280.5
    }),
    '/pages/order/transfer-pay?orderNo=ORD%202026%2F04%2F19&amount=1280.50'
  )
})
