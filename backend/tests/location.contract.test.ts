import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { createApp } from '../src/app.js'

describe('location contract', () => {
  const originalAmapKey = process.env.AMAP_WEBSERVICE_KEY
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
    process.env.AMAP_WEBSERVICE_KEY = 'test-map-key'
    await restoreSystemSettingFixtures()
    await prisma.systemConfig.deleteMany({
      where: { category: 'map' }
    })
  })

  afterEach(async () => {
    await restoreSystemSettingFixtures()
    if (originalAmapKey === undefined) {
      delete process.env.AMAP_WEBSERVICE_KEY
    } else {
      process.env.AMAP_WEBSERVICE_KEY = originalAmapKey
    }
    vi.unstubAllGlobals()
  })

  afterAll(async () => {
    await restoreSystemSettingFixtures()
  })

  it('proxies reverse geocode requests through the amap backend proxy', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input))
      expect(url.origin + url.pathname).toBe('https://restapi.amap.com/v3/geocode/regeo')
      expect(url.searchParams.get('location')).toBe('120.16,30.25')
      expect(url.searchParams.get('key')).toBe('test-map-key')
      expect(url.searchParams.get('extensions')).toBe('base')
      expect(url.searchParams.get('radius')).toBe('0')

      return new Response(
        JSON.stringify({
          status: '1',
          info: 'OK',
          regeocode: {
            formatted_address: '浙江省杭州市西湖区西湖风景名胜区',
            addressComponent: {
              country: '中国',
              province: '浙江省',
              city: '杭州市',
              district: '西湖区',
              township: '龙井街道',
              adcode: '330106',
              citycode: '0571',
              streetNumber: {
                street: '龙井路',
                number: '1号'
              }
            }
          }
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
        message: 'OK',
        result: {
          address: '浙江省杭州市西湖区西湖风景名胜区',
          formatted_addresses: {
            recommend: '浙江省杭州市西湖区西湖风景名胜区 西湖区'
          },
          address_component: {
            province: '浙江省',
            city: '杭州市',
            district: '西湖区',
            street: '龙井路'
          }
        }
      }
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await app.close()
  })

  it('proxies address geocode requests for admin store coordinate generation through amap', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input))
      expect(url.origin + url.pathname).toBe('https://restapi.amap.com/v3/geocode/geo')
      expect(url.searchParams.get('address')).toBe('浙江省杭州市西湖区文三路 123 号')
      expect(url.searchParams.get('city')).toBe('杭州')
      expect(url.searchParams.get('key')).toBe('test-map-key')

      return new Response(
        JSON.stringify({
          status: '1',
          info: 'OK',
          geocodes: [
            {
              formatted_address: '浙江省杭州市西湖区文三路 123 号',
              location: '120.12876,30.28291',
              province: '浙江省',
              city: '杭州市',
              district: '西湖区',
              adcode: '330106',
              citycode: '0571'
            }
          ]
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
        message: 'OK',
        result: {
          title: '浙江省杭州市西湖区文三路 123 号',
          location: {
            lat: 30.28291,
            lng: 120.12876
          },
          ad_info: {
            province: '浙江省',
            city: '杭州市',
            district: '西湖区',
            adcode: '330106',
            city_code: '0571'
          }
        }
      }
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    await app.close()
  })
})
