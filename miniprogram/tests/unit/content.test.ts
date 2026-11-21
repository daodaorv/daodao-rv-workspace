import test from 'node:test'
import assert from 'node:assert/strict'

import {
  getBanners,
  getCommunityFeatureCards,
  getContentPage,
  getCouponMallBanners,
  getHostingDecoration,
  getMembershipVisualHero,
  getNotices,
  getPromotionPosterTemplate
} from '../../api/content.ts'

const originalUni: unknown = Reflect.get(globalThis, 'uni')

type RequestOptions = {
  url: string
  method?: string
  data?: unknown
  header?: Record<string, string>
  success?: (response: { statusCode: number; data: unknown; header: Record<string, string> }) => void
  fail?: (error: { errMsg?: string }) => void
}

function installUniRequestMock(handler: (options: RequestOptions) => void) {
  const storage = new Map<string, unknown>()
  Reflect.set(globalThis, 'uni', {
    getStorageSync(key: string) {
      return storage.get(key)
    },
    setStorageSync(key: string, value: unknown) {
      storage.set(key, value)
    },
    removeStorageSync(key: string) {
      storage.delete(key)
    },
    request(options: RequestOptions) {
      handler(options)
    },
    showToast() {
      return undefined
    }
  })
}

test.after(() => {
  Reflect.set(globalThis, 'uni', originalUni)
})

test('content api reads homepage banners and notices from unified page decoration endpoint', async () => {
  let requestCount = 0
  installUniRequestMock((options) => {
    requestCount += 1
    assert.equal(options.method, 'GET')
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/content/pages/home')
    options.success?.({
      statusCode: 200,
      header: {},
      data: {
        code: 0,
        message: 'success',
        data: {
          pageKey: 'home',
          title: '首页装修',
          blocks: [
            {
              id: 'banner-1',
              type: 'banner',
              enabled: true,
              sort: 2,
              config: {
                image: '/banner-home.jpg',
                link: '/pages/business/coupon-mall/index',
                title: '首页轮播'
              }
            },
            {
              id: 'notice-1',
              type: 'notice',
              enabled: true,
              sort: 1,
              config: {
                content: '首页公告',
                link: '/pages/business/membership/index'
              }
            },
            {
              id: 'banner-disabled',
              type: 'banner',
              enabled: false,
              sort: 9,
              config: {
                image: '/ignore.jpg'
              }
            }
          ]
        }
      }
    })
  })

  const [banners, notices] = await Promise.all([getBanners(), getNotices()])

  assert.equal(requestCount, 2)
  assert.deepEqual(banners, [
    {
      id: 'banner-1',
      title: '首页轮播',
      image: '/banner-home.jpg',
      link: '/pages/business/coupon-mall/index',
      sort: 2
    }
  ])
  assert.deepEqual(notices, [
    {
      id: 'notice-1',
      content: '首页公告',
      link: '/pages/business/membership/index',
      sort: 1
    }
  ])
})

test('content api maps coupon, membership, community, hosting, and promotion page decorations', async () => {
  const fixtureByUrl: Record<string, unknown> = {
    'http://127.0.0.1:39217/api/v1/content/pages/coupon_mall': {
      pageKey: 'coupon_mall',
      blocks: [
        {
          id: 'coupon-banner-1',
          type: 'banner',
          enabled: true,
          sort: 0,
          config: {
            image: '/coupon-banner.jpg',
            link: '/pages/business/coupon-mall/index',
            title: '优惠券商城'
          }
        }
      ]
    },
    'http://127.0.0.1:39217/api/v1/content/pages/membership': {
      pageKey: 'membership',
      blocks: [
        {
          id: 'membership-hero',
          type: 'visual_hero',
          enabled: true,
          sort: 0,
          config: {
            image: '/membership-hero.jpg',
            title: 'PLUS会员',
            subtitle: '房车出行专属权益'
          }
        }
      ]
    },
    'http://127.0.0.1:39217/api/v1/content/pages/community': {
      pageKey: 'community',
      blocks: [
        {
          id: 'feature-campsite',
          type: 'feature_card',
          enabled: true,
          sort: 1,
          config: {
            key: 'campsite',
            title: '营地预订',
            subtitle: '精选全国优质营地',
            image: '/community-campsite.jpg',
            link: '/pages/business/campsite/list'
          }
        },
        {
          id: 'feature-tour',
          type: 'feature_card',
          enabled: true,
          sort: 2,
          config: {
            key: 'tour',
            title: '房车旅游',
            subtitle: '跟团自驾 · 深度体验',
            image: '/community-tour.jpg',
            link: '/pages/business/tour/list'
          }
        }
      ]
    },
    'http://127.0.0.1:39217/api/v1/content/pages/hosting': {
      pageKey: 'hosting',
      blocks: [
        {
          id: 'hosting-notice-1',
          type: 'notice',
          enabled: true,
          sort: 0,
          config: {
            content: '托管公告',
            link: '/pages/hosting-sub/agreement/index'
          }
        },
        {
          id: 'hosting-empty',
          type: 'empty_state',
          enabled: true,
          sort: 1,
          config: {
            image: '/hosting-empty.jpg',
            title: '您还没有托管车辆',
            subtitle: '完成审核后这里会展示托管车辆',
            buttonText: '立即托管',
            link: '/pages/hosting-sub/old-car/index'
          }
        }
      ]
    },
    'http://127.0.0.1:39217/api/v1/content/pages/promotion_center': {
      pageKey: 'promotion_center',
      blocks: [
        {
          id: 'promotion-poster',
          type: 'poster_template',
          enabled: true,
          sort: 0,
          config: {
            image: 'https://assets.example.com/promotion-poster.jpg',
            title: '邀请好友，共享优惠',
            subtitle: '注册即送新人专享券'
          }
        }
      ]
    }
  }

  installUniRequestMock((options) => {
    const payload = fixtureByUrl[options.url]
    assert.ok(payload, `unexpected request: ${options.url}`)
    options.success?.({
      statusCode: 200,
      header: {},
      data: {
        code: 0,
        message: 'success',
        data: payload
      }
    })
  })

  const [couponBanners, membershipHero, communityCards, hostingDecoration, posterTemplate] = await Promise.all([
    getCouponMallBanners(),
    getMembershipVisualHero(),
    getCommunityFeatureCards(),
    getHostingDecoration(),
    getPromotionPosterTemplate()
  ])

  assert.deepEqual(couponBanners, [
    {
      id: 'coupon-banner-1',
      title: '优惠券商城',
      image: '/coupon-banner.jpg',
      link: '/pages/business/coupon-mall/index',
      sort: 0
    }
  ])
  assert.deepEqual(membershipHero, {
    id: 'membership-hero',
    title: 'PLUS会员',
    subtitle: '房车出行专属权益',
    image: '/membership-hero.jpg',
    link: undefined,
    sort: 0
  })
  assert.deepEqual(communityCards, [
    {
      id: 'feature-campsite',
      key: 'campsite',
      title: '营地预订',
      subtitle: '精选全国优质营地',
      image: '/community-campsite.jpg',
      link: '/pages/business/campsite/list',
      sort: 1
    },
    {
      id: 'feature-tour',
      key: 'tour',
      title: '房车旅游',
      subtitle: '跟团自驾 · 深度体验',
      image: '/community-tour.jpg',
      link: '/pages/business/tour/list',
      sort: 2
    }
  ])
  assert.deepEqual(hostingDecoration, {
    notices: [
      {
        id: 'hosting-notice-1',
        content: '托管公告',
        link: '/pages/hosting-sub/agreement/index',
        sort: 0
      }
    ],
    emptyState: {
      id: 'hosting-empty',
      title: '您还没有托管车辆',
      subtitle: '完成审核后这里会展示托管车辆',
      image: '/hosting-empty.jpg',
      buttonText: '立即托管',
      link: '/pages/hosting-sub/old-car/index',
      sort: 1
    }
  })
  assert.deepEqual(posterTemplate, {
    id: 'promotion-poster',
    title: '邀请好友，共享优惠',
    subtitle: '注册即送新人专享券',
    image: 'https://assets.example.com/promotion-poster.jpg',
    sort: 0
  })
})

test('content api rejects blank page keys before requesting backend', async () => {
  installUniRequestMock(() => {
    throw new Error('request should not be sent')
  })

  await assert.rejects(() => getContentPage('   '), /pageKey is required/)
})

test('hosting decoration falls back to an empty decoration when the backend page is unavailable', async () => {
  installUniRequestMock((options) => {
    if (options.method === 'POST' && options.url === 'http://127.0.0.1:39217/api/v1/logs/error') {
      options.success?.({
        statusCode: 204,
        header: {},
        data: null
      })
      return
    }

    assert.equal(options.method, 'GET')
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/content/pages/hosting')
    options.success?.({
      statusCode: 404,
      header: {},
      data: {
        code: 404,
        message: 'content page not found',
        data: null
      }
    })
  })

  assert.deepEqual(await getHostingDecoration(), {
    notices: [],
    emptyState: null
  })
})

test('content api rewrites placeholder page decoration images to local fallbacks', async () => {
  installUniRequestMock((options) => {
    assert.equal(options.url, 'http://127.0.0.1:39217/api/v1/content/pages/community')
    options.success?.({
      statusCode: 200,
      header: {},
      data: {
        code: 0,
        message: 'success',
        data: {
          pageKey: 'community',
          blocks: [
            {
              id: 'community-campsite-card',
              type: 'feature_card',
              enabled: true,
              sort: 0,
              config: {
                key: 'campsite',
                title: '营地预订',
                subtitle: '精选全国营地',
                image: 'https://example.com/test/content/community-campsite-card.jpg',
                link: '/pages/business/campsite/list'
              }
            },
            {
              id: 'community-tour-card',
              type: 'feature_card',
              enabled: true,
              sort: 1,
              config: {
                key: 'tour',
                title: '房车旅游',
                subtitle: '跟团自驾',
                image: 'https://example.com/test/content/community-tour-card.jpg',
                link: '/pages/business/tour/list'
              }
            }
          ]
        }
      }
    })
  })

  assert.deepEqual(await getCommunityFeatureCards(), [
    {
      id: 'community-campsite-card',
      key: 'campsite',
      title: '营地预订',
      subtitle: '精选全国营地',
      image: '/static/images/campsite-1.jpg',
      link: '/pages/business/campsite/list',
      sort: 0
    },
    {
      id: 'community-tour-card',
      key: 'tour',
      title: '房车旅游',
      subtitle: '跟团自驾',
      image: '/static/场景推荐2.jpg',
      link: '/pages/business/tour/list',
      sort: 1
    }
  ])
})
