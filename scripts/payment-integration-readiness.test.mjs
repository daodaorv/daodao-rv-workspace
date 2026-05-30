import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  buildPaymentIntegrationReadinessReport,
  parseChannelCallbackSecrets,
  summarizePaymentIntegrationReadiness
} from './payment-integration-readiness.lib.mjs'
import { createTempXlsxStatement } from './test-xlsx-fixtures.mjs'

function createStatementSample(fileName, content = 'trade_no,amount,status\nT20260527001,100.00,SUCCESS\n') {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'daodao-payment-readiness-'))
  const filePath = path.join(directory, fileName)
  fs.writeFileSync(filePath, content, 'utf8')
  return filePath
}

test('parseChannelCallbackSecrets trims valid channel secret pairs and ignores malformed entries', () => {
  assert.deepEqual(
    parseChannelCallbackSecrets(' prod_bank: bank-secret , bad-entry, prod_insurer: insurer-secret , empty: '),
    {
      prod_bank: 'bank-secret',
      prod_insurer: 'insurer-secret'
    }
  )
})

test('payment readiness report blocks real channel launch when required merchant settings are missing', () => {
  const report = buildPaymentIntegrationReadinessReport({
    env: {
      PUBLIC_BASE_URL: 'http://127.0.0.1:3001',
      CHANNEL_CALLBACK_SECRETS: 'prod_bank:replace-with-bank-secret'
    },
    settings: {
      payment: {
        enabled: true,
        channelMode: 'manual_review',
        merchantDisplayName: '叨叨房车',
        servicePhone: '400-000-0000',
        bankAccountName: '',
        bankAccountNo: '',
        bankName: ''
      },
      wechat: {
        enabled: true,
        appId: 'wx-demo',
        mchId: '',
        apiV3Key: 'replace-with-wechat-key',
        certSerialNo: '',
        notifyUrl: ''
      },
      alipay: {
        enabled: false
      }
    }
  })

  assert.equal(report.summary.ready, 1)
  assert.equal(report.summary.blocked, 6)
  assert.equal(report.summary.total, 8)
  assert.equal(report.items.find((item) => item.id === 'bank_transfer_manual_review').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'wechat_pay_runtime').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'alipay_runtime').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'supplier_payout_runtime').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'refund_workflow').status, 'ready')
  assert.equal(report.items.find((item) => item.id === 'reconciliation_export').status, 'blocked')
  assert.match(
    report.items.find((item) => item.id === 'callback_replay').missing.join(','),
    /CHANNEL_CALLBACK_SECRETS\.prod_insurer/
  )
  assert.match(
    report.items.find((item) => item.id === 'supplier_payout_runtime').missing.join(','),
    /supplierPayout\.enabled/
  )
  assert.match(
    report.items.find((item) => item.id === 'reconciliation_export').missing.join(','),
    /wechat\.reconciliationStatementSamplePath/
  )
})

test('payment readiness report accepts complete local integration prerequisites and flags external manual verification', () => {
  const wechatStatementPath = createStatementSample('wechat-statement-202605.csv')
  const alipayStatementPath = createStatementSample('alipay-statement-202605.csv')

  const report = buildPaymentIntegrationReadinessReport({
    env: {
      PUBLIC_BASE_URL: 'https://api.daodao.example',
      CHANNEL_CALLBACK_SECRETS: 'prod_bank:bank-secret,prod_insurer:insurer-secret',
      WECHAT_PAY_PRIVATE_KEY_PATH: 'E:\\certs\\wechat-apiclient-key.pem',
      SUPPLIER_PAYOUT_PRIVATE_KEY_PATH: 'E:\\certs\\supplier-payout-key.pem'
    },
    settings: {
      payment: {
        enabled: true,
        channelMode: 'manual_review',
        merchantDisplayName: '叨叨房车',
        servicePhone: '400-000-0000',
        bankAccountName: '杭州叨叨房车有限公司',
        bankAccountNo: '6222000000000000',
        bankName: '招商银行杭州分行'
      },
      wechat: {
        enabled: true,
        appId: 'wx123',
        mchId: '1900000001',
        apiV3Key: '0123456789abcdef0123456789abcdef',
        certSerialNo: 'ABCDEF123456',
        notifyUrl: 'https://api.daodao.example/api/v1/payments/wechat/callback',
        reconciliationStatementSamplePath: wechatStatementPath
      },
      alipay: {
        enabled: true,
        appId: '2021000000000000',
        signType: 'RSA2',
        merchantPrivateKey: '-----BEGIN PRIVATE KEY-----\nkey\n-----END PRIVATE KEY-----',
        alipayPublicKey: '-----BEGIN PUBLIC KEY-----\nkey\n-----END PUBLIC KEY-----',
        notifyUrl: 'https://api.daodao.example/api/v1/payments/alipay/callback',
        reconciliationStatementSamplePath: alipayStatementPath
      },
      supplierPayout: {
        enabled: true,
        provider: 'prod_bank',
        merchantId: 'supplier-payout-merchant',
        apiEndpoint: 'https://bank-api.daodao.example/payouts',
        notifyUrl: 'https://api.daodao.example/api/admin/v1/orders/incidents/vendor-settlements/payment-callback',
        reconciliationStatementSamplePath: 'E:\\statements\\supplier-payout-202605.csv'
      }
    }
  })

  assert.deepEqual(report.summary, {
    ready: 7,
    manual: 1,
    blocked: 0,
    total: 8
  })
  assert.equal(report.items.find((item) => item.id === 'deposit_preauthorization').status, 'manual')
  assert.equal(report.items.find((item) => item.id === 'supplier_payout_runtime').status, 'ready')
  assert.equal(report.items.find((item) => item.id === 'reconciliation_export').status, 'ready')
  assert.match(summarizePaymentIntegrationReadiness(report), /ready 7\/8/)
})

test('payment readiness report blocks enabled channel reconciliation without readable statement samples', () => {
  const emptyWechatStatementPath = createStatementSample('wechat-empty.csv', '')
  const missingAlipayStatementPath = path.join(os.tmpdir(), 'daodao-missing-alipay-statement.csv')

  const report = buildPaymentIntegrationReadinessReport({
    settings: {
      payment: {
        enabled: true,
        merchantDisplayName: '叨叨房车',
        servicePhone: '400-000-0000',
        bankAccountName: '杭州叨叨房车有限公司',
        bankAccountNo: '6222000000000000',
        bankName: '招商银行杭州分行'
      },
      wechat: {
        enabled: true,
        reconciliationStatementSamplePath: emptyWechatStatementPath
      },
      alipay: {
        enabled: true,
        reconciliationStatementSamplePath: missingAlipayStatementPath
      }
    }
  })

  const reconciliationItem = report.items.find((item) => item.id === 'reconciliation_export')

  assert.equal(reconciliationItem.status, 'blocked')
  assert.match(reconciliationItem.missing.join(','), /wechat\.reconciliationStatementSamplePath\(non-empty file\)/)
  assert.match(reconciliationItem.missing.join(','), /alipay\.reconciliationStatementSamplePath\(readable file\)/)
})

test('payment readiness report blocks enabled channel reconciliation when statement samples miss required columns', () => {
  const missingAmountAndStatusPath = createStatementSample(
    'wechat-missing-columns.csv',
    'trade_no,created_at\nT20260527001,2026-05-27\n'
  )
  const missingAllColumnsPath = createStatementSample('alipay-missing-columns.txt', 'foo\tbar\n1\t2\n')

  const report = buildPaymentIntegrationReadinessReport({
    settings: {
      payment: {
        enabled: true,
        merchantDisplayName: 'Daodao RV',
        servicePhone: '400-000-0000',
        bankAccountName: 'Daodao RV Ltd',
        bankAccountNo: '6222000000000000',
        bankName: 'Daodao Bank'
      },
      wechat: {
        enabled: true,
        reconciliationStatementSamplePath: missingAmountAndStatusPath
      },
      alipay: {
        enabled: true,
        reconciliationStatementSamplePath: missingAllColumnsPath
      }
    }
  })

  const reconciliationItem = report.items.find((item) => item.id === 'reconciliation_export')

  assert.equal(reconciliationItem.status, 'blocked')
  assert.match(
    reconciliationItem.missing.join(','),
    /wechat\.reconciliationStatementSamplePath\(columns: amount, status\)/
  )
  assert.match(
    reconciliationItem.missing.join(','),
    /alipay\.reconciliationStatementSamplePath\(columns: transaction, amount, status\)/
  )
})

test('payment readiness report validates xlsx statement sample columns', () => {
  const wechatStatementPath = createTempXlsxStatement('wechat-statement-202605.xlsx', [
    ['trade_no', 'amount', 'status'],
    ['PM_XLSX_READY', '100.00', 'SUCCESS']
  ])
  const alipayStatementPath = createTempXlsxStatement('alipay-missing-columns.xlsx', [
    ['trade_no', 'created_at'],
    ['PM_XLSX_BLOCKED', '2026-05-27']
  ])

  const report = buildPaymentIntegrationReadinessReport({
    settings: {
      payment: {
        enabled: true,
        merchantDisplayName: '叨叨房车',
        servicePhone: '400-000-0000',
        bankAccountName: '杭州叨叨房车有限公司',
        bankAccountNo: '6222000000000000',
        bankName: '招商银行杭州分行'
      },
      wechat: {
        enabled: true,
        reconciliationStatementSamplePath: wechatStatementPath
      },
      alipay: {
        enabled: true,
        reconciliationStatementSamplePath: alipayStatementPath
      }
    }
  })

  const reconciliationItem = report.items.find((item) => item.id === 'reconciliation_export')

  assert.equal(reconciliationItem.status, 'blocked')
  assert.doesNotMatch(reconciliationItem.missing.join(','), /wechat\.reconciliationStatementSamplePath/)
  assert.match(
    reconciliationItem.missing.join(','),
    /alipay\.reconciliationStatementSamplePath\(columns: amount, status\)/
  )
})
