import { afterEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { checkUnhealthyMapKeys, recordMapKeyFailure, tryTencentMapKeys } from '../src/services/map-key-pool.js'
import { createApp } from '../src/app.js'

afterEach(async () => {
  vi.unstubAllGlobals()
  await prisma.notificationMessage.deleteMany({ where: { type: 'map_key_alert' } })
  await prisma.mapKey.deleteMany()
})

describe('腾讯地图统一 Key 池', () => {
  it('失败后切换其他 Key，每个最多尝试一次；连续第五次失败后熔断', async () => {
    const first = await prisma.mapKey.create({ data: { name: '测试一', key: 'map-test-1', status: 'healthy' } })
    const second = await prisma.mapKey.create({ data: { name: '测试二', key: 'map-test-2', status: 'healthy' } })
    const attempted: string[] = []
    await expect(tryTencentMapKeys(prisma, async (key) => {
      attempted.push(key)
      throw new Error('网络错误')
    })).rejects.toThrow('地图服务暂不可用')
    expect(attempted).toHaveLength(2)
    expect(new Set(attempted).size).toBe(attempted.length)
    for (let count = 0; count < 4; count += 1) await recordMapKeyFailure(prisma, first.id, 'network')
    expect(await prisma.mapKey.findUnique({ where: { id: first.id } })).toMatchObject({ status: 'unhealthy', consecutiveFailures: 5 })
    expect(await prisma.mapKey.findUnique({ where: { id: second.id } })).toMatchObject({ status: 'healthy', consecutiveFailures: 1 })
  })

  it('异常 Key 满 30 分钟后使用真实地址解析检测，成功自动恢复', async () => {
    const row = await prisma.mapKey.create({ data: { name: '恢复测试', key: 'map-recover', status: 'unhealthy', consecutiveFailures: 5, lastCheckedAt: new Date(Date.now() - 31 * 60_000) } })
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: 0, result: { location: { lat: 39, lng: 116 } } })))
    await checkUnhealthyMapKeys(prisma, fetcher as typeof fetch)
    expect(fetcher).toHaveBeenCalledOnce()
    expect(await prisma.mapKey.findUnique({ where: { id: row.id } })).toMatchObject({ status: 'healthy', consecutiveFailures: 0 })
  })

  it('明确无效首次通知且同一故障去重，全部 Key 熔断时另发告警', async () => {
    const row = await prisma.mapKey.create({ data: { name: '告警测试', key: 'map-alert', status: 'healthy' } })
    await recordMapKeyFailure(prisma, row.id, 'invalid')
    const firstCount = await prisma.notificationMessage.count({ where: { type: 'map_key_alert' } })
    expect(firstCount).toBeGreaterThan(0)
    await recordMapKeyFailure(prisma, row.id, 'invalid')
    expect(await prisma.notificationMessage.count({ where: { type: 'map_key_alert' } })).toBe(firstCount)
    for (let count = 0; count < 3; count += 1) await recordMapKeyFailure(prisma, row.id, 'invalid')
    expect(await prisma.mapKey.findUnique({ where: { id: row.id } })).toMatchObject({ status: 'unhealthy', consecutiveFailures: 5 })
    const titles = (await prisma.notificationMessage.findMany({ where: { type: 'map_key_alert' }, select: { title: true } })).map((message) => message.title)
    expect(titles).toContain('腾讯地图全部 Key 不可用')
  })

  it('新增 Key 保存后立即实际检测，失败不进入健康池', async () => {
    const app = await createApp()
    await app.ready()
    try {
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { phone: '13900000000', password: 'Passw0rd!' } })
      expect(login.statusCode).toBe(200)
      const token = login.json().data.token as string
      const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: 120, message: '此Key调用已达到上限' })))
      vi.stubGlobal('fetch', fetcher)
      const response = await app.inject({ method: 'PUT', url: '/api/admin/v1/system/settings/map', headers: { authorization: `Bearer ${token}` }, payload: {
        config: { keys: [{ name: '新 Key', key: 'map-new-limited', enabled: true }] }, reason: '验证新 Key 状态'
      } })
      expect(response.statusCode).toBe(200)
      expect(fetcher).toHaveBeenCalledOnce()
      expect(await prisma.mapKey.findFirst({ where: { key: 'map-new-limited' } })).toMatchObject({ status: 'unhealthy', errorType: 'rate_limit' })
      expect(response.json().data.config.keys[0].key).toBe('[REDACTED]')
    } finally {
      await app.close()
    }
  })
})
