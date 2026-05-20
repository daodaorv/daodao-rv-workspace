import { describe, expect, it } from 'vitest'
import {
  buildBannerSavePlan,
  buildContentPageDraftPlan,
  buildContentPagePublishPlan,
  buildNoticeSavePlan,
  createBannerEditorDisplay,
  createEditableContentBlock,
  createNoticeEditorDisplay,
  evaluateHomeContentLoad,
  normalizeContentPagePayload,
  normalizeHomeContentPayload
} from '@/modules/content/home-content-page-logic'

describe('home content page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateHomeContentLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateHomeContentLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes homepage content payload into editable banner and notice state', () => {
    expect(
      normalizeHomeContentPayload({
        banners: [
          {
            id: 'banner-1',
            title: null,
            image: '/hero.jpg',
            link: undefined,
            sort: 2
          }
        ],
        notices: [
          {
            id: 'notice-1',
            content: '春节门店营业时间调整',
            link: null,
            sort: 1
          }
        ]
      })
    ).toEqual({
      banners: [
        {
          id: 'banner-1',
          title: '',
          image: '/hero.jpg',
          link: '',
          sort: 2
        }
      ],
      notices: [
        {
          id: 'notice-1',
          content: '春节门店营业时间调整',
          link: '',
          sort: 1
        }
      ]
    })
  })

  it('defaults malformed homepage content lists to empty arrays', () => {
    expect(
      normalizeHomeContentPayload({
        banners: null,
        notices: 'notices'
      })
    ).toEqual({
      banners: [],
      notices: []
    })
  })

  it('filters and trims dirty homepage content payloads before writing editable state', () => {
    expect(
      normalizeHomeContentPayload({
        banners: [
          'not-a-banner',
          {
            id: ' banner-2 ',
            title: ' 春日房车 ',
            image: ' /hero.jpg ',
            link: ' /pages/index/index ',
            sort: 3
          }
        ],
        notices: [
          null,
          {
            id: ' notice-2 ',
            content: ' 五一门店营业时间调整 ',
            link: ' /pages/support/contact ',
            sort: 2
          }
        ]
      })
    ).toEqual({
      banners: [
        {
          id: 'banner-2',
          title: '春日房车',
          image: '/hero.jpg',
          link: '/pages/index/index',
          sort: 3
        }
      ],
      notices: [
        {
          id: 'notice-2',
          content: '五一门店营业时间调整',
          link: '/pages/support/contact',
          sort: 2
        }
      ]
    })
  })

  it('creates safe editor display rows for banners and notices', () => {
    expect(
      createBannerEditorDisplay(
        {
          id: ' banner-3 ',
          title: '   ',
          image: ' /banner.jpg ',
          link: ''
        },
        2
      )
    ).toEqual({
      rowKey: 'banner-3',
      title: '轮播 3'
    })

    expect(
      createNoticeEditorDisplay(
        {
          id: '   ',
          content: '   ',
          link: ''
        },
        1
      )
    ).toEqual({
      rowKey: 'notice-2',
      title: '公告 2'
    })
  })

  it('returns busy before banner save side effects when a banner save is already active', () => {
    expect(
      buildBannerSavePlan({
        saving: true,
        banners: [
          {
            image: '/hero.jpg'
          }
        ]
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('rejects banner save when a banner image is missing', () => {
    expect(
      buildBannerSavePlan({
        saving: false,
        banners: [
          {
            image: '   '
          }
        ]
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_banner_image',
      message: '第 1 条轮播缺少图片地址'
    })
  })

  it('builds a trimmed banner save payload with sort order', () => {
    expect(
      buildBannerSavePlan({
        saving: false,
        banners: [
          {
            id: ' banner-1 ',
            title: '  春日房车  ',
            image: ' /hero.jpg ',
            link: ' /pages/index/index '
          }
        ]
      })
    ).toEqual({
      status: 'save',
      payload: [
        {
          id: 'banner-1',
          title: '春日房车',
          image: '/hero.jpg',
          link: '/pages/index/index',
          sort: 0
        }
      ]
    })
  })

  it('returns busy before notice save side effects when a notice save is already active', () => {
    expect(
      buildNoticeSavePlan({
        saving: true,
        notices: [
          {
            content: 'notice'
          }
        ]
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('rejects notice save when notice content is missing', () => {
    expect(
      buildNoticeSavePlan({
        saving: false,
        notices: [
          {
            content: '   '
          }
        ]
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_notice_content',
      message: '第 1 条公告缺少文案'
    })
  })

  it('builds a trimmed notice save payload with sort order', () => {
    expect(
      buildNoticeSavePlan({
        saving: false,
        notices: [
          {
            id: ' notice-1 ',
            content: '  五一门店营业时间调整  ',
            link: ' /pages/support/contact '
          }
        ]
      })
    ).toEqual({
      status: 'save',
      payload: [
        {
          id: 'notice-1',
          content: '五一门店营业时间调整',
          link: '/pages/support/contact',
          sort: 0
        }
      ]
    })
  })

  it('normalizes content decoration page payload into editable blocks', () => {
    expect(
      normalizeContentPagePayload({
        key: ' home ',
        title: ' 小程序首页 ',
        channel: ' miniprogram ',
        status: ' published ',
        publishedVersionNo: 2,
        blocks: [
          {
            id: ' hero ',
            type: ' banner ',
            title: ' 首屏 ',
            sort: '1',
            enabled: true,
            config: { image: '/hero.jpg' }
          }
        ],
        versions: [{ versionNo: 2 }]
      })
    ).toMatchObject({
      key: 'home',
      title: '小程序首页',
      channel: 'miniprogram',
      status: 'published',
      publishedVersionNo: 2,
      blocks: [
        {
          id: 'hero',
          type: 'banner',
          title: '首屏',
          sort: 1,
          enabled: true,
          configText: '{\n  "image": "/hero.jpg"\n}'
        }
      ]
    })
  })

  it('creates typed default decoration blocks', () => {
    const block = createEditableContentBlock('activity_entry', 3)
    expect(block).toMatchObject({
      type: 'activity_entry',
      title: '活动入口',
      sort: 3,
      enabled: true
    })
    expect(JSON.parse(block.configText)).toEqual({
      activityId: '',
      activityStatus: 'active',
      link: '/pages/activity/index'
    })
  })

  it('rejects invalid decoration JSON before save', () => {
    expect(
      buildContentPageDraftPlan({
        saving: false,
        blocks: [
          {
            id: 'hero',
            type: 'banner',
            title: '首屏',
            sort: 0,
            enabled: true,
            configText: '{bad json'
          }
        ]
      })
    ).toEqual({
      status: 'invalid',
      reason: 'invalid_block_config',
      message: '第 1 个区块配置不是合法 JSON'
    })
  })

  it('builds save and publish payloads for content decoration blocks', () => {
    const state = {
      saving: false,
      remark: ' 发布首页 ',
      blocks: [
        {
          id: ' hero ',
          type: 'banner',
          title: ' 首屏 ',
          sort: 9,
          enabled: true,
          configText: '{"image":"/hero.jpg","link":"/pages/index/index"}'
        }
      ]
    }

    expect(buildContentPageDraftPlan(state)).toEqual({
      status: 'save',
      payload: {
        blocks: [
          {
            id: 'hero',
            type: 'banner',
            title: '首屏',
            sort: 0,
            enabled: true,
            config: { image: '/hero.jpg', link: '/pages/index/index' }
          }
        ],
        remark: '发布首页'
      }
    })
    expect(buildContentPagePublishPlan(state)).toEqual({
      status: 'publish',
      payload: {
        blocks: [
          {
            id: 'hero',
            type: 'banner',
            title: '首屏',
            sort: 0,
            enabled: true,
            config: { image: '/hero.jpg', link: '/pages/index/index' }
          }
        ],
        remark: '发布首页',
        action: 'publish'
      }
    })
  })
})
