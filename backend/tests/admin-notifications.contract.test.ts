import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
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
  await assertIsolatedContractApp(app)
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
  it('微信平台员工预览模板后能从 PC 回读，撤权后旧凭证无法读取或发送', async () => {
    const role = { id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }
    const employee = await prisma.account.create({ data: { phone: '13900174621', passwordHash: await hashPassword('Passw0rd!'), nickname: '通知中心测试', userType: 'staff', staffScope: 'headquarters', roles: [role] } })
    const base = '/api/ops/v1/notifications'
    try {
      const token = await login(employee.phone)
      const headers = { authorization: `Bearer ${token}` }
      const createTemplate = () => app.inject({ method: 'POST', url: base + '/templates', headers, payload: { id: TEST_TEMPLATE_ID, channel: 'in_app', name: '微信模板', code: 'mobile_notice_fixture', type: 'general', title: '提醒', content: '请核对通知', reason: '隔离验收' } })
      const templateState = async () => ({
        template: await prisma.notificationTemplate.findUnique({ where: { id: TEST_TEMPLATE_ID } }),
        audits: await prisma.adminAuditLog.count({ where: { actorId: employee.id, module: 'notifications' } })
      })
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      const before = await templateState()
      expect(before.template).toBeNull()
      expect((await createTemplate()).statusCode).toBe(403)
      expect(await templateState()).toEqual(before)
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [role] } })
      const response = await createTemplate()
      expect(response.statusCode, response.body).toBe(200)
      const previewTemplate = () => app.inject({ method: 'POST', url: `${base}/templates/${TEST_TEMPLATE_ID}/preview`, headers, payload: { variables: {} } })
      const preview = await previewTemplate()
      expect(preview.statusCode).toBe(200)
      expect(preview.json().data.rendered.content).toBe('请核对通知')
      const pc = await app.inject({ url: '/api/admin/v1/notifications/templates', headers: { authorization: `Bearer ${adminToken}` } })
      expect(pc.json().data.templates).toEqual(expect.arrayContaining([expect.objectContaining({ id: TEST_TEMPLATE_ID, name: '微信模板' })]))
      const sent = await app.inject({ method: 'POST', url: base + '/messages/send', headers,
        payload: { templateId: TEST_TEMPLATE_ID, recipientAccountId: customerAccountId, channel: 'in_app', reason: '隔离站内通知' } })
      expect(sent.statusCode).toBe(200)
      const expected = { templateId: TEST_TEMPLATE_ID, recipientAccountId: customerAccountId, channel: 'in_app', title: '提醒', content: '请核对通知', status: 'sent' }
      expect(sent.json().data).toMatchObject(expected)
      const id = sent.json().data.id
      expect(await prisma.notificationMessage.findUniqueOrThrow({ where: { id } })).toMatchObject({ ...expected, sentAt: expect.any(Date) })
      const messages = await app.inject({ url: base + '/messages?status=sent&keyword=请核对通知', headers })
      expect(messages.statusCode).toBe(200)
      expect(messages.json().data.messages).toContainEqual(expect.objectContaining({ ...expected, id }))
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await previewTemplate()).statusCode).toBe(403)
      expect((await app.inject({ url: base + '/messages', headers })).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: base + '/messages/send', headers, payload: {} })).statusCode).toBe(403)
    } finally {
      await prisma.account.delete({ where: { id: employee.id } })
    }
  })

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

    const sentId = sendResponse.json().data.id
    const duplicate = await app.inject({ method: 'POST', url: `/api/admin/v1/notifications/messages/${sentId}/retry`, headers: { authorization: `Bearer ${adminToken}` }, payload: { reason: '核对已送达通知' } })
    expect(duplicate.statusCode).toBe(409)
    expect(await prisma.adminAuditLog.count({ where: { action: 'notifications.message.retry', targetId: sentId } })).toBe(0)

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
