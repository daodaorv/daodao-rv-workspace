import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { toNextApiPath } from '../../utils/next-api-routing.ts'

describe('新后端小程序 API 路由', () => {
  test('将旧业务相对路径转换为新后端 /api 前缀', () => {
    assert.equal(toNextApiPath('/v1/campsites'), '/api/v1/campsites')
    assert.equal(toNextApiPath('/v1/tours/12'), '/api/v1/tours/12')
    assert.equal(toNextApiPath('/v1/crowdfunding/models'), '/api/v1/crowdfunding/models')
  })

  test('不重复添加 /api 前缀', () => {
    assert.equal(toNextApiPath('/api/v1/campsites'), '/api/v1/campsites')
  })
})
