import type { FastifyInstance } from 'fastify'
import { expect } from 'vitest'

export async function assertIsolatedContractApp(app: FastifyInstance) {
  const database = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
  expect(database).toMatch(/^daodao_test_run_[a-f0-9]{24}$/)
  const response = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
  expect(response.statusCode).toBe(200)
  expect(response.json().data.databaseName).toBe(database)
  console.info('契约测试写前身份已核对', database)
}
