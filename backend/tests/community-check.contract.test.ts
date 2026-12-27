import { createCipheriv, createHash, randomBytes } from 'node:crypto'
import { afterAll, afterEach, beforeAll, describe, it, expect, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { runChecks } from '../src/services/community-check.js'
import { sealCredential } from '../src/services/reception-settings.js'
import { setupCommunityIdentity } from './fixtures/community-identity.js'
import { memoryOss } from './fixtures/oss-config-mock.js'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
const appId = 'wxCommunityTest',
  channelId = 'community-native-test',
  token = 'fixture-token',
  key = randomBytes(32)
let app: Awaited<ReturnType<typeof createApp>>,
  cleanup: () => Promise<void>,
  author: string,
  headers: { authorization: string },
  admin: { authorization: string }
const posts: string[] = [],
  sessions: string[] = []
let ticketUrl = '',
  serial = 0
const fake = vi.fn(async (url: URL | string, init?: RequestInit) => {
  const path = new URL(url).pathname
  if (path === '/cgi-bin/token') return Response.json({ access_token: 'fixture', expires_in: 3600 })
  const body = JSON.parse(String(init?.body))
  if (body.openid !== 'community-test-only' || body.version !== 2) throw Error('身份错误')
  if (path === '/wxa/msg_sec_check' && body.content.includes('超时')) throw new DOMException('超时', 'TimeoutError')
  if (path === '/wxa/msg_sec_check')
    return Response.json({
      errcode: 0,
      result: {
        suggest: body.content.includes('违规') ? 'risky' : body.content.includes('复核') ? 'review' : 'pass'
      }
    })
  if (path !== '/wxa/media_check_async' || body.media_type !== 2) throw Error('非预期渠道')
  const u = new URL(body.media_url)
  ticketUrl = u.pathname + u.search
  return Response.json({ errcode: 0, trace_id: 'trace-' + ++serial })
})
async function login(phone: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: { phone, password: 'Passw0rd!' }
  })
  return { authorization: 'Bearer ' + res.json().data.token }
}
beforeAll(async () => {
  cleanup = await setupCommunityIdentity()
  vi.stubGlobal('fetch', fake)
  vi.stubEnv('COMMUNITY_CHECK_ENABLED', 'true')
  vi.stubEnv('WECHAT_SECURE_APP_IDS', appId)
  vi.stubEnv('WECHAT_ENCODING_AES_KEY_' + appId, key.toString('base64').slice(0, 43))
  vi.stubEnv('COMMUNITY_CHECK_ORIGIN', 'https://check.example.test')
  vi.stubEnv('RECEPTION_CREDENTIAL_KEY', randomBytes(32).toString('base64'))
  await prisma.receptionChannelAccount.create({
    data: {
      id: channelId,
      channel: 'wechat',
      mode: 'native',
      environment: 'test',
      appId,
      displayName: '检测测试',
      enabled: true,
      encryptedToken: sealCredential(token, channelId + ':token'),
      callbackVerifiedAt: new Date()
    }
  })
  app = await createApp()
  await app.ready()
  headers = await login('13800000000')
  admin = await login('13900000000')
  author = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' } })).id
})
afterEach(async () => {
  await prisma.communityCheck.deleteMany({ where: { postId: { in: posts } } })
  await prisma.fileAssetReference.deleteMany({
    where: { ownerType: 'community_post', ownerId: { in: posts } }
  })
  await prisma.communityPost.deleteMany({ where: { id: { in: posts } } })
  await prisma.mediaPromotionJob.deleteMany({
    where: { ownerType: 'community_post', ownerId: { in: posts } }
  })
  await prisma.fileAsset.deleteMany({ where: { uploadSessionId: { in: sessions } } })
  await prisma.mediaUploadSession.deleteMany({ where: { id: { in: sessions } } })
  memoryOss.clear()
})
afterAll(async () => {
  await cleanup?.()
  await prisma.receptionChannelAccount.deleteMany({ where: { id: channelId } })
  await app?.close()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
const text = {
  type: 'GUIDE',
  title: '草稿',
  richContent: {
    schema: 'daodaorv.rich-content',
    version: 1,
    nodes: [{ type: 'text', text: '正文' }],
    assets: []
  }
}
async function submit(count = 0, title = '草稿', body = '正文', tags: string[] = []) {
  const imageAssetIds: string[] = []
  let uploadSessionId: string | undefined
  if (count) {
    const session = await prisma.mediaUploadSession.create({
      data: {
        domain: 'community',
        visibility: 'private',
        purpose: 'gallery',
        createdBy: author,
        expiresAt: new Date(Date.now() + 60000)
      }
    })
    uploadSessionId = session.id
    sessions.push(session.id)
    for (let i = 0; i < count; i++) {
      const objectKey = `private/draft/${session.id}/gallery/${i}.png`
      await memoryOss.put(objectKey, Buffer.from('image'), { headers: { 'x-oss-object-acl': 'private' } })
      imageAssetIds.push(
        (
          await prisma.fileAsset.create({
            data: {
              url: '',
              kind: 'draft-' + session.id,
              path: objectKey,
              objectKey,
              storageProvider: 'oss',
              uploadedBy: author,
              filename: i + '.png',
              mimeType: 'image/png',
              size: 5,
              uploadSessionId
            }
          })
        ).id
      )
    }
  }
  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/community/posts',
    headers,
    payload: { ...text, title, tags, richContent: { ...text.richContent, nodes: [{ type: 'text', text: body }] }, imageAssetIds, uploadSessionId }
  })
  expect(res.statusCode).toBe(200)
  const post = res.json().data
  posts.push(post.id)
  expect(post.status).toBe('PENDING')
  return post
}
function callback(trace: string, mode = 'ok') {
  const timestamp = String(Math.floor(Date.now() / 1000) - (mode === 'expired' ? 600 : 0)),
    nonce = 'nonce'
  const body = Buffer.from(
    JSON.stringify(
      mode === 'text'
        ? {
            MsgType: 'text',
            FromUserName: 'secure-test-sender',
            MsgId: '9007199254740993',
            Content: '客服咨询',
            CreateTime: Number(timestamp)
          }
        : {
            MsgType: 'event',
            Event: 'wxa_media_check',
            CreateTime: Number(timestamp),
            trace_id: trace,
            errcode: 0,
            result: { suggest: mode === 'risky' ? 'risky' : 'pass' }
          }
    )
  )
  const length = Buffer.alloc(4)
  length.writeUInt32BE(body.length)
  const plain = Buffer.concat([
    randomBytes(16),
    length,
    body,
    Buffer.from(mode === 'wrong-app' ? 'other' : appId)
  ])
  const pad = 32 - (plain.length % 32)
  const cipher = createCipheriv('aes-256-cbc', key, key.subarray(0, 16)).setAutoPadding(false)
  const Encrypt = Buffer.concat([
    cipher.update(Buffer.concat([plain, Buffer.alloc(pad, pad)])),
    cipher.final()
  ]).toString('base64')
  const msg_signature = createHash('sha1')
    .update([mode === 'bad' ? 'wrong' : token, timestamp, nonce, Encrypt].sort().join(''))
    .digest('hex')
  return {
    method: 'POST' as const,
    url:
      `/api/integrations/wechat/customer-message/${channelId}?` +
      new URLSearchParams({ timestamp, nonce, msg_signature }),
    payload: mode === 'plain' ? { MsgType: 'event' } : { Encrypt }
  }
}
const get = (id: string) => app.inject({ method: 'GET', url: '/api/v1/community/posts/' + id })
const remove = (id: string) =>
  app.inject({
    method: 'PATCH',
    url: '/api/admin/v1/community/posts/' + id + '/review',
    headers: admin,
    payload: { action: 'reject', remark: '下架' }
  })
describe('社区版本检测', () => {
  it.each([2498, 2499, 5000])('一字标题与 %i 字正文完整送检', async length => {
    const content = '文'.repeat(length)
    const post = await submit(0, '题', content)
    fake.mockClear()
    await runChecks(prisma)
    const parts = fake.mock.calls.filter(([url]) => String(url).includes('/msg_sec_check')).map(([, init]) => JSON.parse(String(init?.body)).content as string)
    expect(parts.join('')).toBe('题\n' + content)
    expect(parts.map(part => part.length)).toEqual(length === 2498 ? [2500] : length === 2499 ? [2500, 1] : [2500, 2500, 2])
    expect((await get(post.id)).statusCode).toBe(200)
  })
  it('不拆代理对，保留标题、正文、标签及分隔符', async () => {
    const body = '文'.repeat(2497) + '🚐尾'
    const post = await submit(0, '题', body, ['标签'])
    fake.mockClear()
    await runChecks(prisma)
    const parts = fake.mock.calls.filter(([url]) => String(url).includes('/msg_sec_check')).map(([, init]) => JSON.parse(String(init?.body)).content)
    expect(parts).toEqual(['题\n' + '文'.repeat(2497), '🚐尾\n标签'])
    expect((await get(post.id)).statusCode).toBe(200)
  })
  it.each([['违规', 'REJECTED'], ['超时', 'REVIEW'], ['复核', 'REVIEW']])('%s 在中段及末段均关闭公开', async (marker, expected) => {
    for (const offset of [2498, 4998]) {
      const post = await submit(0, '题', '文'.repeat(offset) + marker + '字'.repeat(4998 - offset))
      fake.mockClear()
      await runChecks(prisma)
      expect(fake.mock.calls.filter(([url]) => String(url).includes('/msg_sec_check'))).toHaveLength(offset === 2498 ? 2 : 3)
      expect((await prisma.communityPost.findUniqueOrThrow({ where: { id: post.id } })).checkStatus).toBe(expected)
      expect((await get(post.id)).statusCode).toBe(404)
    }
  })
  it('安全模式客服文本按渠道和消息编号去重', async () => {
    const req = callback('', 'text')
    for (let i = 0; i < 2; i++) expect((await app.inject(req)).statusCode).toBe(200)
    const channel = 'wechat:' + channelId
    expect(
      await prisma.conversationMessage.count({ where: { externalMessageId: channel + ':9007199254740993' } })
    ).toBe(1)
    const identity = await prisma.customerIdentity.findUniqueOrThrow({
      where: { channel_externalId: { channel, externalId: 'secure-test-sender' } }
    })
    await prisma.conversation.deleteMany({ where: { customerIdentityId: identity.id } })
    await prisma.customerIdentity.delete({ where: { id: identity.id } })
  })
  it('同应用身份、整组回调、验签、重放和撤下失效', async () => {
    const other = await login('13600000000')
    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/community/posts',
      headers: other,
      payload: text
    })
    expect(bad.statusCode).toBe(403)
    expect(bad.json().message).toContain('绑定')
    const p = await submit(2, '题', '文'.repeat(5000))
    const image = '/api' + p.images[0]
    expect((await get(p.id)).statusCode).toBe(404)
    expect((await app.inject(image)).statusCode).toBe(404)
    expect((await app.inject({ url: image, headers })).statusCode).toBe(200)
    await runChecks(prisma)
    const tasks = await prisma.communityCheck.findMany({ where: { postId: p.id, state: 'WAITING' } })
    expect(tasks).toHaveLength(2)
    expect((await app.inject(ticketUrl)).statusCode).toBe(200)
    expect((await app.inject(ticketUrl + '0')).statusCode).toBe(404)
    const a = tasks[0].traceId!,
      b = tasks[1].traceId!
    for (const mode of ['bad', 'wrong-app', 'expired', 'plain'])
      expect((await app.inject(callback(a, mode))).statusCode).toBe(401)
    const first = callback(a)
    for (const req of [first, first, callback('unknown')])
      expect((await app.inject(req)).statusCode).toBe(200)
    expect((await get(p.id)).statusCode).toBe(404)
    await app.inject(callback(b))
    expect((await get(p.id)).statusCode).toBe(200)
    expect((await app.inject(image)).headers['cache-control']).toContain('no-store')
    expect((await app.inject(ticketUrl)).statusCode).toBe(404)
    expect((await remove(p.id)).statusCode).toBe(200)
    await app.inject(callback(b))
    expect((await app.inject(image)).statusCode).toBe(404)
    expect((await get(p.id)).statusCode).toBe(404)
  })
  it('关闭检测或配置缺失时不发送、不放行，历史内容不能互动', async () => {
    const p = await submit()
    const before = fake.mock.calls.length
    vi.stubEnv('COMMUNITY_CHECK_ENABLED', 'false')
    try {
      await runChecks(prisma)
    } finally {
      vi.stubEnv('COMMUNITY_CHECK_ENABLED', 'true')
    }
    expect(fake.mock.calls.length).toBe(before)
    expect((await prisma.communityPost.findUniqueOrThrow({ where: { id: p.id } })).checkStatus).toBe('REVIEW')
    await prisma.communityPost.update({
      where: { id: p.id },
      data: { status: 'PUBLISHED', checkStatus: 'LEGACY', checkVersion: 0 }
    })
    expect((await get(p.id)).statusCode).toBe(404)
    for (const action of ['like', 'unlike', 'favorite', 'unfavorite'])
      expect(
        (await app.inject({ method: 'POST', headers, url: '/api/v1/community/posts/' + p.id + '/' + action }))
          .statusCode
      ).toBe(404)
  })
  it.each(['timeout', 'version', 'removed'])('迟到回调不能公开 %s', async (mode) => {
    const p = await submit(1)
    await runChecks(prisma)
    const job = await prisma.communityCheck.findFirstOrThrow({ where: { postId: p.id, state: 'WAITING' } })
    if (mode === 'timeout')
      await prisma.communityCheck.update({ where: { id: job.id }, data: { expiresAt: new Date(0) } })
    if (mode === 'version')
      await prisma.communityPost.update({ where: { id: p.id }, data: { checkVersion: 2 } })
    if (mode === 'removed') await remove(p.id)
    await app.inject(callback(job.traceId!))
    expect((await get(p.id)).statusCode).toBe(404)
  })
  it('图片风险结果终止其余任务，迟到通过无效', async () => {
    const p = await submit(2)
    await runChecks(prisma)
    const jobs = await prisma.communityCheck.findMany({ where: { postId: p.id, state: 'WAITING' } })
    await app.inject(callback(jobs[0].traceId!, 'risky'))
    await app.inject(callback(jobs[1].traceId!))
    expect((await prisma.communityPost.findUniqueOrThrow({ where: { id: p.id } })).status).toBe('REJECTED')
    expect((await get(p.id)).statusCode).toBe(404)
  })
  it('下架持有帖锁期间发起的读取、互动和举报均复核状态', async () => {
    const p = await submit()
    await runChecks(prisma)
    const url = '/api/v1/community/posts/' + p.id
    let reads: Promise<number[]> | undefined
    await prisma.$transaction(async (tx) => {
      await tx.communityPost.update({ where: { id: p.id }, data: { status: 'REJECTED' } })
      reads = Promise.all(
        [
          get(p.id),
          ...['like', 'favorite'].map((action) =>
            app.inject({ method: 'POST', headers, url: url + '/' + action })
          ),
          app.inject({
            method: 'POST',
            headers,
            url: '/api/v1/community/reports',
            payload: { targetType: 'post', targetId: p.id, reason: '举报' }
          })
        ].map(async (req) => (await req).statusCode)
      )
      await new Promise((resolve) => setTimeout(resolve, 80))
    })
    expect(await reads).toEqual([404, 404, 404, 404])
  })
  it('文本自动公开、复核和拒绝，隐藏父评论阻断回复', async () => {
    const post = await submit(),
      review = await submit(0, '复核'),
      reject = await submit(0, '违规')
    await runChecks(prisma)
    expect((await get(post.id)).statusCode).toBe(200)
    for (const p of [review, reject]) expect((await get(p.id)).statusCode).toBe(404)
    const url = '/api/v1/community/posts/' + post.id + '/comments'
    const create = (replyToId?: string) =>
      app.inject({ method: 'POST', url, headers, payload: { content: '评论', replyToId } })
    const root = (await create()).json().data
    expect(root.status).toBe('PENDING')
    await runChecks(prisma)
    const other = await login('13600000000')
    for (const replyToId of [undefined, root.id]) {
      const bad = await app.inject({
        method: 'POST',
        url,
        headers: other,
        payload: { content: '没有绑定', replyToId }
      })
      expect(bad.statusCode).toBe(403)
      expect(bad.json().message).toContain('绑定')
    }
    const reply = (await create(root.id)).json().data
    const blocked = await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/community/comments/' + reply.id + '/review',
      headers: admin,
      payload: { action: 'hide' }
    })
    expect(blocked.statusCode).toBe(409)
    await app.inject({
      method: 'PATCH',
      url: '/api/admin/v1/community/comments/' + root.id + '/review',
      headers: admin,
      payload: { action: 'hide' }
    })
    await runChecks(prisma)
    expect((await prisma.communityComment.findUniqueOrThrow({ where: { id: reply.id } })).checkStatus).toBe(
      'REVIEW'
    )
    expect((await app.inject(url)).json().data.list).toEqual([])
  })
})
