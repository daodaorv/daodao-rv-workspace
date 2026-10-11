import type { PrismaClient } from '@prisma/client'
import { z } from 'zod'

const amapMapSettingsSchema = z.object({
  provider: z.enum(['amap', 'tencent']).default('tencent'),
  geocodeEnabled: z.boolean().default(true),
  webServiceKey: z.string().trim().default(''),
  javascriptApiKey: z.string().trim().default(''),
  securityJsCode: z.string().trim().default(''),
  tencentSignatureEnabled: z.boolean().default(false),
  tencentWebServiceSk: z.string().trim().default(''),
  regionHint: z.string().trim().max(40).default('中国')
})

const paymentSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  channelMode: z.enum(['manual_review', 'direct']).default('manual_review'),
  merchantDisplayName: z.string().trim().max(80).default(''),
  servicePhone: z.string().trim().max(40).default(''),
  bankAccountName: z.string().trim().max(80).default(''),
  bankAccountNo: z.string().trim().max(80).default(''),
  bankName: z.string().trim().max(80).default(''),
  reviewNotice: z.string().trim().max(300).default('')
})

const storeFeeSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  serviceFeeRules: z.array(z.object({
    code: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(60),
    amount: z.coerce.number().min(0),
    unit: z.string().trim().min(1).max(40),
    enabled: z.boolean().default(true),
    description: z.string().trim().max(200).optional().default('')
  })).max(30).default([]),
  crossStoreReturnRules: z.object({
    enabled: z.boolean().default(false),
    pricingMode: z.string().trim().min(1).max(40).default('fixed'),
    baseFee: z.coerce.number().min(0).default(0),
    perKmFee: z.coerce.number().min(0).default(0),
    freeDistanceKm: z.coerce.number().min(0).default(0),
    description: z.string().trim().max(300).optional().default('')
  }).default({
    enabled: false,
    pricingMode: 'fixed',
    baseFee: 0,
    perKmFee: 0,
    freeDistanceKm: 0,
    description: ''
  }),
  description: z.string().trim().max(300).default('')
})

const wechatSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  appId: z.string().trim().max(80).default(''),
  appSecret: z.string().trim().max(200).default(''),
  mchId: z.string().trim().max(80).default(''),
  apiV3Key: z.string().trim().max(120).default(''),
  certSerialNo: z.string().trim().max(120).default(''),
  notifyUrl: z.string().trim().max(200).default(''),
  refundNotifyUrl: z.string().trim().max(200).default('')
})

const alipaySettingsSchema = z.object({
  enabled: z.boolean().default(false),
  appId: z.string().trim().max(80).default(''),
  signType: z.enum(['RSA2', 'RSA']).default('RSA2'),
  merchantPrivateKey: z.string().trim().default(''),
  alipayPublicKey: z.string().trim().default(''),
  notifyUrl: z.string().trim().max(200).default(''),
  refundNotifyUrl: z.string().trim().max(200).default('')
})

const contractSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  provider: z.string().trim().max(80).default(''),
  appId: z.string().trim().max(120).default(''),
  appSecret: z.string().trim().max(200).default(''),
  callbackUrl: z.string().trim().max(200).default(''),
  defaultTemplateId: z.string().trim().max(120).default(''),
  autoSign: z.boolean().default(false)
})

const ossSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  endpoint: z.string().trim().max(200).default(''),
  region: z.string().trim().max(80).default('cn-shenzhen'),
  bucket: z.string().trim().max(120).default(''),
  accessKeyId: z.string().trim().max(120).default(''),
  accessKeySecret: z.string().trim().max(240).default(''),
  mediaBaseUrl: z.string().trim().max(240).default(''),
  pathPrefix: z.string().trim().max(120).default('')
})

const notificationSettingsSchema = z.object({
  smsEnabled: z.boolean().default(false),
  smsProvider: z.string().trim().max(80).default(''),
  smsApiEndpoint: z.string().trim().max(200).default(''),
  smsSignName: z.string().trim().max(80).default(''),
  smsCallbackUrl: z.string().trim().max(200).default(''),
  smsTemplateOrderCreated: z.string().trim().max(120).default(''),
  smsTemplatePickupReminder: z.string().trim().max(120).default(''),
  smsTemplatePaymentSuccess: z.string().trim().max(120).default(''),
  smsTemplateRefundProgress: z.string().trim().max(120).default(''),
  smsTemplateRefundSuccess: z.string().trim().max(120).default(''),
  smsTemplateRefundFailed: z.string().trim().max(120).default(''),
  wechatSubscribeEnabled: z.boolean().default(false),
  wechatSubscribeAppId: z.string().trim().max(80).default(''),
  wechatSubscribeTemplateOrderStatus: z.string().trim().max(120).default(''),
  wechatSubscribeTemplateRefundProgress: z.string().trim().max(120).default(''),
  customerServiceEnabled: z.boolean().default(false),
  customerServiceWebhookUrl: z.string().trim().max(200).default(''),
  customerServiceAccountId: z.string().trim().max(120).default('')
})

const telematicsSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  provider: z.string().trim().max(80).default(''),
  apiBaseUrl: z.string().trim().max(200).default(''),
  apiAccessKey: z.string().trim().max(120).default(''),
  apiAccessSecret: z.string().trim().max(200).default(''),
  eventCallbackUrl: z.string().trim().max(200).default(''),
  eventCallbackSecret: z.string().trim().max(200).default(''),
  gpsTrackingEnabled: z.boolean().default(false),
  geoFenceEnabled: z.boolean().default(false),
  mileageSyncEnabled: z.boolean().default(false),
  batteryAlertEnabled: z.boolean().default(false),
  collisionAlertEnabled: z.boolean().default(false),
  towAlertEnabled: z.boolean().default(false),
  abnormalMovementAlertEnabled: z.boolean().default(false)
})

export type SystemMapSettings = z.infer<typeof amapMapSettingsSchema>
export type SystemPaymentSettings = z.infer<typeof paymentSettingsSchema>
export type SystemStoreFeeSettings = z.infer<typeof storeFeeSettingsSchema>
export type SystemWechatSettings = z.infer<typeof wechatSettingsSchema>
export type SystemAlipaySettings = z.infer<typeof alipaySettingsSchema>
export type SystemContractSettings = z.infer<typeof contractSettingsSchema>
export type SystemOssSettings = z.infer<typeof ossSettingsSchema>
export type SystemNotificationSettings = z.infer<typeof notificationSettingsSchema>
export type SystemTelematicsSettings = z.infer<typeof telematicsSettingsSchema>

export const systemSettingsCategories = ['map', 'payment', 'store_fee', 'wechat', 'alipay', 'contract', 'oss', 'notification', 'telematics'] as const

export interface SystemSettingsConfigMap {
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

export type SystemSettingsCategory = typeof systemSettingsCategories[number]

export interface SystemSettingDefinition<C extends SystemSettingsCategory = SystemSettingsCategory> {
  category: C
  label: string
  description: string
  sensitiveFields: string[]
  schema: z.ZodType<SystemSettingsConfigMap[C], z.ZodTypeDef, unknown>
}

export interface SystemSettingPayload<C extends SystemSettingsCategory = SystemSettingsCategory> {
  category: C
  label: string
  description: string
  sensitiveFields: string[]
  config: SystemSettingsConfigMap[C]
  updatedAt: string | null
  updatedById: string | null
}

type SystemSettingsClient = Pick<PrismaClient, 'systemConfig'>

const systemSettingDefinitions: {
  [K in SystemSettingsCategory]: SystemSettingDefinition<K>
} = {
  map: {
    category: 'map',
    label: '地图服务',
    description: '门店地址解析与小程序逆地理编码统一走后端代理',
    sensitiveFields: ['webServiceKey', 'securityJsCode', 'tencentWebServiceSk'],
    schema: amapMapSettingsSchema
  },
  payment: {
    category: 'payment',
    label: '支付中心',
    description: '线下支付、收款账户与审核说明配置',
    sensitiveFields: ['bankAccountNo'],
    schema: paymentSettingsSchema
  },
  store_fee: {
    category: 'store_fee',
    label: '门店费用',
    description: '门店服务费、异地还车费用等全国通用增值费用配置',
    sensitiveFields: [],
    schema: storeFeeSettingsSchema
  },
  wechat: {
    category: 'wechat',
    label: '微信配置',
    description: '微信支付与微信开放平台运行时参数',
    sensitiveFields: ['apiV3Key', 'appSecret'],
    schema: wechatSettingsSchema
  },
  alipay: {
    category: 'alipay',
    label: '支付宝配置',
    description: '支付宝应用、签名与回调参数',
    sensitiveFields: ['merchantPrivateKey'],
    schema: alipaySettingsSchema
  },
  contract: {
    category: 'contract',
    label: '电子合同',
    description: '电子合同平台账号、模板与签署回调配置',
    sensitiveFields: ['appSecret'],
    schema: contractSettingsSchema
  },
  oss: {
    category: 'oss',
    label: 'OSS 对象存储',
    description: '媒体资源中心使用的对象存储连接与路径配置',
    sensitiveFields: ['accessKeySecret'],
    schema: ossSettingsSchema
  },
  notification: {
    category: 'notification',
    label: '通知渠道',
    description: '短信、微信订阅消息和客服通知的第三方渠道运行参数',
    sensitiveFields: [],
    schema: notificationSettingsSchema
  },
  telematics: {
    category: 'telematics',
    label: '车联网',
    description: 'GPS、围栏、里程、电量和告警设备的供应商接入准备参数',
    sensitiveFields: ['apiAccessKey', 'apiAccessSecret', 'eventCallbackSecret'],
    schema: telematicsSettingsSchema
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeUnknownValue(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.trim()
  }

  if (Array.isArray(value)) {
    return value.map((item) => normalizeUnknownValue(item))
  }

  if (isPlainRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizeUnknownValue(item)])
    )
  }

  return value
}

export function listSystemSettingsCategories() {
  return [...systemSettingsCategories]
}

export function isSystemSettingsCategory(value: string): value is SystemSettingsCategory {
  return value in systemSettingDefinitions
}

export function getSystemSettingDefinition<C extends SystemSettingsCategory>(category: C) {
  return systemSettingDefinitions[category]
}

export function normalizeSystemSettingConfig<C extends SystemSettingsCategory>(
  category: C,
  value: unknown
): SystemSettingsConfigMap[C] {
  const definition = getSystemSettingDefinition(category)
  const parsed = definition.schema.safeParse(normalizeUnknownValue(isPlainRecord(value) ? value : {}))

  if (parsed.success) {
    return parsed.data
  }

  return definition.schema.parse({})
}

export function redactSystemSettingConfig<C extends SystemSettingsCategory>(
  category: C,
  config: SystemSettingsConfigMap[C]
) {
  const definition = getSystemSettingDefinition(category)
  const masked = { ...config } as Record<string, unknown>

  for (const field of definition.sensitiveFields) {
    const value = masked[field]
    if (typeof value === 'string' && value.trim()) {
      masked[field] = '[REDACTED]'
    }
  }

  return masked
}

export function createSystemSettingPayload<C extends SystemSettingsCategory>(
  category: C,
  record?: {
    value: unknown
    updatedAt: Date
    updatedById: string | null
  } | null
): SystemSettingPayload<C> {
  const definition = getSystemSettingDefinition(category)

  return {
    category,
    label: definition.label,
    description: definition.description,
    sensitiveFields: [...definition.sensitiveFields],
    config: normalizeSystemSettingConfig(category, record?.value),
    updatedAt: record?.updatedAt?.toISOString() ?? null,
    updatedById: record?.updatedById ?? null
  }
}

export async function listSystemSettingPayloads(client: SystemSettingsClient) {
  const records = await client.systemConfig.findMany({
    where: {
      category: {
        in: [...systemSettingsCategories]
      }
    }
  })
  const recordByCategory = new Map(records.map((record) => [record.category, record]))

  return systemSettingsCategories.map((category) =>
    createSystemSettingPayload(category, recordByCategory.get(category) ?? null)
  )
}

export async function getSystemSettingPayload<C extends SystemSettingsCategory>(
  client: SystemSettingsClient,
  category: C
) {
  const record = await client.systemConfig.findUnique({
    where: { category }
  })

  return createSystemSettingPayload(category, record)
}

export async function upsertSystemSetting<C extends SystemSettingsCategory>(
  client: SystemSettingsClient,
  category: C,
  config: unknown,
  updatedById: string
) {
  const normalizedConfig = normalizeSystemSettingConfig(category, config)
  const existing = await client.systemConfig.findUnique({ where: { category } })
  const sensitiveFields = getSystemSettingDefinition(category).sensitiveFields
  for (const field of sensitiveFields) {
    if ((normalizedConfig as Record<string, unknown>)[field] === '[REDACTED]' && existing?.value && typeof existing.value === 'object') {
      ;(normalizedConfig as Record<string, unknown>)[field] = (existing.value as Record<string, unknown>)[field] ?? ''
    }
  }

  const record = await client.systemConfig.upsert({
    where: { category },
    update: {
      value: normalizedConfig,
      updatedById
    },
    create: {
      category,
      value: normalizedConfig,
      updatedById
    }
  })

  return createSystemSettingPayload(category, record)
}

function readEnvMapKey(provider: SystemMapSettings['provider']) {
  if (provider === 'amap') {
    return trimString(process.env.AMAP_WEBSERVICE_KEY)
  }

  return trimString(process.env.TENCENT_MAP_WEBSERVICE_KEY || process.env.TENCENT_MAP_KEY)
}

export async function resolveMapRuntimeSettings(client: SystemSettingsClient) {
  const record = await client.systemConfig.findUnique({
    where: { category: 'map' }
  })

  const storedConfig = normalizeSystemSettingConfig('map', record?.value)
  const hasStoredProvider = Boolean(record)
  const provider = hasStoredProvider
    ? storedConfig.provider
    : trimString(process.env.AMAP_WEBSERVICE_KEY)
      ? 'amap'
      : 'tencent'
  const webServiceKey = storedConfig.webServiceKey || readEnvMapKey(provider)

  return {
    ...storedConfig,
    provider,
    webServiceKey
  }
}
