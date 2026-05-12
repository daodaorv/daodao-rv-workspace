import { describe, expect, it } from 'vitest'
import {
  buildBannerSavePlan,
  buildHomeContentPreviewPlan,
  buildHomeContentPublishPlan,
  buildHomeContentRollbackPlan,
  buildNoticeSavePlan,
  createBannerEditorDisplay,
  createNoticeEditorDisplay,
  evaluateHomeContentLoad,
  normalizeHomeContentPayload,
  summarizeHomeContentPreview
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
  it('builds preview, publish, and rollback plans with permission guards', () => {
    const draft = {
      banners: [{ id: ' banner-1 ', image: ' /banner.jpg ', title: ' 首页 ', link: ' /pages/index/index ' }],
      notices: [{ id: ' notice-1 ', content: ' 公告 ', link: ' /pages/support/contact ' }]
    }

    expect(buildHomeContentPreviewPlan({ previewing: true, canPublish: true, ...draft })).toEqual({ status: 'busy' })
    expect(buildHomeContentPreviewPlan({ previewing: false, canPublish: false, ...draft })).toEqual({
      status: 'forbidden',
      message: '缺少内容发布权限'
    })
    expect(buildHomeContentPreviewPlan({ previewing: false, canPublish: true, ...draft })).toEqual({
      status: 'ready',
      payload: {
        banners: [{ id: 'banner-1', image: '/banner.jpg', title: '首页', link: '/pages/index/index', sort: 0 }],
        notices: [{ id: 'notice-1', content: '公告', link: '/pages/support/contact', sort: 0 }]
      }
    })

    expect(buildHomeContentPublishPlan({ publishing: false, canPublish: true, reason: ' 发布 ', ...draft })).toEqual({
      status: 'ready',
      payload: {
        banners: [{ id: 'banner-1', image: '/banner.jpg', title: '首页', link: '/pages/index/index', sort: 0 }],
        notices: [{ id: 'notice-1', content: '公告', link: '/pages/support/contact', sort: 0 }],
        reason: '发布'
      }
    })
    expect(buildHomeContentPublishPlan({ publishing: false, canPublish: true, reason: ' ', ...draft })).toEqual({
      status: 'invalid',
      message: '请填写发布原因'
    })
    expect(buildHomeContentRollbackPlan({ rollingBack: false, canPublish: true, snapshotId: ' home_content_1 ', reason: ' 回滚 ' })).toEqual({
      status: 'ready',
      payload: {
        snapshotId: 'home_content_1',
        reason: '回滚'
      }
    })
  })

  it('summarizes preview validation, diff, and impact scope for operators', () => {
    expect(
      summarizeHomeContentPreview({
        status: 'invalid',
        validationIssues: [{ message: '第 2 条轮播缺少图片地址' }],
        diffSummary: { bannerAdded: 1, bannerUpdated: 1, noticeRemoved: 1 },
        impactScope: { affectedUserLabel: '小程序首页访问用户', estimatedAffectedUsers: 1200 }
      })
    ).toEqual({
      statusText: '存在 1 个发布前问题',
      diffText: '新增轮播 1，更新轮播 1，移除公告 1',
      impactText: '影响小程序首页访问用户，预计 1200 人',
      issueMessages: ['第 2 条轮播缺少图片地址']
    })
  })
})
