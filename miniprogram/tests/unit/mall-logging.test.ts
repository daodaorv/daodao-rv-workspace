import test from 'node:test'
import assert from 'node:assert/strict'
import { request } from '../../utils/request.ts'
import { getMyMallProgress, uploadSellApplicationImage } from '../../api/mall.ts'
import { logger } from '../../utils/logger.ts'

test('商城请求与错误上报仅记录操作名和状态码，其他请求保留原有行为', async t => {
  const original = Reflect.get(globalThis, 'uni')
  const previous = logger.getConfig()
  logger.configure({ enabled: true, enableInProduction: true, reportErrors: true })
  t.after(() => { Reflect.set(globalThis, 'uni', original); logger.configure(previous) })
  const logged: unknown[] = []
  const reports: unknown[] = []
  const paths: string[] = []
  const record = (...args: unknown[]) => { logged.push(args) }
  for (const name of ['log', 'warn', 'error', 'info'] as const) t.mock.method(console, name, record)
  const secret = '敏感动态信息'
  type Transport = {
    url: string; data: unknown
    success: (result: { statusCode: number; data: unknown }) => void
    fail: (error: unknown) => void
  }
  let respond = (req: Transport) => req.success({ statusCode: 200, data: { code: 0, data: [{ message: secret }] } })
  Reflect.set(globalThis, 'uni', {
    getStorageSync: () => secret,
    request(req: Transport) {
      if (req.url.endsWith('/v1/logs/error')) {
        reports.push(req.data)
        req.success({ statusCode: 200, data: {} })
      } else { paths.push(req.url); respond(req) }
    },
    uploadFile(req: Transport) { respond(req) }
  })
  await request({ url: '/v1/other', data: { value: '非商城对照' } })
  assert.match(JSON.stringify(logged), /非商城对照/)
  logged.length = 0
  paths.length = 0
  await getMyMallProgress()
  assert.deepEqual(paths.map(path => path.split('/me/')[1]), ['leads', 'viewing-appointments', 'sell-applications'])
  for (const path of ['listings', `listings/${secret}`, `listings/${secret}/viewing-slots`, 'leads', 'viewing-appointments', 'sell-applications', `me/viewing-appointments/${secret}/cancel`, `sell-applications/${secret}/images`]) {
    await request({ url: `/v1/mall/${path}?key=${secret}`, method: 'POST', data: { phone: secret } })
  }
  const url = `/v1/mall/me/viewing-appointments/${secret}/cancel`
  for (const failure of [
    (req: Transport) => req.success({ statusCode: 403, data: { code: 403, message: secret } }),
    (req: Transport) => req.fail({ statusCode: 500, data: { message: secret } }),
    (req: Transport) => req.fail({ errMsg: secret, data: secret }),
    (req: Transport) => req.success({ statusCode: 200, data: secret }),
    () => { throw new Error(secret) },
    (req: Transport) => req.fail({ errMsg: `request:fail ${secret}` })
  ]) {
    respond = failure
    await assert.rejects(request({ url }))
    await assert.rejects(uploadSellApplicationImage(secret, secret, secret), { message: '图片上传失败' })
  }
  assert.equal(reports.length, 4) // 403、500、普通失败及网络警告均会上报
  assert.match(JSON.stringify(reports), /商城取消预约/)
  assert.match(JSON.stringify(reports), /403/)
  assert.match(JSON.stringify(logged), /商城本人卖车意向/)
  assert.doesNotMatch(JSON.stringify([logged, reports]), /敏感动态信息|动态标识|\/v1\/mall|phone|images|Bearer/)
})
