import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { hashPassword } from '../src/lib/auth.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''

const TEST_CATEGORY_ID = 'help_admin_contract_category'
const TEST_ARTICLE_ID = 'help_admin_contract_article'
const TEST_FEEDBACK_TICKET_ID = 'feedback_admin_contract_ticket'
const TEST_FEEDBACK_ORDER_ID = 'order_help_admin_contract'
const TEST_FEEDBACK_VEHICLE_ID = 'vehicle_help_admin_contract'
const TEST_FEEDBACK_AFTERSALE_ID = 'incident_help_admin_contract'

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

async function cleanupHelpFixture() {
  await prisma.adminAuditLog.deleteMany({ where: { targetId: TEST_FEEDBACK_TICKET_ID } })
  await prisma.userFeedbackTicket.deleteMany({ where: { id: TEST_FEEDBACK_TICKET_ID } })
  await prisma.orderIncidentReport.deleteMany({ where: { id: TEST_FEEDBACK_AFTERSALE_ID } })
  await prisma.order.deleteMany({ where: { id: TEST_FEEDBACK_ORDER_ID } })
  await prisma.vehicle.deleteMany({ where: { id: TEST_FEEDBACK_VEHICLE_ID } })
  await prisma.helpArticle.deleteMany({ where: { id: TEST_ARTICLE_ID } })
  await prisma.helpCategory.deleteMany({ where: { id: TEST_CATEGORY_ID } })
}

async function resetHelpFixture() {
  await cleanupHelpFixture()
  await prisma.helpCategory.create({
    data: {
      id: TEST_CATEGORY_ID,
      name: '合同与协议',
      icon: 'file-signature',
      sort: 88,
      active: true
    }
  })
  await prisma.helpArticle.create({
    data: {
      id: TEST_ARTICLE_ID,
      categoryId: TEST_CATEGORY_ID,
      title: '托管协议怎么查看？',
      summary: '说明托管协议的查看与更新位置。',
      richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>托管协议怎么查看？可以在帮助中心协议分类中查看。</p>' }], assets: [] },
      views: 3,
      helpful: 1,
      isHot: true,
      status: 'published',
      sort: 9
    }
  })

  const [customer, store] = await Promise.all([
    prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' }, select: { id: true } }),
    prisma.store.findFirstOrThrow({ select: { id: true } })
  ])
  await prisma.vehicle.create({
    data: {
      id: TEST_FEEDBACK_VEHICLE_ID,
      storeId: store.id,
      name: '客服闭环测试房车',
      brand: 'Daodao',
      model: 'Support 1',
      vehicleType: 'rv',
      status: 'available',
      seats: 4,
      beds: 2,
      transmission: 'automatic',
      fuelType: 'diesel',
      image: 'https://example.com/vehicle.png',
      images: ['https://example.com/vehicle.png'],
      features: ['support'],
      tags: ['客服']
    }
  })
  await prisma.order.create({
    data: {
      id: TEST_FEEDBACK_ORDER_ID,
      orderNo: 'DDRSUPPORT001',
      accountId: customer.id,
      vehicleId: TEST_FEEDBACK_VEHICLE_ID,
      pickupStoreId: store.id,
      returnStoreId: store.id,
      pickupTime: new Date('2026-05-11T02:00:00.000Z'),
      returnTime: new Date('2026-05-13T02:00:00.000Z'),
      status: 'confirmed',
      totalAmount: 176000,
      actualAmount: 176000,
      contactName: '客服闭环用户',
      contactPhone: '13800000000'
    }
  })
  await prisma.orderIncidentReport.create({
    data: {
      id: TEST_FEEDBACK_AFTERSALE_ID,
      orderId: TEST_FEEDBACK_ORDER_ID,
      reportNo: 'ASUPPORT001',
      reportType: 'service_complaint',
      description: '客服闭环测试售后单：用于客服模块关联售后记录',
      imageUrls: [],
      contactPhone: '13800000000',
      address: '客服闭环测试门店',
      status: 'reported'
    }
  })
  await prisma.userFeedbackTicket.create({
    data: {
      id: TEST_FEEDBACK_TICKET_ID,
      accountId: customer.id,
      source: 'miniprogram',
      category: 'order',
      title: '取车后需要客服协助',
      content: '用户咨询订单押金与车辆取还问题',
      contactPhone: '13800000000',
      images: ['https://example.com/ticket.png'],
      status: 'pending',
      priority: 'normal'
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await resetHelpFixture()
})

afterEach(async () => {
  await cleanupHelpFixture()
})

afterAll(async () => {
  await cleanupHelpFixture()
  await app.close()
})

describe('admin help article contract', () => {
  it('checks the active employee platform role again for each ops content request', async () => {
    const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
    const staff = await prisma.account.create({ data: {
      phone: '13900009491', passwordHash: await hashPassword('Passw0rd!'), nickname: '内容审核测试', userType: 'staff', staffScope: 'headquarters', roles
    } })
    try {
      const token = await login(staff.phone)
      const headers = { authorization: `Bearer ${token}` }
      const paths = ['help/articles', 'community/posts', 'community/comments', 'community/reports', 'ratings']
      for (const path of paths) {
        const response = await app.inject({ method: 'GET', url: `/api/ops/v1/${path}`, headers })
        expect(response.statusCode, path).toBe(200)
      }
      const draft = () => app.inject({ method: 'POST', url: '/api/v1/media-upload-sessions', headers, payload: { domain: 'help', purpose: 'detail' } })
      const session = await draft()
      expect(session.statusCode, session.body).toBe(200)
      await prisma.account.update({ where: { id: staff.id }, data: { roles: [] } })
      expect((await draft()).statusCode).toBe(403)
      expect((await app.inject({ method: 'POST', url: `/api/v1/media-upload-sessions/${session.json().data.sessionId}/assets`, headers })).statusCode).toBe(403)
      for (const path of paths) {
        const response = await app.inject({ method: 'GET', url: `/api/ops/v1/${path}`, headers })
        expect(response.statusCode, path).toBe(403)
      }
    } finally {
      await prisma.mediaUploadSession.deleteMany({ where: { createdBy: staff.id } })
      await prisma.account.delete({ where: { id: staff.id } })
    }
  })

  it('rejects unauthenticated and non-pc-admin access', async () => {
    const unauthenticated = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/help/articles'
    })
    expect(unauthenticated.statusCode).toBe(401)

    const nonAdmin = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/help/articles',
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(nonAdmin.statusCode).toBe(403)
    expect(nonAdmin.json()).toMatchObject({
      code: 403,
      message: '请使用员工账号'
    })
  })

  it('lists categories, articles and exposes article detail for pc admin', async () => {
    const categoriesResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/help/categories?status=active&keyword=合同',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(categoriesResponse.statusCode).toBe(200)
    expect(categoriesResponse.json()).toMatchObject({
      code: 0,
      data: {
        categories: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_CATEGORY_ID,
            name: '合同与协议',
            icon: 'file-signature',
            articleCount: 1,
            active: true
          })
        ])
      }
    })

    const articlesResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/help/articles?categoryId=${TEST_CATEGORY_ID}&status=published&keyword=托管&page=1&pageSize=10`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(articlesResponse.statusCode).toBe(200)
    expect(articlesResponse.json()).toMatchObject({
      code: 0,
      data: {
        articles: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_ARTICLE_ID,
            categoryId: TEST_CATEGORY_ID,
            categoryName: '合同与协议',
            title: '托管协议怎么查看？',
            status: 'published',
            isHot: true
          })
        ]),
        pagination: {
          current: 1,
          pageSize: 10,
          total: expect.any(Number),
          pages: expect.any(Number)
        }
      }
    })

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/help/articles/${TEST_ARTICLE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_ARTICLE_ID,
        richContent: expect.objectContaining({ schema: 'daodaorv.rich-content' })
      }
    })
  })

  it('updates article fields and keeps public v1 help endpoints aligned', async () => {
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/help/articles/${TEST_ARTICLE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        title: '托管协议在哪里维护？',
        summary: '后台维护后小程序帮助中心同步展示。',
        richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>托管协议在哪里维护？PC 管理端帮助文章页面维护。</p>' }], assets: [] },
        isHot: false,
        status: 'hidden',
        sort: 2
      }
    })
    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_ARTICLE_ID,
        title: '托管协议在哪里维护？',
        summary: '后台维护后小程序帮助中心同步展示。',
        isHot: false,
        status: 'hidden',
        sort: 2
      }
    })

    const hiddenPublicDetail = await app.inject({
      method: 'GET',
      url: `/api/v1/help/articles/${TEST_ARTICLE_ID}`
    })
    expect(hiddenPublicDetail.statusCode).toBe(404)

    const republishResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/help/articles/${TEST_ARTICLE_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'published',
        isHot: true
      }
    })
    expect(republishResponse.statusCode).toBe(200)

    const publicListResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/help/articles?categoryId=${TEST_CATEGORY_ID}&keyword=托管&page=1&pageSize=10`
    })
    expect(publicListResponse.statusCode).toBe(200)
    expect(publicListResponse.json()).toMatchObject({
      code: 0,
      data: {
        list: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_ARTICLE_ID,
            title: '托管协议在哪里维护？',
            categoryName: '合同与协议'
          })
        ])
      }
    })

    const helpfulBefore = republishResponse.json().data.helpful as number
    const helpfulResponse = await app.inject({
      method: 'POST',
      url: `/api/v1/help/articles/${TEST_ARTICLE_ID}/helpful`,
      headers: {
        authorization: `Bearer ${customerToken}`
      }
    })
    expect(helpfulResponse.statusCode).toBe(200)
    expect(helpfulResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_ARTICLE_ID,
        helpful: helpfulBefore + 1
      }
    })
  })

  it('updates categories and hides inactive categories from public v1 categories', async () => {
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/help/categories/${TEST_CATEGORY_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        name: '协议政策',
        icon: 'shield',
        sort: 2,
        active: false
      }
    })
    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_CATEGORY_ID,
        name: '协议政策',
        icon: 'shield',
        sort: 2,
        active: false
      }
    })

    const publicCategoriesResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/help/categories'
    })
    expect(publicCategoriesResponse.statusCode).toBe(200)
    const categoryIds = publicCategoriesResponse.json().data.map((item: { id: string }) => item.id)
    expect(categoryIds).not.toContain(TEST_CATEGORY_ID)
  })

  it('runs customer-service minimal loop with detail, records, links, sla and audit logs', async () => {
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/help/feedback?status=pending&page=1&pageSize=10',
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json()).toMatchObject({
      code: 0,
      data: {
        tickets: expect.arrayContaining([
          expect.objectContaining({
            id: TEST_FEEDBACK_TICKET_ID,
            status: 'pending',
            statusText: '待处理',
            priority: 'normal',
            tags: expect.any(Array),
            sla: expect.objectContaining({
              firstResponseDueAt: expect.any(String),
              overdue: expect.any(Boolean)
            })
          })
        ])
      }
    })

    const assignResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/help/feedback/${TEST_FEEDBACK_TICKET_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'processing',
        priority: 'high',
        assigneeId: 'admin_support_001',
        tags: ['押金', '取还车'],
        linkedOrderId: TEST_FEEDBACK_ORDER_ID,
        linkedVehicleId: TEST_FEEDBACK_VEHICLE_ID,
        linkedAftersaleId: TEST_FEEDBACK_AFTERSALE_ID,
        handleRemark: '已分派给客服处理'
      }
    })
    expect(assignResponse.statusCode).toBe(200)
    expect(assignResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_FEEDBACK_TICKET_ID,
        status: 'processing',
        statusText: '处理中',
        priority: 'high',
        assigneeId: 'admin_support_001',
        tags: ['押金', '取还车'],
        linkedOrder: expect.objectContaining({ id: TEST_FEEDBACK_ORDER_ID, orderNo: 'DDRSUPPORT001' }),
        linkedVehicle: expect.objectContaining({ id: TEST_FEEDBACK_VEHICLE_ID, name: '客服闭环测试房车' }),
        linkedAftersale: expect.objectContaining({ id: TEST_FEEDBACK_AFTERSALE_ID, incidentNo: 'ASUPPORT001' })
      }
    })

    const waitingResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/help/feedback/${TEST_FEEDBACK_TICKET_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'waiting_user',
        handleRemark: '已发送说明，等待用户补充照片'
      }
    })
    expect(waitingResponse.statusCode).toBe(200)
    expect(waitingResponse.json()).toMatchObject({
      data: {
        status: 'waiting_user',
        statusText: '待用户回复'
      }
    })

    const closeResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/help/feedback/${TEST_FEEDBACK_TICKET_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        status: 'closed',
        quickReplyId: 'deposit_explained',
        handleRemark: '用户确认问题已解决，关闭工单'
      }
    })
    expect(closeResponse.statusCode).toBe(200)

    const detailResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/help/feedback/${TEST_FEEDBACK_TICKET_ID}`,
      headers: {
        authorization: `Bearer ${adminToken}`
      }
    })
    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_FEEDBACK_TICKET_ID,
        status: 'closed',
        records: expect.arrayContaining([
          expect.objectContaining({ action: 'content.customer_service.assign', remark: '已分派给客服处理' }),
          expect.objectContaining({ action: 'content.customer_service.status_change', remark: '已发送说明，等待用户补充照片' }),
          expect.objectContaining({ action: 'content.customer_service.close', remark: '用户确认问题已解决，关闭工单' })
        ]),
        quickReplies: expect.arrayContaining([
          expect.objectContaining({ id: 'deposit_explained', title: expect.any(String), content: expect.any(String) })
        ])
      }
    })

    const auditLogs = await prisma.adminAuditLog.findMany({
      where: {
        targetType: 'user_feedback_ticket',
        targetId: TEST_FEEDBACK_TICKET_ID
      },
      orderBy: { createdAt: 'asc' }
    })
    expect(auditLogs.map((log) => log.action)).toEqual(expect.arrayContaining([
      'content.customer_service.assign',
      'content.customer_service.status_change',
      'content.customer_service.close'
    ]))
  })
})

