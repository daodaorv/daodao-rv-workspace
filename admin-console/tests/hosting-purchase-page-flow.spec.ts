import { describe, expect, it } from 'vitest'
import type { HostingPurchaseApplicationRecord } from '@/api/types/hosting'
import {
  buildHostingPurchaseReviewPlan,
  evaluateHostingPurchaseLoad,
  normalizeHostingPurchaseApplicationPayload,
  normalizeHostingPurchaseListPayload,
  normalizeHostingPurchasePagination,
  normalizeHostingPurchaseStatusFilter
} from '@/modules/hosting/hosting-purchase-review-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

function createApplication(
  overrides: Partial<HostingPurchaseApplicationRecord> = {}
): HostingPurchaseApplicationRecord {
  return {
    id: 'purchase-1',
    applicationNo: 'HPA202605010001',
    source: 'new_car_apply',
    modelId: 'hosting_model_v90',
    modelName: 'V90',
    contactName: 'purchase user',
    contactPhone: '13800000000',
    city: 'Hangzhou',
    purchaseMethod: 'full_payment',
    budget: 360000,
    remark: 'ready',
    status: 'pending',
    reviewRemark: null,
    reviewedAt: null,
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z',
    applicant: {
      id: 'user-1',
      nickname: 'buyer',
      phone: '13800000000'
    },
    model: {
      id: 'hosting_model_v90',
      name: 'V90',
      brand: 'Daodao RV',
      image: null
    },
    ...overrides
  }
}

describe('hosting purchase page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateHostingPurchaseLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateHostingPurchaseLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes hosting purchase status filters before requests', () => {
    expect(normalizeHostingPurchaseStatusFilter(' pending ')).toBe('pending')
    expect(normalizeHostingPurchaseStatusFilter(' all ')).toBeUndefined()
    expect(normalizeHostingPurchaseStatusFilter('   ')).toBeUndefined()
    expect(normalizeHostingPurchaseStatusFilter(123)).toBeUndefined()
    expect(normalizeHostingPurchaseStatusFilter(null)).toBeUndefined()
  })

  it('keeps valid hosting purchase list payload usable for page state', () => {
    const application = createApplication()

    expect(
      normalizeHostingPurchaseListPayload(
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
      normalizeHostingPurchaseListPayload(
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

  it('normalizes malformed application items before writing page state', () => {
    expect(
      normalizeHostingPurchaseApplicationPayload({
        id: 123,
        applicationNo: null,
        source: 'new_car_apply',
        modelId: [],
        modelName: {},
        contactName: 'User',
        contactPhone: 138,
        city: undefined,
        purchaseMethod: 'full_payment',
        budget: Number.NaN,
        remark: 123,
        status: 'pending',
        reviewRemark: undefined,
        reviewedAt: 123,
        createdAt: '2026-05-01',
        updatedAt: [],
        applicant: {
          id: 123,
          nickname: 'buyer',
          phone: null
        },
        model: {
          id: 456,
          name: 'V90',
          brand: null,
          image: 789
        }
      })
    ).toEqual({
      id: '',
      applicationNo: '',
      source: 'new_car_apply',
      modelId: undefined,
      modelName: undefined,
      contactName: 'User',
      contactPhone: '',
      city: undefined,
      purchaseMethod: 'full_payment',
      budget: undefined,
      remark: undefined,
      status: 'pending',
      reviewRemark: undefined,
      reviewedAt: undefined,
      createdAt: '2026-05-01',
      updatedAt: undefined,
      applicant: {
        id: '',
        nickname: 'buyer',
        phone: ''
      },
      model: {
        id: '',
        name: 'V90',
        brand: null,
        image: undefined
      }
    })
  })

  it('normalizes malformed applicant and model objects to null before writing page state', () => {
    const normalized = normalizeHostingPurchaseApplicationPayload({
      ...createApplication(),
      applicant: 'bad-applicant',
      model: ['bad-model']
    })

    expect(normalized.applicant).toBeNull()
    expect(normalized.model).toBeNull()
  })

  it('normalizes malformed pagination before writing page state', () => {
    expect(
      normalizeHostingPurchasePagination(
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
      buildHostingPurchaseReviewPlan({
        activeApplicationId: 'purchase-active',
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
      buildHostingPurchaseReviewPlan({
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
      message: '缺少托管购车申请 ID'
    })
  })

  it('rejects direct review attempts for applications that are not pending', () => {
    expect(
      buildHostingPurchaseReviewPlan({
        activeApplicationId: '',
        activeAction: '',
        application: createApplication({
          status: 'approved'
        }),
        action: 'reject'
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '当前托管购车申请不支持审核'
    })
  })

  it('builds a ready review plan with trimmed application identity', () => {
    expect(
      buildHostingPurchaseReviewPlan({
        activeApplicationId: '',
        activeAction: '',
        application: createApplication({
          id: ' purchase-1 ',
          applicationNo: ' HPA202605010001 '
        }),
        action: 'approve'
      })
    ).toEqual({
      status: 'ready',
      applicationId: 'purchase-1',
      applicationNo: 'HPA202605010001',
      action: 'approve'
    })
  })
})
