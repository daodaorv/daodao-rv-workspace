import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createContext, runInContext } from 'node:vm'
import { compileTemplate, parse } from '@vue/compiler-sfc'

const source = readFileSync(new URL('../pages/content/moderation.vue', import.meta.url), 'utf8')
const apiSource = readFileSync(new URL('../utils/api.js', import.meta.url), 'utf8')
const { descriptor } = parse(source)
const replyWrapper = apiSource.match(/^export (function replyRating\([\s\S]*?^\})/m)[1]
const date = '2026-12-21T04:00:00.000Z'
const review = () => ({ id: 'rating/1', status: 'HIDDEN', replyContent: '已有回复', replyCreatedAt: date })

function setup(request, permissions = ['content.ratings.review']) {
  const toasts = []
  const identity = { value: { isPlatform: true, accountId:'staff', permissions } }
  const context = createContext({
    ref: (value) => ({ value }), computed: (getter) => ({ get value() { return getter() } }),
    onShow() {},onHide() {},onUnload() {},watch() {}, useStaffIdentity: () => ({ identity, identityError: { value: '' } }),
    request, getSessionAccountId: () => 'staff', uni: { showToast: (value) => toasts.push(value.title) }
  })
  const run = (code) => runInContext(code, context)
  run(replyWrapper + '\n' + descriptor.scriptSetup.content.replace(/^import .*$/gm, ''))
  return { run, toasts }
}

test('移动端在评价审核 Tab 绑定回复正文、时间和独立表单，其他 Tab 不打开回复', () => {
  const template = descriptor.template.content
  assert.deepEqual(compileTemplate({ source: template, filename: 'moderation.vue', id: 'rating-test' }).errors, [])
  assert.match(template, /v-if="selected.key === 'items'"[\s\S]*官方回复.*row.replyContent[\s\S]*回复时间.*formatReplyTime[\s\S]*<form[^>]*@submit="saveReply\(row\)"/)
  assert.match(template, /暂无回复/)
  assert.match(template, /编辑回复/)
  const { run } = setup(() => assert.fail('非评价 Tab 不得发送回复'), ['community.posts.review'])
  run("openReply({ id: 'post' })")
  assert.equal(run('replyRowId.value'), '')
})

test('移动评价回复验证裁剪后长度、防连点、显示失败、重试成功并支持新回复和编辑', async () => {
  const calls = []
  let reject
  const { run, toasts } = setup((path, { method, data }) => {
    calls.push({ path, method, content: data.replyContent })
    if (calls.length === 1) return new Promise((_, rejectCall) => { reject = rejectCall })
    return Promise.resolve({ replyContent: data.replyContent, replyCreatedAt: date })
  })
  run(`rows.value = [${JSON.stringify(review())}]; openReply(rows.value[0])`)
  assert.equal(run('replyDraft.value'), '已有回复')
  assert.match(run('formatReplyTime(rows.value[0].replyCreatedAt)'), /2026.*12.*21/)
  for (const invalid of ['   ', '字'.repeat(501)]) {
    run(`replyDraft.value = ${JSON.stringify(invalid)}`)
    await run('saveReply(rows.value[0])')
    assert.match(run('replyError.value'), /1 至 500/)
  }
  assert.equal(calls.length, 0)
  const boundary = '字'.repeat(500)
  run(`replyDraft.value = ${JSON.stringify(` ${boundary} `)}`)
  const pending = run('saveReply(rows.value[0])')
  await run('saveReply(rows.value[0])')
  assert.equal(run('busy.value'), true)
  assert.deepEqual(calls, [{ path: '/ops/v1/ratings/rating%2F1/reply', method: 'PATCH', content: boundary }])
  reject(new Error('网络异常'))
  await pending
  assert.equal(run('replyDraft.value'), ` ${boundary} `)
  assert.equal(run('replyError.value'), '回复保存失败，请重试')
  await run('saveReply(rows.value[0])')
  assert.equal(run('rows.value[0].replyContent'), boundary)
  assert.equal(run('rows.value[0].replyCreatedAt'), date)
  assert.equal(run('replyRowId.value'), '')
  run("rows.value.push({ id: 'new' }); openReply(rows.value[1]); replyDraft.value = ' 首次回复 '")
  await run('saveReply(rows.value[1])')
  assert.equal(run('rows.value[1].replyContent'), '首次回复')
  assert.deepEqual(toasts, ['回复已保存', '回复已保存'])
})

test('移动评价回复响应字段缺失时重新读取列表', async () => {
  const calls = []
  const { run } = setup(async (path, { method }) => {
    calls.push([path, method])
    if (method === 'PATCH') return { replyContent: '更新' }
    return { items: [{ ...review(), replyContent: '更新' }], total: 1 }
  })
  await run('load(1)')
  run("openReply(rows.value[0]); replyDraft.value = '更新'")
  await run('saveReply(rows.value[0])')
  assert.deepEqual(calls, [['/ops/v1/ratings', undefined], ['/ops/v1/ratings/rating%2F1/reply', 'PATCH'], ['/ops/v1/ratings', undefined]])
  assert.equal(run('rows.value[0].replyContent'), '更新')
  assert.equal(run('rows.value[0].replyCreatedAt'), date)
})

test('社区精选要求审核权限、全过且媒体就绪，评论隐藏后无恢复入口',()=>{
  const {run}=setup(()=>assert.fail('状态判断不应请求接口'),['community.posts.review'])
  const row={status:'PUBLISHED',checkStatus:'PASSED',mediaStatus:'ready'}
  assert.equal(run('canFeature('+JSON.stringify(row)+')'),true)
  for(const patch of [{status:'PENDING'},{checkStatus:'LEGACY'},{checkStatus:'REVIEW'},{mediaStatus:'pending'}]) assert.equal(run('canFeature('+JSON.stringify({...row,...patch})+')'),false)
  assert.equal(setup(()=>{},[]).run('canFeature('+JSON.stringify(row)+')'),false)
  assert.doesNotMatch(descriptor.scriptSetup.content,/['"]restore['"]/)
})

test('社区评论与举报隐藏要求同账号权限、目标匹配和有效检测版本', () => {
  const { run } = setup(() => assert.fail('状态判断不应请求接口'), ['community.reports.handle'])
  const comment = { id: 'c', status: 'PUBLISHED', checkStatus: 'PASSED', checkVersion: 1 }
  const report = { id: 'r', targetId: 'c', targetType: 'comment', status: 'pending', target: { comment } }
  const allowed = (tab, row, action) => run(`index.value = ${tab}; actions(${JSON.stringify(row)}).includes('${action}')`)
  assert.equal(allowed(0, comment, 'hide'), true)
  assert.equal(allowed(1, report, 'hide_comment'), true)
  for (const patch of [{ checkVersion: undefined }, { checkVersion: 0 }, { checkVersion: '1' },
    { checkStatus: 'REVIEW' }, { checkStatus: undefined }, { status: 'HIDDEN' }]) {
    const invalid = { ...comment, ...patch }
    assert.equal(allowed(0, invalid, 'hide'), false)
    assert.equal(allowed(1, { ...report, target: { comment: invalid } }, 'hide_comment'), false)
    assert.equal(allowed(1, { ...report, target: { comment: invalid } }, 'resolve'), true)
  }
  assert.equal(allowed(1, { ...report, targetId: 'other' }, 'hide_comment'), false)
  assert.equal(allowed(1, { ...report, target: {} }, 'hide_comment'), false)
  run("identity.value.accountId = 'other'")
  assert.equal(allowed(0, comment, 'hide'), false)
  assert.equal(allowed(1, report, 'hide_comment'), false)
})
