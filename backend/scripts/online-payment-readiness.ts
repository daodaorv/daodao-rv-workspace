import { createPrivateKey, createPublicKey } from 'node:crypto'
import { prisma } from '../src/lib/prisma.js'
import { alipayConfig, wechatConfig } from '../src/services/online-payment-gateway.js'
import { getSystemSettingPayload } from '../src/services/system-settings-service.js'

let blocked = false
try {
  const { config } = await getSystemSettingPayload(prisma, 'payment')
  for (const provider of ['wechat', 'alipay'] as const) {
    try {
      const settings = provider === 'wechat' ? await wechatConfig() : await alipayConfig()
      if (!settings.enabled) throw new Error('渠道未启用')
      if (provider === 'alipay' && (!config.enabled || config.channelMode !== 'direct')) throw new Error('支付宝在线支付总开关未开启')
      const callbackUrl = 'callbackOrigin' in settings
        ? new URL('/api/v1/payments/notify/wechat', settings.callbackOrigin).toString()
        : settings.notifyUrl
      const url = new URL(callbackUrl)
      if (url.protocol !== 'https:' || url.pathname !== `/api/v1/payments/notify/${provider}` || url.search || url.hash) throw new Error('回调地址不是规定的 HTTPS 地址')
      if ('apiV3Key' in settings) {
        if (Buffer.byteLength(settings.apiV3Key) !== 32) throw new Error('APIv3 密钥须为 32 字节')
        createPrivateKey(settings.privateKey); createPublicKey(settings.publicKey)
        if (!settings.appSecret) throw new Error('缺少微信小程序 AppSecret')
      }
      console.log(`ready ${provider} 本地配置可读取（尚未调用真实渠道）`)
    } catch {
      blocked = true
      console.log(`blocked ${provider} 商户配置、开关、密钥或回调地址未齐全，请核对准备清单`)
    }
  }
} catch {
  blocked = true
  console.log('blocked 无法读取支付系统配置，请检查本地后端数据库连接')
} finally {
  await prisma.$disconnect()
}
console.log('本检查不发起付款，不证明商户权限、回调公网连通或真机支付成功。')
process.exitCode = blocked ? 2 : 0
