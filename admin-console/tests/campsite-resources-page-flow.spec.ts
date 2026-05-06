import { describe, expect, it } from 'vitest'
import {
  buildCampsiteProfileUpdatePlan,
  buildCampsiteSiteTypeUpdatePlan,
  createCampsiteResourceForm,
  createCampsiteSiteTypeForm,
  evaluateCampsiteResourcesLoad,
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
})
