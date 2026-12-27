import { createBusinessHttpError } from '../lib/http-error.js'
import { constants, createDecipheriv, createPrivateKey, createPublicKey, privateDecrypt, publicEncrypt, randomBytes, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { AlipaySdk } from 'alipay-sdk'
import { z } from 'zod'
import { prisma } from '../lib/prisma.js'
import { getSystemSettingPayload } from './system-settings-service.js'
import { readWechatPemSync } from './wechat-key-material.js'
import { verifyWechatMessage } from './wechat-signature.js'
export { verifyWechatMessage } from './wechat-signature.js'

export type PaymentProvider = 'wechat' | 'alipay'
export type PaymentNotice = {
  provider: PaymentProvider; paymentNo: string; transactionId: string
  amount: number; appId: string; merchantId: string; payerId: string; paidAt: Date
}
export type RefundStatus = 'PROCESSING' | 'SUCCESS' | 'CLOSED' | 'ABNORMAL'
export type RefundNotice = {
  provider: PaymentProvider; refundNo: string; paymentNo: string; channelRefundNo?: string
  amount: number; totalAmount?: number; status: RefundStatus; succeededAt?: Date
}
export type WechatRuntimeConfig = {
  enabled: boolean; appId: string; appSecret: string; mchId: string; apiV3Key: string; certSerialNo: string; callbackOrigin: string; privateKey: string; publicKey: string; publicKeyId: string
}
export type AlipayRuntimeConfig = { enabled: boolean; appId: string; signType: 'RSA2' | 'RSA'; merchantPrivateKey: string; alipayPublicKey: string; notifyUrl: string; refundNotifyUrl?: string; merchantId: string; sdk: AlipaySdk }
export function paymentError(message: string, statusCode = 400) {
  return createBusinessHttpError(statusCode, message)
}
function required(value: string | undefined, label: string) {
  if (!value?.trim()) throw paymentError(`支付配置缺失：${label}`, 503)
  return value.trim()
}
function keyFile(name: string) {
  try { return readFileSync(required(process.env[name], name), 'utf8') }
  catch { throw paymentError(`支付密钥文件不可读取：${name}`, 503) }
}
export function httpsCallback(url: string, provider: PaymentProvider, kind: 'payment' | 'refund' | 'transfer' = 'payment') {
  const parsed = new URL(required(url, '支付回调地址'))
  if (parsed.protocol !== 'https:' || parsed.search || parsed.hash || parsed.username || parsed.password ||
      parsed.pathname !== (kind === 'refund' ? `/api/v1/refunds/notify/${provider}` : kind === 'transfer' ? `/api/v1/wallet/transfers/notify/${provider}` : `/api/v1/payments/notify/${provider}`)) {
    throw paymentError('请配置正式 HTTPS 支付回调地址', 503)
  }
  return parsed.toString()
}
export async function wechatConfig(db: Pick<typeof prisma, 'systemConfig' | 'mapKey'> = prisma): Promise<WechatRuntimeConfig> {
  const { config } = await getSystemSettingPayload(db, 'wechat')
  if (!config.merchantKey || !config.merchantCert || !config.wechatPublicKey) throw paymentError('微信支付 PEM 配置不完整', 503)
  if (!/^[A-Za-z0-9]{32}$/.test(config.apiV3Key)) throw paymentError('微信 APIv3 密钥必须是 32 位字母或数字', 503)
  return {
    enabled: config.enabled,
    appId: required(config.appId, '微信 AppID'), appSecret: required(config.appSecret, '微信小程序 AppSecret'), mchId: required(config.mchId, '微信商户号'),
    apiV3Key: config.apiV3Key,
    callbackOrigin: required(config.callbackOrigin, '微信支付回调域名'),
    certSerialNo: config.merchantCert.serialNo,
    privateKey: readWechatPemSync(config.merchantKey.id),
    publicKey: readWechatPemSync(config.wechatPublicKey.id),
    publicKeyId: required(config.publicKeyId, '微信支付公钥 ID')
  }
}
function alipayPrivatePem(value: string) {
  for (const type of ['pkcs8', 'pkcs1'] as const) {
    try {
      const key = value.includes('-----BEGIN') ? createPrivateKey(value) : createPrivateKey({ key: Buffer.from(value, 'base64'), format: 'der', type })
      if (key.asymmetricKeyType === 'rsa') return key.export({ format: 'pem', type: 'pkcs8' }).toString()
    } catch { /* Try the other supported RSA encoding. */ }
  }
  throw paymentError('支付宝应用私钥格式错误，请核对当前应用的 RSA 私钥', 503)
}
export async function alipayConfig(): Promise<AlipayRuntimeConfig> {
  const { config } = await getSystemSettingPayload(prisma, 'alipay')
  if (config.signType !== 'RSA2') throw paymentError('正式支付仅支持 RSA2', 503)
  const certificateMode = Boolean(process.env.ALIPAY_APP_CERT_PATH)
  const privateKey = alipayPrivatePem(certificateMode ? keyFile('ALIPAY_PRIVATE_KEY_PATH') : config.merchantPrivateKey)
  let alipayPublicKey = ''
  if (!certificateMode) {
    const value = required(config.alipayPublicKey, '支付宝公钥')
    try {
      const key = value.includes('-----BEGIN PUBLIC KEY-----') ? createPublicKey(value) : createPublicKey({ key: Buffer.from(value, 'base64'), format: 'der', type: 'spki' })
      if (key.asymmetricKeyType !== 'rsa') throw new Error()
      alipayPublicKey = key.export({ type: 'spki', format: 'pem' }).toString()
    } catch { throw paymentError('支付宝公钥格式错误，请使用开放平台提供的支付宝公钥', 503) }
    if (alipayPublicKey === createPublicKey(privateKey).export({ format: 'pem', type: 'spki' }).toString()) {
      throw paymentError('支付宝公钥栏填入了应用公钥，请在开放平台的开发设置中复制支付宝公钥', 503)
    }
  }
  const sdk = new AlipaySdk({
    appId: required(config.appId, '支付宝 AppID'), privateKey,
    keyType: privateKey.includes('BEGIN RSA PRIVATE KEY') ? 'PKCS1' : 'PKCS8',
    signType: 'RSA2', timeout: 10000,
    ...(certificateMode ? {
      appCertPath: required(process.env.ALIPAY_APP_CERT_PATH, '支付宝应用公钥证书'),
      alipayPublicCertPath: required(process.env.ALIPAY_PUBLIC_CERT_PATH, '支付宝公钥证书'),
      alipayRootCertPath: required(process.env.ALIPAY_ROOT_CERT_PATH, '支付宝根证书')
    } : { alipayPublicKey })
  })
  return { ...config, refundNotifyUrl: config.refundNotifyUrl || undefined, merchantId: required(process.env.ALIPAY_SELLER_ID, '支付宝商家 PID'), sdk }
}

export async function checkAlipayConnection() {
  const { sdk } = await alipayConfig()
  if (!sdk.config.alipayPublicKey) throw paymentError('缺少支付宝验签公钥', 503)
  const outTradeNo = 'CHECK' + randomBytes(12).toString('hex')
  const result = await sdk.exec('alipay.trade.query', { bizContent: { outTradeNo } }, { validateSign: true })
  if (result.code !== '40004' || result.subCode !== 'ACQ.TRADE_NOT_EXIST') {
    throw paymentError('支付宝未返回预期的查询结果，请核对应用签约及查询权限', 502)
  }
  return { available: true, checkedAt: new Date().toISOString() }
}

type WechatConfig = WechatRuntimeConfig
class WechatRefundNotFound extends Error {}

export async function wechatRequest(config: WechatConfig, path: string, body?: Record<string, unknown>, checkRefundAbsence = false) {
  const method = body ? 'POST' : 'GET'
  const raw = body ? JSON.stringify(body) : ''
  const nonce = randomBytes(16).toString('hex')
  const timestamp = `${Math.floor(Date.now() / 1000)}`
  const signature = sign('RSA-SHA256', Buffer.from(`${method}\n${path}\n${timestamp}\n${nonce}\n${raw}\n`), config.privateKey).toString('base64')
  const response = await fetch(`https://api.mch.weixin.qq.com${path}`, {
    method, body: body ? raw : undefined, signal: AbortSignal.timeout(10000),
    headers: {
      'Content-Type': 'application/json', Accept: 'application/json', 'Wechatpay-Serial': config.publicKeyId,
      Authorization: `WECHATPAY2-SHA256-RSA2048 mchid="${config.mchId}",nonce_str="${nonce}",timestamp="${timestamp}",serial_no="${config.certSerialNo}",signature="${signature}"`
    }
  })
  const result = await response.text()
  if (checkRefundAbsence && response.status === 404) {
    verifyWechatMessage(config, Object.fromEntries(response.headers), result)
    if (JSON.parse(result)?.code === 'RESOURCE_NOT_EXISTS') throw new WechatRefundNotFound()
  }
  if (!response.ok) throw paymentError('微信支付渠道请求失败，请稍后重试或联系管理员', 502)
  // WeChat's close-order endpoint acknowledges a successful close with 204 and no body.
  if (response.status === 204) return {}
  verifyWechatMessage(config, Object.fromEntries(response.headers), result)
  return JSON.parse(result) as Record<string, unknown>
}

export async function checkWechatConnection(config: WechatConfig) {
  const plain = randomBytes(16).toString('hex')
  const encrypted = publicEncrypt({ key: config.publicKey, padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(plain)).toString('base64')
  const result = await wechatRequest(config, '/v3/security/echo', {
    echo_message: plain,
    encrypted_echo_message: encrypted
  })
  if (result.echo_message !== plain || typeof result.encrypted_echo_message !== 'string') {
    throw paymentError('微信支付连接测试回显不匹配', 502)
  }
  const decrypted = privateDecrypt({ key: config.privateKey, padding: constants.RSA_PKCS1_OAEP_PADDING }, Buffer.from(result.encrypted_echo_message, 'base64')).toString('utf8')
  if (decrypted !== plain) throw paymentError('微信支付连接测试加解密不匹配', 502)
  return { available: true as const, checkedAt: new Date().toISOString() }
}
export async function prepareOnlinePayment(provider: PaymentProvider, authCode?: string): Promise<{
  provider: PaymentProvider; appId: string; merchantId: string; payerId: string
  create(paymentNo: string, amount: number): Promise<Record<string, string>>
}> {
  if (provider === 'wechat') {
    const config = await wechatConfig()
    if (!config.enabled) throw paymentError('微信支付尚未开通', 503)
    if (!authCode) throw paymentError('请在对应小程序内重新授权支付')
    const notifyUrl = httpsCallback(new URL('/api/v1/payments/notify/wechat', config.callbackOrigin).toString(), provider)
    const query = new URLSearchParams({ appid: config.appId, secret: config.appSecret, js_code: authCode, grant_type: 'authorization_code' })
    const response = await fetch(`https://api.weixin.qq.com/sns/jscode2session?${query}`, { signal: AbortSignal.timeout(10000) })
    const data = await response.json() as { openid?: string; errcode?: number }
    if (!response.ok || data.errcode || !data.openid) throw paymentError('微信支付身份授权失败，请重试')
    return { provider, appId: config.appId, merchantId: config.mchId, payerId: data.openid,
      async create(paymentNo: string, amount: number) {
        const result = await wechatRequest(config, '/v3/pay/transactions/jsapi', {
          appid: config.appId, mchid: config.mchId, description: '叨叨房车订单支付', out_trade_no: paymentNo,
          notify_url: notifyUrl, amount: { total: amount, currency: 'CNY' }, payer: { openid: data.openid }
        })
        const prepayId = z.string().min(1).parse(result.prepay_id)
        const timeStamp = `${Math.floor(Date.now() / 1000)}`
        const nonceStr = randomBytes(16).toString('hex')
        const pkg = `prepay_id=${prepayId}`
        return { timeStamp, nonceStr, package: pkg, signType: 'RSA',
          paySign: sign('RSA-SHA256', Buffer.from(`${config.appId}\n${timeStamp}\n${nonceStr}\n${pkg}\n`), config.privateKey).toString('base64') }
      }
    }
  }
  const { config: payment } = await getSystemSettingPayload(prisma, 'payment')
  if (!payment.enabled || payment.channelMode !== 'direct') throw paymentError('在线支付尚未开通，请选择其他支付方式', 503)
  const config = await alipayConfig()
  if (!config.enabled) throw paymentError('支付宝支付尚未开通', 503)
  if (!authCode) throw paymentError('请在对应小程序内重新授权支付')
  const notifyUrl = httpsCallback(config.notifyUrl, provider)
  const identity = await config.sdk.exec('alipay.system.oauth.token', { grantType: 'authorization_code', code: authCode }, { validateSign: true })
  const payerId = identity.openId || identity.userId
  if (!payerId || identity.errorResponse) throw paymentError('支付宝支付身份授权失败，请重试')
  return { provider, appId: config.appId, merchantId: config.merchantId, payerId: String(payerId),
    async create(paymentNo: string, amount: number) {
      const result = await config.sdk.exec('alipay.trade.create', { notifyUrl, bizContent: {
        outTradeNo: paymentNo, totalAmount: (amount / 100).toFixed(2), subject: '叨叨房车订单支付',
        ...(identity.openId ? { buyerOpenId: payerId } : { buyerId: payerId })
      } }, { validateSign: true })
      if (result.code !== '10000' || !result.tradeNo || result.outTradeNo !== paymentNo) throw paymentError('支付宝下单失败，请稍后重试或联系管理员', 502)
      return { tradeNO: String(result.tradeNo) }
    }
  }
}

export async function submitOnlineRefund(input: {
  provider: PaymentProvider; paymentNo: string; refundNo: string; amount: number; totalAmount: number; reason?: string
}, expectedMerchantId?: string) {
  if (input.provider === 'wechat') {
    const config = await wechatConfig()
    if (expectedMerchantId !== undefined && config.mchId !== expectedMerchantId) throw paymentError('退款商户与原支付商户不一致', 502)
    const refundNotifyUrl = httpsCallback(new URL('/api/v1/refunds/notify/wechat', config.callbackOrigin).toString(), 'wechat', 'refund')
    const result = await wechatRequest(config, '/v3/refund/domestic/refunds', {
      out_trade_no: input.paymentNo, out_refund_no: input.refundNo,
      reason: input.reason || '订单退款', notify_url: refundNotifyUrl,
      amount: { refund: input.amount, total: input.totalAmount, currency: 'CNY' }
    })
    return { provider: input.provider, channelRefundNo: String(result.refund_id || ''), status: String(result.status || 'PROCESSING') as RefundStatus }
  }
  const config = await alipayConfig()
  const result = await config.sdk.exec('alipay.trade.refund', {
    bizContent: { outTradeNo: input.paymentNo, refundAmount: (input.amount / 100).toFixed(2), refundReason: input.reason || '订单退款', outRequestNo: input.refundNo }
  }, { validateSign: true })
  if (result.code !== '10000' || result.fundChange === 'N') throw paymentError('支付宝退款提交失败', 502)
  return { provider: input.provider, channelRefundNo: result.tradeNo ? String(result.tradeNo) : undefined, status: 'SUCCESS' as RefundStatus }
}

export async function queryOnlineRefund(provider: PaymentProvider, refundNo: string, paymentNo?: string): Promise<RefundNotice | null> {
  if (provider === 'wechat') {
    const config = await wechatConfig()
    return queryWechatRefund(config, refundNo, paymentNo)
  }
  const config = await alipayConfig()
  return queryAlipayRefund(config, refundNo, paymentNo)
}

async function queryAlipayRefund(config: AlipayRuntimeConfig, refundNo: string, paymentNo?: string): Promise<RefundNotice | null> {
  const result = await config.sdk.exec('alipay.trade.fastpay.refund.query', { bizContent: { outRequestNo: refundNo, outTradeNo: paymentNo } }, { validateSign: true })
  if (result.code !== '10000') return null
  const amount = result.refundAmount ? alipayAmountToCents(String(result.refundAmount)) : 0
  return { provider: 'alipay', refundNo: String(result.outRequestNo || ''), paymentNo: String(result.outTradeNo || ''), channelRefundNo: result.tradeNo ? String(result.tradeNo) : undefined, amount, totalAmount: result.totalAmount ? alipayAmountToCents(String(result.totalAmount)) : undefined, status: result.refundStatus === 'REFUND_SUCCESS' && amount > 0 ? 'SUCCESS' : 'PROCESSING' }
}

async function queryWechatRefund(config: WechatConfig, refundNo: string, paymentNo?: string, checkAbsence = false): Promise<RefundNotice | null> {
  const result = await wechatRequest(config, `/v3/refund/domestic/refunds/${encodeURIComponent(refundNo)}`, undefined, checkAbsence)
  const status = String(result.status || '') as RefundStatus
  if (!['PROCESSING', 'SUCCESS', 'CLOSED', 'ABNORMAL'].includes(status)) return null
  return { provider: 'wechat', refundNo: String(result.out_refund_no || refundNo), paymentNo: String(result.out_trade_no || paymentNo || ''), channelRefundNo: String(result.refund_id || ''), amount: Number((result.amount as Record<string, unknown> | undefined)?.refund || 0), totalAmount: Number((result.amount as Record<string, unknown> | undefined)?.total || 0), status, succeededAt: result.success_time ? new Date(String(result.success_time)) : undefined }
}

export async function queryOnlineRefundForRecovery(channel: { provider: 'wechat'; config: WechatRuntimeConfig } | { provider: 'alipay'; config: AlipayRuntimeConfig },
  refundNo: string, paymentNo: string, merchantId?: string): Promise<RefundNotice | 'absent' | null> {
  // 支付宝缺少退款状态可能只是处理中，原交易不存在也不能证明指定退款号不存在。
  const currentMerchantId = channel.provider === 'wechat' ? channel.config.mchId : channel.config.merchantId
  if (!merchantId || currentMerchantId !== merchantId) throw paymentError('退款商户与原支付商户不一致', 502)
  if (channel.provider === 'alipay') return queryAlipayRefund(channel.config, refundNo, paymentNo)
  try {
    return await queryWechatRefund(channel.config, refundNo, paymentNo, true)
  } catch (error) {
    if (error instanceof WechatRefundNotFound) return 'absent'
    throw error
  }
}

export function prepareWechatMerchantTransfer(config: WechatRuntimeConfig) {
  if (process.env.WECHAT_TRANSFER_ENABLED !== 'true') throw paymentError('微信商家转账尚未开启，请完成场景与运营账户配置', 503)
  const sceneId = process.env.WECHAT_TRANSFER_SCENE_ID?.trim()
  if (!sceneId) throw paymentError('微信商家转账缺少转账场景 ID', 503)
  const notifyUrl = httpsCallback(new URL('/api/v1/wallet/transfers/notify/wechat', config.callbackOrigin).toString(), 'wechat', 'transfer')
  return { config, sceneId, notifyUrl }
}

export async function createWechatMerchantTransfer(
  { config, sceneId, notifyUrl }: ReturnType<typeof prepareWechatMerchantTransfer>,
  input: { transferNo: string; openId: string; amount: number; remark: string }
) {
  const result = await wechatRequest(config, '/v3/fund-app/mch-transfer/transfer-bills', {
    appid: config.appId, out_bill_no: input.transferNo, transfer_scene_id: sceneId,
    openid: input.openId, transfer_amount: input.amount, transfer_remark: input.remark,
    notify_url: notifyUrl,
    user_recv_perception: '钱包提现'
  })
  return { state: String(result.state || 'WAIT_USER_CONFIRM'), channelBillNo: result.transfer_bill_no ? String(result.transfer_bill_no) : undefined, packageInfo: result.package_info ? String(result.package_info) : undefined }
}

export async function queryWechatMerchantTransfer(transferNo: string) {
  const config = await wechatConfig()
  const result = await wechatRequest(config, `/v3/fund-app/mch-transfer/transfer-bills/out-bill-no/${encodeURIComponent(transferNo)}`)
  return { state: String(result.state || ''), channelBillNo: result.transfer_bill_no ? String(result.transfer_bill_no) : undefined }
}

const wechatTransaction = z.object({
  appid: z.string().min(1), mchid: z.string().min(1), out_trade_no: z.string().min(1), transaction_id: z.string().min(1),
  trade_state: z.literal('SUCCESS'), trade_type: z.literal('JSAPI'), success_time: z.string().datetime({ offset: true }),
  amount: z.object({ total: z.number().int().positive(), currency: z.literal('CNY') }), payer: z.object({ openid: z.string().min(1) })
})
export function decodeWechatNotification(config: Pick<WechatConfig, 'publicKey' | 'publicKeyId' | 'apiV3Key'>, headers: Record<string, string | string[] | undefined>, raw: string): PaymentNotice {
  verifyWechatMessage(config, headers, raw)
  const envelope = z.object({ event_type: z.literal('TRANSACTION.SUCCESS'), resource: z.object({
    algorithm: z.literal('AEAD_AES_256_GCM'), ciphertext: z.string(), nonce: z.string(), associated_data: z.string().default('')
  }) }).parse(JSON.parse(raw))
  const { resource } = envelope
  const encrypted = Buffer.from(resource.ciphertext, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(config.apiV3Key), resource.nonce)
  decipher.setAuthTag(encrypted.subarray(-16))
  decipher.setAAD(Buffer.from(resource.associated_data))
  const tx = wechatTransaction.parse(JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(0, -16)), decipher.final()]).toString('utf8')))
  return { provider: 'wechat', paymentNo: tx.out_trade_no, transactionId: tx.transaction_id, amount: tx.amount.total,
    appId: tx.appid, merchantId: tx.mchid, payerId: tx.payer.openid, paidAt: new Date(tx.success_time) }
}
export function parseAlipayForm(raw: string) {
  const values: Record<string, string> = Object.create(null)
  for (const [key, value] of new URLSearchParams(raw)) {
    if (Object.hasOwn(values, key)) throw paymentError('支付宝通知包含重复参数')
    values[key] = value
  }
  return values
}
export function alipayAmountToCents(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw paymentError('支付宝通知金额无效')
  const [yuan, fraction = ''] = value.split('.')
  const cents = Number(yuan) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents) || cents <= 0) throw paymentError('支付宝通知金额无效')
  return cents
}
export function decodeAlipayNotification(config: Awaited<ReturnType<typeof alipayConfig>>, raw: string): PaymentNotice | null {
  const fields = parseAlipayForm(raw)
  if (fields.sign_type !== 'RSA2' || !config.sdk.checkNotifySignV2(fields)) throw paymentError('支付宝通知签名校验失败', 401)
  if (fields.app_id !== config.appId || fields.seller_id !== config.merchantId) throw paymentError('支付宝收款主体不匹配')
  if (!['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(fields.trade_status)) return null
  const paidAt = new Date(`${fields.gmt_payment?.replace(' ', 'T')}+08:00`)
  if (!Number.isFinite(paidAt.getTime())) throw paymentError('支付宝付款时间无效')
  return { provider: 'alipay', paymentNo: required(fields.out_trade_no, '支付单号'), transactionId: required(fields.trade_no, '渠道交易号'),
    amount: alipayAmountToCents(fields.total_amount), appId: fields.app_id, merchantId: fields.seller_id,
    payerId: required(fields.buyer_open_id || fields.buyer_id, '付款人'), paidAt }
}

export function decodeWechatRefundNotification(config: Pick<WechatConfig, 'publicKey' | 'publicKeyId' | 'apiV3Key'>, headers: Record<string, string | string[] | undefined>, raw: string): RefundNotice {
  verifyWechatMessage(config, headers, raw)
  const envelope = z.object({ event_type: z.literal('REFUND.SUCCESS'), resource: z.object({
    algorithm: z.literal('AEAD_AES_256_GCM'), ciphertext: z.string(), nonce: z.string(), associated_data: z.string().default('')
  }) }).parse(JSON.parse(raw))
  const encrypted = Buffer.from(envelope.resource.ciphertext, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(config.apiV3Key), envelope.resource.nonce)
  decipher.setAuthTag(encrypted.subarray(-16)); decipher.setAAD(Buffer.from(envelope.resource.associated_data))
  const value = JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(0, -16)), decipher.final()]).toString('utf8')) as Record<string, unknown>
  const amount = z.object({ refund: z.number().int().positive(), total: z.number().int().positive().optional() }).parse(value.amount)
  const status = z.enum(['PROCESSING', 'SUCCESS', 'CLOSED', 'ABNORMAL']).parse(value.refund_status)
  return { provider: 'wechat', refundNo: z.string().min(1).parse(value.out_refund_no), paymentNo: z.string().min(1).parse(value.out_trade_no), channelRefundNo: z.string().min(1).parse(value.refund_id), amount: amount.refund, totalAmount: amount.total, status, succeededAt: value.success_time ? new Date(String(value.success_time)) : undefined }
}

export function decodeWechatTransferNotification(config: Pick<WechatConfig, 'publicKey' | 'publicKeyId' | 'apiV3Key'>, headers: Record<string, string | string[] | undefined>, raw: string) {
  verifyWechatMessage(config, headers, raw)
  const envelope = z.object({ resource: z.object({ algorithm: z.literal('AEAD_AES_256_GCM'), ciphertext: z.string(), nonce: z.string(), associated_data: z.string().default('') }) }).parse(JSON.parse(raw))
  const encrypted = Buffer.from(envelope.resource.ciphertext, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', Buffer.from(config.apiV3Key), envelope.resource.nonce)
  decipher.setAuthTag(encrypted.subarray(-16)); decipher.setAAD(Buffer.from(envelope.resource.associated_data))
  const value = JSON.parse(Buffer.concat([decipher.update(encrypted.subarray(0, -16)), decipher.final()]).toString('utf8')) as Record<string, unknown>
  return { transferNo: z.string().min(1).parse(value.out_bill_no), state: z.string().min(1).parse(value.state), channelBillNo: value.transfer_bill_no ? String(value.transfer_bill_no) : undefined }
}

export function decodeAlipayRefundNotification(config: Awaited<ReturnType<typeof alipayConfig>>, raw: string): RefundNotice | null {
  const fields = parseAlipayForm(raw)
  if (fields.sign_type !== 'RSA2' || !config.sdk.checkNotifySignV2(fields)) throw paymentError('支付宝退款通知签名校验失败', 401)
  if (fields.app_id !== config.appId || fields.seller_id !== config.merchantId) throw paymentError('支付宝退款收款主体不匹配')
  const refundNo = fields.out_request_no || fields.out_biz_no
  if (!refundNo || !fields.out_trade_no) throw paymentError('支付宝退款通知缺少退款单号')
  const amount = fields.refund_fee ? alipayAmountToCents(fields.refund_fee) : 0
  return { provider: 'alipay', refundNo, paymentNo: fields.out_trade_no, channelRefundNo: fields.trade_no, amount, status: amount > 0 ? 'SUCCESS' : 'PROCESSING', succeededAt: fields.gmt_refund ? new Date(`${fields.gmt_refund.replace(' ', 'T')}+08:00`) : undefined }
}

export async function queryOnlinePayment(provider: PaymentProvider, paymentNo: string): Promise<PaymentNotice | null> {
  if (provider === 'wechat') {
    const config = await wechatConfig()
    const result = await wechatRequest(config, `/v3/pay/transactions/out-trade-no/${encodeURIComponent(paymentNo)}?mchid=${encodeURIComponent(config.mchId)}`)
    if (result.trade_state !== 'SUCCESS') return null
    const tx = wechatTransaction.parse(result)
    if (tx.out_trade_no !== paymentNo) throw paymentError('微信查单结果不匹配', 502)
    return { provider, paymentNo, transactionId: tx.transaction_id, amount: tx.amount.total,
      appId: tx.appid, merchantId: tx.mchid, payerId: tx.payer.openid, paidAt: new Date(tx.success_time) }
  }
  const config = await alipayConfig()
  const result = await config.sdk.exec('alipay.trade.query', { bizContent: { outTradeNo: paymentNo } }, { validateSign: true })
  if (result.code !== '10000') throw paymentError('支付宝查单失败', 502)
  if (!['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(result.tradeStatus)) return null
  if (result.outTradeNo !== paymentNo || !result.tradeNo) throw paymentError('支付宝查单结果不匹配', 502)
  const paidAt = new Date(`${String(result.sendPayDate).replace(' ', 'T')}+08:00`)
  if (!Number.isFinite(paidAt.getTime())) throw paymentError('支付宝付款时间无效', 502)
  return { provider, paymentNo, transactionId: String(result.tradeNo), amount: alipayAmountToCents(result.totalAmount),
    appId: config.appId, merchantId: config.merchantId, payerId: String(result.buyerOpenId || result.buyerUserId || ''), paidAt }
}

/** Confirm a payment is closed at the channel before treating its local attempt as failed. */
export async function closeUnpaidOnlinePayment(provider: PaymentProvider, paymentNo: string): Promise<void> {
  if (provider === 'wechat') {
    const config = await wechatConfig()
    const path = `/v3/pay/transactions/out-trade-no/${encodeURIComponent(paymentNo)}`
    const result = await wechatRequest(config, `${path}?mchid=${encodeURIComponent(config.mchId)}`)
    if (result.out_trade_no !== paymentNo || result.mchid !== config.mchId) throw paymentError('微信关单前查单结果不匹配', 502)
    if (result.trade_state === 'CLOSED') return
    if (result.trade_state !== 'NOTPAY') throw paymentError('微信支付结果尚未确认，不能关单', 409)
    await wechatRequest(config, `${path}/close`, { mchid: config.mchId })
    return
  }
  const config = await alipayConfig()
  const result = await config.sdk.exec('alipay.trade.query', { bizContent: { outTradeNo: paymentNo } }, { validateSign: true })
  if (result.code !== '10000' || result.outTradeNo !== paymentNo) throw paymentError('支付宝关单前查单失败', 502)
  if (result.tradeStatus === 'TRADE_CLOSED') return
  if (result.tradeStatus !== 'WAIT_BUYER_PAY') throw paymentError('支付宝支付结果尚未确认，不能关单', 409)
  const closed = await config.sdk.exec('alipay.trade.close', { bizContent: { outTradeNo: paymentNo } }, { validateSign: true })
  if (closed.code !== '10000' || closed.outTradeNo !== paymentNo) throw paymentError('支付宝关单未确认成功', 502)
}
