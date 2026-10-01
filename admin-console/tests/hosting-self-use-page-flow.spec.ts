import { describe, expect, it } from 'vitest'
import type {
  HostingSelfUseRequestRecord,
  ReviewHostingSelfUseRequestResult
} from '@/api/types'
import {
  buildHostingSelfUseReviewPlan,
  buildHostingSelfUseReviewSuccessPlan,
  evaluateHostingSelfUseLoad,
  normalizeHostingSelfUseListPayload,
  normalizeHostingSelfUsePagination,
  normalizeHostingSelfUseRequestPayload,
  normalizeHostingSelfUseStatusFilter
} from '@/modules/hosting/hosting-self-use-review-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

function createApplication(
  overrides: Partial<HostingSelfUseRequestRecord> = {}
): HostingSelfUseRequestRecord {
  return {
    id: 'self-use-1',
    applicationNo: 'HSU202605010001',
    vehicleId: 'vehicle-1',
    vehicleName: 'Daodao V90',
    plateNumber: '浙A12345',
    pickupStoreId: 'store_hz_001',
    pickupStoreName: '杭州西湖门店',
    returnStoreId: 'store_hz_001',
    returnStoreName: '杭州西湖门店',
    pickupTime: '2026-05-02T10:00:00.000Z',
    returnTime: '2026-05-04T10:00:00.000Z',
    insurancePlan: 'basic',
    differentLocation: false,
    serviceFee: 300,
    insuranceFee: 100,
    crossCityFee: 0,
    totalFee: 400,
    status: 'pending',
    reviewRemark: null,
    reviewedAt: null,
    orderId: null,
    orderNo: null,
    fulfillmentTaskId: null,
    fulfillmentTaskNo: null,
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z',
    applicant: {
      id: 'user-1',
      nickname: 'hosting user',
      phone: '13800000000'
    },
    ...overrides
  }
}

describe('hosting self-use page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateHostingSelfUseLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateHostingSelfUseLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes self-use status filters before requests', () => {
    expect(normalizeHostingSelfUseStatusFilter(' pending ')).toBe('pending')
    expect(normalizeHostingSelfUseStatusFilter(' all ')).toBeUndefined()
    expect(normalizeHostingSelfUseStatusFilter('   ')).toBeUndefined()
    expect(normalizeHostingSelfUseStatusFilter(123)).toBeUndefined()
    expect(normalizeHostingSelfUseStatusFilter(null)).toBeUndefined()
  })

  it('keeps valid self-use list payload usable for page state', () => {
    const application = createApplication()

    expect(
      normalizeHostingSelfUseListPayload(
        {
          applications: [application],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 21,
            pages: 3
          }
        },
        fallbackPagination
      )
    ).toEqual({
      applications: [application],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 21,
        pages: 3
      }
    })
  })

  it('defaults malformed application and pagination payload before writing page state', () => {
    expect(
      normalizeHostingSelfUseListPayload(
        {
          applications: 'not-applications',
          pagination: {
            current: '2',
            pageSize: Infinity,
            total: '3',
            pages: Number.NaN
          }
        },
        {
          current: 4,
          pageSize: 30,
          total: 99,
          pages: 8
        }
      )
    ).toEqual({
      applications: [],
      pagination: {
        current: 4,
        pageSize: 30,
        total: 0,
        pages: 8
      }
    })
  })

  it('normalizes malformed self-use request items before writing page state', () => {
    expect(
      normalizeHostingSelfUseRequestPayload({
        id: 123,
        applicationNo: null,
        vehicleId: [],
        vehicleName: {},
        plateNumber: null,
        pickupStoreId: 'store_hz_001',
        pickupStoreName: 123,
        returnStoreId: {},
        returnStoreName: undefined,
        pickupTime: '2026-05-02T10:00:00.000Z',
        returnTime: 987,
        insurancePlan: undefined,
        differentLocation: 'yes',
        serviceFee: Number.NaN,
        insuranceFee: 100,
        crossCityFee: '0',
        totalFee: Infinity,
        status: 'pending',
        reviewRemark: undefined,
        reviewedAt: 123,
        orderId: null,
        orderNo: 456,
        fulfillmentTaskId: ' task-1 ',
        fulfillmentTaskNo: [],
        createdAt: '2026-05-01',
        updatedAt: null,
        applicant: {
          id: 123,
          nickname: 'hosting user',
          phone: null
        }
      })
    ).toEqual({
      id: '',
      applicationNo: '',
      vehicleId: '',
      vehicleName: undefined,
      plateNumber: null,
      pickupStoreId: 'store_hz_001',
      pickupStoreName: undefined,
      returnStoreId: '',
      returnStoreName: undefined,
      pickupTime: '2026-05-02T10:00:00.000Z',
      returnTime: '',
      insurancePlan: undefined,
      differentLocation: false,
      serviceFee: 0,
      insuranceFee: 100,
      crossCityFee: 0,
      totalFee: 0,
      status: 'pending',
      reviewRemark: undefined,
      reviewedAt: undefined,
      orderId: null,
      orderNo: undefined,
      fulfillmentTaskId: ' task-1 ',
      fulfillmentTaskNo: undefined,
      createdAt: '2026-05-01',
      updatedAt: undefined,
      applicant: {
        id: '',
        nickname: 'hosting user',
        phone: ''
      }
    })
  })

  it('normalizes malformed applicant to null before writing page state', () => {
    expect(
      normalizeHostingSelfUseRequestPayload({
        ...createApplication(),
        applicant: 'bad-applicant'
      }).applicant
    ).toBeNull()
  })

  it('normalizes malformed pagination before writing page state', () => {
    expect(
      normalizeHostingSelfUsePagination(
        {
          current: '2',
          pageSize: Infinity,
          total: '3',
          pages: Number.NaN
        },
        {
          current: 4,
          pageSize: 30,
          total: 99,
          pages: 8
        },
        2
      )
    ).toEqual({
      current: 4,
      pageSize: 30,
      total: 2,
      pages: 8
    })
  })

  it('returns busy before confirmation side effects when another review is active', () => {
    expect(
      buildHostingSelfUseReviewPlan({
        activeApplicationId: 'self-use-active',
        activeAction: 'approve',
        application: createApplication(),
        action: 'reject'
      })
    ).toEqual({
      status: 'busy'
    })
  })

  it('rejects review attempts when the application id is missing', () => {
    expect(
      buildHostingSelfUseReviewPlan({
        activeApplicationId: '',
        activeAction: '',
        application: createApplication({
          id: '   '
        }),
        action: 'approve'
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_application_id',
      message: '缺少托管自用申请 ID'
    })
  })

  it('rejects direct review attempts for applications that are not pending', () => {
    expect(
      buildHostingSelfUseReviewPlan({
        activeApplicationId: '',
        activeAction: '',
        application: createApplication({
          status: 'approved'
        }),
        action: 'reject'
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '当前托管自用申请不支持审核'
    })
  })

  it('builds a ready review plan with trimmed application identity', () => {
    expect(
      buildHostingSelfUseReviewPlan({
        activeApplicationId: '',
        activeAction: '',
        application: createApplication({
          id: ' self-use-1 ',
          applicationNo: ' HSU202605010001 '
        }),
        action: 'approve'
      })
    ).toEqual({
      status: 'ready',
      applicationId: 'self-use-1',
      applicationNo: 'HSU202605010001',
      action: 'approve'
    })
  })

  it('records approval results with generated order and fulfillment task context', () => {
    const result: ReviewHostingSelfUseRequestResult = {
      id: 'self-use-1',
      applicationNo: ' HSU202605010001 ',
      action: 'approve',
      status: 'approved',
      reviewRemark: 'approved',
      reviewedAt: '2026-05-01T10:00:00.000Z',
      orderId: ' order-1 ',
      orderNo: ' DD202605010001 ',
      fulfillmentTaskId: ' task-1 ',
      fulfillmentTaskNo: ' TK202605010001 '
    }

    expect(buildHostingSelfUseReviewSuccessPlan(result, 'approve')).toEqual({
      status: 'record_approval_result',
      applicationNo: 'HSU202605010001',
      result: {
        id: 'self-use-1',
        applicationNo: 'HSU202605010001',
        action: 'approve',
        status: 'approved',
        reviewRemark: 'approved',
        reviewedAt: '2026-05-01T10:00:00.000Z',
        orderId: 'order-1',
        orderNo: 'DD202605010001',
        fulfillmentTaskId: 'task-1',
        fulfillmentTaskNo: 'TK202605010001'
      }
    })
  })

  it('falls back to reloading the list for rejection results', () => {
    expect(
      buildHostingSelfUseReviewSuccessPlan(
        {
          id: 'self-use-1',
          applicationNo: ' HSU202605010001 ',
          action: 'reject',
          status: 'rejected',
          orderId: null,
          orderNo: null,
          fulfillmentTaskId: null,
          fulfillmentTaskNo: null
        },
        'reject'
      )
    ).toEqual({
      status: 'reload',
      applicationNo: 'HSU202605010001'
    })
  })
})
