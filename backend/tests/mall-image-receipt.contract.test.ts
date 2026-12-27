import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))

it('本人单图回执在并发、满额、回执丢失和存储失败下只绑定一次，兼容无键上传', async () => {
  const app = await createApp()
  try {
    const name = new URL(process.env.TEST_DATABASE_URL!).pathname.slice(1)
    expect(name).toMatch(/^daodao_test_run_[a-f0-9]{24}$/)
    const identity = await app.inject({ url: '/ready/identity', headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN } })
    expect(identity.statusCode).toBe(200)
    expect(identity.json().data.databaseName).toBe(name)
    console.info('商城卖车图片写前核名', name)
    const phone = '13900000000'
    const account = await app.prisma.account.findUniqueOrThrow({ where: { phone } })
    const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone, password: 'Passw0rd!' } })
    const authorization = `Bearer ${login.json().data.token}`
    const create = (accountId: string) => app.prisma.vehicleSaleApplication.create({ data: { accountId, contact: {}, vehicleInfo: {} } })
    const application = await create(account.id)
    const other = await create(randomUUID())
    const send = (key: string | undefined, byte: number, id = application.id) => {
      const boundary = 'mall-receipt-test'
      const payload = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="vehicle.png"\r\nContent-Type: image/png\r\n\r\n`),
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, byte]), Buffer.from(`\r\n--${boundary}--\r\n`)])
      return app.inject({ method: 'POST', url: `/api/v1/mall/sell-applications/${id}/images`, payload,
        headers: { authorization, 'content-type': `multipart/form-data; boundary=${boundary}`, ...(key === undefined ? {} : { 'idempotency-key': key }) } })
    }
    const key = (i: number) => `mall-image-${i}`
    expect((await send(key(1), 1, other.id)).statusCode).toBe(404)
    const pair = await Promise.all([send(key(1), 1), send(key(1), 1)])
    expect(pair.map(r => r.statusCode)).toEqual([200, 200])
    expect(pair[0].json().data).toEqual(pair[1].json().data)
    expect(memoryOss.keys()).toHaveLength(1)
    expect((await send(key(1), 2)).statusCode).toBe(409)
    expect((await send('bad', 2)).statusCode).toBe(400)
    memoryOss.setFailure('put')
    expect((await send(key(2), 2)).statusCode).toBeGreaterThanOrEqual(500)
    expect((await send(key(1), 1)).json().data).toEqual(pair[0].json().data)
    memoryOss.clearFailure()
    const ids = [pair[0].json().data.assetId]
    for (let i = 2; i <= 20; i++) {
      const result = await send(key(i), i)
      expect(result.statusCode).toBe(200)
      ids.push(result.json().data.assetId)
      if (i === 10) expect((await send(key(i), i)).json().data.assetId).toBe(ids[i - 1])
    }
    for (const i of [1, 10, 20]) expect((await send(key(i), i)).json().data).toEqual({ applicationId: application.id, assetId: ids[i - 1] })
    expect((await send(key(20), 21)).statusCode).toBe(409)
    expect((await send(key(21), 21)).statusCode).toBe(400)
    expect((await send(undefined, 21)).statusCode).toBe(400)
    expect(memoryOss.keys()).toHaveLength(20)
    expect(new Set(ids).size).toBe(20)
    expect((await app.prisma.vehicleSaleApplication.findUniqueOrThrow({ where: { id: application.id } })).imageAssetIds).toEqual(ids)
    expect(await app.prisma.fileAssetReference.count({ where: { ownerId: application.id } })).toBe(20)
    expect(await app.prisma.fileAsset.count({ where: { kind: `mall-sell-application-${application.id}` } })).toBe(20)
    expect(await app.prisma.mallSellImageReceipt.count({ where: { applicationId: application.id } })).toBe(20)
    // 分别模拟绑定事务回滚，以及事务已成功但连接未交付提交结果。
    const uncertain = await create(account.id)
    const originalTransaction = app.prisma.$transaction
    for (const committed of [false, true]) {
      const original = originalTransaction.bind(app.prisma)
      let calls = 0
      const spy = vi.spyOn(app.prisma, '$transaction').mockImplementation((async (input: unknown, options?: unknown) => {
        if (++calls !== 2) return Reflect.apply(original, app.prisma, [input, options])
        if (committed) await Reflect.apply(original, app.prisma, [input, options])
        else await original(async tx => {
          if (typeof input === 'function') await input(tx)
          throw new Error('模拟绑定回滚')
        })
        throw new Error('模拟提交回执丢失')
      }) as typeof app.prisma.$transaction)
      try { expect((await send(key(1), 1, uncertain.id)).statusCode).toBe(500) } finally {
        spy.mockRestore()
        app.prisma.$transaction = originalTransaction
      }
      const expected = committed ? 1 : 0
      expect(memoryOss.keys()).toHaveLength(20 + expected)
      expect(await app.prisma.fileAsset.count({ where: { kind: 'mall-sell-application-' + uncertain.id } })).toBe(expected)
      expect(await app.prisma.fileAssetReference.count({ where: { ownerId: uncertain.id } })).toBe(expected)
      expect(await app.prisma.mallSellImageReceipt.count({ where: { applicationId: uncertain.id } })).toBe(expected)
    }
    expect((await send(key(1), 1, uncertain.id)).statusCode).toBe(200)
    expect(memoryOss.keys()).toHaveLength(21)
    const legacy = await create(account.id)
    expect((await send(undefined, 1, legacy.id)).statusCode).toBe(200)
    expect((await send(key(1), 1, legacy.id)).json().data.assetId).not.toBe(ids[0])
  } finally { memoryOss.clear(); await app.close() }
}, 30000)
