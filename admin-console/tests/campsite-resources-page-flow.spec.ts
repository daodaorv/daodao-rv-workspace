import { describe, expect, it } from 'vitest'
import {
  buildCampsiteCalendarLoadPlan,
  buildCampsiteCalendarSavePlan,
  buildCampsiteImageAddPlan,
  buildCampsiteImageDeletePlan,
  buildCampsiteImageOrderPlan,
  buildCampsiteProfileUpdatePlan,
  buildCampsiteSiteTypeUpdatePlan,
  createCampsiteCalendarEditorForm,
  createCampsiteImageForm,
  createCampsiteResourceForm,
  createCampsiteSiteTypeForm,
  evaluateCampsiteResourcesLoad,
  getSupplierSummaryLabel,
  normalizeCampsiteCalendarItemsPayload,
  normalizeCampsiteDetailPayload,
  normalizeCampsiteResourceFilter,
  normalizeCampsiteResourceListPayload
} from '@/modules/campsite/campsite-resources-page-logic'

describe('campsite resources page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateCampsiteResourcesLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateCampsiteResourcesLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeCampsiteResourceFilter(' all ')).toBe('all')
    expect(normalizeCampsiteResourceFilter('   ')).toBeUndefined()
  })

  it('normalizes campsite resource list and detail payloads', () => {
    expect(
      normalizeCampsiteResourceListPayload([
        {
          id: ' campsite_001 ',
          cityId: ' 330100 ',
          cityName: ' 杭州 ',
          supplierType: ' agency ',
          supplierName: ' 湖旅营地运营 ',
          supplierProductName: ' 千岛湖营位套餐 ',
          name: ' 千岛湖房车营地 ',
          type: ' lake ',
          minPrice: 280,
          isHot: true,
          address: ' 环湖路 ',
          rating: 4.8,
          reviewCount: 156,
          siteTypeCount: 2,
          totalStock: 12,
          bookingCount: 5,
          status: ' active '
        },
        {
          id: '   ',
          name: 'missing id'
        }
      ])
    ).toEqual([
      {
        id: 'campsite_001',
        cityId: '330100',
        cityName: '杭州',
        supplierType: 'agency',
        supplierName: '湖旅营地运营',
        supplierContactName: '',
        supplierContactPhone: '',
        supplierProductName: '千岛湖营位套餐',
        supplierProductCode: '',
        name: '千岛湖房车营地',
        type: 'lake',
        minPrice: 280,
        isHot: true,
        address: '环湖路',
        rating: 4.8,
        reviewCount: 156,
        siteTypeCount: 2,
        totalStock: 12,
        bookingCount: 5,
        status: 'active'
      }
    ])

    const detail = normalizeCampsiteDetailPayload({
      id: 'campsite_001',
      supplierType: ' partner ',
      supplierName: ' 营地合作商 ',
      supplierContactName: ' 王经理 ',
      supplierContactPhone: ' 13800000000 ',
      supplierProductName: ' 湖景露营位 ',
      supplierProductCode: ' CAMP-LAKE-001 ',
      name: '千岛湖房车营地',
      minPrice: 280,
      isHot: true,
      status: 'active',
      tags: [' 湖景 ', 1],
      features: [' 轻露营 '],
      facilities: [{ name: ' 补给站 ', icon: ' shop ' }],
      checkInNotices: [' 14:00 后入住 '],
      cancellationPolicy: [{ condition: ' 入住前 24 小时取消 ', result: ' 人工审核退款 ' }],
      siteTypes: [
        {
          id: ' site_001 ',
          campsiteId: ' campsite_001 ',
          name: ' 湖景标准营位 ',
          price: 280,
          totalStock: 8,
          status: ' active '
        }
      ]
    })

    expect(detail.tags).toEqual(['湖景'])
    expect(detail.supplierType).toBe('partner')
    expect(detail.supplierName).toBe('营地合作商')
    expect(detail.supplierProductCode).toBe('CAMP-LAKE-001')
    expect(detail.facilities).toEqual([{ name: '补给站', icon: 'shop' }])
    expect(detail.siteTypes[0]).toMatchObject({
      id: 'site_001',
      price: 280,
      totalStock: 8,
      status: 'active'
    })
  })

  it('builds campsite resource and site type edit forms', () => {
    const detail = normalizeCampsiteDetailPayload({
      id: 'campsite_001',
      supplierType: ' agency ',
      supplierName: ' 湖旅营地运营 ',
      supplierContactName: ' 张主管 ',
      supplierContactPhone: ' 13900000000 ',
      supplierProductName: ' 湖景营位套餐 ',
      supplierProductCode: ' CAMP-SET-01 ',
      minPrice: 280,
      isHot: true,
      status: 'active',
      announcement: '公告',
      tags: ['湖景', '亲子'],
      features: ['轻露营'],
      facilities: [{ name: '补给站', icon: 'shop' }],
      checkInNotices: ['14:00 后入住'],
      cancellationPolicy: [{ condition: '入住前 24 小时取消', result: '人工审核退款' }],
      siteTypes: [{ id: 'site_001', price: 280, totalStock: 8, status: 'active' }]
    })

    expect(createCampsiteResourceForm(detail)).toMatchObject({
      supplierType: 'agency',
      supplierName: '湖旅营地运营',
      supplierContactName: '张主管',
      supplierContactPhone: '13900000000',
      supplierProductName: '湖景营位套餐',
      supplierProductCode: 'CAMP-SET-01',
      minPrice: 280,
      isHot: true,
      status: 'active',
      tagsText: '湖景\n亲子',
      facilitiesText: '补给站|shop',
      cancellationPolicyText: '入住前 24 小时取消|人工审核退款'
    })
    expect(createCampsiteSiteTypeForm(detail.siteTypes[0])).toEqual({
      price: 280,
      totalStock: 8,
      status: 'active'
    })
  })

  it('builds guarded campsite resource update plans', () => {
    expect(
      buildCampsiteProfileUpdatePlan({
        activeCampsiteId: 'campsite_001',
        campsiteId: 'campsite_001',
        form: createCampsiteResourceForm(null)
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildCampsiteProfileUpdatePlan({
        activeCampsiteId: '',
        campsiteId: '',
        form: createCampsiteResourceForm(null)
      })
    ).toEqual({ status: 'invalid', message: 'missing campsite id' })

    expect(
      buildCampsiteProfileUpdatePlan({
        activeCampsiteId: '',
        campsiteId: ' campsite_001 ',
        form: {
          supplierType: ' other ',
          supplierName: ' 第三方营地供应商 ',
          supplierContactName: ' 李经理 ',
          supplierContactPhone: ' 13700000000 ',
          supplierProductName: ' 亲子营位 ',
          supplierProductCode: ' CAMP-KID-001 ',
          minPrice: 299,
          isHot: false,
          status: 'inactive',
          announcement: ' Updated ',
          tagsText: '湖景\n亲子',
          featuresText: '轻露营',
          facilitiesText: '补给站|shop',
          checkInNoticesText: '14:00 后入住',
          cancellationPolicyText: '入住前 24 小时取消|人工审核退款'
        }
      })
    ).toEqual({
      status: 'ready',
      campsiteId: 'campsite_001',
      payload: {
        campsiteId: 'campsite_001',
        supplierType: 'other',
        supplierName: '第三方营地供应商',
        supplierContactName: '李经理',
        supplierContactPhone: '13700000000',
        supplierProductName: '亲子营位',
        supplierProductCode: 'CAMP-KID-001',
        minPrice: 299,
        isHot: false,
        status: 'inactive',
        announcement: 'Updated',
        tags: ['湖景', '亲子'],
        features: ['轻露营'],
        facilities: [{ name: '补给站', icon: 'shop' }],
        checkInNotices: ['14:00 后入住'],
        cancellationPolicy: [{ condition: '入住前 24 小时取消', result: '人工审核退款' }]
      }
    })
  })

  it('builds guarded campsite site type update plans', () => {
    expect(
      buildCampsiteSiteTypeUpdatePlan({
        activeSiteTypeId: 'site_001',
        siteTypeId: 'site_001',
        form: createCampsiteSiteTypeForm(null)
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildCampsiteSiteTypeUpdatePlan({
        activeSiteTypeId: '',
        siteTypeId: '',
        form: createCampsiteSiteTypeForm(null)
      })
    ).toEqual({ status: 'invalid', message: 'missing site type id' })
    expect(
      buildCampsiteSiteTypeUpdatePlan({
        activeSiteTypeId: '',
        siteTypeId: ' site_001 ',
        form: {
          price: 360,
          totalStock: 9,
          status: 'inactive'
        }
      })
    ).toEqual({
      status: 'ready',
      siteTypeId: 'site_001',
      payload: {
        siteTypeId: 'site_001',
        price: 360,
        totalStock: 9,
        status: 'inactive'
      }
    })
  })

  it('builds supplier summary labels for campsite resources', () => {
    expect(getSupplierSummaryLabel('agency', '湖旅营地运营', '湖景营位套餐')).toBe('代理供应 / 湖旅营地运营 / 湖景营位套餐')
    expect(getSupplierSummaryLabel('other', '', '')).toBe('其他供应商')
  })

  it('builds guarded campsite image and calendar operation plans', () => {
    const allowed = new Set(['campsite.resources.manage'])
    const denied = new Set(['campsite.bookings.view'])

    expect(
      buildCampsiteImageAddPlan({
        activeImageKey: 'campsite_001:image',
        campsiteId: 'campsite_001',
        form: createCampsiteImageForm(),
        permissionSet: allowed
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildCampsiteImageAddPlan({
        activeImageKey: '',
        campsiteId: 'campsite_001',
        form: createCampsiteImageForm(),
        permissionSet: denied
      })
    ).toEqual({ status: 'forbidden', actionCode: 'campsite.resources.manage', message: '暂无营地图片管理权限' })
    expect(
      buildCampsiteImageAddPlan({
        activeImageKey: '',
        campsiteId: ' campsite_001 ',
        form: { url: ' https://example.com/camp.jpg ', sort: 1 },
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      campsiteId: 'campsite_001',
      payload: { campsiteId: 'campsite_001', url: 'https://example.com/camp.jpg', sort: 1 }
    })
    expect(
      buildCampsiteImageOrderPlan({
        activeImageKey: '',
        campsiteId: ' campsite_001 ',
        images: [' https://example.com/cover.jpg ', '', 'https://example.com/camp.jpg'],
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      campsiteId: 'campsite_001',
      payload: { campsiteId: 'campsite_001', images: ['https://example.com/cover.jpg', 'https://example.com/camp.jpg'] }
    })
    expect(
      buildCampsiteImageDeletePlan({
        activeImageKey: '',
        campsiteId: 'campsite_001',
        imageUrl: 'https://example.com/cover.jpg',
        coverImage: 'https://example.com/cover.jpg',
        permissionSet: allowed
      })
    ).toEqual({ status: 'invalid', message: '封面图不能直接删除，请先更换封面图' })

    const calendarItems = normalizeCampsiteCalendarItemsPayload([
      { date: '2026-06-01', price: 399, stock: 5, status: 'available' },
      { date: '2026-06-02', price: 429, stock: 0, status: 'closed', remark: '维护' }
    ])
    expect(createCampsiteCalendarEditorForm(calendarItems, { startDate: '2026-06-01', endDate: '2026-06-02' })).toEqual({
      startDate: '2026-06-01',
      endDate: '2026-06-02',
      rowsText: '2026-06-01|399|5|available|\n2026-06-02|429|0|closed|维护'
    })
    expect(
      buildCampsiteCalendarLoadPlan({
        activeCalendarSiteTypeId: '',
        siteTypeId: ' site_001 ',
        form: { startDate: ' 2026-06-01 ', endDate: '2026-06-02' },
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      siteTypeId: 'site_001',
      payload: { siteTypeId: 'site_001', startDate: '2026-06-01', endDate: '2026-06-02' }
    })
    expect(
      buildCampsiteCalendarSavePlan({
        activeCalendarSiteTypeId: '',
        siteTypeId: ' site_001 ',
        form: { startDate: '', endDate: '', rowsText: '2026-06-01|399|5|available\n2026-06-02|429|0|closed|维护' },
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      siteTypeId: 'site_001',
      payload: {
        siteTypeId: 'site_001',
        items: [
          { date: '2026-06-01', price: 399, stock: 5, status: 'available' },
          { date: '2026-06-02', price: 429, stock: 0, status: 'closed', remark: '维护' }
        ]
      }
    })
  })
})
