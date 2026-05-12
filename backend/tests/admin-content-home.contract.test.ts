import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''

const bannerIds = ['ddr55-current-banner', 'ddr55-draft-banner', 'ddr55-rollback-banner']
const noticeIds = ['ddr55-current-notice', 'ddr55-draft-notice', 'ddr55-rollback-notice']

type ContentBannerRecord = Awaited<ReturnType<typeof prisma.contentBanner.findMany>>[number]
type ContentNoticeRecord = Awaited<ReturnType<typeof prisma.contentNotice.findMany>>[number]

let originalHomeContent: {
  banners: ContentBannerRecord[]
  notices: ContentNoticeRecord[]
} | null = null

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

async function cleanupContentFixture() {
  await prisma.adminAuditLog.deleteMany({
    where: {
      module: 'content',
      targetId: { startsWith: 'home_content' }
    }
  })
  await prisma.contentBanner.deleteMany()
  await prisma.contentNotice.deleteMany()
}

async function captureHomeContent() {
  originalHomeContent = {
    banners: await prisma.contentBanner.findMany(),
    notices: await prisma.contentNotice.findMany()
  }
}

async function restoreHomeContent() {
  await cleanupContentFixture()

  if (originalHomeContent?.banners.length) {
    await prisma.contentBanner.createMany({
      data: originalHomeContent.banners.map((banner) => ({
        id: banner.id,
        title: banner.title,
        image: banner.image,
        link: banner.link,
        sort: banner.sort,
        active: banner.active
      }))
    })
  }

  if (originalHomeContent?.notices.length) {
    await prisma.contentNotice.createMany({
      data: originalHomeContent.notices.map((notice) => ({
        id: notice.id,
        content: notice.content,
        link: notice.link,
        sort: notice.sort,
        active: notice.active
      }))
    })
  }

  originalHomeContent = null
}

async function seedCurrentContent() {
  await prisma.contentBanner.create({
    data: {
      id: 'ddr55-current-banner',
      title: '当前轮播',
      image: '/current.jpg',
      link: '/pages/index/index',
      sort: 0,
      active: true
    }
  })
  await prisma.contentNotice.create({
    data: {
      id: 'ddr55-current-notice',
      content: '当前公告',
      link: '/pages/support/contact',
      sort: 0,
      active: true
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
  await captureHomeContent()
  await cleanupContentFixture()
  await seedCurrentContent()
})

afterEach(async () => {
  await restoreHomeContent()
})

afterAll(async () => {
  if (originalHomeContent) {
    await restoreHomeContent()
  }
  await app.close()
})

describe('admin home content maturity contract', () => {
  it('rejects unauthenticated and non-pc-admin preview access', async () => {
    const unauthenticated = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/content/home/preview',
      payload: {
        banners: [],
        notices: []
      }
    })
    expect(unauthenticated.statusCode).toBe(401)

    const nonAdmin = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/content/home/preview',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: {
        banners: [],
        notices: []
      }
    })
    expect(nonAdmin.statusCode).toBe(403)
  })

  it('previews draft differences, validation issues, and publish impact scope', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/content/home/preview',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        banners: [
          {
            id: 'ddr55-current-banner',
            title: '当前轮播升级',
            image: '/current-updated.jpg',
            link: '/pages/index/index',
            sort: 0
          },
          {
            id: 'ddr55-draft-banner',
            title: '新轮播',
            image: '   ',
            link: '/pages/business/special-offer/list',
            sort: 1
          }
        ],
        notices: [
          {
            id: 'ddr55-draft-notice',
            content: '新公告',
            link: '/pages/business/membership/index',
            sort: 0
          }
        ]
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        status: 'invalid',
        validationIssues: expect.arrayContaining([
          expect.objectContaining({
            targetType: 'banner',
            targetId: 'ddr55-draft-banner',
            field: 'image'
          })
        ]),
        diffSummary: expect.objectContaining({
          bannerAdded: 1,
          bannerUpdated: 1,
          noticeAdded: 1,
          noticeRemoved: 1
        }),
        differences: expect.arrayContaining([
          expect.objectContaining({ targetType: 'banner', changeType: 'updated', targetId: 'ddr55-current-banner' }),
          expect.objectContaining({ targetType: 'notice', changeType: 'removed', targetId: 'ddr55-current-notice' })
        ]),
        impactScope: expect.objectContaining({
          channel: 'miniprogram_home',
          apiPaths: ['/api/v1/miniprogram/banners', '/api/v1/miniprogram/notices']
        })
      }
    })
  })

  it('publishes draft content and records audit log with diff summary', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/content/home/publish',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        banners: [
          {
            id: 'ddr55-draft-banner',
            title: '发布轮播',
            image: '/published.jpg',
            link: '/pages/index/index',
            sort: 0
          }
        ],
        notices: [
          {
            id: 'ddr55-draft-notice',
            content: '发布公告',
            link: '/pages/support/contact',
            sort: 0
          }
        ],
        reason: 'DDR-55 publish home content'
      }
    })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({
      code: 0,
      data: {
        status: 'published',
        snapshotId: expect.stringMatching(/^home_content_/),
        banners: [expect.objectContaining({ id: 'ddr55-draft-banner', image: '/published.jpg' })],
        notices: [expect.objectContaining({ id: 'ddr55-draft-notice', content: '发布公告' })]
      }
    })

    const auditLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'content',
        action: 'content.home.publish',
        targetType: 'home_content'
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(auditLog).toMatchObject({
      reason: 'DDR-55 publish home content'
    })
    expect(auditLog?.metadata).toMatchObject({
      diffSummary: expect.objectContaining({ bannerAdded: 1, noticeAdded: 1 })
    })
  })

  it('rolls back to the latest audited snapshot and records audit log', async () => {
    await app.inject({
      method: 'POST',
      url: '/api/admin/v1/content/home/publish',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        banners: [
          {
            id: 'ddr55-rollback-banner',
            title: '待回滚轮播',
            image: '/rollback.jpg',
            link: '/pages/index/index',
            sort: 0
          }
        ],
        notices: [
          {
            id: 'ddr55-rollback-notice',
            content: '待回滚公告',
            link: '/pages/support/contact',
            sort: 0
          }
        ],
        reason: 'publish before rollback'
      }
    })

    const publishLog = await prisma.adminAuditLog.findFirstOrThrow({
      where: {
        module: 'content',
        action: 'content.home.publish',
        targetType: 'home_content'
      },
      orderBy: { createdAt: 'desc' }
    })

    const rollbackResponse = await app.inject({
      method: 'POST',
      url: '/api/admin/v1/content/home/rollback',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        snapshotId: publishLog.targetId,
        reason: 'DDR-55 rollback home content'
      }
    })

    expect(rollbackResponse.statusCode).toBe(200)
    expect(rollbackResponse.json()).toMatchObject({
      code: 0,
      data: {
        status: 'rolled_back',
        snapshotId: publishLog.targetId,
        banners: [expect.objectContaining({ id: 'ddr55-current-banner', image: '/current.jpg' })],
        notices: [expect.objectContaining({ id: 'ddr55-current-notice', content: '当前公告' })]
      }
    })

    const rollbackLog = await prisma.adminAuditLog.findFirst({
      where: {
        module: 'content',
        action: 'content.home.rollback',
        targetType: 'home_content',
        targetId: publishLog.targetId
      },
      orderBy: { createdAt: 'desc' }
    })
    expect(rollbackLog).toMatchObject({
      reason: 'DDR-55 rollback home content'
    })
  })
})
