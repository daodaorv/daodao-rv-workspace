import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  buildSystemSettingsSavePlan,
  buildSystemTestDataActionPlan,
  configuredSecretHint,
  normalizeSystemSettingsPayload,
  normalizeSystemTestDataActionResult,
  REDACTED_SETTING,
  validateWechatSecrets
} from '@/modules/system/system-settings-page-logic'

describe('redacted system settings', () => {
  const defaults = normalizeSystemSettingsPayload({})
  const save = (category: string, config: unknown, savedTelematicsApiBaseUrl?: string) =>
    buildSystemSettingsSavePlan({ savingCategory: '', category, config, reason: '更新配置', savedTelematicsApiBaseUrl })

  it.each([
    ['payment', 'bankAccountNo', { bankName: '测试银行' }],
    ['alipay', 'merchantPrivateKey', { alipayPublicKey: '测试公钥' }],
    ['contract', 'appSecret', { provider: '测试平台' }],
    ['oss', 'accessKeySecret', { accessKeyId: '测试标识' }],
    ['telematics', 'apiAccessKey', { provider: '测试平台' }],
    ['telematics', 'apiAccessSecret', { provider: '测试平台' }],
    ['telematics', 'eventCallbackSecret', { provider: '测试平台' }],
  ] as const)('preserves the complete %s payload when %s is kept, replaced or cleared', (category, field, ordinary) => {
    const initial = { ...defaults[category].config, [field]: REDACTED_SETTING }
    const loaded = normalizeSystemSettingsPayload({ settings: [{ category, config: initial }] })[category].config
    expect(loaded).toEqual(initial)
    expect(configuredSecretHint(REDACTED_SETTING)).toContain('清空输入后保存会移除原值')
    for (const value of [REDACTED_SETTING, 'new-value', '']) {
      const config = { ...loaded, ...ordinary, [field]: value }
      expect(save(category, config)).toEqual({ status: 'ready', payload: { category, config, reason: '更新配置' } })
    }
  })

  it('requires a new telematics secret when changing the endpoint and preserves other secrets', () => {
    const oldUrl = 'https://old.example.test'
    const config = {
      ...defaults.telematics.config, apiBaseUrl: 'https://new.example.test',
      apiAccessKey: REDACTED_SETTING, apiAccessSecret: REDACTED_SETTING, eventCallbackSecret: REDACTED_SETTING,
    }
    expect(save('telematics', config, oldUrl)).toMatchObject({
      status: 'invalid', reason: 'invalid_config', message: '更换接入地址时请重新填写接入密钥',
    })
    expect(save('telematics', config, config.apiBaseUrl)).toMatchObject({ status: 'ready', payload: { config } })
    const updated = { ...config, apiAccessSecret: 'new-secret' }
    expect(save('telematics', updated, oldUrl)).toMatchObject({ status: 'ready', payload: { config: updated } })
  })

  it('retains redacted map keys by ID, rejects invalid additions and permits deleting the last key', () => {
    const existing = { id: 'old-id', name: '原有密钥', key: REDACTED_SETTING, enabled: true }
    const addition = { name: '新增密钥', key: 'new-key', enabled: true }
    const config = { keys: [existing, addition] }
    expect(save('map', config)).toMatchObject({ status: 'ready', payload: { config } })
    expect(save('map', { keys: [{ ...existing, key: 'replacement' }] })).toMatchObject({ status: 'ready' })
    for (const key of ['', REDACTED_SETTING]) {
      expect(save('map', { keys: [{ ...addition, key }] })).toMatchObject({ status: 'invalid', reason: 'invalid_config' })
    }
    expect(save('map', { keys: [{ ...existing, key: '' }] })).toMatchObject({ status: 'invalid' })
    expect(save('map', { keys: [] })).toMatchObject({ status: 'ready', payload: { config: { keys: [] } } })
  })

  it('only allows WeChat connection saves with valid new or redacted secrets', () => {
    expect(save('wechat', defaults.wechat.config)).toMatchObject({ status: 'invalid', reason: 'invalid_config' })
    expect(validateWechatSecrets(REDACTED_SETTING, REDACTED_SETTING)).toBe('')
    expect(validateWechatSecrets('replacement', 'a'.repeat(32))).toBe('')
    expect(validateWechatSecrets('', REDACTED_SETTING)).toBe('请填写小程序 AppSecret')
    expect(validateWechatSecrets(REDACTED_SETTING, '')).toContain('32 位')
    expect(validateWechatSecrets(REDACTED_SETTING, 'short')).toContain('32 位')
  })

  it.each(['', '  ', 'https://dysmsapi.aliyuncs.com', '  HTTPS://DYSMSAPI.CN-HANGZHOU.ALIYUNCS.COM/  '])(
    'accepts and trims the SMS endpoint %j', (smsApiEndpoint) => {
      expect(save('notification', { smsApiEndpoint })).toMatchObject({
        status: 'ready', payload: { config: { smsApiEndpoint: smsApiEndpoint.trim() } },
      })
    },
  )

  it.each([
    'http://dysmsapi.aliyuncs.com', 'https://dysmsapi.aliyuncs.com:443',
    'https://dysmsapi.aliyuncs.com/send', 'https://dysmsapi.aliyuncs.com//',
    'https://dysmsapi.aliyuncs.com?', 'https://dysmsapi.aliyuncs.com#',
    'https://user@dysmsapi.aliyuncs.com', 'https://dysmsapi.aliyuncs.com.example.test',
    `https://dysmsapi.${'a'.repeat(200)}.aliyuncs.com`,
  ])('rejects the nonconforming SMS endpoint %j', (smsApiEndpoint) => {
    expect(save('notification', { smsApiEndpoint })).toMatchObject({ status: 'invalid', reason: 'invalid_config' })
  })
})

describe('system settings page flow', () => {
  it('keeps map key change reason inside the key action dialog', () => {
    const source = readFileSync('src/modules/system/pages/SystemSettingsPage.vue', 'utf8')
    const dialog = source.match(/<el-dialog v-model="mapKeyDialogVisible"[\s\S]*?<\/el-dialog>/)?.[0] || ''
    expect(dialog).toContain('v-model="mapDialogReason"')
    expect(dialog).toContain('mapDialogError')
    expect(source).not.toContain('class="settings-card__footer"><el-input v-model="reasonByCategory.map"')
  })
  it('builds guarded system test data action plans', () => {
    expect(buildSystemTestDataActionPlan({ runningAction: 'seed', action: 'clear', reason: 'x' })).toEqual({
      status: 'busy'
    })
    expect(buildSystemTestDataActionPlan({ runningAction: '', action: 'seed', reason: ' ' })).toEqual({
      status: 'invalid',
      reason: 'missing_reason'
    })
    expect(buildSystemTestDataActionPlan({ runningAction: '', action: 'seed', reason: ' 前期四端验收补齐数据 ' })).toEqual({
      status: 'ready',
      action: 'seed',
      payload: {
        reason: '前期四端验收补齐数据'
      }
    })
    expect(buildSystemTestDataActionPlan({ runningAction: '', action: 'clear', reason: ' 清除本轮验收数据 ' })).toEqual({
      status: 'ready',
      action: 'clear',
      payload: {
        reason: '清除本轮验收数据'
      }
    })
  })

  it('normalizes system test data action result summaries', () => {
    expect(
      normalizeSystemTestDataActionResult({
        status: ' seeded ',
        summary: {
          orders: '12',
          payments: 4,
          fulfillmentTasks: '3',
          accounts: 10,
          domainsReady: 16,
          domainsTotal: 16,
          totalRecords: 176,
          domains: [
            {
              key: 'orders',
              label: '租赁订单',
              total: 12,
              ready: true,
              checks: { orders: 12 },
              required: { orders: 12 },
              missing: {}
            },
            {
              key: 'finance',
              label: '财务资金',
              total: 35,
              ready: true,
              checks: { payments: 11, taxReadyExpenses: 2, taxInvalidExpenses: 1, pendingVendorTaxSettlements: 2 },
              required: { payments: 11, taxReadyExpenses: 2, taxInvalidExpenses: 1, pendingVendorTaxSettlements: 2 },
              missing: {}
            }
          ]
        }
      })
    ).toEqual({
      status: 'seeded',
      summaryText: '已补齐测试数据：16/16 个业务域就绪，合计 176 条；订单 12 条、支付 4 条、履约记录 3 条、测试账号 10 个',
      domains: [
        {
          key: 'orders',
          label: '租赁订单',
          total: 12,
          ready: true,
          checks: { orders: 12 },
          required: { orders: 12 },
          missing: {}
        },
        {
          key: 'finance',
          label: '财务资金',
          total: 35,
          ready: true,
          checks: { payments: 11, taxReadyExpenses: 2, taxInvalidExpenses: 1, pendingVendorTaxSettlements: 2 },
          required: { payments: 11, taxReadyExpenses: 2, taxInvalidExpenses: 1, pendingVendorTaxSettlements: 2 },
          missing: {}
        }
      ]
    })

    expect(
      normalizeSystemTestDataActionResult({
        status: 'seeded',
        summary: {
          orders: 12,
          payments: 11,
          fulfillmentTasks: 14,
          accounts: 10,
          domainsReady: 15,
          domainsTotal: 16,
          totalRecords: 175,
          domains: [
            {
              key: 'hosting',
              label: '托管业务',
              total: 0,
              ready: false,
              checks: { hostingVerifyTasks: 0 },
              required: { hostingVerifyTasks: 1 },
              missing: { hostingVerifyTasks: { actual: 0, expected: 1 } }
            }
          ]
        }
      })
    ).toEqual({
      status: 'seeded',
      summaryText: '已补齐测试数据：15/16 个业务域就绪，合计 175 条；订单 12 条、支付 11 条、履约记录 14 条、测试账号 10 个；待补：托管业务',
      domains: [
        {
          key: 'hosting',
          label: '托管业务',
          total: 0,
          ready: false,
          checks: { hostingVerifyTasks: 0 },
          required: { hostingVerifyTasks: 1 },
          missing: { hostingVerifyTasks: { actual: 0, expected: 1 } }
        }
      ]
    })

    expect(
      normalizeSystemTestDataActionResult({
        status: 'cleared',
        summary: {
          totalDeleted: '88',
          modelCounts: {
            Order: 12,
            Payment: '4'
          }
        }
      })
    ).toEqual({
      status: 'cleared',
      summaryText: '已清除测试数据：共 88 条，涉及 2 个数据表',
      domains: []
    })
  })

  it('keeps existing settings save normalization intact', () => {
    const smsTemplates = {
      smsTemplateOrderCreated: 'SMS_ORDER_CREATED',
      smsTemplatePickupReminder: 'SMS_PICKUP_REMINDER',
      smsTemplatePaymentSuccess: 'SMS_PAYMENT_SUCCESS',
      smsTemplateRefundProgress: 'SMS_REFUND_PROGRESS',
      smsTemplateReturnReminder: 'SMS_RETURN_REMINDER',
      smsTemplateReturnNoticeReminder: 'SMS_RETURN_NOTICE_REMINDER',
      smsTemplateRefundSuccess: 'SMS_REFUND_SUCCESS',
      smsTemplateRefundFailed: 'SMS_REFUND_FAILED'
    }
    const normalized = normalizeSystemSettingsPayload({
      settings: [
        {
          category: 'map',
          label: '地图服务',
          description: '地址解析',
          sensitiveFields: ['keys'],
          config: { keys: [{ id: 'key-1', name: '主 Key', key: '[REDACTED]', enabled: true }] }
      },
      {
        category: 'telematics',
        label: '车联网',
        description: '设备接入准备',
        config: {
          enabled: true,
          provider: ' iot_vendor ',
          apiBaseUrl: ' https://iot.daodao.example/api ',
          apiAccessKey: ' iot-ak ',
          apiAccessSecret: ' iot-sk ',
          eventCallbackUrl: ' https://api.daodao.example/api/admin/v1/telematics/events ',
          eventCallbackSecret: ' callback-secret ',
          gpsTrackingEnabled: true,
          geoFenceEnabled: true,
          mileageSyncEnabled: true,
          batteryAlertEnabled: true,
          collisionAlertEnabled: true,
          towAlertEnabled: true,
          abnormalMovementAlertEnabled: true
        }
      },
      {
        category: 'notification',
        label: '通知渠道',
        description: '第三方通知运行参数',
        config: {
          smsEnabled: true,
          smsProvider: ' prod_sms ',
          smsApiEndpoint: ' https://dysmsapi.aliyuncs.com ',
          smsSignName: ' 叨叨房车 ',
          smsCallbackUrl: ' https://api.daodao.example/sms/callback ',
          ...Object.fromEntries(Object.entries(smsTemplates).map(([field, value]) => [field, ` ${value} `])),
          wechatSubscribeEnabled: true,
          wechatSubscribeAppId: ' wx-prod-app ',
          wechatSubscribeTemplateOrderStatus: ' SUB_ORDER_STATUS ',
          wechatSubscribeTemplateRefundProgress: ' SUB_REFUND_PROGRESS ',
          customerServiceEnabled: true,
          customerServiceWebhookUrl: ' https://cs.daodao.example/webhook ',
          customerServiceAccountId: ' cs-account-prod '
        }
      }
    ]
  })

    expect(normalized.map.config).toEqual({ keys: [{ id: 'key-1', name: '主 Key', key: '[REDACTED]', enabled: true }] })
    expect(normalized.notification.config).toMatchObject({
      smsEnabled: true,
      smsProvider: 'prod_sms',
      smsApiEndpoint: 'https://dysmsapi.aliyuncs.com',
      smsSignName: '叨叨房车',
      smsCallbackUrl: 'https://api.daodao.example/sms/callback',
      ...smsTemplates,
      wechatSubscribeEnabled: true,
      wechatSubscribeAppId: 'wx-prod-app',
      wechatSubscribeTemplateOrderStatus: 'SUB_ORDER_STATUS',
      wechatSubscribeTemplateRefundProgress: 'SUB_REFUND_PROGRESS',
      customerServiceEnabled: true,
      customerServiceWebhookUrl: 'https://cs.daodao.example/webhook',
      customerServiceAccountId: 'cs-account-prod'
    })
    expect(normalized.telematics.config).toMatchObject({
      enabled: true,
      provider: 'iot_vendor',
      apiBaseUrl: 'https://iot.daodao.example/api',
      apiAccessKey: 'iot-ak',
      apiAccessSecret: 'iot-sk',
      eventCallbackUrl: 'https://api.daodao.example/api/admin/v1/telematics/events',
      eventCallbackSecret: 'callback-secret',
      gpsTrackingEnabled: true,
      abnormalMovementAlertEnabled: true
    })
    expect(
      buildSystemSettingsSavePlan({
        savingCategory: '',
        category: 'notification',
        config: normalized.notification.config,
        reason: ' 更新通知渠道配置 '
      })
    ).toMatchObject({
      status: 'ready',
      payload: {
        category: 'notification',
        config: smsTemplates,
        reason: '更新通知渠道配置'
      }
    })
    expect(
      buildSystemSettingsSavePlan({
        savingCategory: '',
        category: 'telematics',
        config: normalized.telematics.config,
        reason: ' 更新车联网配置 '
      })
    ).toMatchObject({
      status: 'ready',
      payload: {
        category: 'telematics',
        reason: '更新车联网配置'
      }
    })
  })

  it('normalizes one WeChat callback origin and Alipay callback URLs', () => {
    const normalized = normalizeSystemSettingsPayload({
      settings: [
        { category: 'wechat', config: { callbackOrigin: ' https://example.com ' } },
        { category: 'alipay', config: { notifyUrl: ' https://example.com/alipay ', refundNotifyUrl: ' https://example.com/alipay-refund ' } }
      ]
    })

    expect(normalized.wechat.config).toMatchObject({
      callbackOrigin: 'https://example.com'
    })
    expect(normalized.alipay.config).toMatchObject({
      notifyUrl: 'https://example.com/alipay',
      refundNotifyUrl: 'https://example.com/alipay-refund'
    })
  })
})
