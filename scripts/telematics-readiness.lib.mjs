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

function normalizeVehicles(value) {
  if (Array.isArray(value)) {
    return value.filter(isPlainRecord)
  }

  if (isPlainRecord(value) && Array.isArray(value.vehicles)) {
    return value.vehicles.filter(isPlainRecord)
  }

  return []
}

function createItem({ id, title, status, missing = [], evidence = [], next = '' }) {
  return { id, title, status, missing, evidence, next }
}

function resolveStatus(missing, fallback = 'ready') {
  return missing.length > 0 ? 'blocked' : fallback
}

function getTelematicsSettings(settings) {
  const normalized = normalizeSettings(settings)
  return isPlainRecord(normalized.telematics) ? normalized.telematics : {}
}

function checkProviderRuntime(settings, env) {
  const telematics = getTelematicsSettings(settings)
  const provider = normalizeString(telematics.provider)
  const missing = [
    ...(!telematics.enabled ? ['telematics.enabled'] : []),
    ...(!hasRealValue(provider) ? ['telematics.provider'] : []),
    ...(!isHttpsUrl(telematics.apiBaseUrl) ? ['telematics.apiBaseUrl(https)'] : []),
    ...(!hasRealValue(telematics.apiAccessKey || env.TELEMATICS_API_ACCESS_KEY) ? ['telematics.apiAccessKey 或 TELEMATICS_API_ACCESS_KEY'] : []),
    ...(!hasRealValue(telematics.apiAccessSecret || env.TELEMATICS_API_ACCESS_SECRET) ? ['telematics.apiAccessSecret 或 TELEMATICS_API_ACCESS_SECRET'] : [])
  ]

  return createItem({
    id: 'telematics_provider_runtime',
    title: '车联网服务商 API 凭证',
    status: resolveStatus(missing),
    missing,
    evidence: ['系统配置已有 telematics 分类保存服务商、API 地址和访问凭证'],
    next: '预发/生产需补真实服务商账号、API 凭证、白名单和设备查询接口连通性'
  })
}

function checkEventCallback(settings, env) {
  const telematics = getTelematicsSettings(settings)
  const missing = [
    ...(!isHttpsUrl(telematics.eventCallbackUrl) ? ['telematics.eventCallbackUrl(https)'] : []),
    ...(!hasRealValue(telematics.eventCallbackSecret || env.TELEMATICS_EVENT_CALLBACK_SECRET) ? ['telematics.eventCallbackSecret 或 TELEMATICS_EVENT_CALLBACK_SECRET'] : [])
  ]

  return createItem({
    id: 'telematics_event_callback',
    title: '设备事件 HTTPS 回调',
    status: resolveStatus(missing),
    missing,
    evidence: ['readiness 固定要求设备事件回调地址和签名密钥，不以本地假回调冒充真实接入'],
    next: '真实联调需用供应商控制台配置 HTTPS 回调、签名密钥、重放样例和失败重试策略'
  })
}

function checkFeatureToggles(settings) {
  const telematics = getTelematicsSettings(settings)
  const requiredFlags = [
    ['gpsTrackingEnabled', 'GPS 轨迹'],
    ['geoFenceEnabled', '电子围栏'],
    ['mileageSyncEnabled', '里程同步'],
    ['batteryAlertEnabled', '电量告警'],
    ['collisionAlertEnabled', '碰撞告警'],
    ['towAlertEnabled', '拖车告警'],
    ['abnormalMovementAlertEnabled', '异常移动告警']
  ]
  const missing = requiredFlags
    .filter(([key]) => telematics[key] !== true)
    .map(([key, label]) => `telematics.${key}(${label})`)

  return createItem({
    id: 'telematics_feature_toggles',
    title: 'GPS、围栏、里程与告警能力开关',
    status: resolveStatus(missing, 'manual'),
    missing,
    evidence: ['配置层已显式区分 GPS、围栏、里程、电量、碰撞、拖车和异常移动能力'],
    next: '缺少任一能力时只能作为人工观察项，不能把对应设备事件展示为已接入'
  })
}

function checkVehicleBindings(vehicles) {
  const normalizedVehicles = normalizeVehicles(vehicles)
  const configuredVehicles = normalizedVehicles.filter((vehicle) =>
    hasRealValue(vehicle.telematicsProvider) ||
    hasRealValue(vehicle.telematicsDeviceId) ||
    ['pending', 'bound', 'suspended'].includes(normalizeString(vehicle.telematicsBindingStatus))
  )
  const boundVehicles = normalizedVehicles.filter((vehicle) =>
    hasRealValue(vehicle.telematicsProvider) &&
    hasRealValue(vehicle.telematicsDeviceId) &&
    normalizeString(vehicle.telematicsBindingStatus) === 'bound'
  )
  const eventReadyVehicles = boundVehicles.filter((vehicle) => hasRealValue(vehicle.telematicsLastEventAt))
  const missing = [
    ...(configuredVehicles.length === 0 ? ['vehicles[].telematicsProvider/telematicsDeviceId'] : []),
    ...(boundVehicles.length === 0 ? ['至少 1 台车辆 telematicsBindingStatus=bound'] : []),
    ...(eventReadyVehicles.length === 0 ? ['至少 1 台绑定车辆 telematicsLastEventAt'] : [])
  ]

  return createItem({
    id: 'vehicle_device_bindings',
    title: '车辆设备绑定与真实事件样例',
    status: resolveStatus(missing),
    missing,
    evidence: [
      `车辆样例 ${normalizedVehicles.length} 台`,
      `已配置设备 ${configuredVehicles.length} 台`,
      `已绑定 ${boundVehicles.length} 台`,
      `已有事件 ${eventReadyVehicles.length} 台`
    ],
    next: '真实设备联调前至少准备一台绑定车辆，并通过供应商回调写入可追溯的真实事件时间'
  })
}

export function buildTelematicsReadinessReport({ env = {}, settings = {}, vehicles = [] } = {}) {
  const normalizedEnv = normalizeSettings(env)
  const items = [
    checkProviderRuntime(settings, normalizedEnv),
    checkEventCallback(settings, normalizedEnv),
    checkFeatureToggles(settings),
    checkVehicleBindings(vehicles)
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

export function summarizeTelematicsReadiness(report) {
  return `Telematics readiness: ready ${report.summary.ready}/${report.summary.total}, manual ${report.summary.manual}, blocked ${report.summary.blocked}`
}
