import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { queueRentalReturnSms, rentalReturnSmsTypes } from '../src/services/rental-return-sms-service.js'
import { createNotificationMessage, processNotificationMessage } from '../src/services/notification-service.js'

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
  if (!customerAccountId) return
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
  const databaseName = new URL(process.env.TEST_DATABASE_URL ?? 'mysql://localhost/').pathname.slice(1)
  expect(databaseName).toMatch(/^daodao_test_run_/)
  const identity = await app.inject({
    method: 'GET', url: '/ready/identity',
    headers: { 'x-isolated-test-token': process.env.ISOLATED_TEST_TOKEN ?? '' }
  })
  expect(identity.statusCode).toBe(200)
  expect(identity.json().data.databaseName).toBe(databaseName)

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


describe('rental return SMS contract', () => {
  it('queues once per due phase, sends only to the renter, and skips unconfigured or stale reminders', async () => {
    const deadline = new Date('2030-11-29T02:00:00.000Z')
    const before = new Date(deadline.getTime() - 24 * 60 * 60 * 1000)
    const after = new Date(deadline.getTime() + 1)
    const order = await prisma.order.create({ data: {
      orderNo: 'TEST-RETURN-SMS', accountId: customerAccountId, vehicleId: 'vehicle_001',
      pickupStoreId: 'store_hz_001', returnStoreId: 'store_hz_002', pickupTime: new Date('2030-11-25T02:00:00.000Z'),
      returnTime: deadline, status: 'in_use', totalAmount: 100, actualAmount: 100,
      contactName: '测试租客', contactPhone: '13900000001'
    } })
    const where = { category: 'notification' }
    const previous = await prisma.systemConfig.findUnique({ where })
    const configure = async (reminder: string, overdue: string) => {
      const value = {
        smsEnabled: true, smsSignName: '测试签名',
        smsTemplateOrderCreated: 'TEST-ORDER', smsTemplateReturnReminder: reminder,
        smsTemplateReturnNoticeReminder: overdue
      }
      await prisma.systemConfig.upsert({ where, create: { ...where, value }, update: { value } })
    }
    const messages = () => prisma.notificationMessage.findMany({
      where: { recipientAccountId: customerAccountId, type: { in: [...rentalReturnSmsTypes] } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
    })
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ Code: 'OK' }))
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('ALIYUN_SMS_ACCESS_KEY_ID', 'test-access-id')
    vi.stubEnv('ALIYUN_SMS_ACCESS_KEY_SECRET', 'test-access-secret')
    try {
      await configure('TEST-BEFORE', '')
      await queueRentalReturnSms(prisma, new Date(before.getTime() - 1))
      expect(await messages()).toHaveLength(0)
      await Promise.all([queueRentalReturnSms(prisma, before), queueRentalReturnSms(prisma, before)])
      const [reminder] = await messages()
      expect(await messages()).toHaveLength(1)
      expect(reminder).toMatchObject({ type: rentalReturnSmsTypes[0], storeId: null, channel: 'sms', status: 'pending' })

      await prisma.notificationMessage.update({ where: { id: reminder.id }, data: {
        metadata: { orderId: order.id, returnTime: deadline.toISOString(), phone: '13800000002', smsTemplateCode: 'TEST-WRONG' }
      } })
      const dispatches = await Promise.all([
        processNotificationMessage(prisma, reminder.id, before),
        processNotificationMessage(prisma, reminder.id, before)
      ])
      expect(dispatches.map(({ status }) => status)).toEqual(['sent', 'sent'])
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const request = (index: number) => new URL(String(fetchMock.mock.calls[index][0])).searchParams
      expect(request(0).get('TemplateCode')).toBe('TEST-BEFORE')
      expect(request(0).get('PhoneNumbers')).toBe(order.contactPhone)
      expect(JSON.parse(request(0).get('TemplateParam') ?? '')).toEqual({ order_sn: order.orderNo, end_date: '2030/11/29 10:00' })

      await queueRentalReturnSms(prisma, deadline)
      expect(await messages()).toHaveLength(1)
      await queueRentalReturnSms(prisma, after)
      const overdue = (await messages()).find(message => message.type === rentalReturnSmsTypes[1])!
      expect(overdue).toMatchObject({ storeId: null, channel: 'sms', status: 'pending' })
      expect(await processNotificationMessage(prisma, overdue.id, after)).toEqual({ status: 'skipped' })
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(await prisma.notificationMessage.findUnique({ where: { id: overdue.id } })).toMatchObject({
        status: 'skipped', sentAt: null, metadata: { failureReason: '对应还车短信模板未配置，已跳过发送' }
      })

      const extendedDeadline = new Date(deadline.getTime() + 60 * 60 * 1000)
      await prisma.order.update({ where: { id: order.id }, data: { returnTime: extendedDeadline } })
      await queueRentalReturnSms(prisma, after)
      const extendedReminder = (await messages()).find(message => message.type === rentalReturnSmsTypes[0] && message.id !== reminder.id)!
      expect(await processNotificationMessage(prisma, extendedReminder.id, extendedDeadline)).toEqual({ status: 'skipped' })
      await configure('', 'TEST-AFTER')
      const extendedAfter = new Date(extendedDeadline.getTime() + 1)
      await queueRentalReturnSms(prisma, extendedAfter)
      const extendedOverdue = (await messages()).find(message => message.type === rentalReturnSmsTypes[1] && message.id !== overdue.id)!
      expect(await processNotificationMessage(prisma, extendedOverdue.id, extendedAfter)).toEqual({ status: 'sent' })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(request(1).get('TemplateCode')).toBe('TEST-AFTER')
      expect(request(1).get('PhoneNumbers')).toBe(order.contactPhone)
      expect(JSON.parse(request(1).get('TemplateParam') ?? '')).toEqual({ order_sn: order.orderNo })

      const headers = { authorization: `Bearer ${customerToken}` }
      const list = await app.inject({ method: 'GET', url: `/api/v1/notifications?type=${rentalReturnSmsTypes[0]}`, headers })
      expect(list.statusCode).toBe(200)
      expect(list.json().data.notifications).toEqual([])
      const unread = await app.inject({ method: 'GET', url: '/api/v1/notifications/unread-count', headers })
      expect(unread.json().data.unreadCount).toBe(0)
      const read = await app.inject({ method: 'PUT', url: `/api/v1/notifications/${reminder.id}/read`, headers })
      expect(read.statusCode).toBe(404)
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      await prisma.order.delete({ where: { id: order.id } })
      if (previous && previous.value !== null) {
        await prisma.systemConfig.update({ where, data: { value: previous.value } })
      } else {
        await prisma.systemConfig.deleteMany({ where })
      }
    }
  })
})
