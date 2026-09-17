import { existsSync } from 'node:fs'

const checks = [
  ['map_webservice_key', Boolean(process.env.AMAP_WEBSERVICE_KEY || process.env.TENCENT_MAP_WEBSERVICE_KEY)],
  ['sms_access_key', Boolean(process.env.SMS_GATEWAY_ACCESS_KEY_ID && process.env.SMS_GATEWAY_ACCESS_KEY_SECRET)],
  ['wechat_subscribe_secret', Boolean(process.env.WECHAT_SUBSCRIBE_APP_SECRET)],
  ['contract_credentials', process.env.CONTRACT_PROVIDER === 'junziqian'
    ? Boolean(process.env.JUNZIQIAN_APP_KEY && process.env.JUNZIQIAN_APP_SECRET)
    : Boolean(process.env.CONTRACT_PROVIDER_PRIVATE_KEY_PATH) && existsSync(process.env.CONTRACT_PROVIDER_PRIVATE_KEY_PATH)],
  ['callback_signing_secret', Boolean(process.env.CHANNEL_CALLBACK_SECRETS)]
]

let blocked = 0
for (const [name, ready] of checks) {
  console.log(`${ready ? 'ready' : 'blocked'} ${name}`)
  if (!ready) blocked += 1
}

if (blocked > 0) {
  console.log('third-party readiness blocked by missing real provider credentials. This is expected for local development.')
  process.exit(2)
}

console.log('third-party readiness passed.')
