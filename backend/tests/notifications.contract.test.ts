import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { createNotificationMessage } from '../src/services/notification-service.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let customerAccountId = ''

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data.token as string
}

function notificationMessageDelegate() {
  return (prisma as unknown as {
    notificationMessage?: {
      deleteMany: (args?: unknown) => Promise<unknown>
    }
  }).notificationMessage
}

async function cleanupNotificationFixture() {
  await notificationMessageDelegate()?.deleteMany({
    where: {
      OR: [
        { recipientAccountId: customerAccountId },
        { title: { contains: 'Public contract notification' } },
        { storeId: 'store_hz_001', type: { in: ['new_order', 'payment_success'] } }
      ]
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()

  const customer = await prisma.account.findUnique({ where: { phone: '13800000000' } })
  if (!customer) {
    throw new Error('required seeded customer missing')
  }

  customerAccountId = customer.id
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await cleanupNotificationFixture()
})

afterEach(async () => {
  await cleanupNotificationFixture()
})

afterAll(async () => {
  await cleanupNotificationFixture()
  await app.close()
})

describe('notifications public contract', () => {
  it('sends, lists, reads, and counts user notifications', async () => {
    const sendResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/send',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        type: 'order',
        orderNo: 'DD-PUBLIC-001',
        userId: customerAccountId,
        title: 'Public contract notification',
        content: 'Order DD-PUBLIC-001 is ready'
      }
    })

    expect(sendResponse.statusCode).toBe(404)

    await createNotificationMessage(prisma, {
      recipientAccountId: customerAccountId,
      type: 'order',
      channel: 'in_app',
      title: 'Public contract notification',
      content: 'Order DD-PUBLIC-001 is ready',
      metadata: { orderNo: 'DD-PUBLIC-001' }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications?page=1&limit=10&type=order',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    const listPayload = listResponse.json()
    expect(listPayload).toMatchObject({
      code: 0,
      data: {
        notifications: [
          expect.objectContaining({
            title: 'Public contract notification',
            readAt: null
          })
        ],
        pagination: expect.objectContaining({
          current: 1,
          pageSize: 10
        })
      }
    })

    const unreadResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/unread-count',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(unreadResponse.statusCode).toBe(200)
    expect(unreadResponse.json()).toMatchObject({
      code: 0,
      data: {
        unreadCount: 1
      }
    })

    const notificationId = listPayload.data.notifications[0].id as string
    const readResponse = await app.inject({
      method: 'PUT',
      url: `/api/v1/notifications/${encodeURIComponent(notificationId)}/read`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(readResponse.statusCode).toBe(200)
    expect(readResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: notificationId,
        readAt: expect.any(String)
      }
    })

    const unreadAfterRead = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications/unread-count',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(unreadAfterRead.json()).toMatchObject({
      code: 0,
      data: {
        unreadCount: 0
      }
    })
  })

  it('does not allow customers to forge store notifications', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/notify-store',
      headers: {
        authorization: `Bearer ${customerToken}`
      },
      payload: {
        storeId: 'store_hz_001',
        orderNo: 'DD-STORE-001',
        type: 'new_order'
      }
    })

    expect(response.statusCode).toBe(404)
    const count = await prisma.notificationMessage.count({ where: { storeId: 'store_hz_001', type: 'new_order' } })
    expect(count).toBe(0)
  })
})
