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
  it('validates template variables, filters failure reasons, and retries failed messages with audit logs', async () => {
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
        title: 'Order {{orderNo}}',
        content: 'Order {{orderNo}} for {{customerName}} is ready',
        active: true,
        reason: 'create template for validation'
      }
    })

    const validateResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/notifications/templates/validate',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        title: 'Order {{orderNo}}',
        content: 'Order {{orderNo}} for {{customerName}} is ready',
        metadata: {
          orderNo: 'DD-001',
          unused: true
        }
      }
    })

    expect(validateResponse.statusCode).toBe(200)
    expect(validateResponse.json()).toMatchObject({
      code: 0,
      data: {
        status: 'invalid',
        variables: ['orderNo', 'customerName'],
        missingVariables: ['customerName'],
        unusedMetadataKeys: ['unused'],
        preview: expect.objectContaining({
          title: 'Order DD-001',
          content: 'Order DD-001 for {{customerName}} is ready'
        })
      }
    })

    const failedMessage = await prisma.notificationMessage.create({
      data: {
        templateId: TEST_TEMPLATE_ID,
        recipientAccountId: customerAccountId,
        type: 'order',
        channel: 'in_app',
        title: 'Order {{orderNo}}',
        content: 'Order {{orderNo}} for {{customerName}} is ready',
        status: 'failed',
        metadata: {
          orderNo: 'DD-FAILED-001',
          failureReason: 'missing customerName',
          failureCode: 'MISSING_TEMPLATE_VARIABLE'
        }
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/notifications/messages?status=failed&failureReason=customerName&page=1&pageSize=10',
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        messages: [
          expect.objectContaining({
            id: failedMessage.id,
            status: 'failed',
            metadata: expect.objectContaining({
              failureReason: 'missing customerName'
            })
          })
        ]
      }
    })

    const retryResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/notifications/messages/${encodeURIComponent(failedMessage.id)}/retry`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        metadata: {
          orderNo: 'DD-FAILED-001',
          customerName: '王女士'
        },
        reason: 'retry after metadata fix'
      }
    })

    expect(retryResponse.statusCode).toBe(200)
    expect(retryResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: failedMessage.id,
        status: 'sent',
        title: 'Order DD-FAILED-001',
        content: 'Order DD-FAILED-001 for 王女士 is ready',
        metadata: expect.objectContaining({
          orderNo: 'DD-FAILED-001',
          customerName: '王女士'
        })
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'notifications',
        action: 'notifications.message.retry',
        targetType: 'notification_message',
        targetId: failedMessage.id
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      reason: 'retry after metadata fix'
    })
  })

  it('tracks delivery state machine fields (failureReason, retryCount, lastRetriedAt) across retries', async () => {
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
        title: 'Delivery {{orderNo}}',
        content: 'Delivery for {{customerName}}',
        active: true,
        reason: 'create template for delivery state machine test'
      }
    })

    const failedMessage = await prisma.notificationMessage.create({
      data: {
        templateId: TEST_TEMPLATE_ID,
        recipientAccountId: customerAccountId,
        type: 'order',
        channel: 'in_app',
        title: 'Delivery {{orderNo}}',
        content: 'Delivery for {{customerName}}',
        status: 'failed',
        failureReason: 'provider timeout',
        retryCount: 0,
        metadata: { orderNo: 'DD-SM-001' }
      }
    })

    // Verify initial state includes new fields in list response
    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/notifications/messages?status=failed&page=1&pageSize=10`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(listResponse.statusCode).toBe(200)
    const failedRecord = listResponse.json().data.messages.find((m: { id: string }) => m.id === failedMessage.id)
    expect(failedRecord).toMatchObject({
      id: failedMessage.id,
      status: 'failed',
      failureReason: 'provider timeout',
      retryCount: 0,
      lastRetriedAt: null
    })

    // Retry the message
    const retryResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/notifications/messages/${encodeURIComponent(failedMessage.id)}/retry`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        metadata: { orderNo: 'DD-SM-001', customerName: '李先生' },
        reason: 'retry delivery state machine test'
      }
    })

    expect(retryResponse.statusCode).toBe(200)
    const retried = retryResponse.json().data
    expect(retried).toMatchObject({
      id: failedMessage.id,
      status: 'sent',
      failureReason: null,
      retryCount: 1
    })
    expect(retried.lastRetriedAt).toBeTruthy()

    // Verify non-failed messages cannot be retried
    const doubleRetry = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/notifications/messages/${encodeURIComponent(failedMessage.id)}/retry`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        metadata: { orderNo: 'DD-SM-001', customerName: '李先生' },
        reason: 'should fail'
      }
    })
    expect(doubleRetry.statusCode).toBe(400)
  })

})
