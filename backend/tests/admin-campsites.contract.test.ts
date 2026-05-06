import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''

const CAMPSITE_ID = 'campsite_001'
const SITE_TYPE_ID = 'campsite_site_001'

async function login(phone: string, password = 'Passw0rd!') {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password
    }
  })

  expect(response.statusCode).toBe(200)
  const payload = response.json()
  expect(payload.code).toBe(0)
  return payload.data.token as string
}

async function resetCampsiteFixture() {
  await prisma.campsite.update({
    where: { id: CAMPSITE_ID },
    data: {
      name: '千岛湖房车营地',
      type: 'lake',
      address: '浙江省杭州市淳安县千岛湖镇环湖路 88 号',
      coverImage: 'https://example.com/campsite/qiandaohu-cover.jpg',
      images: [
        'https://example.com/campsite/qiandaohu-cover.jpg',
        'https://example.com/campsite/qiandaohu-gallery-1.jpg',
        'https://example.com/campsite/qiandaohu-gallery-2.jpg'
      ],
      tags: ['湖景', '烧烤', 'WiFi'],
      minPrice: 280_00,
      isHot: true,
      announcement: '周末与节假日车位紧张，请至少提前 2 天完成预订。',
      description: '湖畔营位支持房车驻扎与轻露营休闲，适合家庭周末和两天一夜短途出游。',
      descriptionHtml:
        '<p>营地坐落于千岛湖环湖路线旁，提供湖景房车营位、公共卫浴与夜间照明。</p><p>适合家庭、情侣和好友小团体短住露营。</p>',
      features: ['湖景', '烧烤区', 'WiFi覆盖', '24小时热水'],
      facilities: [
        { name: '淋浴间', icon: 'home' },
        { name: '公共卫浴', icon: 'map-fill' },
        { name: '烧烤台', icon: 'grid-fill' },
        { name: '停车位', icon: 'car' }
      ],
      checkInNotices: [
        '入住时间 14:00 后，离店时间 12:00 前。',
        '请携带有效身份证件办理入住。',
        '营地内严禁明火，烧烤请在指定区域进行。'
      ],
      cancellationPolicy: [
        {
          condition: '入住前 3 天以上取消',
          result: '全额退款'
        },
        {
          condition: '入住前 48 小时内取消',
          result: '扣除首晚营位费'
        }
      ],
      status: 'active'
    }
  })

  await prisma.campsiteSiteType.update({
    where: { id: SITE_TYPE_ID },
    data: {
      name: '湖景标准营位',
      description: '适合小型房车或帐篷，配备基础水电。',
      area: 50,
      capacity: 4,
      price: 280_00,
      totalStock: 8,
      sort: 1,
      status: 'active'
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await resetCampsiteFixture()
})

afterEach(async () => {
  await resetCampsiteFixture()
})

afterAll(async () => {
  await resetCampsiteFixture()
  await app.close()
})

describe('admin campsites contract', () => {
  it('lists campsite resources with status and stock summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/campsites?status=all&keyword=千岛湖',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: CAMPSITE_ID,
          name: '千岛湖房车营地',
          minPrice: 280,
          status: 'active',
          siteTypeCount: expect.any(Number),
          totalStock: expect.any(Number),
          bookingCount: expect.any(Number)
        })
      ])
    })
  })

  it('returns campsite detail and updates profile configuration', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        minPrice: 280,
        features: expect.arrayContaining(['湖景']),
        facilities: expect.arrayContaining([expect.objectContaining({ name: '淋浴间' })]),
        siteTypes: expect.arrayContaining([expect.objectContaining({ id: SITE_TYPE_ID, price: 280 })])
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/${CAMPSITE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        minPrice: 299,
        isHot: false,
        announcement: 'Admin updated announcement',
        tags: ['湖景', '亲子'],
        features: ['湖景', '轻露营'],
        facilities: [{ name: '补给站', icon: 'shop' }],
        checkInNotices: ['14:00 后入住'],
        cancellationPolicy: [{ condition: '入住前 24 小时取消', result: '人工审核退款' }]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        minPrice: 299,
        isHot: false,
        announcement: 'Admin updated announcement',
        tags: ['湖景', '亲子'],
        features: ['湖景', '轻露营'],
        facilities: [{ name: '补给站', icon: 'shop' }],
        checkInNotices: ['14:00 后入住'],
        cancellationPolicy: [{ condition: '入住前 24 小时取消', result: '人工审核退款' }]
      }
    })
  })

  it('updates campsite site type price, stock and sale status', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/campsites/site-types/${SITE_TYPE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        price: 360,
        totalStock: 9,
        status: 'inactive'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: CAMPSITE_ID,
        siteTypes: expect.arrayContaining([
          expect.objectContaining({
            id: SITE_TYPE_ID,
            price: 360,
            totalStock: 9,
            status: 'inactive'
          })
        ])
      }
    })
  })
})
