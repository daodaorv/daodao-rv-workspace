import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildThirdPartyChannelReadinessReport,
  parseChannelCallbackSecrets,
  summarizeThirdPartyChannelReadiness
} from './third-party-channel-readiness.lib.mjs'

test('parseChannelCallbackSecrets trims real secrets and ignores placeholders', () => {
  assert.deepEqual(
    parseChannelCallbackSecrets(' sms_vendor: sms-secret , bad-entry, contract_vendor: replace-with-secret , eSign: contract-secret '),
    {
      sms_vendor: 'sms-secret',
      eSign: 'contract-secret'
    }
  )
})

test('third-party readiness blocks launch when external credentials are placeholders or missing', () => {
  const report = buildThirdPartyChannelReadinessReport({
    env: {
      CHANNEL_CALLBACK_SECRETS: 'sms_vendor:replace-with-sms-secret'
    },
    settings: {
      settings: [
        {
          category: 'map',
          config: {
            provider: 'amap',
            geocodeEnabled: true,
            webServiceKey: 'TEST-AMAP-WEBSERVICE-KEY'
          }
        },
        {
          category: 'notification',
          config: {
            smsEnabled: true,
            smsProvider: 'sms_vendor',
            smsApiEndpoint: 'http://sms.example.test/send',
            smsSignName: 'TEST-叨叨房车',
            smsTemplateOrderCreated: 'sms-order',
            smsTemplatePickupReminder: '',
            wechatSubscribeEnabled: true,
            wechatSubscribeAppId: 'wx-demo',
            wechatSubscribeTemplateOrderStatus: '',
            customerServiceEnabled: false
          }
        },
        {
          category: 'contract',
          config: {
            enabled: true,
            provider: 'eSign',
            appId: 'contract-demo-app',
            appSecret: 'replace-with-contract-secret',
            callbackUrl: 'http://contract.example.test/callback',
            defaultTemplateId: 'template-1'
          }
        }
      ]
    }
  })

  assert.equal(report.summary.ready, 0)
  assert.equal(report.summary.blocked, 5)
  assert.equal(report.summary.total, 5)
  assert.match(
    report.items.find((item) => item.id === 'map_geocoding_runtime').missing.join(','),
    /AMAP_WEBSERVICE_KEY/
  )
  assert.match(
    report.items.find((item) => item.id === 'sms_runtime').missing.join(','),
    /notification\.smsApiEndpoint\(https\)/
  )
  assert.match(
    report.items.find((item) => item.id === 'wechat_subscribe_runtime').missing.join(','),
    /notification\.wechatSubscribeTemplateOrderStatus/
  )
  assert.match(
    report.items.find((item) => item.id === 'e_contract_runtime').missing.join(','),
    /CONTRACT_PROVIDER_PRIVATE_KEY_PATH/
  )
})

test('third-party readiness accepts complete local prerequisites and keeps customer service as manual', () => {
  const report = buildThirdPartyChannelReadinessReport({
    env: {
      AMAP_WEBSERVICE_KEY: 'amap-prod-key',
      CHANNEL_CALLBACK_SECRETS: 'sms_vendor:sms-secret,eSign:contract-secret',
      SMS_GATEWAY_ACCESS_KEY_ID: 'sms-ak',
      SMS_GATEWAY_ACCESS_KEY_SECRET: 'sms-sk',
      WECHAT_SUBSCRIBE_APP_SECRET: 'wechat-secret',
      CONTRACT_PROVIDER_PRIVATE_KEY_PATH: 'E:\\certs\\contract-private-key.pem'
    },
    settings: {
      map: {
        provider: 'amap',
        geocodeEnabled: true
      },
      wechat: {
        appId: 'wx123'
      },
      notification: {
        smsEnabled: true,
        smsProvider: 'sms_vendor',
        smsApiEndpoint: 'https://sms-api.daodao.example/send',
        smsSignName: '叨叨房车',
        smsCallbackUrl: 'https://api.daodao.example/api/admin/v1/notifications/sms/callback',
        smsTemplateOrderCreated: 'SMS_001',
        smsTemplatePickupReminder: 'SMS_002',
        wechatSubscribeEnabled: true,
        wechatSubscribeTemplateOrderStatus: 'SUB_001',
        wechatSubscribeTemplateRefundProgress: 'SUB_002',
        customerServiceEnabled: true,
        customerServiceAccountId: 'cs-account-1',
        customerServiceWebhookUrl: 'https://cs.daodao.example/webhook'
      },
      contract: {
        enabled: true,
        provider: 'eSign',
        appId: 'contract-app',
        appSecret: 'contract-secret',
        callbackUrl: 'https://api.daodao.example/api/admin/v1/contracts/callback',
        defaultTemplateId: 'contract-template-rental'
      }
    }
  })

  assert.deepEqual(report.summary, {
    ready: 4,
    manual: 1,
    blocked: 0,
    total: 5
  })
  assert.equal(report.items.find((item) => item.id === 'customer_service_notification').status, 'manual')
  assert.match(summarizeThirdPartyChannelReadiness(report), /ready 4\/5/)
})
