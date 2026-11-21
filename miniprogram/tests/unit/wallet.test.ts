import test from 'node:test'
import assert from 'node:assert/strict'

import {
  getWalletTransactionAmountPrefix,
  getWalletTransactionColor,
  getWalletTransactionDescription,
  getWalletTransactionIcon,
  getWalletTransactionStatusText,
  validateWalletWithdrawal
} from '../../utils/wallet.ts'

test('wallet transaction helpers map backend enums to UI hints', () => {
  assert.equal(getWalletTransactionIcon({ type: 'INCOME', source: 'REFUND' }), 'reload')
  assert.equal(getWalletTransactionIcon({ type: 'EXPENSE', source: 'WITHDRAWAL' }), 'minus-circle-fill')
  assert.equal(getWalletTransactionColor('INCOME'), '#4CAF50')
  assert.equal(getWalletTransactionColor('EXPENSE'), '#FF4D4F')
  assert.equal(getWalletTransactionAmountPrefix('INCOME'), '+')
  assert.equal(getWalletTransactionAmountPrefix('EXPENSE'), '-')
  assert.equal(getWalletTransactionStatusText('pending'), '审核中')
  assert.equal(getWalletTransactionStatusText('success'), '已完成')
  assert.equal(getWalletTransactionStatusText('__proto__'), '流水状态待核查')
  assert.equal(getWalletTransactionStatusText('new_wallet_status'), '流水状态待核查')
  assert.equal(getWalletTransactionDescription({ source: 'INCIDENT_COMPENSATION', description: 'Incident compensation RS123' }), '租赁异常赔付 RS123')
  assert.equal(getWalletTransactionDescription({ source: 'REFUND', description: '普通退款说明' }), '普通退款说明')
})

test('wallet withdrawal validation blocks invalid submissions before request', () => {
  assert.equal(
    validateWalletWithdrawal({
      amount: null,
      balance: 500,
      minAmount: 100,
      accountInfo: 'wechat-13800000000'
    }),
    '请输入提现金额'
  )

  assert.equal(
    validateWalletWithdrawal({
      amount: 80,
      balance: 500,
      minAmount: 100,
      accountInfo: 'wechat-13800000000'
    }),
    '单次提现金额不能低于 100 元'
  )

  assert.equal(
    validateWalletWithdrawal({
      amount: 120,
      balance: 100,
      minAmount: 100,
      accountInfo: 'wechat-13800000000'
    }),
    '可提现余额不足'
  )

  assert.equal(
    validateWalletWithdrawal({
      amount: 120,
      balance: 500,
      minAmount: 100,
      accountInfo: ''
    }),
    '请填写收款账号'
  )

  assert.equal(
    validateWalletWithdrawal({
      amount: 120,
      balance: 500,
      minAmount: 100,
      accountInfo: 'wechat-13800000000'
    }),
    ''
  )
})
