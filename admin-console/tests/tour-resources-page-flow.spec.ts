import { describe, expect, it } from 'vitest'
import {
  buildTourBatchUpdatePlan,
  buildTourProfileUpdatePlan,
  createTourBatchForm,
  createTourResourceForm,
  evaluateTourResourcesLoad,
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
})
