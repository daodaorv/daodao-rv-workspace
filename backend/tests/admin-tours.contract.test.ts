import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''

const TOUR_ID = 'tour_001'
const BATCH_ID = 'tour_batch_001'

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

async function resetTourFixture() {
  await prisma.tour.update({
    where: { id: TOUR_ID },
    data: {
      title: 'Daocheng Yading RV Deep Tour',
      coverImage: 'https://example.com/tour/daocheng-cover.jpg',
      images: [
        'https://example.com/tour/daocheng-cover.jpg',
        'https://example.com/tour/daocheng-gallery-1.jpg',
        'https://example.com/tour/daocheng-gallery-2.jpg'
      ],
      tags: ['highland-view', 'photography', 'tibetan-culture'],
      days: 7,
      minPeople: 5,
      maxPeople: 12,
      destination: 'Sichuan / Daocheng Yading',
      pricePerPerson: 4980_00,
      childPrice: 2490_00,
      isHot: true,
      announcement: 'Peak season from June to August. Prepare warm layers and altitude medicine in advance.',
      itinerary: [
        {
          title: 'Chengdu Assembly',
          content: 'Meet in Chengdu, collect the trip kit, and join the route briefing before hotel check-in.',
          highlights: ['team-briefing', 'equipment-check']
        }
      ],
      priceIncludes: ['rv-usage', '6-night-stay', 'tour-leader', 'first-ticket'],
      priceExcludes: ['round-trip-flight', 'lunch-and-dinner', 'personal-expense'],
      bookingNotices: [
        'This route departs after the minimum group size is reached.',
        'Highland travel requires self-assessment and basic altitude preparation.'
      ],
      cancellationPolicy: [
        {
          condition: 'Cancel 7+ days before departure',
          result: 'Full refund'
        },
        {
          condition: 'Cancel within 72 hours',
          result: '30 percent charge'
        }
      ],
      sort: 1,
      status: 'active'
    }
  })

  await prisma.tourBatch.update({
    where: { id: BATCH_ID },
    data: {
      departureDate: new Date('2026-06-18T09:00:00.000Z'),
      status: 'recruiting',
      currentPeople: 6,
      maxPeople: 12
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
})

beforeEach(async () => {
  await resetTourFixture()
})

afterEach(async () => {
  await resetTourFixture()
})

afterAll(async () => {
  await resetTourFixture()
  await app.close()
})

describe('admin tours contract', () => {
  it('lists tour resources with route and batch summaries', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/tours?status=all&keyword=Daocheng',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: expect.arrayContaining([
        expect.objectContaining({
          id: TOUR_ID,
          title: 'Daocheng Yading RV Deep Tour',
          destination: 'Sichuan / Daocheng Yading',
          minPrice: 4980,
          childPrice: 2490,
          status: 'active',
          batchCount: expect.any(Number),
          activeBatchCount: expect.any(Number),
          bookingCount: expect.any(Number)
        })
      ])
    })
  })

  it('returns tour detail and updates route configuration', async () => {
    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/tours/${TOUR_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        pricePerPerson: 4980,
        tags: expect.arrayContaining(['highland-view']),
        priceIncludes: expect.arrayContaining(['rv-usage']),
        cancellationPolicy: expect.arrayContaining([
          expect.objectContaining({
            condition: 'Cancel 7+ days before departure'
          })
        ]),
        batches: expect.arrayContaining([
          expect.objectContaining({
            id: BATCH_ID,
            currentPeople: 6,
            maxPeople: 12
          })
        ])
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/${TOUR_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        pricePerPerson: 5199,
        childPrice: 2599,
        minPeople: 4,
        maxPeople: 11,
        isHot: false,
        status: 'inactive',
        announcement: 'Admin updated tour announcement',
        tags: ['admin-tour', 'photography'],
        priceIncludes: ['updated include'],
        priceExcludes: ['updated exclude'],
        bookingNotices: ['updated booking notice'],
        cancellationPolicy: [{ condition: 'Before departure 24h', result: 'Manual refund review' }]
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        pricePerPerson: 5199,
        childPrice: 2599,
        minPeople: 4,
        maxPeople: 11,
        isHot: false,
        status: 'inactive',
        announcement: 'Admin updated tour announcement',
        tags: ['admin-tour', 'photography'],
        priceIncludes: ['updated include'],
        priceExcludes: ['updated exclude'],
        bookingNotices: ['updated booking notice'],
        cancellationPolicy: [{ condition: 'Before departure 24h', result: 'Manual refund review' }]
      }
    })
  })

  it('updates tour batch status and capacity with current people guard', async () => {
    const response = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/batches/${BATCH_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        departureDate: '2026-06-19',
        status: 'confirmed',
        maxPeople: 13
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        id: TOUR_ID,
        batches: expect.arrayContaining([
          expect.objectContaining({
            id: BATCH_ID,
            departureDate: '2026-06-19',
            status: 'confirmed',
            currentPeople: 6,
            maxPeople: 13
          })
        ])
      }
    })

    const invalidResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/tours/batches/${BATCH_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        maxPeople: 5
      }
    })

    expect(invalidResponse.statusCode).toBe(400)
    expect(invalidResponse.json()).toMatchObject({
      code: 400,
      message: 'maxPeople cannot be lower than currentPeople'
    })
  })
})
