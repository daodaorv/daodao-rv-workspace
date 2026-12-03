import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const page = readFileSync(new URL('../../pages/profile-sub/cooperation-services.vue', import.meta.url), 'utf8')
const api = readFileSync(new URL('../../api/cooperation.ts', import.meta.url), 'utf8')

test('合作商服务页提供只读摘要与办理指引', () => {
  assert.match(page, /请在电脑端或移动管理端发起合作商服务申请/)
  assert.match(page, /查看详情/)
  assert.match(page, /partnerHandoverApi\.list\(nextPage\)/)
  assert.doesNotMatch(page, /<input|<picker|partnerHandoverApi\.create|上传代交接|提交代交接|再上传一单/)
  assert.doesNotMatch(api, /post[^\n]*\/v1\/cooperation\/(my-handover|my-services)\b/)
})
