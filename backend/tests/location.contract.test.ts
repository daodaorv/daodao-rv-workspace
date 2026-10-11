import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { createApp } from '../src/app.js'

describe('location contract', () => {
  const originalTencentKey = process.env.TENCENT_MAP_WEBSERVICE_KEY
  let originalSystemSettings: Array<{ category: string; value: unknown; updatedById: string | null }> = []

  async function restoreSystemSettingFixtures() {
    await prisma.systemConfig.deleteMany({
      where: {
        category: {
          in: ['map', 'payment', 'wechat', 'alipay', 'contract']
        }
      }
    })

    for (const record of originalSystemSettings) {
      await prisma.systemConfig.create({
        data: {
          category: record.category,
          value: record.value as any,
          updatedById: record.updatedById
        }
      })
    }
  }

  beforeAll(async () => {
    originalSystemSettings = await prisma.systemConfig.findMany({
      where: {
        category: {
          in: ['map', 'payment', 'wechat', 'alipay', 'contract']
        }
      },
      select: {
        category: true,
        value: true,
        updatedById: true
      }
    })
  })

  beforeEach(async () => {
    process.env.TENCENT_MAP_WEBSERVICE_KEY = 'test-map-key'
    await restoreSystemSettingFixtures()
    await prisma.systemConfig.deleteMany({
      where: { category: 'map' }
    })
  })

  afterEach(async () => {
    await restoreSystemSettingFixtures()
    if (originalTencentKey === undefined) {
      delete process.env.TENCENT_MAP_WEBSERVICE_KEY
    } else {
      process.env.TENCENT_MAP_WEBSERVICE_KEY = originalTencentKey
    }
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await restoreSystemSettingFixtures()
  })

  it('proxies reverse geocode requests through the Tencent backend proxy', async () => {
    await prisma.systemConfig.create({
      data: {
        category: 'map',
        value: {
          provider: 'tencent',
          geocodeEnabled: true,
          webServiceKey: 'test-map-key',
          javascriptApiKey: '',
          securityJsCode: '',
          regionHint: '中国',
          tencentSignatureEnabled: true,
          tencentWebServiceSk: 'test-sk'
        }
      }
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input))
      expect(url.origin + url.pathname).toBe('https://apis.map.qq.com/ws/geocoder/v1/')
      expect(url.searchParams.get('location')).toBe('30.25,120.16')
      expect(url.searchParams.get('key')).toBe('test-map-key')
      expect(url.searchParams.get('get_poi')).toBe('0')
      expect(url.searchParams.get('sig')).toBe('3d55d8163ca88e64e7e9b8819855aff8')

      return new Response(
        JSON.stringify({
          status: 0,
          message: 'query ok',
          result: { address: '浙江省杭州市西湖区西湖风景名胜区', formatted_addresses: { recommend: '浙江省杭州市西湖区西湖风景名胜区' }, address_component: { nation: '中国', province: '浙江省', city: '杭州市', district: '西湖区', street: '龙井路' } }
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const app = await createApp()
    await app.ready()

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/location/reverse-geocode?latitude=30.25&longitude=120.16'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
          status: 0,
          message: 'query ok',
          result: { address: '浙江省杭州市西湖区西湖风景名胜区', formatted_addresses: { recommend: '浙江省杭州市西湖区西湖风景名胜区' }, address_component: { nation: '中国', province: '浙江省', city: '杭州市', district: '西湖区', street: '龙井路' } }
      }
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await app.close()
  })

  it('proxies address geocode requests for admin store coordinate generation through Tencent', async () => {
    await prisma.systemConfig.create({
      data: {
        category: 'map',
        value: {
          provider: 'tencent',
          geocodeEnabled: true,
          webServiceKey: 'test-map-key',
          javascriptApiKey: '',
          securityJsCode: '',
          regionHint: '中国',
          tencentSignatureEnabled: true,
          tencentWebServiceSk: 'test-sk'
        }
      }
    })
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input))
      expect(url.origin + url.pathname).toBe('https://apis.map.qq.com/ws/geocoder/v1/')
      expect(url.searchParams.get('address')).toBe('浙江省杭州市西湖区文三路 123 号')
      expect(url.searchParams.get('region')).toBe('杭州')
      expect(url.searchParams.get('key')).toBe('test-map-key')
      expect(url.searchParams.get('sig')).toBe('b02c2fe7fdec8999b154d9e7a6f48dfa')

      return new Response(
        JSON.stringify({
          status: 0,
          message: 'query ok',
          result: { title: '浙江省杭州市西湖区文三路 123 号', location: { lat: 30.28291, lng: 120.12876 }, address_components: { province: '浙江省', city: '杭州市', district: '西湖区' } }
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )
    })
    vi.stubGlobal('fetch', fetchMock)

    const app = await createApp()
    await app.ready()

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/location/geocode?address=%E6%B5%99%E6%B1%9F%E7%9C%81%E6%9D%AD%E5%B7%9E%E5%B8%82%E8%A5%BF%E6%B9%96%E5%8C%BA%E6%96%87%E4%B8%89%E8%B7%AF%20123%20%E5%8F%B7&city=%E6%9D%AD%E5%B7%9E'
    })

    expect(response.statusCode).toBe(200)
      expect(response.json()).toMatchObject({
      code: 0,
      message: 'success',
      data: {
          status: 0,
          message: 'query ok',
        result: {
          title: '浙江省杭州市西湖区文三路 123 号',
          location: {
            lat: 30.28291,
            lng: 120.12876
          },
        }
      }
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await app.close()
  })
})
