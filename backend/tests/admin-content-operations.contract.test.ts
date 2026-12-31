import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { resolveAdminActionCode } from '../src/routes/admin-action-permissions.js'

let app: Awaited<ReturnType<typeof createApp>>
let staffToken = ''
let staffId = ''
let adminToken = ''
let customerToken = ''
let customerAccountId = ''
let adminAccountId = ''
let originalPcAdminPermissions: unknown = null

const TEST_POST_ID = 'post_admin_content_ops_contract'
const TEST_TOPIC_NAME = '自驾攻略'
const TEST_HELP_CATEGORY_ID = 'help_category_content_ops_contract'
const TEST_HELP_ARTICLE_ID = 'help_article_content_ops_contract'
const TEST_AGREEMENT_TYPE = 'user_agreement'
const TEST_AGREEMENT_VERSION = '2026.05.10'
const TEST_DECORATION_PAGE_KEY = 'home_content_ops_contract'
const TEST_CONTENT_UPLOAD_FILENAME = 'content-page-upload-contract.png'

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

async function ignoreMissingTable(operation: Promise<unknown>) {
  await operation.catch(() => undefined)
}

async function ensurePcAdminContentDecorationPermission() {
  const existing = await prisma.adminRolePermission.findUnique({ where: { roleCode: 'pc_admin' } })
  originalPcAdminPermissions = existing?.permissions ?? null
  const current = Array.isArray(existing?.permissions)
    ? existing.permissions.filter((item): item is string => typeof item === 'string')
    : []
  const permissions = Array.from(new Set([...current, 'content.page_decoration.manage', 'community.operations.manage']))

  await prisma.adminRolePermission.upsert({
    where: { roleCode: 'pc_admin' },
    update: {
      roleName: 'PC管理员',
      roleType: 'admin',
      permissions
    },
    create: {
      roleCode: 'pc_admin',
      roleName: 'PC管理员',
      roleType: 'admin',
      permissions
    }
  })
}

async function cleanupContentOperationsFixture() {
  await prisma.fileAsset.deleteMany({
    where: {
      kind: 'content-pages',
      filename: TEST_CONTENT_UPLOAD_FILENAME
    }
  })
  await prisma.adminAuditLog.deleteMany({
    where: {
      targetType: 'content_page',
      targetId: TEST_DECORATION_PAGE_KEY
    }
  })
  await ignoreMissingTable(
    prisma.$executeRawUnsafe("DELETE FROM `ContentPagePublication` WHERE `pageKey` = ?", TEST_DECORATION_PAGE_KEY)
  )
  await ignoreMissingTable(
    prisma.$executeRawUnsafe("DELETE FROM `ContentPageVersion` WHERE `pageKey` = ?", TEST_DECORATION_PAGE_KEY)
  )
  await ignoreMissingTable(
    prisma.$executeRawUnsafe("DELETE FROM `ContentPageBlock` WHERE `pageKey` = ?", TEST_DECORATION_PAGE_KEY)
  )
  await ignoreMissingTable(
    prisma.$executeRawUnsafe("DELETE FROM `ContentPage` WHERE `key` = ?", TEST_DECORATION_PAGE_KEY)
  )
  await ignoreMissingTable(
    prisma.$executeRawUnsafe(
      "DELETE FROM `UserFeedbackTicket` WHERE `title` LIKE ? OR `content` LIKE ?", '%content ops contract%', '%content ops contract%'
    )
  )
  await ignoreMissingTable(
    prisma.$executeRawUnsafe(
      "DELETE FROM `AgreementVersion` WHERE `type` = ? AND `version` = ?", TEST_AGREEMENT_TYPE, TEST_AGREEMENT_VERSION
    )
  )
  await ignoreMissingTable(
    prisma.$executeRawUnsafe("DELETE FROM `CommunityRecommendation` WHERE `postId` = ?", TEST_POST_ID)
  )
  await ignoreMissingTable(
    prisma.$executeRawUnsafe("DELETE FROM `CommunityTopic` WHERE `name` = ?", TEST_TOPIC_NAME)
  )
  await prisma.helpArticle.deleteMany({ where: { id: TEST_HELP_ARTICLE_ID } })
  await prisma.helpCategory.deleteMany({ where: { id: TEST_HELP_CATEGORY_ID } })
  await prisma.communityPostFavorite.deleteMany({ where: { postId: TEST_POST_ID } })
  await prisma.communityPostLike.deleteMany({ where: { postId: TEST_POST_ID } })
  await prisma.communityComment.deleteMany({ where: { postId: TEST_POST_ID } })
  await prisma.communityPost.deleteMany({ where: { id: TEST_POST_ID } })
}

async function resetContentOperationsFixture() {
  await cleanupContentOperationsFixture()

  await prisma.helpCategory.create({
    data: {
      id: TEST_HELP_CATEGORY_ID,
      name: '内容运营契约',
      icon: 'file-text',
      sort: 99,
      active: true
    }
  })

  await prisma.communityPost.create({
    data: {
      id: TEST_POST_ID,
      authorId: customerAccountId,
      type: 'GUIDE',
      status: 'PUBLISHED',checkStatus:'PASSED',checkVersion:1,
      title: 'admin content ops community post',
      richContent: 'admin content ops contract community content',
      images: [],
      tags: [TEST_TOPIC_NAME, 'contract'],
      location: '杭州',
      viewCount: 8,
      likeCount: 2,
      commentCount: 0,
      favoriteCount: 1,
      isFeatured: false
    }
  })
}

beforeAll(async () => {
  app = await createApp()
  await app.ready()
  await assertIsolatedContractApp(app)

  const [customer, admin] = await Promise.all([
    prisma.account.findUnique({ where: { phone: '13800000000' } }),
    prisma.account.findUnique({ where: { phone: '13900000000' } })
  ])
  if (!customer || !admin) {
    throw new Error('required seeded customer or admin account missing')
  }
  customerAccountId = customer.id
  adminAccountId = admin.id

  const roles = [{ id: 1, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
  const staff = await prisma.account.create({ data: { phone: '13900009497', passwordHash: admin.passwordHash, nickname: '页面装修验收', userType: 'staff', staffScope: 'headquarters', roles } })
  staffId = staff.id
  staffToken = await login(staff.phone)
  await ensurePcAdminContentDecorationPermission()

  adminToken = await login('13900000000')
  customerToken = await login('13800000000')
})

beforeEach(async () => {
  await resetContentOperationsFixture()
})

afterEach(async () => {
  await cleanupContentOperationsFixture()
})

afterAll(async () => {
  await cleanupContentOperationsFixture()
  if (originalPcAdminPermissions !== null) {
    await prisma.adminRolePermission.update({
      where: { roleCode: 'pc_admin' },
      data: { permissions: originalPcAdminPermissions as any }
    })
  }
  if (staffId) {
    await prisma.session.deleteMany({ where: { accountId: staffId } })
    await prisma.account.delete({ where: { id: staffId } })
  }
  await app.close()
})

describe('admin content page decoration contracts', () => {
  it('recreates the managed hosting decoration after seed cleanup in the same app process', async () => {
    const warmupResponse = await app.inject({
      method: 'GET',
      url: '/api/v1/content/pages/hosting'
    })
    expect(warmupResponse.statusCode).toBe(200)

    await ignoreMissingTable(
      prisma.$executeRawUnsafe("DELETE FROM `ContentPagePublication` WHERE `pageKey` = ?", 'hosting')
    )
    await ignoreMissingTable(
      prisma.$executeRawUnsafe("DELETE FROM `ContentPageVersion` WHERE `pageKey` = ?", 'hosting')
    )
    await ignoreMissingTable(
      prisma.$executeRawUnsafe("DELETE FROM `ContentPageBlock` WHERE `pageKey` = ?", 'hosting')
    )
    await ignoreMissingTable(
      prisma.$executeRawUnsafe("DELETE FROM `ContentPage` WHERE `key` = ?", 'hosting')
    )

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/content/pages/hosting'
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        pageKey: 'hosting',
        blocks: expect.arrayContaining([
          expect.objectContaining({ id: 'hosting-notice-1', type: 'notice' }),
          expect.objectContaining({ id: 'hosting-empty-state', type: 'empty_state' })
        ])
      }
    })
  })

  it.each(['admin', 'ops'])('keeps draft preview publish and rollback in a real api loop with audit logs (%s)', async prefix => {
    const token = prefix === 'ops' ? staffToken : adminToken
    const customerDenied = await app.inject({
      method: 'GET',
      url: `/api/${prefix}/v1/content/pages`,
      headers: { authorization: `Bearer ${customerToken}` }
    })
    expect(customerDenied.statusCode).toBe(403)

    const createResponse = await app.inject({
      method: 'POST',
      url: `/api/${prefix}/v1/content/pages`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        key: ` ${TEST_DECORATION_PAGE_KEY} `,
        title: ' 首页装修契约 ',
        channel: 'miniprogram',
        description: 'content decoration contract page'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        key: TEST_DECORATION_PAGE_KEY,
        title: '首页装修契约',
        channel: 'miniprogram',
        status: 'draft',
        publishedVersionNo: null,
        blocks: [],
        versions: []
      }
    })

    if (prefix === 'ops') {
      const headers = { authorization: 'Bearer ' + staffToken }
      const pages = await app.inject({ method: 'GET', url: '/api/ops/v1/content/pages?keyword=' + TEST_DECORATION_PAGE_KEY, headers })
      expect(pages.statusCode, pages.body).toBe(200)
      expect(pages.json().data).toMatchObject({
        pagination: { total: 1 },
        pages: [{ key: TEST_DECORATION_PAGE_KEY, title: '首页装修契约', status: 'draft', createdById: staffId }],
      })
    }

    const saveDraftResponse = await app.inject({
      method: 'PUT',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/draft`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        blocks: [
          {
            id: 'hero-banner',
            type: 'banner',
            title: ' 首屏轮播 ',
            sort: 1,
            enabled: true,
            config: {
              image: 'https://example.com/content/hero.jpg',
              imageAssetId: 'asset_content_ops_hero',
              link: '/pages/index/index',
              enabled: false
            }
          },
          {
            id: 'activity-entry',
            type: 'activity_entry',
            title: '活动入口',
            sort: 2,
            enabled: true,
            config: {
              activityId: 'spring-campaign',
              activityStatus: 'active',
              link: '/pages/activity/detail?id=spring-campaign'
            }
          }
        ]
      }
    })

    expect(saveDraftResponse.statusCode).toBe(200)
    expect(saveDraftResponse.json().data.blocks[0].config).toEqual({
      image: 'https://example.com/content/hero.jpg',
      imageAssetId: 'asset_content_ops_hero',
      link: '/pages/index/index'
    })
    expect(saveDraftResponse.json()).toMatchObject({
      code: 0,
      data: {
        key: TEST_DECORATION_PAGE_KEY,
        status: 'draft',
        blocks: [
          expect.objectContaining({ id: 'hero-banner', type: 'banner', title: '首屏轮播', sort: 1 }),
          expect.objectContaining({ id: 'activity-entry', type: 'activity_entry', sort: 2 })
        ]
      }
    })

    if (prefix === 'ops') {
      const detail = await app.inject({ method: 'GET', url: '/api/ops/v1/content/pages/' + TEST_DECORATION_PAGE_KEY, headers: { authorization: 'Bearer ' + staffToken } })
      expect(detail.statusCode, detail.body).toBe(200)
      expect(detail.json().data).toMatchObject({
        key: TEST_DECORATION_PAGE_KEY, status: 'draft', updatedById: staffId, publishedVersionNo: null,
        blocks: saveDraftResponse.json().data.blocks,
      })
    }

    const invalidPublish = await app.inject({
      method: 'PUT',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/draft`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        blocks: [
          {
            id: 'broken-banner',
            type: 'banner',
            title: '缺图轮播',
            enabled: true,
            config: {
              link: '/pages/index/index'
            }
          }
        ],
        action: 'publish',
        remark: 'invalid publish'
      }
    })

    expect(invalidPublish.statusCode).toBe(400)
    expect(invalidPublish.json()).toMatchObject({
      code: 400,
      message: 'content decoration validation failed',
      data: {
        errors: [
          expect.objectContaining({ blockId: 'broken-banner', field: 'config.image' })
        ]
      }
    })

    const obsoletePost = await app.inject({
      method: 'POST',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/draft`,
      headers: { authorization: `Bearer ${token}` },
      payload: { blocks: [] }
    })
    expect(obsoletePost.statusCode).toBe(404)

    const previewResponse = await app.inject({
      method: 'GET',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/preview`,
      headers: { authorization: `Bearer ${token}` }
    })
    expect(previewResponse.statusCode).toBe(200)
    expect(previewResponse.json()).toMatchObject({
      code: 0,
      data: {
        pageKey: TEST_DECORATION_PAGE_KEY,
        source: 'draft',
        validation: { ok: true, errors: [] },
        blocks: [
          expect.objectContaining({ id: 'hero-banner', type: 'banner' }),
          expect.objectContaining({ id: 'activity-entry', type: 'activity_entry' })
        ]
      }
    })

    const publishResponse = await app.inject({
      method: 'POST',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/publish`,
      headers: { authorization: `Bearer ${token}` },
      payload: { remark: 'content decoration contract publish' }
    })
    expect(publishResponse.statusCode).toBe(200)
    expect(publishResponse.json()).toMatchObject({
      code: 0,
      data: {
        key: TEST_DECORATION_PAGE_KEY,
        status: 'published',
        publishedVersionNo: 1,
        versions: [expect.objectContaining({ versionNo: 1, status: 'published' })]
      }
    })

    const publishedPublicResponse = await app.inject({
      method: 'GET',
      url: `/api/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}`
    })
    expect(publishedPublicResponse.statusCode).toBe(200)
    expect(publishedPublicResponse.json()).toMatchObject({
      code: 0,
      data: {
        pageKey: TEST_DECORATION_PAGE_KEY,
        versionNo: 1,
        blocks: [
          expect.objectContaining({ id: 'hero-banner', type: 'banner' }),
          expect.objectContaining({ id: 'activity-entry', type: 'activity_entry' })
        ]
      }
    })

    const secondDraftResponse = await app.inject({
      method: 'PUT',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/draft`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        blocks: [
          {
            id: 'hero-banner-v2',
            type: 'banner',
            title: '第二版轮播',
            sort: 1,
            enabled: true,
            config: {
              image: 'https://example.com/content/hero-v2.jpg',
              imageAssetId: 'asset_content_ops_hero_v2',
              link: '/pages/index/index'
            }
          }
        ]
      }
    })
    expect(secondDraftResponse.statusCode).toBe(200)

    const secondPublishResponse = await app.inject({
      method: 'POST',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/publish`,
      headers: { authorization: `Bearer ${token}` },
      payload: { remark: 'content decoration contract publish v2' }
    })
    expect(secondPublishResponse.statusCode).toBe(200)
    expect(secondPublishResponse.json().data.publishedVersionNo).toBe(2)

    const rollbackResponse = await app.inject({
      method: 'POST',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/rollback`,
      headers: { authorization: `Bearer ${token}` },
      payload: {
        versionNo: 1,
        remark: 'rollback to contract v1'
      }
    })
    expect(rollbackResponse.statusCode).toBe(200)
    expect(rollbackResponse.json()).toMatchObject({
      code: 0,
      data: {
        key: TEST_DECORATION_PAGE_KEY,
        status: 'published',
        publishedVersionNo: 3,
        blocks: [
          expect.objectContaining({ id: 'hero-banner', type: 'banner' }),
          expect.objectContaining({ id: 'activity-entry', type: 'activity_entry' })
        ],
        versions: expect.arrayContaining([
          expect.objectContaining({ versionNo: 3, status: 'published', sourceVersionNo: 1 })
        ])
      }
    })

    const offlineResponse = await app.inject({
      method: 'POST',
      url: `/api/${prefix}/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}/offline`,
      headers: { authorization: `Bearer ${token}` },
      payload: { remark: 'content decoration contract offline' }
    })
    expect(offlineResponse.statusCode).toBe(200)
    expect(offlineResponse.json()).toMatchObject({
      code: 0,
      data: {
        key: TEST_DECORATION_PAGE_KEY,
        status: 'offline'
      }
    })

    const publicAfterOffline = await app.inject({
      method: 'GET',
      url: `/api/v1/content/pages/${encodeURIComponent(TEST_DECORATION_PAGE_KEY)}`
    })
    expect(publicAfterOffline.statusCode).toBe(404)

    const archived = await app.inject({
      method: 'POST', url: `/api/${prefix}/v1/content/pages/${TEST_DECORATION_PAGE_KEY}/archive`,
      headers: { authorization: `Bearer ${token}` }, payload: { remark: '归档验收页面' }
    })
    expect(archived.statusCode).toBe(200)
    expect(archived.json().data.status).toBe('archived')
    if (prefix === 'ops') {
      for (const response of [createResponse, saveDraftResponse, publishResponse, secondPublishResponse, rollbackResponse, offlineResponse, archived]) {
        expect(response.json().data.updatedById).toBe(staffId)
      }
      expect(previewResponse.json().data.blocks.map((block: { id: string }) => block.id)).toEqual(['hero-banner', 'activity-entry'])
    }

    await expect(
      prisma.adminAuditLog.findMany({
        where: {
          module: 'content',
          targetType: 'content_page',
          targetId: TEST_DECORATION_PAGE_KEY,
          action: {
            in: ['content.page.publish', 'content.page.rollback', 'content.page.offline']
          }
        },
        orderBy: { createdAt: 'asc' }
      })
    ).resolves.toEqual([
      expect.objectContaining({ action: 'content.page.publish' }),
      expect.objectContaining({ action: 'content.page.publish' }),
      expect.objectContaining({ action: 'content.page.rollback' }),
      expect.objectContaining({ action: 'content.page.offline' })
    ])
  })

  it.each(['admin', 'ops'])('uploads content decoration assets through the admin content route (%s)', async prefix => {
    const token = prefix === 'ops' ? staffToken : adminToken
    const uploadResponse = await app.inject({
      method: 'POST',
      url: `/api/${prefix}/v1/content/assets/upload?pageKey=home&purpose=gallery`,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'multipart/form-data; boundary=boundary'
      },
      payload: Buffer.concat([
        Buffer.from(`--boundary\r\nContent-Disposition: form-data; name="file"; filename="${TEST_CONTENT_UPLOAD_FILENAME}"\r\nContent-Type: image/png\r\n\r\n`),
        Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64'),
        Buffer.from('\r\n--boundary--\r\n')
      ])
    })

    expect(uploadResponse.statusCode).toBe(200)
    if (prefix === 'ops') {
      const { assetId, url } = uploadResponse.json().data
      expect(assetId).toEqual(expect.any(String))
      expect(await prisma.fileAsset.findUniqueOrThrow({ where: { id: assetId } })).toMatchObject({
        uploadedBy: staffId, url, kind: 'content-pages', filename: TEST_CONTENT_UPLOAD_FILENAME,
      })
    }
    expect(uploadResponse.json()).toMatchObject({
      code: 0,
      data: {
        url: expect.stringContaining('/首页装修/'),
        publicPath: ''
      }
    })

    await expect(
      prisma.fileAsset.findFirst({
        where: {
          kind: 'content-pages',
          filename: TEST_CONTENT_UPLOAD_FILENAME
        }
      })
    ).resolves.toEqual(
      expect.objectContaining({
        kind: 'content-pages',
        filename: TEST_CONTENT_UPLOAD_FILENAME
      })
    )
  })
  it('rejects every decoration operation after staff role withdrawal', async () => {
    const staff = await prisma.account.findUniqueOrThrow({ where: { id: staffId } })
    await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
    try {
      for (const [method, route] of [['GET','pages'], ['POST','pages'], ['GET','pages/home'], ['PUT','pages/home/draft'], ['GET','pages/home/preview'], ['POST','pages/home/publish'], ['POST','pages/home/rollback'], ['POST','pages/home/offline'], ['POST','pages/home/archive'], ['POST','assets/upload']] as const) {
        const response = await app.inject({ method, url: '/api/ops/v1/content/' + route, headers: { authorization: 'Bearer ' + staffToken } })
        expect(response.statusCode, route).toBe(403)
      }
    } finally {
      await prisma.account.update({ where: { id: staffId }, data: { roles: staff.roles as any } })
    }
  })
})

describe('admin community topic and recommendation contracts', () => {
  it('shares community operations between staff and PC and rechecks all seven actions on revocation', async () => {
    const headers = { authorization: `Bearer ${staffToken}` }
    const base = '/api/ops/v1/community/'
    const topic = await app.inject({ method: 'POST', url: base + 'topics', headers, payload: { name: TEST_TOPIC_NAME } })
    expect(topic.statusCode).toBe(200)
    const topicPath = 'topics/' + topic.json().data.id
    expect((await app.inject({ method: 'PATCH', url: base + topicPath, headers, payload: { active: false, sort: 3 } })).json().data.active).toBe(false)
    const topics = await app.inject({ method: 'GET', url: base + 'topics?status=inactive', headers })
    expect(topics.json().data.topics).toContainEqual(expect.objectContaining({ name: TEST_TOPIC_NAME, sort: 3 }))
    const rec = await app.inject({ method: 'POST', url: base + 'recommendations', headers, payload: { postId: TEST_POST_ID, slot: 'employee_contract' } })
    expect(rec.statusCode).toBe(200)
    const recPath = 'recommendations/' + rec.json().data.id
    const startsAt = '2026-11-26T00:00:00.000Z'
    const changed = await app.inject({ method: 'PATCH', url: base + recPath, headers, payload: { reason: '员工精选', startsAt } })
    expect(changed.json().data).toMatchObject({ reason: '员工精选', startsAt })
    const filtered = await app.inject({ method: 'GET', url: base + 'recommendations?slot=employee_contract&status=active&page=1&pageSize=1', headers })
    expect(filtered.json().data).toMatchObject({ recommendations: [{ id: rec.json().data.id, startsAt }], pagination: { total: 1 } })
    const list = await app.inject({ method: 'GET', url: '/api/admin/v1/community/recommendations?slot=employee_contract', headers: { authorization: `Bearer ${adminToken}` } })
    expect(list.json().data.recommendations).toContainEqual(expect.objectContaining({ postId: TEST_POST_ID, reason: '员工精选' }))
    const staff = await prisma.account.findUniqueOrThrow({ where: { id: staffId } })
    await prisma.account.update({ where: { id: staffId }, data: { roles: [] } })
    try {
      for (const [method, route] of [['GET', 'topics'], ['POST', 'topics'], ['PATCH', topicPath], ['GET', 'recommendations'], ['POST', 'recommendations'], ['PATCH', recPath], ['DELETE', recPath]] as const) {
        expect((await app.inject({ method, url: base + route, headers })).statusCode, method + ' ' + route).toBe(403)
      }
    } finally {
      await prisma.account.update({ where: { id: staffId }, data: { roles: staff.roles as any } })
    }
    expect((await app.inject({ method: 'DELETE', url: base + recPath, headers })).json().data.deleted).toBe(true)
    expect(await prisma.communityPost.findUnique({ where: { id: TEST_POST_ID } })).toMatchObject({ isFeatured: false })
    expect(await prisma.adminAuditLog.count({ where: { actorId: staffId, targetId: rec.json().data.id, action: 'community.recommendation.delete' } })).toBe(1)
  })
  it('creates topics and exposes post counts for pc admin only', async () => {
    const denied = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/community/topics',
      headers: { authorization: `Bearer ${customerToken}` }
    })
    expect(denied.statusCode).toBe(403)

    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/community/topics',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        name: ` ${TEST_TOPIC_NAME} `,
        description: ' content ops contract topic ',
        sort: '7',
        active: true
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        name: TEST_TOPIC_NAME,
        description: 'content ops contract topic',
        sort: 7,
        active: true,
        postCount: 1,
        createdAt: expect.any(String),
        updatedAt: expect.any(String)
      }
    })

    const listResponse = await app.inject({
      method: 'GET',
      url: `/api/admin/v1/community/topics?status=active&keyword=${encodeURIComponent('自驾')}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json().data.topics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: TEST_TOPIC_NAME,
          postCount: 1
        })
      ])
    )

    const topicId = createResponse.json().data.id as string
    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/topics/${encodeURIComponent(topicId)}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        active: false,
        sort: 9
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: topicId,
        active: false,
        sort: 9
      }
    })
  })

  it('manages community recommendation slots without changing public response shape', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/community/recommendations',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        slot: 'community_featured',
        postId: TEST_POST_ID,
        title: ' content ops recommendation ',
        reason: '运营精选',
        sort: 3,
        active: true
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        slot: 'community_featured',
        postId: TEST_POST_ID,
        title: 'content ops recommendation',
        active: true,
        post: expect.objectContaining({
          id: TEST_POST_ID,
          images: [],
          tags: [TEST_TOPIC_NAME, 'contract']
        })
      }
    })

    expect((await prisma.communityPost.findUniqueOrThrow({where:{id:TEST_POST_ID}})).isFeatured).toBe(false)
    await prisma.communityPost.update({where:{id:TEST_POST_ID},data:{isFeatured:true}})
    const publicFeatured = await app.inject({
      method: 'GET',
      url: '/api/v1/community/posts?featured=true&page=1&pageSize=10'
    })
    expect(publicFeatured.statusCode).toBe(200)
    expect(publicFeatured.json().data.list).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: TEST_POST_ID,
          images: [],
          tags: [TEST_TOPIC_NAME, 'contract']
        })
      ])
    )

    const recommendationId = createResponse.json().data.id as string
    const futureRecommendation = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/community/recommendations/${encodeURIComponent(recommendationId)}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { startsAt: '2099-01-01T00:00:00.000Z' }
    })
    expect(futureRecommendation.statusCode).toBe(200)

    const hiddenUntilStart = await app.inject({
      method: 'GET',
      url: '/api/v1/community/posts?featured=true&page=1&pageSize=10'
    })
    expect((await prisma.communityPost.findUniqueOrThrow({where:{id:TEST_POST_ID}})).isFeatured).toBe(true)
    expect(hiddenUntilStart.statusCode).toBe(200)
    expect(hiddenUntilStart.json().data.list).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ id: TEST_POST_ID })])
    )

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/admin/v1/community/recommendations/${encodeURIComponent(recommendationId)}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(deleteResponse.statusCode).toBe(200)
    expect(deleteResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: recommendationId,
        deleted: true
      }
    })
  })

  it('uses the dedicated community operations permission for topic and recommendation routes', async () => {
    expect(resolveAdminActionCode('GET', '/api/admin/v1/community/topics')).toBe('community.operations.manage')
    expect(resolveAdminActionCode('PATCH', '/api/admin/v1/community/recommendations/rec_001')).toBe('community.operations.manage')
  })
})

describe('admin help article agreement and feedback contracts', () => {
  it('creates and deletes help articles while keeping public v1 help aligned', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/help/articles',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        id: ` ${TEST_HELP_ARTICLE_ID} `,
        categoryId: TEST_HELP_CATEGORY_ID,
        title: ' content ops help article ',
        summary: 'content ops help summary',
        richContent: { schema: 'daodaorv.rich-content', version: 1, nodes: [{ type: 'paragraph', html: '<p>content ops help article 用户侧可见。</p>' }], assets: [] },
        isHot: true,
        status: 'published',
        sort: '5'
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_HELP_ARTICLE_ID,
        categoryId: TEST_HELP_CATEGORY_ID,
        title: 'content ops help article',
        isHot: true,
        status: 'published'
      }
    })

    const publicDetail = await app.inject({
      method: 'GET',
      url: `/api/v1/help/articles/${encodeURIComponent(TEST_HELP_ARTICLE_ID)}`
    })
    expect(publicDetail.statusCode).toBe(200)
    expect(publicDetail.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_HELP_ARTICLE_ID,
        categoryName: '内容运营契约'
      }
    })

    const deleteResponse = await app.inject({
      method: 'DELETE',
      url: `/api/admin/v1/help/articles/${encodeURIComponent(TEST_HELP_ARTICLE_ID)}`,
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(deleteResponse.statusCode).toBe(200)
    expect(deleteResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: TEST_HELP_ARTICLE_ID,
        deleted: true
      }
    })

    const publicAfterDelete = await app.inject({
      method: 'GET',
      url: `/api/v1/help/articles/${encodeURIComponent(TEST_HELP_ARTICLE_ID)}`
    })
    expect(publicAfterDelete.statusCode).toBe(404)
    await expect(
      prisma.adminAuditLog.findFirstOrThrow({
        where: {
          module: 'content',
          action: 'content.help_article.delete',
          targetType: 'help_article',
          targetId: TEST_HELP_ARTICLE_ID
        }
      })
    ).resolves.toBeTruthy()
  })

  it('rejects retired text agreement writes while retaining historical reads', async () => {
    for(const method of ['POST','PATCH'] as const){
      const response=await app.inject({method,url:method==='POST'?'/api/admin/v1/help/agreements':'/api/admin/v1/help/agreements/legacy',headers:{authorization:`Bearer ${adminToken}`},payload:{}})
      expect(response.statusCode).toBe(404)
    }
    const response=await app.inject({url:'/api/admin/v1/help/agreements',headers:{authorization:`Bearer ${adminToken}`}})
    expect(response.statusCode).toBe(200)
    expect(Array.isArray(response.json().data.agreements)).toBe(true)
  })

  it('accepts user feedback and lets pc admin handle feedback tickets', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/help/feedback',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        category: 'help_article',
        title: 'content ops contract feedback',
        content: 'content ops contract feedback body',
        contactPhone: '13800000000',
        images: ['https://example.com/feedback/content-ops.png']
      }
    })

    expect(createResponse.statusCode).toBe(200)
    expect(createResponse.json()).toMatchObject({
      code: 0,
      data: {
        accountId: customerAccountId,
        category: 'help_article',
        title: 'content ops contract feedback',
        images: ['https://example.com/feedback/content-ops.png'],
        status: 'pending',
        priority: 'normal'
      }
    })

    const ticketId = createResponse.json().data.id as string
    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/admin/v1/help/feedback?status=pending&category=help_article&keyword=content%20ops&page=1&pageSize=10',
      headers: { authorization: `Bearer ${adminToken}` }
    })

    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json().data.tickets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: ticketId,
          account: expect.objectContaining({
            id: customerAccountId,
            phone: '13800000000'
          })
        })
      ])
    )

    const updateResponse = await app.inject({
      method: 'PATCH',
      url: `/api/admin/v1/help/feedback/${encodeURIComponent(ticketId)}`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        status: 'resolved',
        priority: 'high',
        assigneeId: adminAccountId,
        handleRemark: 'content ops contract resolved'
      }
    })

    expect(updateResponse.statusCode).toBe(200)
    expect(updateResponse.json()).toMatchObject({
      code: 0,
      data: {
        id: ticketId,
        status: 'resolved',
        priority: 'high',
        assigneeId: adminAccountId,
        handledById: adminAccountId,
        handleRemark: 'content ops contract resolved',
        handledAt: expect.any(String)
      }
    })
  })
})
