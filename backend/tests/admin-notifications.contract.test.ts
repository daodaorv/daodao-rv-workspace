import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''
let customerAccountId = ''

const TEST_TEMPLATE_ID = 'notification-template-contract'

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

function notificationTemplateDelegate() {
  return (prisma as unknown as {
    notificationTemplate?: {
      deleteMany: (args?: unknown) => Promise<unknown>
      findFirst: (args?: unknown) => Promise<unknown>
    }
  }).notificationTemplate
}

function notificationMessageDelegate() {
  return (prisma as unknown as {
    notificationMessage?: {
      deleteMany: (args?: unknown) => Promise<unknown>
      findFirst: (args?: unknown) => Promise<unknown>
    }
  }).notificationMessage
}

async function cleanupNotificationFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'notifications'
    }
  })
  await notificationMessageDelegate()?.deleteMany({
    where: {
      OR: [
        { recipientAccountId: customerAccountId },
        { templateId: TEST_TEMPLATE_ID },
        { title: { contains: 'Contract notification' } }
      ]
    }
  })
  await notificationTemplateDelegate()?.deleteMany({
    where: {
      OR: [
        { id: TEST_TEMPLATE_ID },
        { code: 'contract_notification' }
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
  adminToken = await login('13900000000')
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

describe('admin notifications contract', () => {
  it('rejects unauthenticated and non-pc-admin access', async () => {
    const unauthenticated = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/notifications/templates'
    })
    expect(unauthenticated.statusCode).toBe(401)

    const nonAdmin = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/notifications/templates',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(nonAdmin.statusCode).toBe(403)
  })

  it('lists seeded notification templates', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/notifications/templates',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        templates: expect.arrayContaining([
          expect.objectContaining({
            code: 'order_payment_success',
            type: 'payment_success',
            channel: 'in_app',
            active: true
          })
        ])
      }
    })
  })

  it('creates and updates notification templates with audit logs', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/notifications/templates',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        id: ` ${TEST_TEMPLATE_ID} `,
        code: ' contract_notification ',
        name: ' Contract notification ',
        type: ' order ',
        channel: ' in_app ',
        title: ' Contract notification title ',
        content: ' Contract notification content ',
        active: true,
        sort: '8',
        reason: ' create contract notification '
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_TEMPLATE_ID,
        code: 'contract_notification',
        name: 'Contract notification',
        sort: 8
      }
    })

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/notifications/templates/${encodeURIComponent(TEST_TEMPLATE_ID)}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        title: ' Updated contract notification ',
        active: false,
        reason: ' pause notification '
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_TEMPLATE_ID,
        title: 'Updated contract notification',
        active: false
      }
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        module: 'notifications',
        targetType: 'notification_template',
        targetId: TEST_TEMPLATE_ID
      },
      orderBy: { createdAt: 'asc' }
    })

    expect(auditLogs.map((log) => log.action)).toEqual([
      'notifications.template.create',
      'notifications.template.update'
    ])
  })

  it('sends and lists notification messages with audit logs', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/admin/v1/notifications/templates',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        id: TEST_TEMPLATE_ID,
        code: 'contract_notification',
        name: 'Contract notification',
        type: 'order',
        channel: 'in_app',
        title: 'Contract notification title',
        content: 'Order {{orderNo}} is ready',
        active: true,
        reason: 'create send template'
      }
    })

    const sendResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/notifications/messages/send',
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        templateId: TEST_TEMPLATE_ID,
        recipientAccountId: customerAccountId,
        metadata: {
          orderNo: 'DD-CONTRACT-001'
        },
        reason: 'manual contract notification'
      }
    })

    expect(sendResponse.statusCode).toBe(200)
    expect(sendResponse.json()).toMatchObject({
      code: 0,
      data: {
        templateId: TEST_TEMPLATE_ID,
        recipientAccountId: customerAccountId,
        title: 'Contract notification title',
        content: 'Order DD-CONTRACT-001 is ready',
        status: 'sent'
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/notifications/messages?type=order&status=sent&keyword=13800000000&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        messages: expect.arrayContaining([
          expect.objectContaining({
            templateId: TEST_TEMPLATE_ID,
            recipientAccountId: customerAccountId,
            type: 'order',
            status: 'sent',
            recipient: expect.objectContaining({
              phone: '13800000000'
            })
          })
        ]),
        pagination: expect.objectContaining({
          current: 1,
          pageSize: 10
        })
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'notifications',
        action: 'notifications.message.send',
        targetType: 'notification_message'
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      reason: 'manual contract notification'
    })
  })

  it('previews template variables and test-sends failures into message records', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/admin/v1/notifications/templates',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        id: TEST_TEMPLATE_ID,
        code: 'contract_notification',
        name: 'Contract notification',
        type: 'order',
        channel: 'in_app',
        title: '订单 {{orderNo}} 支付成功',
        content: '用户 {{userName}} 的订单 {{orderNo}} 已支付 {{amount}} 元，缺失 {{missingValue}}',
        active: true,
        reason: 'create preview template'
      }
    })

    const previewResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/notifications/templates/${encodeURIComponent(TEST_TEMPLATE_ID)}/preview`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        variables: {
          orderNo: 'DD-PREVIEW-001',
          userName: '张三',
          amount: 1888
        }
      }
    })

    expect(previewResponse.statusCode).toBe(200)
    expect(previewResponse.json()).toMatchObject({
      code: 0,
      data: {
        templateId: TEST_TEMPLATE_ID,
        version: 1,
        variables: [
          { key: 'orderNo', sampleValue: 'DD-PREVIEW-001', required: true, missing: false },
          { key: 'userName', sampleValue: '张三', required: true, missing: false },
          { key: 'amount', sampleValue: '1888', required: true, missing: false },
          { key: 'missingValue', sampleValue: '', required: true, missing: true }
        ],
        rendered: {
          title: '订单 DD-PREVIEW-001 支付成功',
          content: '用户 张三 的订单 DD-PREVIEW-001 已支付 1888 元，缺失 '
        }
      }
    })

    const failedTestSend = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/notifications/messages/test-send',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        templateId: TEST_TEMPLATE_ID,
        recipientAccountId: 'missing-account-id',
        variables: {
          orderNo: 'DD-FAIL-001'
        },
        reason: 'test missing recipient failure record'
      }
    })

    expect(failedTestSend.statusCode).toBe(200)
    expect(failedTestSend.json()).toMatchObject({
      code: 0,
      data: {
        templateId: TEST_TEMPLATE_ID,
        recipientAccountId: 'missing-account-id',
        status: 'failed',
        failureReason: 'recipient account not found',
        retryCount: 0,
        metadata: expect.objectContaining({
          testSend: true,
          variables: expect.objectContaining({
            orderNo: 'DD-FAIL-001'
          })
        })
      }
    })

    const recordsResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/notifications/messages?status=failed&keyword=recipient%20account%20not%20found&page=1&pageSize=10',
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(recordsResponse.statusCode).toBe(200)
    expect(recordsResponse.json()).toMatchObject({
      code: 0,
      data: {
        messages: expect.arrayContaining([
          expect.objectContaining({
            templateId: TEST_TEMPLATE_ID,
            status: 'failed',
            failureReason: 'recipient account not found'
          })
        ])
      }
    })

    const failedMessageId = failedTestSend.json().data.id as string
    const retryResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/notifications/messages/${encodeURIComponent(failedMessageId)}/retry`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        reason: 'confirm retry failure reason'
      }
    })

    expect(retryResponse.statusCode).toBe(200)
    expect(retryResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: failedMessageId,
        status: 'failed',
        failureReason: 'recipient account not found',
        retryCount: 1
      }
    })

    const auditActions = await prisma.adminAuditLog.findMany({
      where: {
        module: 'notifications',
        action: {
          in: ['notifications.template.preview', 'notifications.message.test_send', 'notifications.message.retry']
        }
      },
      orderBy: { createdAt: 'asc' }
    })
    expect(auditActions.map((log) => log.action)).toEqual([
      'notifications.template.preview',
      'notifications.message.test_send',
      'notifications.message.retry'
    ])
  })
})
