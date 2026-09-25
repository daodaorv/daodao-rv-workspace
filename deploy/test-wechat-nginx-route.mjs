import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const config = readFileSync(new URL('./nginx-routes.conf', import.meta.url), 'utf8')

test('WeChat callback has an exact proxy route that preserves /api', () => {
  const blocks = [...config.matchAll(/location\s+=\s+\/api\/integrations\/wechat\/customer-message\s*\{([^}]*)\}/g)]
  assert.equal(blocks.length, 1)
  const block = blocks[0][1]
  assert.match(block, /proxy_pass\s+http:\/\/127\.0\.0\.1:3101\s*;/)
  assert.doesNotMatch(block, /proxy_pass\s+http:\/\/127\.0\.0\.1:3101\//)
  assert.match(block, /proxy_set_header\s+Host\s+\$host\s*;/)
  assert.match(block, /proxy_set_header\s+X-Forwarded-Proto\s+\$scheme\s*;/)
})
