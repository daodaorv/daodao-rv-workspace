import { describe, expect, it } from 'vitest'
import type {
  HostingOwnerCarApplicationRecord,
  ReviewHostingOwnerCarApplicationResult
} from '@/api/types'
import {
  buildDefaultHostingOwnerCarVerificationDraft,
  buildHostingOwnerCarVerificationCompletionPlan,
  buildHostingOwnerCarReviewPlan,
  buildHostingOwnerCarReviewSuccessPlan,
  evaluateHostingOwnerCarLoad,
  normalizeHostingOwnerCarApplicationPayload,
  normalizeHostingOwnerCarListPayload,
  normalizeHostingOwnerCarPagination,
  normalizeHostingOwnerCarStatusFilter
} from '@/modules/hosting/hosting-owner-car-review-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

function createApplication(
  overrides: Partial<HostingOwnerCarApplicationRecord> = {}
): HostingOwnerCarApplicationRecord {
  return {
    id: 'owner-car-1',
    applicationNo: 'HOC202605010001',
    ownerName: 'Owner User',
    phone: '13800000000',
    cityId: '330100',
    cityName: '杭州',
    storeId: 'store_hz_001',
    storeName: '杭州西湖门店',
    licenseImage: 'https://assets.example/license.jpg',
    photos: ['https://assets.example/car-1.jpg'],
    status: 'pending',
    reviewRemark: null,
    createdAt: '2026-05-01T08:00:00.000Z',
    updatedAt: '2026-05-01T09:00:00.000Z',
    reviewedAt: null,
    fulfillmentTaskId: null,
    fulfillmentTaskNo: null,
    fulfillmentTaskStatus: null,
    assetStatus: 'pending',
    vin: null,
    vehicleId: null,
    bindingId: null,
    contractNo: null,
    contractFileUrl: null,
    signatureAssetUrl: null,
    onboardedAt: null,
    ...overrides
  }
}

describe('hosting owner-car page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateHostingOwnerCarLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateHostingOwnerCarLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes owner-car status filters before requests', () => {
    expect(normalizeHostingOwnerCarStatusFilter(' verify_pending ')).toBe('verify_pending')
    expect(normalizeHostingOwnerCarStatusFilter(' all ')).toBeUndefined()
    expect(normalizeHostingOwnerCarStatusFilter('   ')).toBeUndefined()
    expect(normalizeHostingOwnerCarStatusFilter(123)).toBeUndefined()
    expect(normalizeHostingOwnerCarStatusFilter(null)).toBeUndefined()
  })

  it('keeps valid owner-car list payload usable for page state', () => {
    const application = createApplication()

    expect(
      normalizeHostingOwnerCarListPayload(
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
      normalizeHostingOwnerCarListPayload(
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

  it('normalizes malformed owner-car application items before writing page state', () => {
    expect(
      normalizeHostingOwnerCarApplicationPayload({
        id: 123,
        applicationNo: null,
        ownerName: 'Owner',
        phone: 138,
        cityId: [],
        cityName: '杭州',
        storeId: {},
        storeName: 'Store',
        licenseImage: undefined,
        photos: ['keep.jpg', 123, '', null],
        status: 'pending',
        reviewRemark: undefined,
        createdAt: '2026-05-01',
        updatedAt: [],
        reviewedAt: 123,
        fulfillmentTaskId: ' task-1 ',
        fulfillmentTaskNo: null,
        fulfillmentTaskStatus: 456,
        assetStatus: ' onboarded ',
        vin: ' LDDRV202605100001 ',
        vehicleId: ' vehicle_001 ',
        bindingId: ' binding_001 ',
        contractNo: ' HC-2026-001 ',
        contractFileUrl: ' https://example.com/contract.pdf ',
        signatureAssetUrl: ' https://example.com/signature.png ',
        onboardedAt: '2026-05-10T08:00:00.000Z'
      })
    ).toEqual({
      id: '',
      applicationNo: '',
      ownerName: 'Owner',
      phone: '',
      cityId: '',
      cityName: '杭州',
      storeId: '',
      storeName: 'Store',
      licenseImage: undefined,
      photos: ['keep.jpg', ''],
      status: 'pending',
      reviewRemark: undefined,
      createdAt: '2026-05-01',
      updatedAt: undefined,
      reviewedAt: undefined,
      fulfillmentTaskId: ' task-1 ',
      fulfillmentTaskNo: null,
      fulfillmentTaskStatus: undefined,
      fulfillmentAssigneeId: undefined,
      fulfillmentAssigneeName: undefined,
      fulfillmentAssigneePhone: undefined,
      assetStatus: 'onboarded',
      vin: 'LDDRV202605100001',
      vehicleId: 'vehicle_001',
      bindingId: 'binding_001',
      contractNo: 'HC-2026-001',
      contractFileUrl: 'https://example.com/contract.pdf',
      signatureAssetUrl: 'https://example.com/signature.png',
      onboardedAt: '2026-05-10T08:00:00.000Z'
    })
  })

  it('normalizes malformed pagination before writing page state', () => {
    expect(
      normalizeHostingOwnerCarPagination(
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
      buildHostingOwnerCarReviewPlan({
        activeApplicationId: 'owner-car-active',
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
      buildHostingOwnerCarReviewPlan({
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
      message: '缺少自有车托管申请 ID'
    })
  })

  it('rejects direct review attempts for applications that are not pending', () => {
    expect(
      buildHostingOwnerCarReviewPlan({
        activeApplicationId: '',
        activeAction: '',
        application: createApplication({
          status: 'verify_pending'
        }),
        action: 'reject'
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '当前自有车托管申请不支持审核'
    })
  })

  it('builds a ready review plan with trimmed application identity', () => {
    expect(
      buildHostingOwnerCarReviewPlan({
        activeApplicationId: '',
        activeAction: '',
        application: createApplication({
          id: ' owner-car-1 ',
          applicationNo: ' HOC202605010001 '
        }),
        action: 'approve'
      })
    ).toEqual({
      status: 'ready',
      applicationId: 'owner-car-1',
      applicationNo: 'HOC202605010001',
      action: 'approve'
    })
  })

  it('keeps assignment inside hosting center when approval returns a valid task id', () => {
    const result: ReviewHostingOwnerCarApplicationResult = {
      id: 'owner-car-1',
      applicationNo: 'HOC202605010001',
      action: 'approve',
      status: 'verify_pending',
      fulfillmentTaskId: ' task-1 ',
      fulfillmentTaskNo: ' TK202605010001 ',
      fulfillmentTaskStatus: 'pending'
    }

    expect(buildHostingOwnerCarReviewSuccessPlan(result, 'approve')).toEqual({
      status: 'reload_with_assignment',
      applicationNo: 'HOC202605010001',
      taskId: 'task-1',
      taskNo: 'TK202605010001'
    })
  })

  it('falls back to reloading the list when review success has no usable task id', () => {
    expect(
      buildHostingOwnerCarReviewSuccessPlan(
        {
          id: 'owner-car-1',
          applicationNo: 'HOC202605010001',
          action: 'approve',
          status: 'verify_pending',
          fulfillmentTaskId: '   ',
          fulfillmentTaskNo: null
        },
        'approve'
      )
    ).toEqual({
      status: 'reload',
      applicationNo: 'HOC202605010001'
    })

    expect(
      buildHostingOwnerCarReviewSuccessPlan(
        {
          id: 'owner-car-1',
          applicationNo: 'HOC202605010001',
          action: 'reject',
          status: 'rejected',
          fulfillmentTaskId: 'task-1',
          fulfillmentTaskNo: 'TK202605010001'
        },
        'reject'
      )
    ).toEqual({
      status: 'reload',
      applicationNo: 'HOC202605010001'
    })
  })

  it('builds a pc hosting verification completion payload with asset intake', () => {
    expect(
      buildHostingOwnerCarVerificationCompletionPlan({
        acting: false,
        application: createApplication({
          status: 'verify_pending',
          fulfillmentTaskId: ' task-hosting-1 ',
          photos: ['https://assets.example/car-1.jpg']
        }),
        draft: {
          ...buildDefaultHostingOwnerCarVerificationDraft(),
          vin: ' lddrv202605240001 ',
          licensePlate: ' 浙A12345 ',
          vehicleName: ' 张三的托管房车 ',
          brand: ' 大通 ',
          model: ' V90 ',
          vehicleStatus: 'available',
          dailyPriceYuan: '699.5',
          seats: '4',
          beds: '2',
          transmission: '自动挡',
          fuelType: '柴油',
          photoUrls: 'https://assets.example/car-1.jpg\nhttps://assets.example/car-2.jpg',
          signatureAssetUrl: ' https://assets.example/signature.png ',
          contractNo: ' HC-2026-001 ',
          contractFileUrl: ' https://assets.example/contract.pdf ',
          contractSignedAt: '2026-05-24 10:00:00',
          contractStartDate: '2026-05-25',
          contractEndDate: '2027-05-24',
          revenueSharePercent: '70',
          operationCertificateNo: 'OP-001',
          insuranceStatus: '已投保',
          insuranceExpireAt: '2027-05-24',
          inspectionExpireAt: '2027-04-30',
          nextMaintenanceAt: '2026-08-01',
          summary: ' 车辆资料齐全，准予入库运营 '
        }
      })
    ).toEqual({
      status: 'ready',
      taskId: 'task-hosting-1',
      payload: {
        status: 'completed',
        note: '车辆资料齐全，准予入库运营',
        completionResult: {
          resultType: 'pc_admin_hosting_verification',
          summary: '车辆资料齐全，准予入库运营',
          checklist: [
            {
              code: 'pc_asset_intake',
              label: 'PC 端核验入库',
              passed: true,
              remark: '车辆资料齐全，准予入库运营',
              attachments: ['https://assets.example/car-1.jpg', 'https://assets.example/car-2.jpg']
            }
          ],
          attachments: ['https://assets.example/car-1.jpg', 'https://assets.example/car-2.jpg']
        },
        assetIntake: {
          vin: 'LDDRV202605240001',
          licensePlate: '浙A12345',
          vehicleName: '张三的托管房车',
          brand: '大通',
          model: 'V90',
          vehicleStatus: 'available',
          dailyPriceCents: 69950,
          seats: 4,
          beds: 2,
          transmission: '自动挡',
          fuelType: '柴油',
          image: 'https://assets.example/car-1.jpg',
          photos: ['https://assets.example/car-1.jpg', 'https://assets.example/car-2.jpg'],
          signatureAssetUrl: 'https://assets.example/signature.png',
          contractNo: 'HC-2026-001',
          contractFileUrl: 'https://assets.example/contract.pdf',
          contractSignedAt: '2026-05-24 10:00:00',
          contractStartDate: '2026-05-25',
          contractEndDate: '2027-05-24',
          revenueSharePercent: 70,
          operationCertificateNo: 'OP-001',
          insuranceStatus: '已投保',
          insuranceExpireAt: '2027-05-24',
          inspectionExpireAt: '2027-04-30',
          nextMaintenanceAt: '2026-08-01'
        }
      }
    })
  })

  it('rejects pc hosting verification completion when required fields are missing', () => {
    expect(
      buildHostingOwnerCarVerificationCompletionPlan({
        acting: false,
        application: createApplication({
          status: 'verify_pending',
          fulfillmentTaskId: null
        }),
        draft: buildDefaultHostingOwnerCarVerificationDraft()
      })
    ).toEqual({
      status: 'invalid',
      reason: 'missing_task_id',
      message: '当前申请尚未生成核验任务'
    })

    expect(
      buildHostingOwnerCarVerificationCompletionPlan({
        acting: false,
        application: createApplication({
          status: 'pending',
          fulfillmentTaskId: 'task-1'
        }),
        draft: buildDefaultHostingOwnerCarVerificationDraft()
      })
    ).toEqual({
      status: 'invalid',
      reason: 'invalid_status',
      message: '只有待现场核验的申请可以在 PC 端完成核验'
    })
  })
})
