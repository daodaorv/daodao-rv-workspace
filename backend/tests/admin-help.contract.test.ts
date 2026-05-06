import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let adminToken = ''
let customerToken = ''

const TEST_CATEGORY_ID = 'help_admin_contract_category'
const TEST_ARTICLE_ID = 'help_admin_contract_article'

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
      content: '# 托管协议怎么查看？\n\n可以在帮助中心协议分类中查看。',
      views: 3,
      helpful: 1,
      isHot: true,
      status: 'published',
      sort: 9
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
      message: 'pc admin permission required'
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
        content: expect.stringContaining('帮助中心协议分类')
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
        content: '# 托管协议在哪里维护？\n\nPC 管理端帮助文章页面维护。',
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
})
