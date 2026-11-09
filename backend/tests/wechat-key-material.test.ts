import { describe, expect, it } from 'vitest'
import { generateKeyPairSync, sign, X509Certificate } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { merchantKeyMatchesCertificate, parseMerchantCertificate, validateWechatPublicKeyPem } from '../src/services/wechat-key-material.js'
import { verifyWechatMessage } from '../src/services/wechat-signature.js'

describe('微信支付 PEM 配置', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const privatePem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString()
  const publicPem = publicKey.export({ format: 'pem', type: 'spki' }).toString()

  it('验证商户证书与私钥配对，只接受 RSA 公钥 PEM', () => {
    const cert = readFileSync(new URL('./fixtures/wechat-pay/test-merchant-cert.pem', import.meta.url), 'utf8')
    const key = readFileSync(new URL('./fixtures/wechat-pay/test-merchant-key.pem', import.meta.url), 'utf8')
    expect(parseMerchantCertificate(cert).serialNo).toMatch(/^[A-F0-9]+$/)
    expect(merchantKeyMatchesCertificate(key, cert)).toBe(true)
    expect(merchantKeyMatchesCertificate(privatePem, cert)).toBe(false)
    expect(() => validateWechatPublicKeyPem(publicPem)).not.toThrow()
    expect(() => validateWechatPublicKeyPem(privatePem)).toThrow()
    expect(() => new X509Certificate(publicPem)).toThrow()
  })

  it('仅接受当前微信支付公钥 ID 的签名', () => {
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const timestamp = `${Math.floor(Date.now() / 1000)}`
    const nonce = 'nonce'
    const raw = '{"event":"paid"}'
    const signature = sign('RSA-SHA256', Buffer.from(`${timestamp}\n${nonce}\n${raw}\n`), privatePem).toString('base64')
    const otherPem = other.publicKey.export({ format: 'pem', type: 'spki' }).toString()
    const config = { publicKey: publicPem, publicKeyId: 'PUB_KEY_ID_TEST' }
    const headers = { 'wechatpay-timestamp': timestamp, 'wechatpay-nonce': nonce, 'wechatpay-signature': signature, 'wechatpay-serial': 'PUB_KEY_ID_TEST' }
    expect(() => verifyWechatMessage(config, headers, raw)).not.toThrow()
    expect(() => verifyWechatMessage(config, { ...headers, 'wechatpay-serial': 'UNKNOWN' }, raw)).toThrow('微信支付签名校验失败')
    expect(() => verifyWechatMessage({ ...config, publicKey: otherPem }, headers, raw)).toThrow('微信支付签名校验失败')
    expect(() => verifyWechatMessage(config, { ...headers, 'wechatpay-signature': 'invalid' }, raw)).toThrow('微信支付签名校验失败')
  })
})
