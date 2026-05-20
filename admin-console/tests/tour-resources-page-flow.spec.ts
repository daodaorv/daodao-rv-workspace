import { describe, expect, it } from 'vitest'
import {
  buildTourCalendarLoadPlan,
  buildTourCalendarSavePlan,
  buildTourImageAddPlan,
  buildTourImageDeletePlan,
  buildTourImageOrderPlan,
  buildTourBatchUpdatePlan,
  buildTourProfileUpdatePlan,
  createTourCalendarEditorForm,
  createTourImageForm,
  createTourBatchForm,
  createTourResourceForm,
  evaluateTourResourcesLoad,
  getSupplierSummaryLabel,
  normalizeTourCalendarItemsPayload,
  normalizeTourDetailPayload,
  normalizeTourResourceFilter,
  normalizeTourResourceListPayload
} from '@/modules/tour/tour-resources-page-logic'

describe('tour resources page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateTourResourcesLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateTourResourcesLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeTourResourceFilter(' all ')).toBe('all')
    expect(normalizeTourResourceFilter('   ')).toBeUndefined()
  })

  it('normalizes tour resource list and detail payloads', () => {
    expect(
      normalizeTourResourceListPayload([
        {
          id: ' tour_001 ',
          supplierType: ' partner ',
          supplierName: ' 高原旅行社 ',
          supplierProductName: ' 稻城深度游产品 ',
          title: ' 稻城亚丁房车深度游 ',
          destination: ' 四川稻城 ',
          days: 7,
          minPeople: 5,
          maxPeople: 12,
          minPrice: 4980,
          childPrice: 2490,
          isHot: true,
          status: ' active ',
          batchCount: 2,
          activeBatchCount: 2,
          bookingCount: 5
        },
        {
          id: '   ',
          title: 'missing id'
        }
      ])
    ).toEqual([
      {
        id: 'tour_001',
        supplierType: 'partner',
        supplierName: '高原旅行社',
        supplierContactName: '',
        supplierContactPhone: '',
        supplierProductName: '稻城深度游产品',
        supplierProductCode: '',
        title: '稻城亚丁房车深度游',
        destination: '四川稻城',
        days: 7,
        minPeople: 5,
        maxPeople: 12,
        minPrice: 4980,
        childPrice: 2490,
        isHot: true,
        status: 'active',
        batchCount: 2,
        activeBatchCount: 2,
        bookingCount: 5,
        createdAt: '',
        updatedAt: ''
      }
    ])

    const detail = normalizeTourDetailPayload({
      id: 'tour_001',
      supplierType: ' agency ',
      supplierName: ' 西南旅行代理 ',
      supplierContactName: ' 赵经理 ',
      supplierContactPhone: ' 13600000000 ',
      supplierProductName: ' 稻城暑期团 ',
      supplierProductCode: ' TOUR-DC-001 ',
      title: '稻城亚丁房车深度游',
      minPrice: 4980,
      pricePerPerson: 4980,
      childPrice: 2490,
      minPeople: 5,
      maxPeople: 12,
      isHot: true,
      status: 'active',
      tags: [' 摄影 ', 1],
      priceIncludes: [' 领队 '],
      priceExcludes: [' 大交通 '],
      bookingNotices: [' 携带身份证 '],
      cancellationPolicy: [{ condition: ' 出发前 24 小时 ', result: ' 人工审核退款 ' }],
      batches: [
        {
          id: ' batch_001 ',
          tourId: ' tour_001 ',
          departureDate: ' 2026-06-18 ',
          status: ' confirmed ',
          currentPeople: 6,
          maxPeople: 12
        }
      ]
    })

    expect(detail.tags).toEqual(['摄影'])
    expect(detail.supplierType).toBe('agency')
    expect(detail.supplierName).toBe('西南旅行代理')
    expect(detail.supplierProductCode).toBe('TOUR-DC-001')
    expect(detail.priceIncludes).toEqual(['领队'])
    expect(detail.cancellationPolicy).toEqual([{ condition: '出发前 24 小时', result: '人工审核退款' }])
    expect(detail.batches[0]).toMatchObject({
      id: 'batch_001',
      departureDate: '2026-06-18',
      status: 'confirmed',
      currentPeople: 6,
      maxPeople: 12
    })
  })

  it('builds tour resource and batch edit forms', () => {
    const detail = normalizeTourDetailPayload({
      id: 'tour_001',
      supplierType: ' partner ',
      supplierName: ' 稻城合作社 ',
      supplierContactName: ' 陈经理 ',
      supplierContactPhone: ' 13500000000 ',
      supplierProductName: ' 稻城高原摄影线 ',
      supplierProductCode: ' TOUR-HL-01 ',
      pricePerPerson: 4980,
      childPrice: 2490,
      minPeople: 5,
      maxPeople: 12,
      isHot: true,
      status: 'active',
      announcement: '公告',
      tags: ['摄影', '高原'],
      priceIncludes: ['领队'],
      priceExcludes: ['大交通'],
      bookingNotices: ['携带身份证'],
      cancellationPolicy: [{ condition: '出发前 24 小时', result: '人工审核退款' }],
      batches: [{ id: 'batch_001', departureDate: '2026-06-18', status: 'confirmed', currentPeople: 6, maxPeople: 12 }]
    })

    expect(createTourResourceForm(detail)).toMatchObject({
      supplierType: 'partner',
      supplierName: '稻城合作社',
      supplierContactName: '陈经理',
      supplierContactPhone: '13500000000',
      supplierProductName: '稻城高原摄影线',
      supplierProductCode: 'TOUR-HL-01',
      pricePerPerson: 4980,
      childPrice: 2490,
      minPeople: 5,
      maxPeople: 12,
      isHot: true,
      status: 'active',
      tagsText: '摄影\n高原',
      priceIncludesText: '领队',
      cancellationPolicyText: '出发前 24 小时|人工审核退款'
    })
    expect(createTourBatchForm(detail.batches[0])).toEqual({
      departureDate: '2026-06-18',
      maxPeople: 12,
      status: 'confirmed'
    })
  })

  it('builds guarded tour resource update plans', () => {
    expect(
      buildTourProfileUpdatePlan({
        activeTourId: 'tour_001',
        tourId: 'tour_001',
        form: createTourResourceForm(null)
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildTourProfileUpdatePlan({
        activeTourId: '',
        tourId: '',
        form: createTourResourceForm(null)
      })
    ).toEqual({ status: 'invalid', message: 'missing tour id' })
    expect(
      buildTourProfileUpdatePlan({
        activeTourId: '',
        tourId: 'tour_001',
        form: {
          ...createTourResourceForm(null),
          minPeople: 8,
          maxPeople: 6
        }
      })
    ).toEqual({ status: 'invalid', message: 'max people must be greater than or equal to min people' })

    expect(
      buildTourProfileUpdatePlan({
        activeTourId: '',
        tourId: ' tour_001 ',
        form: {
          supplierType: ' other ',
          supplierName: ' 第三方路线供应商 ',
          supplierContactName: ' 周经理 ',
          supplierContactPhone: ' 13400000000 ',
          supplierProductName: ' 稻城亲子体验团 ',
          supplierProductCode: ' TOUR-KID-02 ',
          pricePerPerson: 5199,
          childPrice: 2599,
          minPeople: 4,
          maxPeople: 11,
          isHot: false,
          status: 'inactive',
          announcement: ' Updated ',
          tagsText: '摄影\n高原',
          priceIncludesText: '领队',
          priceExcludesText: '大交通',
          bookingNoticesText: '携带身份证',
          cancellationPolicyText: '出发前 24 小时|人工审核退款'
        }
      })
    ).toEqual({
      status: 'ready',
      tourId: 'tour_001',
      payload: {
        tourId: 'tour_001',
        supplierType: 'other',
        supplierName: '第三方路线供应商',
        supplierContactName: '周经理',
        supplierContactPhone: '13400000000',
        supplierProductName: '稻城亲子体验团',
        supplierProductCode: 'TOUR-KID-02',
        pricePerPerson: 5199,
        childPrice: 2599,
        minPeople: 4,
        maxPeople: 11,
        isHot: false,
        status: 'inactive',
        announcement: 'Updated',
        tags: ['摄影', '高原'],
        priceIncludes: ['领队'],
        priceExcludes: ['大交通'],
        bookingNotices: ['携带身份证'],
        cancellationPolicy: [{ condition: '出发前 24 小时', result: '人工审核退款' }]
      }
    })
  })

  it('builds guarded tour batch update plans', () => {
    expect(
      buildTourBatchUpdatePlan({
        activeBatchId: 'batch_001',
        batchId: 'batch_001',
        currentPeople: 6,
        form: createTourBatchForm(null)
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildTourBatchUpdatePlan({
        activeBatchId: '',
        batchId: '',
        currentPeople: 0,
        form: createTourBatchForm(null)
      })
    ).toEqual({ status: 'invalid', message: 'missing batch id' })
    expect(
      buildTourBatchUpdatePlan({
        activeBatchId: '',
        batchId: 'batch_001',
        currentPeople: 6,
        form: {
          departureDate: '',
          maxPeople: 12,
          status: 'confirmed'
        }
      })
    ).toEqual({ status: 'invalid', message: 'missing departure date' })
    expect(
      buildTourBatchUpdatePlan({
        activeBatchId: '',
        batchId: 'batch_001',
        currentPeople: 6,
        form: {
          departureDate: '2026-06-19',
          maxPeople: 5,
          status: 'confirmed'
        }
      })
    ).toEqual({ status: 'invalid', message: 'max people cannot be lower than current people' })

    expect(
      buildTourBatchUpdatePlan({
        activeBatchId: '',
        batchId: ' batch_001 ',
        currentPeople: 6,
        form: {
          departureDate: '2026-06-19',
          maxPeople: 13,
          status: 'confirmed'
        }
      })
    ).toEqual({
      status: 'ready',
      batchId: 'batch_001',
      payload: {
        batchId: 'batch_001',
        departureDate: '2026-06-19',
        maxPeople: 13,
        status: 'confirmed'
      }
    })
  })

  it('builds guarded tour image and calendar operation plans', () => {
    const allowed = new Set(['tour.resources.manage'])
    const denied = new Set(['tour.bookings.view'])

    expect(
      buildTourImageAddPlan({
        activeImageKey: 'tour_001:image',
        tourId: 'tour_001',
        form: createTourImageForm(),
        permissionSet: allowed
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildTourImageAddPlan({
        activeImageKey: '',
        tourId: 'tour_001',
        form: createTourImageForm(),
        permissionSet: denied
      })
    ).toEqual({ status: 'forbidden', actionCode: 'tour.resources.manage', message: '暂无旅游图片管理权限' })
    expect(
      buildTourImageAddPlan({
        activeImageKey: '',
        tourId: ' tour_001 ',
        form: { url: ' https://example.com/tour.jpg ', sort: 1 },
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      tourId: 'tour_001',
      payload: { tourId: 'tour_001', url: 'https://example.com/tour.jpg', sort: 1 }
    })
    expect(
      buildTourImageOrderPlan({
        activeImageKey: '',
        tourId: ' tour_001 ',
        images: [' https://example.com/cover.jpg ', '', 'https://example.com/tour.jpg'],
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      tourId: 'tour_001',
      payload: { tourId: 'tour_001', images: ['https://example.com/cover.jpg', 'https://example.com/tour.jpg'] }
    })
    expect(
      buildTourImageDeletePlan({
        activeImageKey: '',
        tourId: 'tour_001',
        imageUrl: 'https://example.com/cover.jpg',
        coverImage: 'https://example.com/cover.jpg',
        permissionSet: allowed
      })
    ).toEqual({ status: 'invalid', message: '封面图不能直接删除，请先更换封面图' })

    const calendarItems = normalizeTourCalendarItemsPayload([
      { date: '2026-06-18', adultPrice: 5299, childPrice: 2699, stock: 8, status: 'available' },
      { date: '2026-06-19', adultPrice: 5399, childPrice: 2799, stock: 6, status: 'closed', remark: '管制' }
    ])
    expect(createTourCalendarEditorForm(calendarItems, { startDate: '2026-06-18', endDate: '2026-06-19' })).toEqual({
      startDate: '2026-06-18',
      endDate: '2026-06-19',
      rowsText: '2026-06-18|5299|2699|8|available|\n2026-06-19|5399|2799|6|closed|管制'
    })
    expect(
      buildTourCalendarLoadPlan({
        activeCalendarBatchId: '',
        batchId: ' batch_001 ',
        form: { startDate: ' 2026-06-18 ', endDate: '2026-06-19' },
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      batchId: 'batch_001',
      payload: { batchId: 'batch_001', startDate: '2026-06-18', endDate: '2026-06-19' }
    })
    expect(
      buildTourCalendarSavePlan({
        activeCalendarBatchId: '',
        batchId: ' batch_001 ',
        currentPeople: 6,
        form: { startDate: '', endDate: '', rowsText: '2026-06-18|5299|2699|8|available\n2026-06-19|5399|2799|6|closed|管制' },
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      batchId: 'batch_001',
      payload: {
        batchId: 'batch_001',
        items: [
          { date: '2026-06-18', adultPrice: 5299, childPrice: 2699, stock: 8, status: 'available' },
          { date: '2026-06-19', adultPrice: 5399, childPrice: 2799, stock: 6, status: 'closed', remark: '管制' }
        ]
      }
    })
    expect(
      buildTourCalendarSavePlan({
        activeCalendarBatchId: '',
        batchId: 'batch_001',
        currentPeople: 6,
        form: { startDate: '', endDate: '', rowsText: '2026-06-20|5299|2699|5|available' },
        permissionSet: allowed
      })
    ).toEqual({ status: 'invalid', message: '库存不能低于当前已报名人数' })
  })

  it('builds supplier summary labels for tour resources', () => {
    expect(getSupplierSummaryLabel('partner', '高原旅行社', '稻城深度游产品')).toBe('合作供应 / 高原旅行社 / 稻城深度游产品')
    expect(getSupplierSummaryLabel('other', '', '')).toBe('其他供应商')
  })
})
