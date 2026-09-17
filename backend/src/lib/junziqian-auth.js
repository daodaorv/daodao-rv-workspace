import { createHash } from 'node:crypto'

/** Literal vendor field order; business payload fields are not part of this signature. */
export function signJunziqianFields(appKey, appSecret, timestamp, nonce) {
  const ts = String(timestamp)
  const sign = createHash('sha256').update(`nonce${nonce}ts${ts}app_key${appKey}app_secret${appSecret}`, 'utf8').digest('hex')
  return { ts, nonce, app_key: appKey, sign, encry_method: 'sha256' }
}
