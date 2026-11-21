import { verify } from 'node:crypto'
import { createBusinessHttpError } from '../lib/http-error.js'

export type WechatVerificationConfig = {
  publicKey: string
  publicKeyId: string
}

export function verifyWechatMessage(config: WechatVerificationConfig, headers: Record<string, string | string[] | undefined>, raw: string) {
  const timestamp = headers['wechatpay-timestamp']
  const nonce = headers['wechatpay-nonce']
  const signature = headers['wechatpay-signature']
  const key = headers['wechatpay-serial'] === config.publicKeyId ? config.publicKey : undefined
  if (!key || typeof timestamp !== 'string' || !/^\d+$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || typeof nonce !== 'string' || !nonce ||
      typeof signature !== 'string') throw createBusinessHttpError(401, '微信支付签名校验失败')
  try {
    if (verify('RSA-SHA256', Buffer.from(`${timestamp}\n${nonce}\n${raw}\n`), key, Buffer.from(signature, 'base64'))) return
  } catch { /* Invalid material must fail signature verification. */ }
  throw createBusinessHttpError(401, '微信支付签名校验失败')
}
