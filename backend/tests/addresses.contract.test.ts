import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>

beforeAll(async () => {
  app = await createApp()
  await app.ready()
})

afterAll(async () => {
  await app.close()
})

describe('retired account address contract', () => {
  const endpoints = [
    { method: 'GET', path: '/addresses' },
    { method: 'POST', path: '/addresses' },
    { method: 'GET', path: '/addresses/address-id' },
    { method: 'PUT', path: '/addresses/address-id' },
    { method: 'DELETE', path: '/addresses/address-id' },
  ] as const

  it.each(endpoints)('returns 404 for $method $path at both public prefixes', async ({ method, path }) => {
    for (const prefix of ['/v1', '/api/v1']) {
      const response = await app.inject({ method, url: `${prefix}${path}` })
      expect(response.statusCode).toBe(404)
    }
  })

  it('removes the account address table from the migrated schema', async () => {
    const [result] = await app.prisma.$queryRaw<Array<{ total: bigint }>>`
      SELECT COUNT(*) AS total FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND LOWER(TABLE_NAME) = 'accountaddress'`
    expect(Number(result.total)).toBe(0)
  })
})
