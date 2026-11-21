import { createPrivateKey, createPublicKey, X509Certificate } from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { env } from '../config/env.js'

export function parseMerchantCertificate(content: string) {
  if (!content.includes('-----BEGIN CERTIFICATE-----')) throw new Error('商户 API 证书格式错误')
  const certificate = new X509Certificate(content)
  if (certificate.publicKey.asymmetricKeyType !== 'rsa') throw new Error('商户 API 证书必须包含 RSA 公钥')
  return { serialNo: certificate.serialNumber.toUpperCase(), publicKey: certificate.publicKey.export({ type: 'spki', format: 'pem' }).toString() }
}

export function merchantKeyMatchesCertificate(privateKeyPem: string, certificatePem: string) {
  const privateKey = createPrivateKey(privateKeyPem)
  if (privateKey.asymmetricKeyType !== 'rsa') return false
  const fromPrivateKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' })
  const fromCertificate = new X509Certificate(certificatePem).publicKey.export({ type: 'spki', format: 'der' })
  return fromPrivateKey.equals(fromCertificate)
}

const directory = () => resolve(env.UPLOAD_BASE_DIR, '..', 'private', 'wechat-pay')
const materialPath = (id: string) => resolve(directory(), `${id}.pem`)

export function validateWechatPublicKeyPem(content: string) {
  if (!content.includes('-----BEGIN PUBLIC KEY-----')) throw new Error('微信支付公钥 PEM 格式错误')
  const key = createPublicKey(content)
  if (key.asymmetricKeyType !== 'rsa') throw new Error('微信支付公钥必须是 RSA PEM')
}

export async function saveWechatPem(id: string, content: Buffer) {
  await mkdir(directory(), { recursive: true, mode: 0o700 })
  await writeFile(materialPath(id), content, { flag: 'wx', mode: 0o600 })
}

export async function deleteWechatPem(id: string) { await unlink(materialPath(id)) }
export function readWechatPemSync(id: string) { return readFileSync(materialPath(id), 'utf8') }
