import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildPaymentIntegrationReadinessReport,
  parseChannelCallbackSecrets,
  summarizePaymentIntegrationReadiness
} from './payment-integration-readiness.lib.mjs'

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

  assert.equal(report.summary.ready, 2)
  assert.equal(report.summary.blocked, 4)
  assert.equal(report.items.find((item) => item.id === 'bank_transfer_manual_review').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'wechat_pay_runtime').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'alipay_runtime').status, 'blocked')
  assert.equal(report.items.find((item) => item.id === 'refund_workflow').status, 'ready')
  assert.equal(report.items.find((item) => item.id === 'reconciliation_export').status, 'ready')
  assert.match(
    report.items.find((item) => item.id === 'callback_replay').missing.join(','),
    /CHANNEL_CALLBACK_SECRETS\.prod_insurer/
  )
})

test('payment readiness report accepts complete local integration prerequisites and flags external manual verification', () => {
  const report = buildPaymentIntegrationReadinessReport({
    env: {
      PUBLIC_BASE_URL: 'https://api.daodao.example',
      CHANNEL_CALLBACK_SECRETS: 'prod_bank:bank-secret,prod_insurer:insurer-secret',
      WECHAT_PAY_PRIVATE_KEY_PATH: 'E:\\certs\\wechat-apiclient-key.pem'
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
        notifyUrl: 'https://api.daodao.example/api/v1/payments/wechat/callback'
      },
      alipay: {
        enabled: true,
        appId: '2021000000000000',
        signType: 'RSA2',
        merchantPrivateKey: '-----BEGIN PRIVATE KEY-----\nkey\n-----END PRIVATE KEY-----',
        alipayPublicKey: '-----BEGIN PUBLIC KEY-----\nkey\n-----END PUBLIC KEY-----',
        notifyUrl: 'https://api.daodao.example/api/v1/payments/alipay/callback'
      }
    }
  })

  assert.deepEqual(report.summary, {
    ready: 6,
    manual: 1,
    blocked: 0,
    total: 7
  })
  assert.equal(report.items.find((item) => item.id === 'deposit_preauthorization').status, 'manual')
  assert.match(summarizePaymentIntegrationReadiness(report), /ready 6\/7/)
})
