import { existsSync } from 'node:fs'

const checks = [
  ['channel_callback_secrets', Boolean(process.env.CHANNEL_CALLBACK_SECRETS)],
  ['wechat_pay_private_key', Boolean(process.env.WECHAT_PAY_PRIVATE_KEY_PATH) && existsSync(process.env.WECHAT_PAY_PRIVATE_KEY_PATH)],
  ['supplier_payout_private_key', Boolean(process.env.SUPPLIER_PAYOUT_PRIVATE_KEY_PATH) && existsSync(process.env.SUPPLIER_PAYOUT_PRIVATE_KEY_PATH)]
]

let blocked = 0
for (const [name, ready] of checks) {
  console.log(`${ready ? 'ready' : 'blocked'} ${name}`)
  if (!ready) blocked += 1
}

if (blocked > 0) {
  console.log('payment readiness blocked by missing real integration credentials. This is expected for local development.')
  process.exit(2)
}

console.log('payment readiness passed.')

