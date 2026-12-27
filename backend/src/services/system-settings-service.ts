import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { createBusinessHttpError } from '../lib/http-error.js'
import type { Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'

const mapSettingsSchema = z.object({
  keys: z.array(z.object({
    id: z.string().optional(),
    name: z.string().trim().min(1).max(80),
    key: z.string().trim().min(1),
    enabled: z.boolean()
  }).refine(item => item.id || item.key !== '[REDACTED]', '新增地图密钥不能为空')).default([])
}).strict()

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
  perKmFeeCents: z.number().int().nonnegative().default(0),
  vehicleDepositCents: z.number().int().nonnegative().default(1000000),
  violationDepositCents: z.number().int().nonnegative().default(500000)
}).strict()

const wechatSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  appId: z.string().trim().max(80).default(''),
  appSecret: z.string().trim().max(200).default(''),
  mchId: z.string().trim().max(80).default(''),
  apiV3Key: z.union([z.literal(''), z.string().regex(/^[A-Za-z0-9]{32}$/, 'APIv3 密钥必须是 32 位字母或数字')]).default(''),
  callbackOrigin: z.string().trim().max(200).default(''),
  publicKeyId: z.string().trim().max(120).default(''),
  merchantCert: z.object({ id: z.string().uuid(), fileName: z.string().trim().min(1), uploadedAt: z.string().datetime(), serialNo: z.string().trim().min(1) }).nullable().default(null),
  merchantKey: z.object({ id: z.string().uuid(), fileName: z.string().trim().min(1), uploadedAt: z.string().datetime() }).nullable().default(null),
  wechatPublicKey: z.object({ id: z.string().uuid(), fileName: z.string().trim().min(1), uploadedAt: z.string().datetime() }).nullable().default(null)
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

export function isAliyunSmsEndpoint(value: string) {
  return value === '' || /^https:\/\/dysmsapi(?:\.[a-z0-9-]+)?\.aliyuncs\.com\/?$/i.test(value)
}

const notificationSettingsSchema = z.object({
  smsEnabled: z.boolean().default(false),
  smsProvider: z.string().trim().max(80).default(''),
  smsApiEndpoint: z.string().trim().max(200).refine(isAliyunSmsEndpoint, '请填写阿里云短信官方 HTTPS 地址').default(''),
  smsSignName: z.string().trim().max(80).default(''),
  smsCallbackUrl: z.string().trim().max(200).default(''),
  smsTemplateOrderCreated: z.string().trim().max(120).default(''),
  smsTemplatePickupReminder: z.string().trim().max(120).default(''),
  smsTemplatePaymentSuccess: z.string().trim().max(120).default(''),
  smsTemplateRefundProgress: z.string().trim().max(120).default(''),
  smsTemplateReturnReminder: z.string().trim().max(120).default(''),
  smsTemplateReturnNoticeReminder: z.string().trim().max(120).default(''),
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

export type SystemMapSettings = z.infer<typeof mapSettingsSchema>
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
  schema: z.ZodType<SystemSettingsConfigMap[C], unknown>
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

type SystemSettingsClient = Pick<PrismaClient, 'systemConfig' | 'mapKey'>

const systemSettingDefinitions: {
  [K in SystemSettingsCategory]: SystemSettingDefinition<K>
} = {
  map: {
    category: 'map',
    label: '地图服务',
    description: '腾讯地图统一 Key 池；地址解析和路线请求经后端代理',
    sensitiveFields: ['keys'],
    schema: mapSettingsSchema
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
    label: '租赁费用配置',
    description: '车辆保证金、违章保证金与跨城市还车费用配置；变更只影响新建订单',
    sensitiveFields: [],
    schema: storeFeeSettingsSchema
  },
  wechat: {
    category: 'wechat',
    label: '微信配置',
    description: '用户端小程序微信支付 APIv3 参数与证书',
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

function configKey() {
  const raw = process.env.SYSTEM_CONFIG_KEY ?? ''
  const key = Buffer.from(raw, 'base64')
  if (key.length !== 32 || key.toString('base64') !== raw) throw createBusinessHttpError(503, '系统配置加密密钥未正确设置')
  return key
}

function transformConfig(category: string, value: unknown, operation: 'seal' | 'open' | 'migrate') {
  const result = isPlainRecord(value) ? { ...value } : {}
  if (!isSystemSettingsCategory(category) || category === 'map') return result
  for (const field of getSystemSettingDefinition(category).sensitiveFields) {
    const input = result[field]
    if (input === undefined || input === '') continue
    const scope = Buffer.from('SystemConfig:v1:' + category + ':' + field)
    const key = configKey()
    if (operation === 'seal' || (operation === 'migrate' && typeof input === 'string')) {
      if (typeof input !== 'string') throw createBusinessHttpError(400, '敏感配置格式错误')
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(scope)
      const data = Buffer.concat([cipher.update(input, 'utf8'), cipher.final()])
      result[field] = { v: 1, data: Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64') }
    } else {
      try {
        if (!isPlainRecord(input) || input.v !== 1 || typeof input.data !== 'string') throw new Error()
        const bytes = Buffer.from(input.data, 'base64')
        if (bytes.length <= 28 || bytes.toString('base64') !== input.data) throw new Error()
        const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12))
        decipher.setAAD(scope)
        decipher.setAuthTag(bytes.subarray(12, 28))
        const text = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
        if (operation === 'open') result[field] = text
      } catch {
        throw createBusinessHttpError(503, '敏感配置未迁移或密文校验失败')
      }
    }
  }
  return result
}

export function sealSystemConfig(category: string, value: unknown) {
  return transformConfig(category, value, 'seal') as Prisma.InputJsonObject
}

// Explicit one-time conversion only. Never run on application startup or during reads.
export async function migrateSystemConfig(client: PrismaClient) {
  return client.$transaction(async tx => {
    const records = await tx.systemConfig.findMany({ where: { category: { in: [...systemSettingsCategories] } } })
    let changed = 0
    for (const record of records) {
      const { category, value, updatedAt } = record
      if (!isSystemSettingsCategory(category) || category === 'map' || !isPlainRecord(value)) continue
      const converted = transformConfig(category, value, 'migrate') as Prisma.InputJsonObject
      if (!getSystemSettingDefinition(category).sensitiveFields.some(field => converted[field] !== value[field])) continue
      await tx.systemConfig.update({ where: { category, updatedAt }, data: { value: converted } })
      changed++
    }
    return changed
  })
}

export function openSystemConfig(category: string, value: unknown) {
  return transformConfig(category, value, 'open')
}

export function normalizeSystemSettingConfig<C extends SystemSettingsCategory>(
  category: C,
  value: unknown
): SystemSettingsConfigMap[C] {
  const definition = getSystemSettingDefinition(category)
  const normalized = normalizeUnknownValue(isPlainRecord(value) ? value : {})
  if (category === 'notification' && isPlainRecord(normalized)) {
    // 历史地址失效时只隔离短信。空地址会使用默认网关，因此必须同时关闭发送。
    if (!notificationSettingsSchema.shape.smsApiEndpoint.safeParse(normalized.smsApiEndpoint).success) {
      normalized.smsEnabled = false
      normalized.smsApiEndpoint = ''
    }
  }
  const parsed = definition.schema.safeParse(normalized)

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
    if (category === 'map' && field === 'keys' && Array.isArray(value)) {
      masked.keys = value.map((item) => ({ ...(item as Record<string, unknown>), key: '[REDACTED]' }))
      continue
    }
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
    config: normalizeSystemSettingConfig(category, openSystemConfig(category, record?.value)),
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

  const mapKeys = await client.mapKey.findMany({ orderBy: { createdAt: 'asc' } })
  return systemSettingsCategories.map((category) => {
    const payload = createSystemSettingPayload(category, recordByCategory.get(category) ?? null)
    if (category === 'map') payload.config = { keys: mapKeys.map((row) => ({ id: row.id, name: row.name, key: '[REDACTED]', enabled: row.enabled })) }
    return payload
  })
}

export async function getSystemSettingPayload<C extends SystemSettingsCategory>(
  client: SystemSettingsClient,
  category: C
) {
  const record = await client.systemConfig.findUnique({
    where: { category }
  })

  const payload = createSystemSettingPayload(category, record)
  if (category === 'map') {
    const rows = await client.mapKey.findMany({ orderBy: { createdAt: 'asc' } })
    payload.config = { keys: rows.map((row) => ({ id: row.id, name: row.name, key: '[REDACTED]', enabled: row.enabled })) } as SystemSettingsConfigMap[C]
  }
  return payload
}

export async function upsertSystemSetting<C extends SystemSettingsCategory>(
  client: PrismaClient,
  category: C,
  config: unknown,
  updatedById: string
) {
  if (category === 'map') {
    const input = mapSettingsSchema.parse(config)
    await client.$transaction(async (tx) => {
      const existing = await tx.mapKey.findMany()
      const existingById = new Map(existing.map((row) => [row.id, row]))
      const retained = new Set<string>()
      for (const item of input.keys) {
        const old = item.id ? existingById.get(item.id) : undefined
        if (item.id && !old) throw new Error('地图 Key 不存在')
        if (old) {
          retained.add(old.id)
          const nextKey = item.key === '[REDACTED]' ? old.key : item.key
          const changed = nextKey !== old.key
          await tx.mapKey.update({ where: { id: old.id }, data: {
            name: item.name, key: nextKey, enabled: item.enabled,
            ...(changed ? { status: 'unhealthy', consecutiveFailures: 0, errorType: null, notifiedErrorType: null, lastCheckedAt: null } : {})
          } })
        } else {
          const created = await tx.mapKey.create({ data: { name: item.name, key: item.key, enabled: item.enabled } })
          retained.add(created.id)
        }
      }
      for (const row of existing) if (!retained.has(row.id)) await tx.mapKey.delete({ where: { id: row.id } })
      await tx.systemConfig.upsert({ where: { category }, create: { category, value: { keys: [] }, updatedById }, update: { value: { keys: [] }, updatedById } })
    })
    return getSystemSettingPayload(client, category)
  }
  const normalizedConfig = category === 'notification'
    ? notificationSettingsSchema.parse(config)
    : normalizeSystemSettingConfig(category, config)
  const existing = await client.systemConfig.findUnique({ where: { category } })
  const sensitiveFields = getSystemSettingDefinition(category).sensitiveFields
  for (const field of sensitiveFields) {
    if ((normalizedConfig as Record<string, unknown>)[field] === '[REDACTED]') {
      ;(normalizedConfig as Record<string, unknown>)[field] = openSystemConfig(category, existing?.value)[field] ?? ''
    }
  }

  const value = sealSystemConfig(category, normalizedConfig)
  const record = await client.systemConfig.upsert({
    where: { category },
    update: {
      value,
      updatedById
    },
    create: {
      category,
      value,
      updatedById
    }
  })

  return createSystemSettingPayload(category, record)
}

export async function resolveMapRuntimeSettings(client: SystemSettingsClient) {
  const rows = await client.mapKey.findMany({ where: { enabled: true, status: 'healthy' } })
  return { keys: rows.map((row) => row.key) }
}
