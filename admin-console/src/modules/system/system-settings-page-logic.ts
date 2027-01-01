import type { SystemAlipaySettings, SystemContractSettings, SystemMapSettings, SystemNotificationSettings, SystemOssSettings, SystemPaymentSettings, SystemSettingRecord, SystemSettingsCategory, SystemSettingsPayload, SystemTelematicsSettings, SystemTestDataActionParams, SystemStoreFeeSettings, SystemWechatSettings, UpdateSystemSettingParams } from '@/api/types/system'

type CategoryConfigMap = {
  map: SystemMapSettings
  payment: SystemPaymentSettings
  store_fee: SystemStoreFeeSettings
  wechat: SystemWechatSettings
  alipay: SystemAlipaySettings
  contract: SystemContractSettings
  oss: SystemOssSettings
  notification: SystemNotificationSettings
  telematics: SystemTelematicsSettings
}

export const REDACTED_SETTING = '[REDACTED]'

export function configuredSecretHint(value: string, canClear = true) {
  if (value !== REDACTED_SETTING) return ''
  return canClear
    ? '已配置。保持占位值可保留原值，输入新值可更换，清空输入后保存会移除原值。'
    : '已配置。保持占位值可保留原值，输入新值可更换。'
}

export function validateWechatSecrets(appSecret: string, apiV3Key: string) {
  if (apiV3Key !== REDACTED_SETTING && !/^[A-Za-z0-9]{32}$/.test(apiV3Key)) {
    return 'APIv3 密钥须为 32 位字母或数字'
  }
  return appSecret ? '' : '请填写小程序 AppSecret'
}

export type SystemSettingsSavePlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_category' | 'missing_reason' }
  | { status: 'invalid'; reason: 'invalid_config'; message: string }
  | { status: 'ready'; payload: UpdateSystemSettingParams }

export type SystemTestDataAction = 'seed' | 'clear'

export type SystemTestDataActionPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_reason' | 'invalid_action' }
  | { status: 'ready'; action: SystemTestDataAction; payload: SystemTestDataActionParams }

export interface SystemTestDataReadinessGap {
  actual: number
  expected: number
}

export interface SystemTestDataDomainReadiness {
  key: string
  label: string
  total: number
  ready: boolean
  checks: Record<string, number>
  required: Record<string, number>
  missing: Record<string, SystemTestDataReadinessGap>
}

export interface NormalizedSystemTestDataActionResult {
  status: string
  summaryText: string
  domains: SystemTestDataDomainReadiness[]
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function booleanValue(value: unknown, fallback = false) {
  return typeof value === 'boolean' ? value : fallback
}

function numberValue(value: unknown, fallback = 0) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function positiveCount(value: unknown) {
  const parsed = numberValue(value, 0)
  return parsed > 0 ? parsed : 0
}

function normalizeNumberRecord(value: unknown) {
  if (!isRecord(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value)
      .map(([key, recordValue]) => [text(key), positiveCount(recordValue)] as const)
      .filter(([key]) => key.length > 0)
  )
}

function normalizeMissingRecord(value: unknown) {
  if (!isRecord(value)) {
    return {}
  }

  return Object.fromEntries(
    Object.entries(value)
      .map(([key, recordValue]) => {
        const input = isRecord(recordValue) ? recordValue : {}
        return [
          text(key),
          {
            actual: positiveCount(input.actual),
            expected: positiveCount(input.expected)
          }
        ] as const
      })
      .filter(([key, gap]) => key.length > 0 && gap.expected > gap.actual)
  )
}

function normalizeDomainSummaryItems(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return value
    .filter(isRecord)
    .map((item) => ({
      key: text(item.key),
      label: text(item.label),
      total: positiveCount(item.total),
      ready: item.ready === true,
      checks: normalizeNumberRecord(item.checks),
      required: normalizeNumberRecord(item.required),
      missing: normalizeMissingRecord(item.missing)
    }))
    .filter((item) => item.key && item.label)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function normalizeCategory(value: unknown): SystemSettingsCategory | '' {
  const category = text(value)
  if (
    category === 'map' ||
    category === 'payment' ||
    category === 'store_fee' ||
    category === 'wechat' ||
    category === 'alipay' ||
    category === 'contract' ||
    category === 'oss' ||
    category === 'notification' ||
    category === 'telematics'
  ) {
    return category
  }

  return ''
}

function normalizeMapConfig(value: unknown): SystemMapSettings {
  const input = isRecord(value) ? value : {}
  return { keys: Array.isArray(input.keys) ? input.keys.filter(isRecord).map((key) => ({
    id: text(key.id) || undefined,
    name: text(key.name),
    key: text(key.key),
    enabled: booleanValue(key.enabled, true)
  })) : [] }
}

function normalizePaymentConfig(value: unknown): SystemPaymentSettings {
  const input = isRecord(value) ? value : {}
  const channelMode = text(input.channelMode)

  return {
    enabled: booleanValue(input.enabled, true),
    channelMode: channelMode === 'direct' ? 'direct' : 'manual_review',
    merchantDisplayName: text(input.merchantDisplayName),
    servicePhone: text(input.servicePhone),
    bankAccountName: text(input.bankAccountName),
    bankAccountNo: text(input.bankAccountNo),
    bankName: text(input.bankName),
    reviewNotice: text(input.reviewNotice)
  }
}

function normalizeStoreFeeConfig(value: unknown): SystemStoreFeeSettings {
  const input = isRecord(value) ? value : {}
  return { perKmFeeCents: numberValue(input.perKmFeeCents, 0), vehicleDepositCents: numberValue(input.vehicleDepositCents, 1000000), violationDepositCents: numberValue(input.violationDepositCents, 500000) }
}

function normalizeWechatConfig(value: unknown): SystemWechatSettings {
  const input = isRecord(value) ? value : {}

  return {
    enabled: booleanValue(input.enabled),
    appId: text(input.appId),
    appSecret: text(input.appSecret),
    mchId: text(input.mchId),
    apiV3Key: text(input.apiV3Key),
    callbackOrigin: text(input.callbackOrigin),
    publicKeyId: text(input.publicKeyId),
    merchantCert: isRecord(input.merchantCert)
      ? { fileName: text(input.merchantCert.fileName), uploadedAt: text(input.merchantCert.uploadedAt), serialNo: text(input.merchantCert.serialNo) }
      : null,
    merchantKey: isRecord(input.merchantKey)
      ? { fileName: text(input.merchantKey.fileName), uploadedAt: text(input.merchantKey.uploadedAt) }
      : null,
    wechatPublicKey: isRecord(input.wechatPublicKey)
      ? { fileName: text(input.wechatPublicKey.fileName), uploadedAt: text(input.wechatPublicKey.uploadedAt) }
      : null
  }
}

function normalizeAlipayConfig(value: unknown): SystemAlipaySettings {
  const input = isRecord(value) ? value : {}
  const signType = text(input.signType)

  return {
    enabled: booleanValue(input.enabled),
    appId: text(input.appId),
    signType: signType === 'RSA' ? 'RSA' : 'RSA2',
    merchantPrivateKey: text(input.merchantPrivateKey),
    alipayPublicKey: text(input.alipayPublicKey),
    notifyUrl: text(input.notifyUrl),
    refundNotifyUrl: text(input.refundNotifyUrl)
  }
}

function normalizeContractConfig(value: unknown): SystemContractSettings {
  const input = isRecord(value) ? value : {}

  return {
    enabled: booleanValue(input.enabled),
    provider: text(input.provider),
    appId: text(input.appId),
    appSecret: text(input.appSecret),
    callbackUrl: text(input.callbackUrl),
    defaultTemplateId: text(input.defaultTemplateId),
    autoSign: booleanValue(input.autoSign)
  }
}

function normalizeOssConfig(value: unknown): SystemOssSettings {
  const input = isRecord(value) ? value : {}
  return { enabled: booleanValue(input.enabled), endpoint: text(input.endpoint), region: text(input.region) || 'cn-shenzhen', bucket: text(input.bucket), accessKeyId: text(input.accessKeyId), accessKeySecret: text(input.accessKeySecret), mediaBaseUrl: text(input.mediaBaseUrl), pathPrefix: text(input.pathPrefix) }
}

function normalizeNotificationConfig(value: unknown): SystemNotificationSettings {
  const input = isRecord(value) ? value : {}

  return {
    smsEnabled: booleanValue(input.smsEnabled),
    smsProvider: text(input.smsProvider),
    smsApiEndpoint: text(input.smsApiEndpoint),
    smsSignName: text(input.smsSignName),
    smsCallbackUrl: text(input.smsCallbackUrl),
    smsTemplateOrderCreated: text(input.smsTemplateOrderCreated),
    smsTemplatePickupReminder: text(input.smsTemplatePickupReminder),
    smsTemplatePaymentSuccess: text(input.smsTemplatePaymentSuccess),
    smsTemplateRefundProgress: text(input.smsTemplateRefundProgress),
    smsTemplateReturnReminder: text(input.smsTemplateReturnReminder),
    smsTemplateReturnNoticeReminder: text(input.smsTemplateReturnNoticeReminder),
    smsTemplateRefundSuccess: text(input.smsTemplateRefundSuccess),
    smsTemplateRefundFailed: text(input.smsTemplateRefundFailed),
    wechatSubscribeEnabled: booleanValue(input.wechatSubscribeEnabled),
    wechatSubscribeAppId: text(input.wechatSubscribeAppId),
    wechatSubscribeTemplateOrderStatus: text(input.wechatSubscribeTemplateOrderStatus),
    wechatSubscribeTemplateRefundProgress: text(input.wechatSubscribeTemplateRefundProgress),
    customerServiceEnabled: booleanValue(input.customerServiceEnabled),
    customerServiceWebhookUrl: text(input.customerServiceWebhookUrl),
    customerServiceAccountId: text(input.customerServiceAccountId)
  }
}

function normalizeTelematicsConfig(value: unknown): SystemTelematicsSettings {
  const input = isRecord(value) ? value : {}

  return {
    enabled: booleanValue(input.enabled),
    provider: text(input.provider),
    apiBaseUrl: text(input.apiBaseUrl),
    apiAccessKey: text(input.apiAccessKey),
    apiAccessSecret: text(input.apiAccessSecret),
    eventCallbackUrl: text(input.eventCallbackUrl),
    eventCallbackSecret: text(input.eventCallbackSecret),
    gpsTrackingEnabled: booleanValue(input.gpsTrackingEnabled),
    geoFenceEnabled: booleanValue(input.geoFenceEnabled),
    mileageSyncEnabled: booleanValue(input.mileageSyncEnabled),
    batteryAlertEnabled: booleanValue(input.batteryAlertEnabled),
    collisionAlertEnabled: booleanValue(input.collisionAlertEnabled),
    towAlertEnabled: booleanValue(input.towAlertEnabled),
    abnormalMovementAlertEnabled: booleanValue(input.abnormalMovementAlertEnabled)
  }
}

function normalizeConfig(category: SystemSettingsCategory, value: unknown): CategoryConfigMap[typeof category] {
  if (category === 'map') {
    return normalizeMapConfig(value) as CategoryConfigMap[typeof category]
  }
  if (category === 'payment') {
    return normalizePaymentConfig(value) as CategoryConfigMap[typeof category]
  }
  if (category === 'store_fee') {
    return normalizeStoreFeeConfig(value) as CategoryConfigMap[typeof category]
  }
  if (category === 'wechat') {
    return normalizeWechatConfig(value) as CategoryConfigMap[typeof category]
  }
  if (category === 'alipay') {
    return normalizeAlipayConfig(value) as CategoryConfigMap[typeof category]
  }
  if (category === 'notification') {
    return normalizeNotificationConfig(value) as CategoryConfigMap[typeof category]
  }
  if (category === 'telematics') {
    return normalizeTelematicsConfig(value) as CategoryConfigMap[typeof category]
  }
  if (category === 'oss') {
    return normalizeOssConfig(value) as CategoryConfigMap[typeof category]
  }

  return normalizeContractConfig(value) as CategoryConfigMap[typeof category]
}

function createDefaultRecord<C extends SystemSettingsCategory>(category: C): SystemSettingRecord<C> {
  const labels: Record<SystemSettingsCategory, { label: string; description: string; sensitiveFields: string[] }> = {
    map: {
      label: '地图服务',
      description: '腾讯地图 Key 池供 PC 地图与后端地址解析、逆地理编码及路线服务使用',
      sensitiveFields: ['keys']
    },
    payment: {
      label: '支付中心',
      description: '线下支付、收款账户与审核说明配置',
      sensitiveFields: ['bankAccountNo']
    },
    store_fee: {
      label: '租赁费用配置',
      description: '车辆保证金、违章保证金与异地还车费用；变更只影响新建订单',
      sensitiveFields: []
    },
    wechat: {
      label: '微信配置',
      description: '小程序微信支付 APIv3 参数与证书',
      sensitiveFields: ['apiV3Key', 'appSecret']
    },
    alipay: {
      label: '支付宝配置',
      description: '支付宝应用、签名与回调参数',
      sensitiveFields: ['merchantPrivateKey']
    },
    contract: {
      label: '电子合同',
      description: '电子合同平台账号、模板与签署回调配置',
      sensitiveFields: ['appSecret']
    },
    oss: {
      label: 'OSS 对象存储',
      description: '媒体资源中心使用的对象存储连接与路径配置',
      sensitiveFields: ['accessKeySecret']
    },
    notification: {
      label: '通知渠道',
      description: '短信、微信订阅消息和客服通知的第三方渠道运行参数',
      sensitiveFields: []
    },
    telematics: {
      label: '车联网',
      description: 'GPS、围栏、里程、电量和告警设备的供应商接入准备参数',
      sensitiveFields: ['apiAccessKey', 'apiAccessSecret', 'eventCallbackSecret']
    }
  }

  return {
    category,
    ...labels[category],
    config: normalizeConfig(category, {}) as CategoryConfigMap[C],
    updatedAt: null,
    updatedById: null
  }
}

export function normalizeSystemSettingsPayload(payload: unknown) {
  const input = payload && typeof payload === 'object' ? (payload as Partial<SystemSettingsPayload>) : {}
  const records = Array.isArray(input.settings) ? input.settings : []
  const byCategory = new Map<SystemSettingsCategory, SystemSettingRecord>()

  for (const item of records) {
    const record = item && typeof item === 'object' ? (item as Partial<SystemSettingRecord>) : {}
    const category = normalizeCategory(record.category)
    if (!category || byCategory.has(category)) {
      continue
    }

    byCategory.set(category, {
      category,
      label: text(record.label) || createDefaultRecord(category).label,
      description: text(record.description) || createDefaultRecord(category).description,
      sensitiveFields: Array.isArray(record.sensitiveFields)
        ? record.sensitiveFields.filter((field): field is string => typeof field === 'string').map((field) => field.trim()).filter(Boolean)
        : createDefaultRecord(category).sensitiveFields,
      config: normalizeConfig(category, record.config),
      updatedAt: text(record.updatedAt) || null,
      updatedById: text(record.updatedById) || null
    })
  }

  const orderedCategories: SystemSettingsCategory[] = ['map', 'payment', 'store_fee', 'wechat', 'alipay', 'contract', 'oss', 'notification', 'telematics']
  const settings = orderedCategories.map((category) => byCategory.get(category) ?? createDefaultRecord(category))

  return {
    settings,
    map: settings.find((item) => item.category === 'map') as SystemSettingRecord<'map'>,
    payment: settings.find((item) => item.category === 'payment') as SystemSettingRecord<'payment'>,
    store_fee: settings.find((item) => item.category === 'store_fee') as SystemSettingRecord<'store_fee'>,
    wechat: settings.find((item) => item.category === 'wechat') as SystemSettingRecord<'wechat'>,
    alipay: settings.find((item) => item.category === 'alipay') as SystemSettingRecord<'alipay'>,
    contract: settings.find((item) => item.category === 'contract') as SystemSettingRecord<'contract'>,
    oss: settings.find((item) => item.category === 'oss') as SystemSettingRecord<'oss'>,
    notification: settings.find((item) => item.category === 'notification') as SystemSettingRecord<'notification'>,
    telematics: settings.find((item) => item.category === 'telematics') as SystemSettingRecord<'telematics'>
  }
}

export function buildSystemSettingsSavePlan(input: {
  savingCategory: string
  category: unknown
  config: unknown
  reason: unknown
  savedTelematicsApiBaseUrl?: string
}): SystemSettingsSavePlan {
  if (text(input.savingCategory)) {
    return { status: 'busy' }
  }

  const category = normalizeCategory(input.category)
  if (!category) {
    return { status: 'invalid', reason: 'missing_category' }
  }

  const reason = text(input.reason)
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  const config = normalizeConfig(category, input.config)
  if (category === 'wechat') {
    return { status: 'invalid', reason: 'invalid_config', message: '请通过微信支付配置表单保存' }
  }
  if (category === 'map') {
    const { keys } = config as SystemMapSettings
    if (keys.some(row => !row.name || !row.key || (!row.id && row.key === REDACTED_SETTING))) {
      return { status: 'invalid', reason: 'invalid_config', message: '请填写 Key 名称，新增 Key 须填写真实密钥' }
    }
  }
  if (category === 'telematics' && input.savedTelematicsApiBaseUrl !== undefined) {
    const { apiBaseUrl, apiAccessSecret } = config as SystemTelematicsSettings
    if (apiBaseUrl !== input.savedTelematicsApiBaseUrl && apiAccessSecret === REDACTED_SETTING) {
      return { status: 'invalid', reason: 'invalid_config', message: '更换接入地址时请重新填写接入密钥' }
    }
  }
  if (category === 'notification') {
    const { smsApiEndpoint } = config as SystemNotificationSettings
    if (smsApiEndpoint && (smsApiEndpoint.length > 200 || !/^https:\/\/dysmsapi(?:\.[a-z0-9-]+)?\.aliyuncs\.com\/?$/i.test(smsApiEndpoint))) {
      return { status: 'invalid', reason: 'invalid_config', message: '请输入阿里云短信 HTTPS 服务地址，仅允许主机名及末尾斜杠，最多 200 个字符' }
    }
  }

  return {
    status: 'ready',
    payload: {
      category,
      config,
      reason
    }
  }
}

export function buildSystemTestDataActionPlan(input: {
  runningAction: string
  action: unknown
  reason: unknown
}): SystemTestDataActionPlan {
  if (text(input.runningAction)) {
    return { status: 'busy' }
  }

  const action = text(input.action)
  if (action !== 'seed' && action !== 'clear') {
    return { status: 'invalid', reason: 'invalid_action' }
  }

  const reason = text(input.reason)
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    action,
    payload: {
      reason
    }
  }
}

export function normalizeSystemTestDataActionResult(payload: unknown): NormalizedSystemTestDataActionResult {
  const input = isRecord(payload) ? payload : {}
  const status = text(input.status)
  const summary = isRecord(input.summary) ? input.summary : {}
  const domains = normalizeDomainSummaryItems(summary.domains)

  if (status === 'cleared') {
    const totalDeleted = positiveCount(summary.totalDeleted)
    const modelCounts = isRecord(summary.modelCounts) ? summary.modelCounts : {}
    const affectedModelCount = Object.values(modelCounts).filter((value) => positiveCount(value) > 0).length

    return {
      status,
      summaryText: `已清除测试数据：共 ${totalDeleted} 条，涉及 ${affectedModelCount} 个数据表`,
      domains: []
    }
  }

  return {
    status: status || 'seeded',
    summaryText: (() => {
      const domainsReady = positiveCount(summary.domainsReady)
      const domainsTotal = positiveCount(summary.domainsTotal)
      const totalRecords = positiveCount(summary.totalRecords)
      const blockedDomains = domains
        .filter((domain) => !domain.ready)
        .map((domain) => domain.label)

      if (domainsTotal > 0) {
        const suffix = blockedDomains.length > 0 ? `；待补：${blockedDomains.join('、')}` : ''
        return `已补齐测试数据：${domainsReady}/${domainsTotal} 个业务域就绪，合计 ${totalRecords} 条；订单 ${positiveCount(summary.orders)} 条、支付 ${positiveCount(summary.payments)} 条、履约记录 ${positiveCount(summary.fulfillmentTasks)} 条、测试账号 ${positiveCount(summary.accounts)} 个${suffix}`
      }

      return `已补齐测试数据：订单 ${positiveCount(summary.orders)} 条、支付 ${positiveCount(summary.payments)} 条、履约记录 ${positiveCount(summary.fulfillmentTasks)} 条、测试账号 ${positiveCount(summary.accounts)} 个`
    })(),
    domains
  }
}
