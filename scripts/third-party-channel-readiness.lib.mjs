const PLACEHOLDER_PATTERNS = [
  /^$/,
  /^\[?test[\]-]/i,
  /replace/i,
  /change-me/i,
  /demo/i,
  /example/i,
  /mock/i
]

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function isPlainRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function hasRealValue(value) {
  const normalized = normalizeString(value)
  return Boolean(normalized) && !PLACEHOLDER_PATTERNS.some((pattern) => pattern.test(normalized))
}

function isHttpsUrl(value) {
  try {
    return new URL(normalizeString(value)).protocol === 'https:'
  } catch {
    return false
  }
}

function requireFields(source, fields, prefix = '') {
  return fields
    .filter((field) => !hasRealValue(source?.[field]))
    .map((field) => `${prefix}${field}`)
}

function createItem({ id, title, status, missing = [], evidence = [], next = '' }) {
  return {
    id,
    title,
    status,
    missing,
    evidence,
    next
  }
}

function resolveStatus(missing, fallback = 'ready') {
  return missing.length > 0 ? 'blocked' : fallback
}

export function parseChannelCallbackSecrets(value) {
  const secrets = {}

  for (const item of normalizeString(value).split(',')) {
    const [rawKey, ...rawSecretParts] = item.split(':')
    const key = normalizeString(rawKey)
    const secret = normalizeString(rawSecretParts.join(':'))

    if (key && hasRealValue(secret)) {
      secrets[key] = secret
    }
  }

  return secrets
}

function normalizeSettings(settings) {
  if (!isPlainRecord(settings)) {
    return {}
  }

  if (Array.isArray(settings.settings)) {
    return Object.fromEntries(
      settings.settings
        .filter((item) => isPlainRecord(item) && typeof item.category === 'string')
        .map((item) => [normalizeString(item.category), isPlainRecord(item.config) ? item.config : {}])
    )
  }

  return settings
}

function checkMapGeocoding(settings, env) {
  const map = isPlainRecord(settings.map) ? settings.map : {}
  const provider = normalizeString(map.provider) === 'tencent' ? 'tencent' : 'amap'
  const envKey = provider === 'amap'
    ? env.AMAP_WEBSERVICE_KEY
    : env.TENCENT_MAP_WEBSERVICE_KEY || env.TENCENT_MAP_KEY
  const webServiceKey = hasRealValue(map.webServiceKey) ? map.webServiceKey : envKey
  const missing = [
    ...(!map.geocodeEnabled ? ['map.geocodeEnabled'] : []),
    ...(!hasRealValue(webServiceKey) ? [`${provider === 'amap' ? 'AMAP_WEBSERVICE_KEY' : 'TENCENT_MAP_WEBSERVICE_KEY'} 或 map.webServiceKey`] : [])
  ]

  return createItem({
    id: 'map_geocoding_runtime',
    title: '地图地址解析与逆地理编码',
    status: resolveStatus(missing),
    missing,
    evidence: [
      '后端门店地址解析和小程序逆地理编码已统一走后端地图代理',
      '系统配置已有 map 分类，支持高德/腾讯 WebService Key'
    ],
    next: '预发/生产需使用真实地图 WebService Key 冒烟门店地址解析、用户定位逆地理编码和配额告警'
  })
}

function checkSmsRuntime(settings, env) {
  const notification = isPlainRecord(settings.notification) ? settings.notification : {}
  const provider = normalizeString(notification.smsProvider)
  const secrets = parseChannelCallbackSecrets(env.CHANNEL_CALLBACK_SECRETS)
  const missing = [
    ...(!notification.smsEnabled ? ['notification.smsEnabled'] : []),
    ...requireFields(notification, [
      'smsProvider',
      'smsSignName',
      'smsTemplateOrderCreated',
      'smsTemplatePickupReminder'
    ], 'notification.'),
    ...(!isHttpsUrl(notification.smsApiEndpoint) ? ['notification.smsApiEndpoint(https)'] : []),
    ...(!isHttpsUrl(notification.smsCallbackUrl) ? ['notification.smsCallbackUrl(https)'] : []),
    ...(!hasRealValue(env.SMS_GATEWAY_ACCESS_KEY_ID) ? ['SMS_GATEWAY_ACCESS_KEY_ID'] : []),
    ...(!hasRealValue(env.SMS_GATEWAY_ACCESS_KEY_SECRET || env.SMS_GATEWAY_SECRET) ? ['SMS_GATEWAY_ACCESS_KEY_SECRET 或 SMS_GATEWAY_SECRET'] : [])
  ]

  if (provider && !hasRealValue(secrets[provider])) {
    missing.push(`CHANNEL_CALLBACK_SECRETS.${provider}`)
  }

  return createItem({
    id: 'sms_runtime',
    title: '短信发送渠道与状态回调',
    status: resolveStatus(missing),
    missing,
    evidence: [
      '通知模板与发送记录已接入 PC 通知中心',
      '系统配置已有 notification 分类保存短信服务商、签名、模板和回调参数'
    ],
    next: '真实短信联调需补供应商 AK/SK、已审核签名、模板 ID、HTTPS 状态回调和回执重放样例'
  })
}

function checkWechatSubscribeRuntime(settings, env) {
  const notification = isPlainRecord(settings.notification) ? settings.notification : {}
  const wechat = isPlainRecord(settings.wechat) ? settings.wechat : {}
  const appId = hasRealValue(notification.wechatSubscribeAppId) ? notification.wechatSubscribeAppId : wechat.appId
  const missing = [
    ...(!notification.wechatSubscribeEnabled ? ['notification.wechatSubscribeEnabled'] : []),
    ...(!hasRealValue(appId) ? ['notification.wechatSubscribeAppId 或 wechat.appId'] : []),
    ...requireFields(notification, [
      'wechatSubscribeTemplateOrderStatus',
      'wechatSubscribeTemplateRefundProgress'
    ], 'notification.'),
    ...(!hasRealValue(env.WECHAT_SUBSCRIBE_APP_SECRET || env.WECHAT_MINIPROGRAM_APP_SECRET) ? ['WECHAT_SUBSCRIBE_APP_SECRET 或 WECHAT_MINIPROGRAM_APP_SECRET'] : [])
  ]

  return createItem({
    id: 'wechat_subscribe_runtime',
    title: '微信订阅消息模板',
    status: resolveStatus(missing),
    missing,
    evidence: [
      '小程序和通知中心已有站内通知链路',
      'notification 配置可保存订阅消息 AppId 与订单/退款模板 ID'
    ],
    next: '微信开发者工具和真机阶段需授权订阅、发送订单状态/退款进度模板并核验到达率'
  })
}

function checkCustomerServiceRuntime(settings) {
  const notification = isPlainRecord(settings.notification) ? settings.notification : {}
  const missing = [
    ...(!notification.customerServiceEnabled ? ['notification.customerServiceEnabled'] : []),
    ...requireFields(notification, ['customerServiceAccountId'], 'notification.'),
    ...(!isHttpsUrl(notification.customerServiceWebhookUrl) ? ['notification.customerServiceWebhookUrl(https)'] : [])
  ]

  return createItem({
    id: 'customer_service_notification',
    title: '客服通知 Webhook',
    status: resolveStatus(missing, 'manual'),
    missing,
    evidence: ['帮助中心、反馈工单和 PC 通知中心已有内部消息闭环'],
    next: '外部客服系统需补真实账号、Webhook 签名和工单回执样例；当前仓库只做配置与准备度闸门'
  })
}

function checkContractRuntime(settings, env) {
  const contract = isPlainRecord(settings.contract) ? settings.contract : {}
  const provider = normalizeString(contract.provider)
  const secrets = parseChannelCallbackSecrets(env.CHANNEL_CALLBACK_SECRETS)
  const missing = [
    ...(!contract.enabled ? ['contract.enabled'] : []),
    ...requireFields(contract, ['provider', 'appId', 'appSecret', 'defaultTemplateId'], 'contract.'),
    ...(!isHttpsUrl(contract.callbackUrl) ? ['contract.callbackUrl(https)'] : []),
    ...(!hasRealValue(env.CONTRACT_PROVIDER_PRIVATE_KEY_PATH || env.CONTRACT_PROVIDER_PRIVATE_KEY) ? ['CONTRACT_PROVIDER_PRIVATE_KEY_PATH 或 CONTRACT_PROVIDER_PRIVATE_KEY'] : [])
  ]

  if (provider && !hasRealValue(secrets[provider])) {
    missing.push(`CHANNEL_CALLBACK_SECRETS.${provider}`)
  }

  return createItem({
    id: 'e_contract_runtime',
    title: '电子合同签署与回调',
    status: resolveStatus(missing),
    missing,
    evidence: [
      '系统配置已有 contract 分类保存服务商、应用、模板和回调参数',
      '托管核验和众筹合规节点已保留合同/规则版本与签署材料入口'
    ],
    next: '真实电子合同联调需补平台私钥、合同模板、签署回调、回调签名密钥和签署完成样例'
  })
}

export function buildThirdPartyChannelReadinessReport({ env = {}, settings = {} } = {}) {
  const normalizedSettings = normalizeSettings(settings)
  const normalizedEnv = normalizeSettings(env)
  const items = [
    checkMapGeocoding(normalizedSettings, normalizedEnv),
    checkSmsRuntime(normalizedSettings, normalizedEnv),
    checkWechatSubscribeRuntime(normalizedSettings, normalizedEnv),
    checkCustomerServiceRuntime(normalizedSettings),
    checkContractRuntime(normalizedSettings, normalizedEnv)
  ]

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      ready: items.filter((item) => item.status === 'ready').length,
      manual: items.filter((item) => item.status === 'manual').length,
      blocked: items.filter((item) => item.status === 'blocked').length,
      total: items.length
    },
    items
  }
}

export function summarizeThirdPartyChannelReadiness(report) {
  return `Third-party channel readiness: ready ${report.summary.ready}/${report.summary.total}, manual ${report.summary.manual}, blocked ${report.summary.blocked}`
}
