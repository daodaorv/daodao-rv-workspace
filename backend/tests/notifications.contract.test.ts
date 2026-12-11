import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { scheduleRentalReturnSms, rentalReturnSmsTypes } from '../src/services/rental-return-sms-service.js'
import { createNotificationMessage, processNotificationMessage, runNotificationDeliveryCycle } from '../src/services/notification-service.js'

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
  it('schedules once per phase, sends only to the renter, and skips unconfigured or stale reminders', async () => {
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
      const schedule = (now: Date, returnTime = deadline) => prisma.$transaction(tx =>
        scheduleRentalReturnSms(tx, { ...order, returnTime }, now))
      await schedule(new Date(before.getTime() - 1))
      await schedule(before)
      const reminder = (await messages()).find(message => message.type === rentalReturnSmsTypes[0])!
      const overdue = (await messages()).find(message => message.type === rentalReturnSmsTypes[1])!
      expect(await messages()).toHaveLength(2)
      expect(reminder).toMatchObject({
        storeId: null, channel: 'sms', status: 'pending', metadata: { nextAttemptAt: before.toISOString() }
      })
      expect(overdue).toMatchObject({ status: 'pending', metadata: { nextAttemptAt: deadline.toISOString() } })
      await expect(processNotificationMessage(prisma, reminder.id, new Date(before.getTime() - 1))).resolves.toEqual({ status: 'pending' })
      const headers = { authorization: `Bearer ${customerToken}` }
      const unread = () => app.inject({ method: 'GET', url: '/api/v1/notifications/unread-count', headers })
      expect((await unread()).json().data.unreadCount).toBe(0)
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

      await expect(processNotificationMessage(prisma, overdue.id, deadline)).resolves.toEqual({ status: 'skipped' })
      expect(fetchMock).toHaveBeenCalledTimes(1)
      expect(await prisma.notificationMessage.findUnique({ where: { id: overdue.id } })).toMatchObject({
        status: 'skipped', sentAt: null, metadata: { failureReason: '对应还车短信模板未配置，已跳过发送' }
      })

      const extendedDeadline = new Date(deadline.getTime() + 60 * 60 * 1000)
      await prisma.order.update({ where: { id: order.id }, data: { returnTime: extendedDeadline } })
      await schedule(after, extendedDeadline)
      const extendedReminder = (await messages()).find(message =>
        message.channel === 'sms' && message.type === rentalReturnSmsTypes[0] && message.id !== reminder.id)!
      expect(extendedReminder).toMatchObject({ metadata: { nextAttemptAt: after.toISOString() } })
      expect(await processNotificationMessage(prisma, extendedReminder.id, extendedDeadline)).toEqual({ status: 'skipped' })
      await configure('', 'TEST-AFTER')

      const lateDeadline = new Date(extendedDeadline.getTime() + 60 * 60 * 1000)
      const latePickup = new Date(lateDeadline.getTime() + 1)
      await prisma.order.update({ where: { id: order.id }, data: { returnTime: lateDeadline } })
      await schedule(latePickup, lateDeadline)
      expect((await messages()).filter(message => message.channel === 'sms' && message.type === rentalReturnSmsTypes[0])).toHaveLength(2)
      const lateNotice = (await messages()).find(message => message.channel === 'sms' && message.status === 'pending')!
      expect(lateNotice).toMatchObject({ type: rentalReturnSmsTypes[1], metadata: { nextAttemptAt: latePickup.toISOString() } })

      const future = Array.from({ length: 26 }, (_, i) => ({
        id: `test-future-sms-${i}`, type: 'test', channel: 'sms', title: '测试', content: '测试',
        status: 'pending', createdAt: new Date('2020-01-01'), metadata: { nextAttemptAt: '2099-01-01T00:00:00.000Z' }
      }))
      await prisma.notificationMessage.createMany({ data: future })
      try {
        await runNotificationDeliveryCycle(prisma, latePickup)
        expect(await prisma.notificationMessage.count({ where: { id: { in: future.map(row => row.id) }, status: 'pending' } })).toBe(future.length)
      } finally {
        await prisma.notificationMessage.deleteMany({ where: { id: { in: future.map(row => row.id) } } })
      }
      expect(await prisma.notificationMessage.findUnique({ where: { id: lateNotice.id } })).toMatchObject({ status: 'sent' })
      // The delivery cycle drains the whole database queue, including other orders.
      const orderRequests = fetchMock.mock.calls.map((_, index) => request(index)).filter(params =>
        JSON.parse(params.get('TemplateParam') ?? '{}').order_sn === order.orderNo)
      expect(orderRequests).toHaveLength(2)
      expect(orderRequests[1].get('TemplateCode')).toBe('TEST-AFTER')
      expect(orderRequests[1].get('PhoneNumbers')).toBe(order.contactPhone)
      expect(JSON.parse(orderRequests[1].get('TemplateParam') ?? '')).toEqual({ order_sn: order.orderNo })

      const list = await app.inject({ method: 'GET', url: '/api/v1/notifications', headers })
      expect(list.statusCode).toBe(200)
      const visible = list.json().data.notifications
      expect(visible).toHaveLength(3)
      expect(visible).toEqual(expect.arrayContaining(
        rentalReturnSmsTypes.map(type => expect.objectContaining({ type, channel: 'in_app' }))
      ))
      expect((await unread()).json().data.unreadCount).toBe(3)
      const read = await app.inject({ method: 'PUT', url: `/api/v1/notifications/${visible[0].id}/read`, headers })
      expect(read.statusCode).toBe(200)
      expect((await unread()).json().data.unreadCount).toBe(2)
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

describe('外部通知投递结果', () => {
  it('使用各自的退款短信模板，并按微信实际响应记录投递结果', async () => {
    const where = { category: 'notification' }
    const previous = await prisma.systemConfig.findUnique({ where })
    const value = {
      smsEnabled: true, smsSignName: '测试签名', smsTemplateRefundFailed: 'FAILED',
      smsTemplateRefundProgress: 'PROGRESS', smsTemplateRefundSuccess: 'SUCCESS',
      wechatSubscribeEnabled: true, wechatSubscribeAppId: 'wx-delivery-test', wechatSubscribeTemplateOrderStatus: 'ORDER'
    }
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('WECHAT_MINIPROGRAM_APP_SECRET', 'test-secret')
    vi.stubEnv('ALIYUN_SMS_ACCESS_KEY_ID', 'test-key')
    vi.stubEnv('ALIYUN_SMS_ACCESS_KEY_SECRET', 'test-secret')
    try {
      await prisma.systemConfig.upsert({ where, create: { ...where, value }, update: { value } })
      for (const [type, expected] of Object.entries({ refund_failed: 'FAILED', refund_progress: 'PROGRESS', refund_success: 'SUCCESS' })) {
        const message = await createNotificationMessage(prisma, { recipientAccountId: customerAccountId, type, channel: 'sms', title: '测试', content: '测试', metadata: { phone: '13800000000' } })
        fetchMock.mockResolvedValueOnce(Response.json({ Code: 'OK' }))
        expect((await processNotificationMessage(prisma, message.id)).status).toBe('sent')
        expect(new URL(String(fetchMock.mock.lastCall?.[0])).searchParams.get('TemplateCode')).toBe(expected)
      }
      fetchMock.mockResolvedValueOnce(Response.json({ access_token: 'test-token' }))
      for (const [body, http, attempts, expected] of [
        ['', 200, 0, 'pending'], ['{}', 200, 4, 'failed'], ['null', 200, 0, 'pending'],
        ['{"errcode":"0"}', 200, 0, 'pending'], ['{"errcode":43101}', 200, 0, 'pending'],
        ['{"errcode":0}', 500, 0, 'pending'], ['{"errcode":0}', 200, 0, 'sent']
      ] as const) {
        const message = await createNotificationMessage(prisma, { recipientAccountId: customerAccountId, type: 'order_status', channel: 'wechat', title: '测试', content: '测试', metadata: { openid: 'test-openid', wechatData: { thing1: '测试' }, deliveryAttempts: attempts } })
        fetchMock.mockResolvedValueOnce(new Response(body, { status: http }))
        expect((await processNotificationMessage(prisma, message.id)).status).toBe(expected)
        expect(await prisma.notificationMessage.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({ status: expected, sentAt: expected === 'sent' ? expect.any(Date) : null, metadata: { deliveryAttempts: attempts + 1 } })
      }
    } finally {
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      if (previous && previous.value !== null) await prisma.systemConfig.update({ where, data: { value: previous.value } })
      else await prisma.systemConfig.deleteMany({ where })
    }
  })
})
