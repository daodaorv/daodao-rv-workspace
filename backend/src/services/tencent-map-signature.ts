import { createHash } from 'node:crypto'

export function buildTencentWebServiceSignature(path: string, params: Record<string, string>, sk: string) {
  const query = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&')
  return createHash('md5').update(`${path}?${query}${sk}`).digest('hex')
}
