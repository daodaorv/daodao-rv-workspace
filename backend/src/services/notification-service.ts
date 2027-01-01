import { createHmac, randomUUID } from 'node:crypto'
import type { Prisma, PrismaClient } from '@prisma/client'
import { ineligibleReturnSmsReason, isRentalReturnSms, isRentalReturnSmsDue, rentalReturnSmsTypes, scheduledReturnSmsPrefix } from './rental-return-sms-service.js'
import { getSystemSettingPayload, isAliyunSmsEndpoint } from './system-settings-service.js'

export type NotificationTemplateSnapshot = {
  id: string
  type: string
  channel: string
  title: string
  content: string
  active: boolean
}

export type NotificationVariablePreview = {
  key: string
  sampleValue: string
  required: boolean
  missing: boolean
}

export function normalizeNotificationMetadata(value: unknown): Prisma.InputJsonValue {
  if (value && typeof value === 'object') {
    return value as Prisma.InputJsonValue
  }

  return {}
}

function getMetadataToken(metadata: Prisma.InputJsonValue, key: string) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return ''
  }

  const value = (metadata as Record<string, unknown>)[key]
  if (value === null || value === undefined) {
    return ''
  }

  return String(value)
}

export function renderNotificationText(text: string, metadata: Prisma.InputJsonValue) {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_token, key: string) =>
    getMetadataToken(metadata, key)
  )
}

export function extractNotificationVariableKeys(...texts: string[]) {
  const keys = new Set<string>()

  for (const text of texts) {
    for (const match of text.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g)) {
      const key = match[1]?.trim()
      if (key) {
        keys.add(key)
      }
    }
  }

  return [...keys]
}

export function buildNotificationTemplatePreview(
  template: Pick<NotificationTemplateSnapshot, 'id' | 'title' | 'content'>,
  variables: Prisma.InputJsonValue,
  version = 1
) {
  const variableKeys = extractNotificationVariableKeys(template.title, template.content)
  const variableRecords: NotificationVariablePreview[] = variableKeys.map((key) => {
    const value = getMetadataToken(variables, key)
    return {
      key,
      sampleValue: value,
      required: true,
      missing: !value
    }
  })

  return {
    templateId: template.id,
    version,
    variables: variableRecords,
    rendered: {
      title: renderNotificationText(template.title, variables),
      content: renderNotificationText(template.content, variables)
    }
  }
}

export async function createNotificationMessage(
  prisma: Pick<PrismaClient, 'notificationMessage'>,
  input: {
    template?: NotificationTemplateSnapshot | null
    templateId?: string | null
    recipientAccountId?: string | null
    storeId?: string | null
    type: string
    channel?: string
    title: string
    content: string
    metadata?: Prisma.InputJsonValue
    status?: string
    sentAt?: Date | null
  }
) {
  const metadata = input.metadata ?? {}
  const template = input.template ?? null
  const channel = template?.channel ?? input.channel ?? 'in_app'
  const status = input.status ?? (channel === 'in_app' ? 'sent' : 'pending')

  return prisma.notificationMessage.create({
    data: {
      templateId: template?.id ?? input.templateId ?? null,
      recipientAccountId: input.recipientAccountId ?? null,
      storeId: input.storeId ?? null,
      type: template?.type ?? input.type,
      channel,
      title: renderNotificationText(template?.title ?? input.title, metadata),
      content: renderNotificationText(template?.content ?? input.content, metadata),
      status,
      sentAt: status === 'sent' ? (input.sentAt ?? new Date()) : null,
      metadata
    }
  })
}

type NotificationMessageRecord = {
  id: string
  recipientAccountId: string | null
  storeId: string | null
  type: string
  channel: string
  title: string
  content: string
  status: string
  sentAt: Date | null
  metadata: Prisma.JsonValue | null
}

type DeliveryMetadata = Record<string, unknown>

function metadataRecord(value: Prisma.JsonValue | null | undefined): DeliveryMetadata {
  return value && typeof value === 'object' && !Array.isArray(value) ? { ...(value as DeliveryMetadata) } : {}
}

function stringValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function redactDeliveryError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/(secret|appsecret|token|signature|accesskey|private[_-]?key)[^,;\s]*/gi, '$1=[REDACTED]').slice(0, 500)
}

function requireValue(value: unknown, label: string) {
  const normalized = stringValue(value)
  if (!normalized) throw new Error(`${label}未配置`)
  return normalized
}

function encodeAliyun(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`)
}

export function buildAliyunSmsRequest(input: {
  accessKeyId: string
  accessKeySecret: string
  phoneNumbers: string
  signName: string
  templateCode: string
  templateParam?: Record<string, unknown>
  endpoint?: string
}) {
  const parameters: Record<string, string> = {
    AccessKeyId: input.accessKeyId,
    Action: 'SendSms',
    Format: 'JSON',
    PhoneNumbers: input.phoneNumbers,
    RegionId: 'cn-hangzhou',
    SignName: input.signName,
    SignatureMethod: 'HMAC-SHA1',
    SignatureNonce: randomUUID().replaceAll('-', ''),
    SignatureVersion: '1.0',
    TemplateCode: input.templateCode,
    Signature: '',
    Timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
    Version: '2017-05-25'
  }
  if (input.templateParam && Object.keys(input.templateParam).length > 0) {
    parameters.TemplateParam = JSON.stringify(input.templateParam)
  }
  const canonicalizedQueryString = Object.keys(parameters)
    .filter((key) => key !== 'Signature')
    .sort()
    .map((key) => `${encodeAliyun(key)}=${encodeAliyun(parameters[key])}`)
    .join('&')
  const endpoint = input.endpoint?.trim() || 'https://dysmsapi.aliyuncs.com/'
  if (!isAliyunSmsEndpoint(endpoint)) throw new Error('请填写阿里云短信官方 HTTPS 地址')
  const stringToSign = `GET&%2F&${encodeAliyun(canonicalizedQueryString)}`
  parameters.Signature = createHmac('sha1', `${input.accessKeySecret}&`).update(stringToSign).digest('base64')
  const query = Object.keys(parameters)
    .sort()
    .map((key) => `${encodeAliyun(key)}=${encodeAliyun(parameters[key])}`)
    .join('&')
  return `${endpoint}?${query}`
}

const returnSmsDateFormat = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
})

async function findEligibleReturnOrder(
  prisma: Prisma.TransactionClient,
  message: Pick<NotificationMessageRecord, 'type' | 'recipientAccountId'>,
  metadata: DeliveryMetadata,
  now: Date
) {
  const orderId = stringValue(metadata.orderId)
  if (!orderId || !isRentalReturnSms(message.type)) return null
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { accountId: true, orderNo: true, contactPhone: true, returnTime: true, status: true }
  })
  if (!order || order.status !== 'in_use' || order.accountId !== message.recipientAccountId ||
      order.returnTime.toISOString() !== metadata.returnTime || !isRentalReturnSmsDue(message.type, order.returnTime, now)) return null
  return order
}

async function sendAliyunSms(
  prisma: Prisma.TransactionClient,
  message: Pick<NotificationMessageRecord, 'type' | 'recipientAccountId'>,
  metadata: DeliveryMetadata,
  now = new Date()
) {
  const { config } = await getSystemSettingPayload(prisma, 'notification')
  let phone: string
  let templateCode: string
  let templateParam: Record<string, unknown>
  if (isRentalReturnSms(message.type)) {
    const beforeReturn = message.type === rentalReturnSmsTypes[0]
    const order = await findEligibleReturnOrder(prisma, message, metadata, now)
    if (!order) return ineligibleReturnSmsReason
    templateCode = beforeReturn ? config.smsTemplateReturnReminder : config.smsTemplateReturnNoticeReminder
    if (!templateCode) return '对应还车短信模板未配置，已跳过发送'
    if (!config.smsEnabled) return '阿里云短信通知未启用，已跳过发送'
    phone = order.contactPhone.trim()
    templateParam = beforeReturn
      ? { order_sn: order.orderNo, end_date: returnSmsDateFormat.format(order.returnTime) }
      : { order_sn: order.orderNo }
  } else {
    if (!config.smsEnabled) throw new Error('阿里云短信通知未启用')
    phone = stringValue(metadata.phone) || stringValue(metadata.mobile)
    if (!phone && message.recipientAccountId) {
      const recipient = await prisma.account.findUnique({ where: { id: message.recipientAccountId }, select: { phone: true } })
      phone = recipient?.phone?.trim() ?? ''
    }
    templateCode = stringValue(metadata.smsTemplateCode) || templateCodeForMessage(config, message.type)
    templateParam = metadata.smsTemplateParam && typeof metadata.smsTemplateParam === 'object' && !Array.isArray(metadata.smsTemplateParam)
      ? metadata.smsTemplateParam as Record<string, unknown>
      : {}
  }
  const accessKeyId = requireValue(process.env.ALIYUN_SMS_ACCESS_KEY_ID, '阿里云短信 AccessKey ID')
  const accessKeySecret = requireValue(process.env.ALIYUN_SMS_ACCESS_KEY_SECRET, '阿里云短信 AccessKey Secret')
  const signName = isRentalReturnSms(message.type) ? config.smsSignName : stringValue(metadata.smsSignName) || config.smsSignName
  if (!phone) throw new Error('短信接收手机号未提供')
  if (!templateCode) throw new Error('阿里云短信模板 CODE 未配置')
  if (!signName) throw new Error('阿里云短信签名未配置')
  const url = buildAliyunSmsRequest({
    accessKeyId,
    accessKeySecret,
    phoneNumbers: phone,
    signName,
    templateCode,
    templateParam,
    endpoint: config.smsApiEndpoint || undefined
  })
  const response = await fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8000) })
  const body = await response.json().catch(() => ({})) as { Code?: string; Message?: string }
  if (!response.ok || body.Code !== 'OK') throw new Error(`阿里云短信发送失败：${body.Code ?? response.status} ${body.Message ?? ''}`.trim())
}

export async function sendVerificationCodeSms(prisma: PrismaClient, phone: string, code: string, type: string) {
  const template = type === 'payment-password-reset'
    ? requireValue(process.env.ALIYUN_SMS_PAYMENT_PASSWORD_RESET_TEMPLATE, '支付密码重置短信模板 CODE')
    : requireValue(process.env.ALIYUN_SMS_VERIFICATION_TEMPLATE, '账号验证码短信模板 CODE')
  await sendAliyunSms(prisma, { type, recipientAccountId: null }, {
    phone, smsTemplateCode: template, smsTemplateParam: { code }
  })
}

function templateCodeForMessage(config: {
  smsTemplateOrderCreated: string
  smsTemplatePickupReminder: string
  smsTemplatePaymentSuccess: string
  smsTemplateRefundProgress: string
  smsTemplateRefundSuccess: string
  smsTemplateRefundFailed: string
}, type: string) {
  if (type.includes('refund') && (type.includes('success') || type.includes('succeeded'))) return config.smsTemplateRefundSuccess
  if (type.includes('refund') && type.includes('fail')) return config.smsTemplateRefundFailed
  if (type.includes('refund')) return config.smsTemplateRefundProgress
  if (type.includes('payment') && (type.includes('success') || type.includes('succeeded'))) return config.smsTemplatePaymentSuccess
  if (type.includes('pickup')) return config.smsTemplatePickupReminder
  return config.smsTemplateOrderCreated
}

const wechatAccessTokenCache = new Map<string, { token: string; expiresAt: number }>()

function buildWechatSubscribeData(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('微信订阅消息 data 未提供')
  const source = value as Record<string, unknown>
  const result: Record<string, { value: string }> = {}
  for (const [key, raw] of Object.entries(source)) {
    if (!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)) throw new Error(`微信订阅消息字段名无效：${key}`)
    const normalized = typeof raw === 'string' ? raw : raw === null || raw === undefined ? '' : String(raw)
    if (normalized.length > 200) throw new Error(`微信订阅消息字段过长：${key}`)
    result[key] = { value: normalized }
  }
  if (Object.keys(result).length === 0) throw new Error('微信订阅消息 data 不能为空')
  return result
}

export function buildWechatSubscribePayload(input: { openid: string; templateId: string; data: unknown; page?: string }) {
  const openid = requireValue(input.openid, '微信订阅消息 openid')
  const templateId = requireValue(input.templateId, '微信订阅消息模板 ID')
  const page = input.page?.trim()
  return {
    touser: openid,
    template_id: templateId,
    ...(page ? { page } : {}),
    data: buildWechatSubscribeData(input.data)
  }
}

export async function resolveWechatAccessToken(appId: string, appSecret: string) {
  const cached = wechatAccessTokenCache.get(appId)
  if (cached && cached.expiresAt > Date.now() + 60000) return cached.token
  const response = await fetch(`https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(appId)}&secret=${encodeURIComponent(appSecret)}`, { signal: AbortSignal.timeout(8000) })
  const body = await response.json().catch(() => ({})) as { access_token?: string; expires_in?: number; errcode?: number; errmsg?: string }
  if (!response.ok || !body.access_token) throw new Error(`微信 access_token 获取失败：${body.errcode ?? response.status} ${body.errmsg ?? ''}`.trim())
  wechatAccessTokenCache.set(appId, { token: body.access_token, expiresAt: Date.now() + Math.max(60, body.expires_in ?? 7200) * 1000 })
  return body.access_token
}

async function sendWechatSubscribe(prisma: Prisma.TransactionClient, message: NotificationMessageRecord, metadata: DeliveryMetadata) {
  const { config } = await getSystemSettingPayload(prisma, 'notification')
  if (!config.wechatSubscribeEnabled) throw new Error('微信订阅消息未启用')
  const appId = config.wechatSubscribeAppId || process.env.WECHAT_MINIPROGRAM_APP_ID || process.env.WECHAT_APP_ID || ''
  const appSecret = process.env.WECHAT_MINIPROGRAM_APP_SECRET || process.env.WECHAT_APP_SECRET || ''
  const token = await resolveWechatAccessToken(requireValue(appId, '微信订阅消息 AppID'), requireValue(appSecret, '微信订阅消息 AppSecret'))
  const templateId = stringValue(metadata.wechatTemplateId) || wechatTemplateCodeForMessage(config, message.type)
  let openid = stringValue(metadata.openid) || stringValue(metadata.wechatOpenid)
  if (!openid && message.recipientAccountId) {
    const identity = await prisma.customerIdentity.findFirst({ where: { accountId: message.recipientAccountId, channel: 'wechat' }, orderBy: { updatedAt: 'desc' }, select: { externalId: true } })
    openid = identity?.externalId?.trim() ?? ''
  }
  const payload = buildWechatSubscribePayload({
    openid,
    templateId,
    data: metadata.wechatData,
    page: stringValue(metadata.wechatPage) || undefined
  })
  const response = await fetch(`https://api.weixin.qq.com/cgi-bin/message/subscribe/send?access_token=${encodeURIComponent(token)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000)
  })
  const body = await response.json().catch(() => null) as { errcode?: number; errmsg?: string } | null
  if (typeof body?.errcode !== 'number') throw new Error('微信订阅消息响应缺少有效的结果码')
  if (!response.ok || body.errcode !== 0) throw new Error(`微信订阅消息发送失败：HTTP ${response.status}，结果码 ${body.errcode} ${body.errmsg ?? ''}`.trim())
}

function wechatTemplateCodeForMessage(config: {
  wechatSubscribeTemplateOrderStatus: string
  wechatSubscribeTemplateRefundProgress: string
}, type: string) {
  return type.includes('refund') ? config.wechatSubscribeTemplateRefundProgress : config.wechatSubscribeTemplateOrderStatus
}

export async function deliverNotificationChannel(prisma: Prisma.TransactionClient, message: NotificationMessageRecord, now?: Date) {
  const metadata = metadataRecord(message.metadata)
  switch (message.channel) {
    case 'in_app':
      return
    case 'sms':
    case 'aliyun_sms':
      return sendAliyunSms(prisma, message, metadata, now)
    case 'wechat':
    case 'wechat_subscribe':
      await sendWechatSubscribe(prisma, message, metadata)
      return
    case 'alipay':
      throw new Error('支付宝不提供商户通用站内模板消息发送接口；支付宝支付/退款结果由官方渠道通知，业务通知请使用站内、短信或微信订阅消息')
    default:
      throw new Error(`不支持的通知渠道：${message.channel}`)
  }
}

export async function processNotificationMessage(prisma: PrismaClient, messageId: string, clock?: Date) {
  const message = await prisma.notificationMessage.findUnique({ where: { id: messageId } }) as NotificationMessageRecord | null
  if (!message) return { status: 'missing' }
  if (!isRentalReturnSms(message.type) || message.channel === 'in_app') return processDelivery(prisma, message, clock ?? new Date())
  // Lock in the same order as pickup and renewal so dispatch cannot race rescheduling.
  return prisma.$transaction(async tx => {
    const orderId = stringValue(metadataRecord(message.metadata).orderId)
    if (orderId) await tx.$queryRaw`SELECT id FROM \`Order\` WHERE id = ${orderId} FOR UPDATE`
    await tx.$queryRaw`SELECT id FROM NotificationMessage WHERE id = ${message.id} FOR UPDATE`
    const current = await tx.notificationMessage.findUnique({ where: { id: message.id } })
    if (!current) return { status: 'missing' }
    const now = clock ?? new Date()
    const metadata = metadataRecord(current.metadata)
    const nextAttemptAt = stringValue(metadata.nextAttemptAt)
    if (nextAttemptAt && new Date(nextAttemptAt) > now) return { status: current.status }
    if (current.status === 'failed' && Number(metadata.deliveryAttempts ?? 0) >= 5) return { status: 'failed' }
    if (current.id.startsWith(scheduledReturnSmsPrefix) && !['sent', 'skipped'].includes(current.status) &&
        await findEligibleReturnOrder(tx, current, metadata, now)) {
      const id = `in-app-${current.id}`
      await tx.notificationMessage.upsert({
        where: { id },
        update: {},
        create: {
          id, recipientAccountId: current.recipientAccountId, type: current.type, channel: 'in_app',
          title: current.title, content: current.content, status: 'sent', sentAt: now, createdAt: now,
          metadata: { orderId, returnTime: stringValue(metadata.returnTime) }
        }
      })
    }
    return processDelivery(tx, current, now)
  }, { timeout: 15000 })
}

async function processDelivery(prisma: Prisma.TransactionClient, message: NotificationMessageRecord, now: Date) {
  if (message.channel === 'in_app' || message.status === 'sent' || message.status === 'skipped') return { status: message.status }
  const metadata = metadataRecord(message.metadata)
  const attempts = Number.isInteger(metadata.deliveryAttempts) && Number(metadata.deliveryAttempts) >= 0 ? Number(metadata.deliveryAttempts) : 0
  try {
    const skipReason = await deliverNotificationChannel(prisma, message, now)
    if (skipReason) {
      await prisma.notificationMessage.update({
        where: { id: message.id },
        data: { status: 'skipped', sentAt: null, metadata: { ...metadata, failureReason: skipReason, nextAttemptAt: null } }
      })
      return { status: 'skipped' as const }
    }
    await prisma.notificationMessage.update({ where: { id: message.id }, data: { status: 'sent', sentAt: now, metadata: { ...metadata, deliveryAttempts: attempts + 1, failureReason: null, nextAttemptAt: null, deliveredAt: now.toISOString() } } })
    return { status: 'sent' as const }
  } catch (error) {
    const nextAttempts = attempts + 1
    const maxAttempts = 5
    const retryable = nextAttempts < maxAttempts
    const retryAt = new Date(now.getTime() + Math.min(60 * 60 * 1000, 1000 * 2 ** Math.min(nextAttempts, 10)))
    await prisma.notificationMessage.update({ where: { id: message.id }, data: { status: retryable ? 'pending' : 'failed', sentAt: null, metadata: { ...metadata, deliveryAttempts: nextAttempts, failureReason: redactDeliveryError(error), nextAttemptAt: retryable ? retryAt.toISOString() : null } } })
    return { status: retryable ? 'pending' as const : 'failed' as const, error: redactDeliveryError(error) }
  }
}

export async function runNotificationDeliveryCycle(prisma: PrismaClient, clock?: Date) {
  const now = clock ?? new Date()
  const messages = await prisma.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM NotificationMessage
    WHERE channel <> 'in_app' AND status IN ('pending', 'failed')
      AND COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.nextAttemptAt')), 'null'), '') <= ${now.toISOString()}
      AND (status <> 'failed' OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(metadata, '$.deliveryAttempts')), '0') + 0 < 5)
    ORDER BY createdAt, id LIMIT 25
  `
  for (const message of messages) {
    await processNotificationMessage(prisma, message.id, clock)
  }
  return { processed: messages.length }
}
