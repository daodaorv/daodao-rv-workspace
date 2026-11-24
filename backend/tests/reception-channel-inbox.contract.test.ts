import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'

let app: Awaited<ReturnType<typeof createApp>>
let admin: string
let customer: string
const adminBase = '/api/admin/v1/reception-channels'
const inbox = '/api/v1/reception/conversations'
function headers(token: string) { return { authorization: `Bearer ${token}` } }
async function login(phone: string) {
  const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}
beforeAll(async () => {
  app = await createApp()
  const identity = await app.inject({method:'GET', url:'/ready/identity', headers:{'x-isolated-test-token':process.env.ISOLATED_TEST_TOKEN}})
  expect(identity.statusCode).toBe(200)
  const target = new URL(process.env.DATABASE_URL!).pathname.slice(1)
  expect(target).toMatch(/^daodao_test_run_/)
  expect(identity.json().data.databaseName).toBe(target)
  admin = await login('13900000000')
  customer = await login('13800000000')
})
afterAll(async () => { await app?.close() })
it.each(['wechat','alipay','douyin'])('routes %s inbox replies to the originating conversation and records verified receipt', async channel => {
  const payload = {channel, appId:randomUUID(), environment:'test', displayName:'接待联调',mode:'inbox'}
  const create = await app.inject({method:'POST',url:adminBase,headers:headers(admin),payload})
  expect(create.statusCode,create.body).toBe(200)
  const row = create.json().data
  const path = `${adminBase}/${row.id}`
  async function action(name: string, version: number, extra = {}) {
    return app.inject({method:'POST',url:`${path}/${name}`,headers:headers(admin),payload:{version,...extra}})
  }
  expect((await action('enable',row.version)).statusCode).toBe(409)
  const verified = await action('verify',row.version)
  expect(verified.statusCode,verified.body).toBe(200)
  const enabled = await action('enable',verified.json().data.version)
  expect(enabled.statusCode).toBe(200)
  const entry = await app.inject({method:'GET',url:`/api/v1/reception/entry?channel=${channel}&appId=${payload.appId}&environment=test`})
  expect(entry.json().data).toMatchObject({available:true,mode:'inbox',channelAccountId:row.id})
  const message = {channelAccountId:row.id, content:'车辆咨询',requestId:randomUUID()}
  const send = () => app.inject({method:'POST',url:inbox,headers:headers(customer),payload:message})
  const started = await send()
  expect(started.statusCode,started.body).toBe(200)
  const id = started.json().data.id
  expect((await send()).json().data.id).toBe(id)
  const reply = {content:'可以预约',requestId:randomUUID()}
  const replyToCustomer = () => app.inject({method:'POST',url:`/api/admin/v1/conversations/${id}/replies`,headers:headers(admin),payload:reply})
  const answer = await replyToCustomer()
  expect(answer.statusCode,answer.body).toBe(200)
  expect((await replyToCustomer()).json().data.id).toBe(answer.json().data.id)
  const list = () => app.inject({method:'GET',url:`${inbox}?channelAccountId=${row.id}`,headers:headers(customer)})
  expect((await list()).json().data.items[0]).toMatchObject({source:channel,unreadCount:1})
  const detail = await app.inject({method:'GET',url:`${inbox}/${id}`,headers:headers(customer)})
  expect(detail.json().data.messages.map((m: {content:string})=>m.content)).toEqual(['车辆咨询','可以预约'])
  expect((await list()).json().data.items[0].unreadCount).toBe(0)
  const confirmed = await action('confirm-delivery',enabled.json().data.version,{messageId:answer.json().data.id})
  expect(confirmed.statusCode,confirmed.body).toBe(200)
  expect(confirmed.json().data.deliveredAt).toBeTruthy()
  expect((await action('disable',confirmed.json().data.version)).json().data.enabled).toBe(false)
  expect((await app.inject({method:'POST',url:`${inbox}/${id}/messages`,headers:headers(customer),payload:{content:'再咨询',requestId:randomUUID()}})).statusCode).toBe(409)
  expect((await app.inject({method:'GET',url:adminBase,headers:headers(customer)})).statusCode).toBe(403)
})

it('binds the configured WeChat callback, encrypted credentials and outbound reply to the same application', async () => {
  vi.stubEnv('RECEPTION_CREDENTIAL_KEY', randomBytes(32).toString('base64'))
  const secret = 'test-secret-' + randomUUID()
  const callbackToken = 'callback' + randomBytes(5).toString('hex')
  const appId = 'wx' + randomBytes(8).toString('hex')
  const post = (url:string,payload:object) => app.inject({method:'POST',url,headers:headers(admin),payload})
  const platform = vi.fn(async (uri: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(uri))
    if (url.pathname === '/cgi-bin/token') {
      expect(url.searchParams.get('secret')).toBe(secret)
      expect(url.searchParams.get('appid')).toBe(appId)
      return Response.json({access_token:'fixture-token'})
    }
    expect(url.pathname).toBe('/cgi-bin/message/custom/send')
    expect(JSON.parse(String(init?.body))).toMatchObject({touser:'fixture-open-id',text:{content:'客服回复'}})
    return Response.json({errcode:0})
  })
  vi.stubGlobal('fetch',platform)
  try {
    const created = await post(adminBase,{appId,channel:'wechat',environment:'test',displayName:'微信回调联调',mode:'native',appSecret:secret,callbackToken})
    expect(created.statusCode,created.body).toBe(200)
    expect(created.body).not.toContain(secret)
    expect(created.body).not.toContain(callbackToken)
    const row = created.json().data
    const stored = await app.prisma.receptionChannelAccount.findUniqueOrThrow({where:{id:row.id}})
    expect(stored.encryptedToken).toBeTruthy()
    expect(stored.encryptedAppSecret).not.toContain(secret)
    const path = `${adminBase}/${row.id}`
    const verified = await post(path+'/verify',{version:row.version})
    expect(verified.statusCode,verified.body).toBe(200)
    const timestamp = String(Math.floor(Date.now()/1000)), nonce = 'callback-contract'
    const signature = createHash('sha1').update([callbackToken,timestamp,nonce].sort().join('')).digest('hex')

    const callback = new URL(row.callbackUrl).pathname+'?'+new URLSearchParams({signature,timestamp,nonce})
    expect((await app.inject({method:'GET',url:callback+'&echostr=verified'})).body).toBe('verified')
    const enabled = await post(path+'/enable',{version:verified.json().data.version})
    expect(enabled.statusCode,enabled.body).toBe(200)
    const message = {MsgId:'9012345678901234567',MsgType:'text',FromUserName:'fixture-open-id',Content:'咨询车型'}
    for (let i=0;i<2;i++) expect((await app.inject({method:'POST',url:callback,payload:message})).body).toBe('success')
    const list = await app.inject({method:'GET',url:`/api/admin/v1/conversations?channelAccountId=${row.id}`,headers:headers(admin)})
    expect(list.json().data.conversations).toHaveLength(1)
    const conv = list.json().data.conversations[0]
    const detail = await app.inject({method:'GET',url:'/api/admin/v1/conversations/'+conv.id,headers:headers(admin)})
    expect(detail.json().data.messages).toHaveLength(1)
    const payload = {requestId:randomUUID(),content:'客服回复'}
    for(let i=0;i<2;i++) expect((await post(`/api/admin/v1/conversations/${conv.id}/replies`,payload)).json().data.sendStatus).toBe('sent')
    expect(platform.mock.calls.filter(([uri])=>String(uri).includes('/message/custom/send'))).toHaveLength(1)
  } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs() }
})

it.each([
  {channel:'alipay', platformProduct:'customer-window', platformAccount:'public-enterprise-id', expected:{alipayContact:{scene:'customer-window',tntInstId:'public-enterprise-id'}}},
  {channel:'douyin', platformProduct:'douyin_im', platformAccount:'public-staff-id', expected:{publicImId:'public-staff-id'}}
])('exposes only enabled $channel workbench launch parameters', async ({channel, platformProduct, platformAccount, expected}) => {
  const appId = randomUUID()
  const payload = {channel, appId, environment:'test', displayName:'平台接待测试', mode:'workbench', platformProduct, platformAccount}
  const create = await app.inject({method:'POST',url:adminBase,headers:headers(admin),payload})
  expect(create.statusCode,create.body).toBe(200)
  const row = create.json().data
  const entry = async () => (await app.inject({method:'GET',url:`/api/v1/reception/entry?channel=${channel}&appId=${appId}&environment=test`})).json().data
  expect(JSON.stringify(await entry())).not.toContain(platformAccount)
  const action = async (operation:string,version:number) => {
    const response = await app.inject({method:'POST',url:`${adminBase}/${row.id}/${operation}`,headers:headers(admin),payload:{version}})
    expect(response.statusCode,response.body).toBe(200)
    return response.json().data.version as number
  }
  const version = await action('enable',await action('verify',row.version))
  expect(await entry()).toMatchObject({available:true,mode:'workbench',...expected})
  await action('disable',version)
  expect(JSON.stringify(await entry())).not.toContain(platformAccount)
})