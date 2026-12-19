import { describe, expect, it } from 'vitest'
import type { EnterpriseBookingRecord } from '@/api/types/enterprise'
import {
  buildCreateEnterpriseBookingPayload,
  buildEnterpriseBookingReviewPayload,
  createDefaultEnterpriseBookingDraft,
  createEnterpriseBookingReviewDraft,
  getEnterpriseBookingScenarioLabel,
  getEnterpriseReadinessTagType,
  normalizeEnterpriseBookingPayload
} from '@/modules/enterprise/enterprise-booking-page-logic'

function createRecord(overrides: Partial<EnterpriseBookingRecord> = {}): EnterpriseBookingRecord {
  return {
    id: 'enterprise_001',
    requestNo: 'EB202605300001',
    accountId: 'account_001',
    companyName: '叨叨企业',
    contactName: '王经理',
    contactPhone: '13800000000',
    contactEmail: '',
    businessScenario: 'team_building',
    vehicleCount: 4,
    attendeeCount: 30,
    startTime: '2026-08-01T09:00:00.000Z',
    endTime: '2026-08-03T18:00:00.000Z',
    pickupCity: '杭州',
    pickupStoreId: 'store_hz_001',
    pickupStoreName: '杭州门店',
    returnStoreId: 'store_hz_001',
    returnStoreName: '杭州门店',
    itinerary: '团建行程',
    budgetAmount: 68000,
    contractRequired: true,
    invoiceRequired: true,
    creditRequired: false,
    settlementMethod: 'offline_bank_transfer',
    contractStatus: 'pending',
    invoiceStatus: 'pending',
    creditStatus: 'not_required',
    settlementStatus: 'pending',
    readinessSummary: {
      items: [],
      requiredTotal: 3,
      readyTotal: 0,
      blockedTotal: 0,
      allRequiredReady: false
    },
    status: 'pending',
    statusText: '待运营评估',
    riskNotes: '',
    reviewRemark: '',
    reviewedAt: null,
    reviewedById: null,
    approvedAt: null,
    rejectedAt: null,
    createdAt: '2026-05-30T00:00:00.000Z',
    updatedAt: '2026-05-30T00:00:00.000Z',
    ...overrides
  }
}

describe('enterprise booking page logic', () => {
  it('normalizes enterprise booking list payloads', () => {
    const payload = normalizeEnterpriseBookingPayload({
      requests: [createRecord()],
      summary: {
        total: 1,
        pendingCount: 1,
        reviewingCount: 0,
        approvedCount: 0,
        convertedCount: 0,
        blockedReadinessCount: 0,
        budgetAmount: 68000
      },
      pagination: {
        current: 1,
        pageSize: 20,
        total: 1,
        pages: 1
      }
    })

    expect(payload.requests[0]?.requestNo).toBe('EB202605300001')
    expect(payload.summary.budgetAmount).toBe(68000)
    expect(normalizeEnterpriseBookingPayload(null).requests).toEqual([])
  })

  it('builds create payloads from trimmed drawer drafts', () => {
    const draft = createDefaultEnterpriseBookingDraft()
    Object.assign(draft, {
      companyName: ' 叨叨企业 ',
      contactName: ' 王经理 ',
      contactPhone: ' 13800000000 ',
      businessScenario: 'team_building',
      vehicleCount: '4' as any,
      attendeeCount: 30,
      startTime: ' 2026-08-01T09:00:00.000Z ',
      endTime: ' 2026-08-03T18:00:00.000Z ',
      budgetAmount: 68000,
      itinerary: ' 团建路线 ',
      creditRequired: true,
      settlementMethod: 'monthly_settlement'
    })

    expect(() => buildCreateEnterpriseBookingPayload({ ...draft, contactPhone: '12900000000' })).toThrow('请输入正确的联系人手机号')
    expect(buildCreateEnterpriseBookingPayload(draft)).toMatchObject({
      companyName: '叨叨企业',
      contactName: '王经理',
      contactPhone: '13800000000',
      vehicleCount: 4,
      attendeeCount: 30,
      budgetAmount: 68000,
      itinerary: '团建路线',
      creditRequired: true,
      settlementMethod: 'monthly_settlement'
    })
  })

  it('builds review payloads using request number and readiness states', () => {
    const record = createRecord({ status: 'pending' })
    const draft = createEnterpriseBookingReviewDraft(record)
    Object.assign(draft, {
      status: 'approved',
      contractStatus: 'ready',
      invoiceStatus: 'pending',
      creditStatus: 'not_required',
      settlementStatus: 'blocked',
      reviewRemark: ' 对公收款待确认 '
    })

    expect(buildEnterpriseBookingReviewPayload(record, draft)).toEqual({
      id: 'EB202605300001',
      status: 'approved',
      contractStatus: 'ready',
      invoiceStatus: 'pending',
      creditStatus: 'not_required',
      settlementStatus: 'blocked',
      riskNotes: null,
      reviewRemark: '对公收款待确认'
    })
  })

  it('keeps Chinese labels for scenarios and readiness tags', () => {
    expect(getEnterpriseBookingScenarioLabel('team_building')).toBe('团建活动')
    expect(getEnterpriseReadinessTagType('blocked')).toBe('danger')
    expect(getEnterpriseReadinessTagType('ready')).toBe('success')
  })
})
