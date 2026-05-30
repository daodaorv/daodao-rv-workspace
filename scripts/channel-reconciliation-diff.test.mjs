import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  buildChannelReconciliationDiff,
  loadChannelReconciliationDiffFromFiles,
  summarizeChannelReconciliationDiff
} from './channel-reconciliation-diff.lib.mjs'
import { createTempXlsxStatement } from './test-xlsx-fixtures.mjs'

function createTempCsv(fileName, content) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'daodao-channel-diff-'))
  const filePath = path.join(directory, fileName)
  fs.writeFileSync(filePath, content, 'utf8')
  return filePath
}

test('channel reconciliation diff detects matched, amount mismatch, missing and duplicate statement rows', () => {
  const internalCsv = [
    'category,paymentNo,refundId,refundNo,orderNo,accountId,source,status,amount,occurredAt,description',
    'payment,PM_MATCH,,,DD001,acct_001,wechat,success,100.00,2026-05-27T00:00:00.000Z,match',
    'payment,PM_MISMATCH,,,DD002,acct_002,wechat,success,88.00,2026-05-27T00:00:00.000Z,mismatch',
    'payment,PM_INTERNAL_ONLY,,,DD003,acct_003,wechat,success,66.00,2026-05-27T00:00:00.000Z,internal only'
  ].join('\n')
  const channelCsv = [
    'trade_no,amount,status',
    'PM_MATCH,100.00,SUCCESS',
    'PM_MISMATCH,80.00,SUCCESS',
    'PM_CHANNEL_ONLY,55.00,SUCCESS',
    'PM_MATCH,100.00,SUCCESS'
  ].join('\n')

  const diff = buildChannelReconciliationDiff({
    internalCsv,
    channelCsv,
    channel: 'wechat'
  })

  assert.deepEqual(diff.summary, {
    internalCount: 3,
    channelCount: 4,
    matchedCount: 1,
    amountMismatchCount: 1,
    internalMissingCount: 1,
    channelMissingCount: 1,
    duplicateChannelTransactionCount: 1,
    totalDifferenceCount: 4
  })
  assert.deepEqual(
    diff.differences.map((item) => item.type),
    ['duplicate_channel_transaction', 'amount_mismatch', 'internal_missing', 'channel_missing']
  )
  assert.deepEqual(
    diff.differences.map((item) => item.reviewAction),
    [
      '检查渠道账单是否重复导出或存在重复行',
      '核对渠道实收/实退金额、手续费和退款拆分',
      '检查支付回调、退款回调或财务入账是否漏入库',
      '检查渠道账单下载范围、交易状态或内部交易是否未成功'
    ]
  )
  assert.match(summarizeChannelReconciliationDiff(diff), /differences 4/)
})

test('channel reconciliation diff can load internal export and channel statement files', () => {
  const internalFile = createTempCsv(
    'finance-reconciliation.csv',
    [
      'category,paymentNo,refundId,refundNo,orderNo,accountId,source,status,amount,occurredAt,description',
      'payment,PM_FILE,,,DD004,acct_004,alipay,success,120.00,2026-05-27T00:00:00.000Z,file'
    ].join('\n')
  )
  const channelFile = createTempCsv(
    'alipay-statement.csv',
    [
      'trade_no,total_amount,trade_status',
      'PM_FILE,120.00,TRADE_SUCCESS'
    ].join('\n')
  )

  const diff = loadChannelReconciliationDiffFromFiles({
    internalPath: internalFile,
    channelPath: channelFile,
    channel: 'alipay'
  })

  assert.equal(diff.summary.totalDifferenceCount, 0)
  assert.equal(diff.matches[0].transactionId, 'PM_FILE')
})

test('channel reconciliation diff can load xlsx channel statement files', () => {
  const internalFile = createTempCsv(
    'finance-reconciliation.csv',
    [
      'category,paymentNo,refundId,refundNo,orderNo,accountId,source,status,amount,occurredAt,description',
      'payment,PM_XLSX_MATCH,,,DD006,acct_006,wechat,success,120.00,2026-05-27T00:00:00.000Z,xlsx',
      'payment,PM_XLSX_MISMATCH,,,DD007,acct_007,wechat,success,88.00,2026-05-27T00:00:00.000Z,xlsx mismatch'
    ].join('\n')
  )
  const channelFile = createTempXlsxStatement('wechat-statement.xlsx', [
    ['trade_no', 'amount', 'status'],
    ['PM_XLSX_MATCH', '120.00', 'SUCCESS'],
    ['PM_XLSX_MISMATCH', '80.00', 'SUCCESS']
  ])

  const diff = loadChannelReconciliationDiffFromFiles({
    internalPath: internalFile,
    channelPath: channelFile,
    channel: 'wechat'
  })

  assert.equal(diff.summary.channelCount, 2)
  assert.equal(diff.summary.matchedCount, 1)
  assert.equal(diff.summary.amountMismatchCount, 1)
  assert.equal(diff.differences[0].transactionId, 'PM_XLSX_MISMATCH')
})

test('channel reconciliation diff cli prints handling actions for differences', () => {
  const internalFile = createTempCsv(
    'finance-reconciliation.csv',
    [
      'category,paymentNo,refundId,refundNo,orderNo,accountId,source,status,amount,occurredAt,description',
      'payment,PM_CLI,,,DD005,acct_005,wechat,success,120.00,2026-05-27T00:00:00.000Z,cli'
    ].join('\n')
  )
  const channelFile = createTempCsv(
    'wechat-statement.csv',
    [
      'trade_no,amount,status',
      'PM_CLI,119.00,SUCCESS'
    ].join('\n')
  )

  const result = spawnSync(
    process.execPath,
    [
      path.resolve('scripts/channel-reconciliation-diff.mjs'),
      '--internal',
      internalFile,
      '--channel-statement',
      channelFile,
      '--provider',
      'wechat'
    ],
    { cwd: path.resolve('.'), encoding: 'utf8' }
  )

  assert.equal(result.status, 0)
  assert.match(result.stdout, /amount_mismatch: PM_CLI/)
  assert.match(result.stdout, /核对渠道实收\/实退金额、手续费和退款拆分/)
})
