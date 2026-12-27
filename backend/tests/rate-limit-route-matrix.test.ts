import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const route = (file: string) => readFileSync(resolve(process.cwd(), 'src/routes', file), 'utf8')

describe('高风险接口限流矩阵', () => {
  it('认证、订单、支付、上传和预约创建均声明独立限额', () => {
    const checks: Array<[string, string, string]> = [
      ['v1/auth.ts', "'/v1/auth/send-code'", 'max: 10'],
      ['v1/auth.ts', "'/v1/auth/refresh-token'", 'max: 30'],
      ['v1/orders.ts', "'/v1/orders'", 'max: 60'],
      ['v1/payments.ts', "'/v1/payments'", 'max: 60'],
      ['v1/payments.ts', "'/v1/payments/transfer-proof'", 'max: 20'],
      ['v1/upload.ts', "'/v1/upload/identity-document'", 'max: 10'],
      ['v1/upload.ts', "'/v1/payments/transfer-proof/upload'", 'max: 20'],
      ['v1/campsites.ts', "'/v1/campsites/bookings'", 'max: 60'],
      ['v1/tours.ts', "'/v1/tours/bookings'", 'max: 60'],
      ['v1/community.ts', "app.post('/v1/community/posts'", 'max: 20'],
      ['v1/ratings.ts', "'/v1/ratings/upload-image'", 'max: 20'],
      ['admin-brand-models.ts', "'/v1/brand-models/import-csv'", 'max: 10']
    ]
    for (const [file, path, limit] of checks) {
      const source = route(file).replace(/app\.post\(\s+/g, 'app.post(')
      const index = source.indexOf(path)
      expect(index, `${file} ${path}`).toBeGreaterThanOrEqual(0)
      expect(source.slice(index, index + 260), `${file} ${path}`).toContain(`config: { rateLimit: { ${limit}`)
    }
  })

  it('支付回调使用独立IP桶且保留较高渠道重试额度', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/routes/payment-notifications.ts'), 'utf8')
    expect(source).toContain('callback-ip:${request.ip}')
    expect(source).toContain('max: 300')
  })
})
