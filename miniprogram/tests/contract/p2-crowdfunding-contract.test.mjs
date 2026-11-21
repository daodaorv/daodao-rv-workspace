import test from 'node:test'
import assert from 'node:assert/strict'

test('已下线的众筹车型入口不再提供 HTTP 服务', async () => {
  const baseUrl = process.env.MINIPROGRAM_TEST_BASE_URL
  assert.ok(baseUrl, 'MINIPROGRAM_TEST_BASE_URL is required')
  const response = await fetch(baseUrl + '/v1/crowdfunding/models?page=1&pageSize=10', {
    signal: AbortSignal.timeout(5000)
  })
  assert.equal(response.status, 404)
})
