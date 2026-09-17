import { JunziqianClient } from '../backend/src/services/junziqian-client.ts'
const JUNZIQIAN_SANDBOX_URL = 'https://api.sandbox.junziqian.com'

// No dotenv auto-loading: only explicit process credentials; no state changes or SMS/email calls.
try {
  if (process.env.JUNZIQIAN_SERVICE_URL && process.env.JUNZIQIAN_SERVICE_URL !== JUNZIQIAN_SANDBOX_URL) {
    throw new Error('此检查仅允许君子签沙箱地址')
  }
  const client = new JunziqianClient({
    appKey: process.env.JUNZIQIAN_APP_KEY ?? '',
    appSecret: process.env.JUNZIQIAN_APP_SECRET ?? '',
    environment: 'sandbox'
  })
  await client.ping()
  console.log('君子签沙箱：鉴权与连通性通过。')
  if (process.env.JUNZIQIAN_ORGANIZATION_EMAIL) {
    const state = await client.organizationStatus(process.env.JUNZIQIAN_ORGANIZATION_EMAIL)
    console.log(`企业认证查询：${['审核中', '已通过', '已驳回'][state]}。`)
  }
  console.log('仅完成只读检查；不代表CA证书、签署授权、回调、签约或生产接入已完成。')
} catch (error) {
  console.error(error instanceof Error ? error.message : '君子签沙箱检查失败')
  process.exitCode = 2
}
