import { createDecipheriv, createHash, timingSafeEqual } from 'node:crypto'
import { WechatCustomerError } from './wechat-customer-channel.js'

export function secureKey(appId: string) {
  if (
    !process.env.WECHAT_SECURE_APP_IDS?.split(',')
      .map((id) => id.trim())
      .includes(appId)
  )
    return null
  const key = process.env[`WECHAT_ENCODING_AES_KEY_${appId}`]
  if (!key || !/^[A-Za-z0-9+/]{43}$/.test(key)) throw new WechatCustomerError(503, '微信安全模式密钥未配置')
  return Buffer.from(key + '=', 'base64')
}

export function openWechatMessage(
  raw: string,
  query: Record<string, unknown>,
  appId: string,
  token: string,
  key: Buffer
) {
  const invalid = new WechatCustomerError(401, '微信加密回调校验失败')
  try {
    const { Encrypt: ciphertext } = JSON.parse(raw)
    const { timestamp, nonce, msg_signature: signature } = query
    if (
      !token ||
      typeof ciphertext !== 'string' ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext) ||
      typeof timestamp !== 'string' ||
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
      typeof nonce !== 'string' ||
      !nonce ||
      nonce.length > 128 ||
      typeof signature !== 'string' ||
      !/^[a-f0-9]{40}$/i.test(signature)
    )
      throw invalid
    const expected = createHash('sha1').update([token, timestamp, nonce, ciphertext].sort().join('')).digest()
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) throw invalid
    const decipher = createDecipheriv('aes-256-cbc', key, key.subarray(0, 16)).setAutoPadding(false)
    const bytes = Buffer.concat([decipher.update(ciphertext, 'base64'), decipher.final()])
    const pad = bytes[bytes.length - 1]
    if (bytes.length % 32 || !pad || pad > 32 || !bytes.subarray(-pad).equals(Buffer.alloc(pad, pad)))
      throw invalid
    const end = 20 + bytes.readUInt32BE(16)
    if (!bytes.subarray(end, bytes.length - pad).equals(Buffer.from(appId))) throw invalid
    const body = new TextDecoder('utf8', { fatal: true }).decode(bytes.subarray(20, end))
    const event = JSON.parse(body)
    if (!Number.isSafeInteger(event.CreateTime) || Math.abs(Date.now() / 1000 - event.CreateTime) > 300)
      throw invalid
    return body
  } catch {
    throw invalid
  }
}
