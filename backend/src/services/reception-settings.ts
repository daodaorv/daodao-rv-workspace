import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { ReceptionChannelAccount } from '@prisma/client'
import { env } from '../config/env.js'
import { createHttpError } from '../routes/admin-helpers.js'

function encryptionKey() {
  const key = Buffer.from(process.env.RECEPTION_CREDENTIAL_KEY ?? '', 'base64')
  if (key.length !== 32) throw createHttpError(503, '请先在部署环境配置 32 字节的接待凭据加密密钥')
  return key
}

export function sealCredential(value: string, scope: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  cipher.setAAD(Buffer.from(scope))
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString('base64')).join('.')
}

export function openCredential(value: string | null, scope: string) {
  if (!value) throw createHttpError(409, '渠道凭据尚未配置')
  const [iv, tag, data] = value.split('.').map(part => Buffer.from(part, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv)
  decipher.setAAD(Buffer.from(scope))
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8')
}

export function wechatCredentials(row: ReceptionChannelAccount) {
  const secret = row.reuseAppSecret
    ? (process.env.WECHAT_MINIPROGRAM_APP_ID === row.appId ? process.env.WECHAT_MINIPROGRAM_APP_SECRET : undefined)
    : openCredential(row.encryptedAppSecret, row.id + ':secret')
  if (!secret) throw createHttpError(409, '请检查小程序登录凭据和应用标识')
  return { appId: row.appId, secret, cacheKey: row.id + ':' + row.version }
}

export function channelSummary(row: ReceptionChannelAccount) {
  const { encryptedAppSecret, encryptedToken, ...settings } = row
  return {
    ...settings,
    hasAppSecret: Boolean(encryptedAppSecret || (row.reuseAppSecret && process.env.WECHAT_MINIPROGRAM_APP_ID === row.appId && process.env.WECHAT_MINIPROGRAM_APP_SECRET)),
    hasCallbackToken: Boolean(encryptedToken),
    callbackUrl: row.channel === 'wechat' && row.mode === 'native'
      ? new URL('/api/integrations/wechat/customer-message/' + encodeURIComponent(row.id), env.PUBLIC_BASE_URL).href : ''
  }
}

