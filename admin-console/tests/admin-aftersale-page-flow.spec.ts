import { describe, expect, it } from 'vitest'
import {
  buildIncidentCreatePlan,
  buildIncidentExpenseCreatePlan,
  buildIncidentExpenseReviewPlan,
  buildIncidentExpenseTaxValidationPlan,
  buildIncidentResolutionClaimCallbackPlan,
  buildIncidentVendorSettlementCreatePlan,
  buildIncidentVendorSettlementPaymentCallbackPlan,
  buildIncidentVendorSettlementPaymentProofPlan,
  buildIncidentVendorSettlementStatusPlan,
  buildAftersaleDetailTitle,
  getIncidentCollaborationSummaryText,
  getAftersaleDetailOrderNo,
  buildIncidentReconciliationExportPlan,
  buildIncidentResolutionCreatePlan,
  buildIncidentResolutionStatusPlan,
  buildIncidentWorkOrderDraft,
  buildIncidentWorkOrderPlan,
  buildIncidentStatusPlan,
  buildRenewalReviewPlan,
  evaluateAftersaleLoad,
  normalizeIncidentListPayload,
  normalizeIncidentExpenseListPayload,
  normalizeIncidentReconciliationExportPayload,
  normalizeIncidentVendorSettlementListPayload,
  normalizeIncidentResolutionListPayload,
  isResolutionAgreementOverdue,
  normalizeRenewalListPayload
} from '@/modules/aftersale/aftersale-page-logic'

describe('admin aftersale page flow', () => {
  it('blocks unknown and terminal incident states and duplicate processing while preserving a reported incident transition', () => {
    const { incidents } = normalizeIncidentListPayload({ incidents: [
      { id: 'unknown', status: 'future_status' }, { id: 'processing', status: 'processing' }, { id: 'reported', status: 'reported' },
      { id: 'closed', status: 'closed' }, { id: 'rejected', status: 'rejected' }
    ] }, { current: 1, pageSize: 20, total: 5, pages: 1 })
    const plan = (incident: (typeof incidents)[number]) => buildIncidentStatusPlan({ activeId: '', incident, status: 'processing' })
    expect(plan(incidents[0])).toMatchObject({ status: 'invalid' })
    expect(plan(incidents[1])).toMatchObject({ status: 'not_changed' })
    expect(plan(incidents[2])).toMatchObject({ status: 'ready', nextStatus: 'processing' })
    expect(plan(incidents[3])).toMatchObject({ status: 'invalid' })
    expect(plan(incidents[4])).toMatchObject({ status: 'invalid' })
    for (const incident of [incidents[0], incidents[3], incidents[4]]) {
      expect(buildIncidentWorkOrderPlan({ activeId: '', incident, form: { taskType: 'repair' } })).toEqual({
        status: 'invalid', message: '当前异常单状态不允许派发工单'
      })
    }
  })

  it('blocks all settlement decisions on unfamiliar resolution states', () => {
    const { resolutions } = normalizeIncidentResolutionListPayload({ resolutions: [{ id: 'unknown', status: 'future_status' }] }, { current: 1, pageSize: 20, total: 1, pages: 1 })
    for (const status of ['confirmed', 'settled', 'cancelled'] as const) {
      expect(buildIncidentResolutionStatusPlan({ activeId: '', resolution: resolutions[0], status })).toEqual({ status: 'invalid', message: '异常结算状态待核查，无法变更' })
    }
  })

  it('blocks cancellation and repeated execution after settlement issues a top-up', () => {
    const { resolutions } = normalizeIncidentResolutionListPayload({ resolutions: [
      { id: 'resolution-with-debt', status: 'confirmed', hasIssuedTopUp: true }
    ] }, { current: 1, pageSize: 20, total: 1, pages: 1 })

    for (const status of ['cancelled', 'settled'] as const) {
      expect(buildIncidentResolutionStatusPlan({ activeId: '', resolution: resolutions[0], status })).toMatchObject({ status: 'closed' })
    }
  })

  it('shows an overdue reminder only for actionable unsigned decisions', () => {
    const now = Date.parse('2026-11-18T08:00:00.000Z')
    const decision = { status: 'confirmed', agreementDueAt: '2026-11-18T08:00:00.000Z', agreementSignedAt: null }

    expect(isResolutionAgreementOverdue(decision, now)).toBe(true)
    expect(isResolutionAgreementOverdue({ ...decision, hasIssuedTopUp: true }, now)).toBe(false)
    expect(isResolutionAgreementOverdue({ ...decision, status: 'draft' }, now)).toBe(true)
    expect(isResolutionAgreementOverdue(decision, now - 1)).toBe(false)
    expect(isResolutionAgreementOverdue({ ...decision, status: 'settled' }, now)).toBe(false)
    expect(isResolutionAgreementOverdue({ ...decision, agreementSignedAt: decision.agreementDueAt }, now)).toBe(false)
    expect(isResolutionAgreementOverdue({ ...decision, agreementDueAt: null }, now)).toBe(false)
  })

  it('retains the agreement dates needed to show an unsigned resolution reminder', () => {
    const { resolutions } = normalizeIncidentResolutionListPayload({ resolutions: [
      { id: 'unsigned', agreementDueAt: '2026-11-18T08:00:00.000Z', agreementSignedAt: null },
      { id: 'signed', agreementDueAt: '2026-11-18T08:00:00.000Z', agreementSignedAt: '2026-11-18T07:00:00.000Z' }
    ] }, { current: 1, pageSize: 20, total: 2, pages: 1 })

    expect(resolutions).toMatchObject([
      { agreementDueAt: '2026-11-18T08:00:00.000Z', agreementSignedAt: null },
      { agreementDueAt: '2026-11-18T08:00:00.000Z', agreementSignedAt: '2026-11-18T07:00:00.000Z' }
    ])
  })

  it('blocks aftersale button actions when the operator only has page view permission', () => {
    const permissionSet = new Set(['orders.aftersale.view'])
    const renewal = normalizeRenewalListPayload(
      {
        renewals: [
          {
            id: ' renewal-1 ',
            extensionNo: ' RN1 ',
            orderId: ' order-1 ',
            orderNo: ' DD1 ',
            requestedDays: 2,
            totalAmount: 2400,
            status: ' pending_payment ',
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).renewals[0]
    const incident = normalizeIncidentListPayload(
      {
        incidents: [
          {
            id: ' incident-1 ',
            reportNo: ' IR1 ',
            orderId: ' order-1 ',
            orderNo: ' DD1 ',
            reportType: ' breakdown ',
            description: ' failure ',
            imageAssetIds: [],
            contactPhone: '13800000000',
            status: ' reported ',
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).incidents[0]
    const resolution = normalizeIncidentResolutionListPayload(
      {
        resolutions: [
          {
            id: ' resolution-1 ',
            resolutionNo: ' RL1 ',
            incidentId: ' incident-1 ',
            reportNo: ' IR1 ',
            orderId: ' order-1 ',
            orderNo: ' DD1 ',
            claimStatus: ' submitted ',
            claimAmount: 1200,
            compensationType: ' wallet_credit ',
            compensationAmount: 300,
            resolution: '待处理',
            status: ' confirmed ',
            createdAt: '2026-05-09T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).resolutions[0]
    const expense = normalizeIncidentExpenseListPayload(
      {
        expenses: [
          {
            id: ' expense-1 ',
            expenseNo: ' EX1 ',
            incidentId: ' incident-1 ',
            reportNo: ' IR1 ',
            orderId: ' order-1 ',
            orderNo: ' DD1 ',
            expenseType: ' repair_invoice ',
            vendorName: '维修供应商',
            invoiceNo: 'INV-1',
            amount: 1280,
            status: ' approved ',
            createdAt: '2026-05-06T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).expenses[0]
    const settlement = normalizeIncidentVendorSettlementListPayload(
      {
        settlements: [
          {
            id: ' settlement-1 ',
            settlementNo: ' VS1 ',
            expenseId: ' expense-1 ',
            expenseNo: ' EX1 ',
            incidentId: ' incident-1 ',
            reportNo: ' IR1 ',
            orderId: ' order-1 ',
            orderNo: ' DD1 ',
            vendorName: '维修供应商',
            payableAmount: 1280,
            status: ' confirmed ',
            createdAt: '2026-05-09T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).settlements[0]

    expect(buildRenewalReviewPlan({ activeId: '', renewal, action: 'approve', permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.renewals.review',
      message: '缺少续租审核权限'
    })
    expect(buildIncidentStatusPlan({ activeId: '', incident, status: 'processing', permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.incidents.handle',
      message: '缺少异常单处理权限'
    })
    expect(buildIncidentCreatePlan({ activeId: '', form: {}, permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.incidents.handle',
      message: '缺少异常单处理权限'
    })
    expect(buildIncidentWorkOrderPlan({ activeId: '', incident, form: { taskType: 'repair' }, permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.work_orders.create',
      message: '缺少售后工单创建权限'
    })
    expect(buildIncidentResolutionStatusPlan({ activeId: '', resolution, status: 'settled', permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.resolutions.manage',
      message: '缺少理赔赔付处理权限'
    })
    expect(buildIncidentResolutionClaimCallbackPlan({ activeId: '', resolution, form: {}, permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.claim_callbacks.submit',
      message: '缺少理赔回调登记权限'
    })
    expect(buildIncidentExpenseCreatePlan({ activeId: '', incident, form: {}, permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.expenses.create',
      message: '缺少费用凭证创建权限'
    })
    expect(buildIncidentExpenseReviewPlan({ activeId: '', expense, action: 'approve', permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.expenses.review',
      message: '缺少费用凭证审核权限'
    })
    expect(buildIncidentExpenseTaxValidationPlan({ activeId: '', expense, status: 'valid', permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.tax_invoices.validate',
      message: '缺少税票校验权限'
    })
    expect(buildIncidentVendorSettlementCreatePlan({ activeId: '', expense, form: {}, permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.vendor_settlements.create',
      message: '缺少供应商结算创建权限'
    })
    expect(buildIncidentVendorSettlementStatusPlan({ activeId: '', settlement, status: 'cancelled', permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.vendor_settlements.manage',
      message: '缺少供应商结算处理权限'
    })
    expect(buildIncidentVendorSettlementPaymentProofPlan({ activeId: '', settlement, form: {}, permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.vendor_payments.proof',
      message: '缺少供应商付款登记权限'
    })
    expect(buildIncidentVendorSettlementPaymentCallbackPlan({ activeId: '', settlement, form: {}, permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.vendor_payments.callback',
      message: '缺少供应商付款回调权限'
    })
    expect(buildIncidentReconciliationExportPlan({ loading: false, from: '2026-05-01', permissionSet } as any)).toEqual({
      status: 'forbidden',
      actionCode: 'orders.aftersale.reconciliation.export',
      message: '缺少售后对账导出权限'
    })
  })

  it('guards duplicate loads', () => {
    expect(evaluateAftersaleLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAftersaleLoad({ loading: false })).toEqual({ status: 'ready' })
  })

  it('builds aftersale detail labels and order links for renewal context', () => {
    const renewal = normalizeRenewalListPayload(
      {
        renewals: [
          {
            id: ' renewal-detail-1 ',
            extensionNo: ' EXT-001 ',
            orderId: ' order-detail-1 ',
            orderNo: ' DD-DETAIL-001 ',
            requestedDays: 2,
            originalReturnTime: '2026-05-12T00:00:00.000Z',
            newReturnTime: '2026-05-14T00:00:00.000Z',
            dailyPrice: 1200,
            totalAmount: 2400,
            status: ' pending_payment ',
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).renewals[0]

    expect(buildAftersaleDetailTitle('renewal', renewal)).toBe('续租详情 EXT-001')
    expect(getAftersaleDetailOrderNo(renewal)).toBe('DD-DETAIL-001')
    expect(getAftersaleDetailOrderNo({ order: { id: 'order-1', orderNo: ' DD-FALLBACK ', status: 'paid' } })).toBe('DD-FALLBACK')
  })

  it('normalizes renewal and incident payloads and action plans', () => {
    const renewals = normalizeRenewalListPayload(
      {
        renewals: [
          {
            id: ' renewal-1 ',
            extensionNo: ' RN1 ',
            orderId: ' order-1 ',
            orderNo: ' DD1 ',
            requestedDays: 2,
            originalReturnTime: '2026-05-12T00:00:00.000Z',
            newReturnTime: '2026-05-14T00:00:00.000Z',
            dailyPrice: 1200,
            totalAmount: 2400,
            status: ' pending_payment ',
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )
    const incidents = normalizeIncidentListPayload(
      {
        incidents: [
          {
            id: ' incident-1 ',
            reportNo: ' IR1 ',
            orderId: ' order-1 ',
            orderNo: ' DD1 ',
            reportType: ' breakdown ',
            description: ' failure ',
            imageAssetIds: [],
            contactPhone: '13800000000',
            status: ' reported ',
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(renewals.renewals[0]?.status).toBe('pending_payment')
    expect(incidents.incidents[0]?.status).toBe('reported')
    const renewal = renewals.renewals[0]!
    for (const action of ['approve', 'reject'] as const) {
      for (const status of ['pending', 'submitted']) {
        expect(buildRenewalReviewPlan({ activeId: '', renewal: { ...renewal, status }, action })).toMatchObject({ status: 'ready', action })
      }
      for (const status of ['pending_payment', 'paid', 'rejected', 'expired', 'unknown_status']) {
        expect(buildRenewalReviewPlan({ activeId: '', renewal: { ...renewal, status }, action })).toMatchObject({ status: 'not_reviewable' })
      }
    }
    expect(buildRenewalReviewPlan({ activeId: '', renewal: renewals.renewals[0], action: 'approve' })).toEqual({
      status: 'not_reviewable',
      message: '当前续租状态不可审核'
    })
    expect(buildIncidentStatusPlan({ activeId: '', incident: incidents.incidents[0], status: 'processing' })).toEqual({
      status: 'ready',
      incidentId: 'incident-1',
      nextStatus: 'processing'
    })
  })

  it('builds admin incident create plans with trimmed payloads', () => {
    const permissionSet = new Set(['orders.aftersale.incidents.handle'])

    expect(
      buildIncidentCreatePlan({
        activeId: '',
        permissionSet,
        form: {
          orderIdOrOrderNo: ' DD202605270001 ',
          reportType: ' rescue ',
          description: ' 协助客户道路救援 ',
          imageAssetIds: [' asset-incident-1 ', '', 42],
          contactPhone: ' 13800000000 ',
          locationAddress: ' 杭州市滨江区江南大道 200 号 ',
          latitude: 30.2085,
          longitude: 120.2122,
          status: ' reported '
        }
      })
    ).toEqual({
      status: 'ready',
      orderIdOrOrderNo: 'DD202605270001',
      payload: {
        orderIdOrOrderNo: 'DD202605270001',
        reportType: 'rescue',
        description: '协助客户道路救援',
        imageAssetIds: ['asset-incident-1'],
        contactPhone: '13800000000',
        location: {
          address: '杭州市滨江区江南大道 200 号',
          latitude: 30.2085,
          longitude: 120.2122
        },
        status: 'reported'
      }
    })

    expect(buildIncidentCreatePlan({ activeId: 'busy', permissionSet, form: {} })).toEqual({ status: 'busy' })
    expect(
      buildIncidentCreatePlan({
        activeId: '',
        permissionSet,
        form: {
          orderIdOrOrderNo: ' ',
          description: '需要救援'
        }
      })
    ).toEqual({
      status: 'invalid',
      message: '请填写订单号或订单 ID'
    })
    expect(
      buildIncidentCreatePlan({
        activeId: '',
        permissionSet,
        form: {
          orderIdOrOrderNo: 'DD202605270001',
          description: ' '
        }
      })
    ).toEqual({
      status: 'invalid',
      message: '请填写异常描述'
    })
  })

  it('builds typed incident work-order plans with guarded operation records', () => {
    const incident = normalizeIncidentListPayload(
      {
        incidents: [
          {
            id: ' incident-2 ',
            reportNo: ' IR2 ',
            orderId: ' order-2 ',
            orderNo: ' DD2 ',
            reportType: ' accident ',
            description: ' bumper damage ',
            imageAssetIds: [],
            contactPhone: '13800000000',
            status: ' reported ',
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).incidents[0]

    expect(
      buildIncidentWorkOrderPlan({
        activeId: '',
        incident,
        form: {
          status: 'processing',
          taskType: 'repair',
          assigneeId: ' mobile-1 ',
          dueAt: ' 2026-05-11T09:00:00.000Z ',
          vehicleStatus: 'maintenance',
          remark: ' repair follow-up ',
          operationRecord: {
            recordType: 'maintenance',
            title: ' AC repair ',
            status: 'pending',
            cost: 860,
            mileage: 32000,
            handlerName: ' Vendor A ',
            description: ' compressor repair ',
            attachments: [' https://example.com/quote.jpg ', '', 42 as any]
          }
        }
      })
    ).toEqual({
      status: 'ready',
      incidentId: 'incident-2',
      payload: {
        incidentId: 'incident-2',
        status: 'processing',
        createTask: true,
        taskType: 'repair',
        assigneeId: 'mobile-1',
        dueAt: '2026-05-11T09:00:00.000Z',
        vehicleStatus: 'maintenance',
        remark: 'repair follow-up',
        operationRecord: {
          recordType: 'maintenance',
          title: 'AC repair',
          status: 'pending',
          cost: 860,
          mileage: 32000,
          handlerName: 'Vendor A',
          description: 'compressor repair',
          attachments: ['https://example.com/quote.jpg']
        }
      }
    })

    expect(
      buildIncidentWorkOrderPlan({
        activeId: '',
        incident,
        form: {
          status: 'processing',
          taskType: 'repair',
          operationRecord: {
            recordType: 'maintenance',
            title: '   '
          }
        }
      })
    ).toEqual({
      status: 'invalid',
      message: '请输入操作记录标题'
    })
  })

  it('uses backend incident handling templates to prefill work-order drafts', () => {
    const incident = normalizeIncidentListPayload(
      {
        incidents: [
          {
            id: ' incident-violation-1 ',
            reportNo: ' IRV1 ',
            orderId: ' order-violation-1 ',
            orderNo: ' DDV1 ',
            reportType: ' violation ',
            description: ' traffic violation notice ',
            imageAssetIds: [' asset-violation-1 ', 42],
            contactPhone: '13800000000',
            status: ' reported ',
            handlingTemplates: [
              {
                code: ' violation_followup ',
                label: ' 违章核查处理 ',
                taskType: ' incident_followup ',
                vehicleStatus: ' locked ',
                remark: ' IRV1 违章核查处理 ',
                operationRecord: {
                  recordType: ' inspection ',
                  title: ' IRV1 违章核查处理 ',
                  status: ' pending ',
                  description: ' 核对违章时间、地点、驾驶人和处理材料 '
                }
              }
            ],
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).incidents[0]

    expect(incident.handlingTemplates?.[0]).toMatchObject({
      code: 'violation_followup',
      label: '违章核查处理'
    })
    expect(buildIncidentWorkOrderDraft(incident, 'incident_followup')).toEqual({
      status: 'processing',
      taskType: 'incident_followup',
      vehicleStatus: 'locked',
      dueAt: '',
      remark: 'IRV1 违章核查处理',
      assetIdText: 'asset-violation-1',
      operationRecord: {
        recordType: 'inspection',
        title: 'IRV1 违章核查处理',
        status: 'pending',
        cost: 0,
        mileage: undefined,
        handlerName: '',
        description: '核对违章时间、地点、驾驶人和处理材料',
        attachments: []
      }
    })
  })

  it('normalizes incident collaboration summaries for list scanning', () => {
    const incident = normalizeIncidentListPayload(
      {
        incidents: [
          {
            id: ' incident-summary-1 ',
            reportNo: ' IRS1 ',
            orderId: ' order-summary-1 ',
            orderNo: ' DDS1 ',
            reportType: ' accident ',
            description: ' supplier repair and claim progress ',
            imageAssetIds: [],
            contactPhone: '13800000000',
            status: ' processing ',
            resolutionSummary: {
              total: 1,
              statusCounts: {
                confirmed: 1
              },
              claimStatusCounts: {
                approved: 1
              },
              claimAmount: 1500,
              approvedClaimAmount: 1200,
              compensationAmount: 300,
              deductGuaranteeAmount: 50
            },
            expenseSummary: {
              total: 1,
              statusCounts: {
                approved: 1
              },
              amount: 1280,
              approvedAmount: 1280,
              taxAmount: 76.8
            },
            vendorSettlementSummary: {
              total: 1,
              statusCounts: {
                confirmed: 1
              },
              payableAmount: 1280,
              paidAmount: 0,
              taxAmount: 76.8
            },
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).incidents[0]

    expect(incident.resolutionSummary).toMatchObject({
      total: 1,
      statusCounts: {
        confirmed: 1
      },
      claimStatusCounts: {
        approved: 1
      },
      approvedClaimAmount: 1200
    })
    expect(incident.expenseSummary).toMatchObject({
      total: 1,
      statusCounts: {
        approved: 1
      },
      approvedAmount: 1280
    })
    expect(incident.vendorSettlementSummary).toMatchObject({
      total: 1,
      statusCounts: {
        confirmed: 1
      },
      payableAmount: 1280
    })
    expect(getIncidentCollaborationSummaryText(incident)).toBe(
      '理赔 1 笔/已确认 1 笔/核赔 ¥1200；费用 1 笔/已通过 1 笔/通过 ¥1280；供应商 1 笔/已确认 1 笔/应付 ¥1280'
    )
    expect(getIncidentCollaborationSummaryText({
      ...incident,
      vendorSettlementSummary: { ...incident.vendorSettlementSummary!, statusCounts: { awaiting_reconciliation: 1 } }
    })).toContain('供应商 1 笔/状态待核查 1 笔/应付 ¥1280')
  })

  it('normalizes incident resolution ledgers and builds guarded resolution plans', () => {
    const incident = normalizeIncidentListPayload(
      {
        incidents: [
          {
            id: ' incident-3 ',
            reportNo: ' IR3 ',
            orderId: ' order-3 ',
            orderNo: ' DD3 ',
            reportType: ' accident ',
            description: ' side panel damage ',
            imageAssetIds: [],
            contactPhone: '13800000000',
            status: ' processing ',
            customer: {} ,
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).incidents[0]

    const resolutions = normalizeIncidentResolutionListPayload(
      {
        resolutions: [
          {
            id: ' resolution-1 ',
            resolutionNo: ' RS1 ',
            incidentId: ' incident-3 ',
            reportNo: ' IR3 ',
            orderId: ' order-3 ',
            orderNo: ' DD3 ',
            accountId: ' account-1 ',
            responsibility: ' customer ',
            claimStatus: ' submitted ',
            claimAmount: 1500,
            approvedClaimAmount: 1200,
            compensationType: ' wallet_credit ',
            compensationAmount: 300,
            deductGuaranteeAmount: 200,
            resolution: ' customer covers repair gap ',
            negotiationSummary: ' phone confirmed ',
            assetIds: [' https://example.com/claim.jpg ', '', 12 as any],
            channelCallback: {
              jobId: ' cb-job-1 ',
              processingStatus: ' retry_scheduled ',
              signatureStatus: ' verified ',
              retryCount: 1,
              maxRetryCount: 3,
              nextRetryAt: ' 2026-05-09T12:30:00.000Z ',
              errorMessage: ' waiting insurer retry ',
              channel: ' insurance_channel ',
              channelTransactionNo: ' CLAIM-CB-1 ',
              idempotentReplay: false
            },
            status: ' confirmed ',
            createdAt: '2026-05-06T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(resolutions.resolutions[0]).toMatchObject({
      id: 'resolution-1',
      responsibility: 'customer',
      claimStatus: 'submitted',
      claimAmount: 1500,
      approvedClaimAmount: 1200,
      compensationAmount: 300,
      deductGuaranteeAmount: 200,
      assetIds: ['https://example.com/claim.jpg'],
      channelCallback: {
        jobId: 'cb-job-1',
        processingStatus: 'retry_scheduled',
        signatureStatus: 'verified',
        retryCount: 1,
        maxRetryCount: 3,
        nextRetryAt: '2026-05-09T12:30:00.000Z',
        errorMessage: 'waiting insurer retry',
        channel: 'insurance_channel',
        channelTransactionNo: 'CLAIM-CB-1',
        idempotentReplay: false
      },
      status: 'confirmed'
    })
    expect(
      buildIncidentResolutionCreatePlan({
        activeId: '',
        incident,
        form: {
          responsibility: 'customer',
          claimStatus: 'submitted',
          claimAmount: 1500,
          approvedClaimAmount: 1200,
          compensationType: 'wallet_credit',
          compensationAmount: 300,
          deductGuaranteeAmount: 200,
          resolution: ' customer covers repair gap ',
          negotiationSummary: ' phone confirmed ',
          assetIds: [' https://example.com/claim.jpg ', '', 12 as any],
          status: 'confirmed'
        }
      })
    ).toEqual({
      status: 'ready',
      incidentId: 'incident-3',
      payload: {
        incidentId: 'incident-3',
        responsibility: 'customer',
        claimStatus: 'submitted',
        claimAmount: 1500,
        approvedClaimAmount: 1200,
        compensationType: 'wallet_credit',
        compensationAmount: 300,
        deductGuaranteeAmount: 200,
        resolution: 'customer covers repair gap',
        negotiationSummary: 'phone confirmed',
        assetIds: ['https://example.com/claim.jpg'],
        status: 'confirmed'
      }
    })

    expect(
      buildIncidentResolutionCreatePlan({
        activeId: '',
        incident,
        form: {
          responsibility: 'customer',
          resolution: '   '
        }
      })
    ).toEqual({
      status: 'invalid',
      message: '请填写处理方案'
    })
    expect(
      buildIncidentResolutionStatusPlan({
        activeId: '',
        resolution: resolutions.resolutions[0],
        status: 'settled',
        remark: ' offline settled '
      })
    ).toEqual({
      status: 'ready',
      resolutionId: 'resolution-1',
      payload: {
        resolutionId: 'resolution-1',
        status: 'settled',
        remark: 'offline settled'
      }
    })
    expect(
      buildIncidentResolutionStatusPlan({
        activeId: '',
        resolution: {
          ...resolutions.resolutions[0]!,
          status: 'settled'
        },
        status: 'cancelled'
      })
    ).toEqual({
      status: 'closed',
      message: '异常结算单已关闭'
    })
  })

  it('normalizes incident expense reviews and builds guarded expense plans', () => {
    const incident = normalizeIncidentListPayload(
      {
        incidents: [
          {
            id: ' incident-4 ',
            reportNo: ' IR4 ',
            orderId: ' order-4 ',
            orderNo: ' DD4 ',
            reportType: ' breakdown ',
            description: ' repair invoice ',
            imageAssetIds: [],
            contactPhone: '13800000000',
            status: ' processing ',
            customer: {},
            vehicle: {},
            createdAt: '2026-05-04T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).incidents[0]

    const expenses = normalizeIncidentExpenseListPayload(
      {
        expenses: [
          {
            id: ' expense-1 ',
            expenseNo: ' EX1 ',
            incidentId: ' incident-4 ',
            reportNo: ' IR4 ',
            orderId: ' order-4 ',
            orderNo: ' DD4 ',
            accountId: ' account-1 ',
            operationRecordId: ' operation-1 ',
            expenseType: ' repair_invoice ',
            vendorName: ' Repair vendor B ',
            invoiceNo: ' INV-1 ',
            amount: 980,
            taxAmount: 58.8,
            taxValidationStatus: ' valid ',
            taxValidationRemark: ' invoice checked ',
            taxValidatedAt: ' 2026-05-06T04:00:00.000Z ',
            taxValidatedById: ' admin-1 ',
            taxValidationAssetIds: [' https://example.com/tax.pdf ', '', 42 as any],
            description: ' invoice ',
            assetIds: [' https://example.com/invoice.jpg ', '', 42 as any],
            status: ' pending ',
            createdAt: '2026-05-06T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(expenses.expenses[0]).toMatchObject({
      id: 'expense-1',
      expenseType: 'repair_invoice',
      vendorName: 'Repair vendor B',
      amount: 980,
      taxAmount: 58.8,
      taxValidationStatus: 'valid',
      taxValidationRemark: 'invoice checked',
      taxValidatedAt: '2026-05-06T04:00:00.000Z',
      taxValidatedById: 'admin-1',
      taxValidationAssetIds: ['https://example.com/tax.pdf'],
      assetIds: ['https://example.com/invoice.jpg'],
      status: 'pending'
    })
    expect(
      buildIncidentExpenseCreatePlan({
        activeId: '',
        incident,
        form: {
          operationRecordId: ' operation-1 ',
          expenseType: 'repair_invoice',
          vendorName: ' Repair vendor B ',
          invoiceNo: ' INV-1 ',
          amount: 980,
          taxAmount: 58.8,
          description: ' invoice ',
          assetIds: [' https://example.com/invoice.jpg ', '', 42 as any]
        }
      })
    ).toEqual({
      status: 'ready',
      incidentId: 'incident-4',
      payload: {
        incidentId: 'incident-4',
        operationRecordId: 'operation-1',
        expenseType: 'repair_invoice',
        vendorName: 'Repair vendor B',
        invoiceNo: 'INV-1',
        amount: 980,
        taxAmount: 58.8,
        description: 'invoice',
        assetIds: ['https://example.com/invoice.jpg']
      }
    })
    expect(
      buildIncidentExpenseCreatePlan({
        activeId: '',
        incident,
        form: {
          expenseType: 'repair_invoice',
          vendorName: '   ',
          amount: 980
        }
      })
    ).toEqual({
      status: 'invalid',
      message: '请输入供应商名称'
    })
    expect(
      buildIncidentExpenseReviewPlan({
        activeId: '',
        expense: expenses.expenses[0],
        action: 'approve',
        remark: ' verified '
      })
    ).toEqual({
      status: 'ready',
      expenseId: 'expense-1',
      payload: {
        expenseId: 'expense-1',
        action: 'approve',
        remark: 'verified'
      }
    })
    expect(
      buildIncidentExpenseReviewPlan({
        activeId: '',
        expense: {
          ...expenses.expenses[0]!,
          status: 'approved'
        },
        action: 'reject'
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '只有待审核的费用凭证可审核'
    })
    expect(
      buildIncidentExpenseTaxValidationPlan({
        activeId: '',
        expense: {
          ...expenses.expenses[0]!,
          status: 'approved'
        },
        status: 'valid',
        remark: ' invoice verified ',
        assetIds: [' https://example.com/tax.pdf ', '', 42 as any]
      })
    ).toEqual({
      status: 'ready',
      expenseId: 'expense-1',
      payload: {
        expenseId: 'expense-1',
        status: 'valid',
        remark: 'invoice verified',
        assetIds: ['https://example.com/tax.pdf']
      }
    })
    expect(
      buildIncidentExpenseTaxValidationPlan({
        activeId: 'expense-1',
        expense: expenses.expenses[0],
        status: 'valid'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildIncidentExpenseTaxValidationPlan({
        activeId: '',
        expense: {
          ...expenses.expenses[0]!,
          status: 'pending'
        },
        status: 'invalid'
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '费用凭证尚未审核通过'
    })
    expect(
      buildIncidentExpenseTaxValidationPlan({
        activeId: '',
        expense: {
          ...expenses.expenses[0]!,
          invoiceNo: '',
          status: 'approved'
        },
        status: 'valid'
      })
    ).toEqual({
      status: 'invalid',
      message: '请输入发票号码'
    })
  })

  it('normalizes incident vendor settlements and builds guarded settlement plans', () => {
    const expenses = normalizeIncidentExpenseListPayload(
      {
        expenses: [
          {
            id: ' expense-2 ',
            expenseNo: ' EX2 ',
            incidentId: ' incident-5 ',
            reportNo: ' IR5 ',
            orderId: ' order-5 ',
            orderNo: ' DD5 ',
            accountId: ' account-1 ',
            expenseType: ' repair_invoice ',
            vendorName: ' Repair vendor C ',
            invoiceNo: ' INV-2 ',
            amount: 1280,
            taxAmount: 76.8,
            status: ' approved ',
            createdAt: '2026-05-06T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )
    const settlements = normalizeIncidentVendorSettlementListPayload(
      {
        settlements: [
          {
            id: ' settlement-1 ',
            settlementNo: ' VS1 ',
            expenseId: ' expense-2 ',
            expenseNo: ' EX2 ',
            incidentId: ' incident-5 ',
            reportNo: ' IR5 ',
            orderId: ' order-5 ',
            orderNo: ' DD5 ',
            accountId: ' account-1 ',
            expenseType: ' repair_invoice ',
            vendorName: ' Repair vendor C ',
            invoiceNo: ' INV-2 ',
            payableAmount: 1280,
            taxAmount: 76.8,
            payeeAccountName: ' Repair vendor C Co. ',
            payeeAccountNo: ' 6222000011112222 ',
            payeeBankName: ' Hangzhou Bank ',
            settlementRemark: ' finance payable ',
            assetIds: [' https://example.com/vendor-invoice.jpg ', '', 42 as any],
            status: ' pending ',
            paidAmount: 1280,
            paymentMethod: ' bank_transfer ',
            paymentReferenceNo: ' PAY-20260506001 ',
            paymentProofAssetIds: [' https://example.com/payment-proof.jpg ', '', 42 as any],
            paymentRemark: ' paid offline ',
            paidAt: ' 2026-05-20T11:00:00.000Z ',
            paidById: ' admin-1 ',
            createdAt: '2026-05-06T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    )

    expect(settlements.settlements[0]).toMatchObject({
      id: 'settlement-1',
      settlementNo: 'VS1',
      expenseId: 'expense-2',
      vendorName: 'Repair vendor C',
      payableAmount: 1280,
      taxAmount: 76.8,
      payeeAccountName: 'Repair vendor C Co.',
      assetIds: ['https://example.com/vendor-invoice.jpg'],
      status: 'pending'
    })
    expect(settlements.settlements[0]).toMatchObject({
      paidAmount: 1280,
      paymentMethod: 'bank_transfer',
      paymentReferenceNo: 'PAY-20260506001',
      paymentProofAssetIds: ['https://example.com/payment-proof.jpg'],
      paymentRemark: 'paid offline',
      paidAt: '2026-05-20T11:00:00.000Z',
      paidById: 'admin-1'
    })
    expect(
      buildIncidentVendorSettlementCreatePlan({
        activeId: '',
        expense: expenses.expenses[0],
        form: {
          payableAmount: 1280,
          taxAmount: 76.8,
          payeeAccountName: ' Repair vendor C Co. ',
          payeeAccountNo: ' 6222000011112222 ',
          payeeBankName: ' Hangzhou Bank ',
          plannedPayAt: ' 2026-05-20T10:00:00.000Z ',
          settlementRemark: ' finance payable ',
          assetIds: [' https://example.com/vendor-invoice.jpg ', '', 42 as any],
          status: 'pending'
        }
      })
    ).toEqual({
      status: 'ready',
      expenseId: 'expense-2',
      payload: {
        expenseId: 'expense-2',
        payableAmount: 1280,
        taxAmount: 76.8,
        payeeAccountName: 'Repair vendor C Co.',
        payeeAccountNo: '6222000011112222',
        payeeBankName: 'Hangzhou Bank',
        plannedPayAt: '2026-05-20T10:00:00.000Z',
        settlementRemark: 'finance payable',
        assetIds: ['https://example.com/vendor-invoice.jpg'],
        status: 'pending'
      }
    })
    expect(
      buildIncidentVendorSettlementCreatePlan({
        activeId: '',
        expense: {
          ...expenses.expenses[0]!,
          status: 'pending'
        },
        form: {
          payableAmount: 1280
        }
      })
    ).toEqual({
      status: 'not_reviewable',
      message: '费用凭证尚未审核通过'
    })
    expect(
      buildIncidentVendorSettlementCreatePlan({
        activeId: '',
        expense: expenses.expenses[0],
        form: {
          payableAmount: 0
        }
      })
    ).toEqual({
      status: 'invalid',
      message: '应付金额必须大于零'
    })
    expect(
      buildIncidentVendorSettlementStatusPlan({
        activeId: '',
        settlement: settlements.settlements[0],
        status: 'confirmed',
        remark: ' finance confirmed '
      })
    ).toEqual({
      status: 'ready',
      settlementId: 'settlement-1',
      payload: {
        settlementId: 'settlement-1',
        status: 'confirmed',
        remark: 'finance confirmed'
      }
    })
    expect(
      buildIncidentVendorSettlementStatusPlan({
        activeId: '',
        settlement: {
          ...settlements.settlements[0]!,
          status: 'paid'
        },
        status: 'cancelled'
      })
    ).toEqual({
      status: 'closed',
      message: '供应商结算单已关闭'
    })
  })

  it.each(['confirmed', 'paid', 'cancelled'] as const)('blocks changing an unknown vendor settlement status to %s', status => {
    const settlement = { id: 'settlement-1', status: 'future_status' } as Parameters<typeof buildIncidentVendorSettlementStatusPlan>[0]['settlement']
    expect(buildIncidentVendorSettlementStatusPlan({ activeId: '', settlement, status })).toEqual({
      status: 'unknown_status',
      message: '供应商结算状态待核查，无法变更'
    })
  })

  it('builds guarded vendor settlement payment proof plans', () => {
    const settlement = normalizeIncidentVendorSettlementListPayload(
      {
        settlements: [
          {
            id: ' settlement-proof-1 ',
            settlementNo: ' VS-PROOF-1 ',
            expenseId: ' expense-proof-1 ',
            expenseNo: ' EX-PROOF-1 ',
            incidentId: ' incident-proof-1 ',
            reportNo: ' IR-PROOF-1 ',
            orderId: ' order-proof-1 ',
            orderNo: ' DD-PROOF-1 ',
            accountId: ' account-proof-1 ',
            expenseType: ' repair_invoice ',
            vendorName: ' Proof vendor ',
            payableAmount: 1280,
            taxAmount: 76.8,
            status: ' confirmed ',
            createdAt: '2026-05-06T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).settlements[0]

    expect(
      buildIncidentVendorSettlementPaymentProofPlan({
        activeId: '',
        settlement,
        form: {
          paidAmount: 1280,
          paymentMethod: ' bank_transfer ',
          paymentReferenceNo: ' PAY-20260506002 ',
          paymentProofAssetIds: [' https://example.com/payment-proof.jpg ', '', 42 as any],
          paymentRemark: ' offline bank payment '
        }
      })
    ).toEqual({
      status: 'ready',
      settlementId: 'settlement-proof-1',
      payload: {
        settlementId: 'settlement-proof-1',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-20260506002',
        paymentProofAssetIds: ['https://example.com/payment-proof.jpg'],
        paymentRemark: 'offline bank payment'
      }
    })
    expect(buildIncidentVendorSettlementPaymentProofPlan({ activeId: 'busy', settlement, form: {} })).toEqual({ status: 'busy' })
    expect(buildIncidentVendorSettlementPaymentProofPlan({ activeId: '', settlement: undefined, form: {} })).toEqual({
      status: 'invalid',
      message: '缺少供应商结算单编号'
    })
    expect(
      buildIncidentVendorSettlementPaymentProofPlan({
        activeId: '',
        settlement: { ...settlement!, status: 'pending' },
        form: { paidAmount: 1280, paymentMethod: 'bank_transfer', paymentReferenceNo: 'PAY-1' }
      })
    ).toEqual({
      status: 'not_payable',
      message: '供应商结算单尚未确认，无法登记付款'
    })
    expect(
      buildIncidentVendorSettlementPaymentProofPlan({
        activeId: '',
        settlement: { ...settlement!, status: 'paid' },
        form: { paidAmount: 1280, paymentMethod: 'bank_transfer', paymentReferenceNo: 'PAY-1' }
      })
    ).toEqual({
      status: 'closed',
      message: '供应商结算单已关闭'
    })
    expect(
      buildIncidentVendorSettlementPaymentProofPlan({
        activeId: '',
        settlement,
        form: { paidAmount: 0, paymentMethod: 'bank_transfer', paymentReferenceNo: 'PAY-1' }
      })
    ).toEqual({
      status: 'invalid',
      message: '实付金额必须大于零'
    })
    expect(
      buildIncidentVendorSettlementPaymentProofPlan({
        activeId: '',
        settlement,
        form: { paidAmount: 1280.01, paymentMethod: 'bank_transfer', paymentReferenceNo: 'PAY-1' }
      })
    ).toEqual({
      status: 'invalid',
      message: '实付金额不能超过应付金额'
    })
    expect(
      buildIncidentVendorSettlementPaymentProofPlan({
        activeId: '',
        settlement,
        form: { paidAmount: 1280, paymentMethod: ' ', paymentReferenceNo: 'PAY-1' }
      })
    ).toEqual({
      status: 'invalid',
      message: '请选择付款方式'
    })
    expect(
      buildIncidentVendorSettlementPaymentProofPlan({
        activeId: '',
        settlement,
        form: { paidAmount: 1280, paymentMethod: 'bank_transfer', paymentReferenceNo: ' ' }
      })
    ).toEqual({
      status: 'invalid',
      message: '请输入付款凭证编号'
    })
  })

  it('builds guarded insurance claim callback plans', () => {
    const resolution = normalizeIncidentResolutionListPayload(
      {
        resolutions: [
          {
            id: ' resolution-callback-1 ',
            resolutionNo: ' RL-CB-1 ',
            incidentId: ' incident-callback-1 ',
            reportNo: ' IR-CB-1 ',
            orderId: ' order-callback-1 ',
            orderNo: ' DD-CB-1 ',
            accountId: ' account-callback-1 ',
            responsibility: ' third_party ',
            claimStatus: ' submitted ',
            claimAmount: 1200,
            approvedClaimAmount: 0,
            compensationType: ' wallet_credit ',
            compensationAmount: 300,
            deductGuaranteeAmount: 0,
            resolution: ' insurer claim pending ',
            assetIds: [],
            status: ' confirmed ',
            createdAt: '2026-05-09T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).resolutions[0]

    expect(
      buildIncidentResolutionClaimCallbackPlan({
        activeId: '',
        resolution,
        form: {
          channel: ' mock_insurer ',
          channelTransactionNo: ' CLAIM-CB-1 ',
          providerClaimNo: ' INS-1 ',
          claimStatus: ' approved ',
          approvedClaimAmount: 860,
          remark: ' insurer approved ',
          timestamp: ' 2026-05-09T12:00:00+08:00 ',
          nonce: ' nonce-claim-1 ',
          signature: ' signature-claim-1 ',
          callbackPayload: { event: 'claim_approved' }
        }
      })
    ).toEqual({
      status: 'ready',
      resolutionId: 'resolution-callback-1',
      payload: {
        resolutionId: 'resolution-callback-1',
        channel: 'mock_insurer',
        channelTransactionNo: 'CLAIM-CB-1',
        providerClaimNo: 'INS-1',
        claimStatus: 'approved',
        approvedClaimAmount: 860,
        remark: 'insurer approved',
        timestamp: '2026-05-09T12:00:00+08:00',
        nonce: 'nonce-claim-1',
        signature: 'signature-claim-1',
        callbackPayload: { event: 'claim_approved' }
      }
    })
    expect(buildIncidentResolutionClaimCallbackPlan({ activeId: 'busy', resolution, form: {} })).toEqual({ status: 'busy' })
    expect(buildIncidentResolutionClaimCallbackPlan({ activeId: '', resolution: undefined, form: {} })).toEqual({
      status: 'invalid',
      message: '缺少异常结算单编号'
    })
    expect(
      buildIncidentResolutionClaimCallbackPlan({
        activeId: '',
        resolution: { ...resolution!, claimStatus: 'not_required', claimAmount: 0 },
        form: {
          channel: 'mock_insurer',
          channelTransactionNo: 'CLAIM-CB-2',
          claimStatus: 'approved',
          approvedClaimAmount: 0
        }
      })
    ).toEqual({ status: 'not_claimable', message: '此异常结算单无需保险理赔' })
    expect(
      buildIncidentResolutionClaimCallbackPlan({
        activeId: '',
        resolution: { ...resolution!, status: 'cancelled' },
        form: {
          channel: 'mock_insurer',
          channelTransactionNo: 'CLAIM-CB-3',
          claimStatus: 'approved',
          approvedClaimAmount: 100
        }
      })
    ).toEqual({ status: 'closed', message: '异常结算单已关闭' })
    expect(
      buildIncidentResolutionClaimCallbackPlan({
        activeId: '',
        resolution,
        form: {
          channel: 'mock_insurer',
          channelTransactionNo: 'CLAIM-CB-4',
          claimStatus: 'approved',
          approvedClaimAmount: 1200.01
        }
      })
    ).toEqual({ status: 'invalid', message: '核定理赔金额不能超过申请金额' })
    expect(
      buildIncidentResolutionClaimCallbackPlan({
        activeId: '',
        resolution,
        form: {
          channel: ' ',
          channelTransactionNo: 'CLAIM-CB-5',
          claimStatus: 'approved',
          approvedClaimAmount: 100
        }
      })
    ).toEqual({ status: 'invalid', message: '请输入回调渠道' })
    expect(
      buildIncidentResolutionClaimCallbackPlan({
        activeId: '',
        resolution,
        form: {
          channel: 'mock_insurer',
          channelTransactionNo: ' ',
          claimStatus: 'approved',
          approvedClaimAmount: 100
        }
      })
    ).toEqual({ status: 'invalid', message: '请输入渠道交易单号' })
  })

  it('builds guarded vendor payment callback plans', () => {
    const settlement = normalizeIncidentVendorSettlementListPayload(
      {
        settlements: [
          {
            id: ' settlement-callback-1 ',
            settlementNo: ' VS-CB-1 ',
            expenseId: ' expense-callback-1 ',
            expenseNo: ' EX-CB-1 ',
            incidentId: ' incident-callback-1 ',
            reportNo: ' IR-CB-1 ',
            orderId: ' order-callback-1 ',
            orderNo: ' DD-CB-1 ',
            accountId: ' account-callback-1 ',
            expenseType: ' repair_invoice ',
            vendorName: ' Callback vendor ',
            payableAmount: 1280,
            taxAmount: 76.8,
            status: ' confirmed ',
            createdAt: '2026-05-09T00:00:00.000Z'
          }
        ]
      },
      { current: 1, pageSize: 20, total: 0, pages: 0 }
    ).settlements[0]

    expect(
      buildIncidentVendorSettlementPaymentCallbackPlan({
        activeId: '',
        settlement,
        form: {
          paidAmount: 1280,
          paymentMethod: ' bank_transfer ',
          paymentReferenceNo: ' PAY-CB-1 ',
          paymentProofAssetIds: [' https://example.com/payment-callback.jpg ', '', 42 as any],
          paymentRemark: ' bank callback paid ',
          channel: ' mock_bank ',
          channelTransactionNo: ' BANK-CB-1 ',
          timestamp: ' 2026-05-09T12:05:00+08:00 ',
          nonce: ' nonce-bank-1 ',
          signature: ' signature-bank-1 ',
          callbackPayload: { event: 'payment_success' }
        }
      })
    ).toEqual({
      status: 'ready',
      settlementId: 'settlement-callback-1',
      payload: {
        settlementId: 'settlement-callback-1',
        paidAmount: 1280,
        paymentMethod: 'bank_transfer',
        paymentReferenceNo: 'PAY-CB-1',
        paymentProofAssetIds: ['https://example.com/payment-callback.jpg'],
        paymentRemark: 'bank callback paid',
        channel: 'mock_bank',
        channelTransactionNo: 'BANK-CB-1',
        timestamp: '2026-05-09T12:05:00+08:00',
        nonce: 'nonce-bank-1',
        signature: 'signature-bank-1',
        callbackPayload: { event: 'payment_success' }
      }
    })
    expect(buildIncidentVendorSettlementPaymentCallbackPlan({ activeId: 'busy', settlement, form: {} })).toEqual({ status: 'busy' })
    expect(buildIncidentVendorSettlementPaymentCallbackPlan({ activeId: '', settlement: undefined, form: {} })).toEqual({
      status: 'invalid',
      message: '缺少供应商结算单编号'
    })
    expect(
      buildIncidentVendorSettlementPaymentCallbackPlan({
        activeId: '',
        settlement: { ...settlement!, status: 'pending' },
        form: {
          paidAmount: 1280,
          paymentMethod: 'bank_transfer',
          paymentReferenceNo: 'PAY-CB-2',
          channel: 'mock_bank',
          channelTransactionNo: 'BANK-CB-2'
        }
      })
    ).toEqual({ status: 'not_payable', message: '供应商结算单尚未确认，无法登记付款' })
    expect(
      buildIncidentVendorSettlementPaymentCallbackPlan({
        activeId: '',
        settlement: { ...settlement!, status: 'paid' },
        form: {
          paidAmount: 1280,
          paymentMethod: 'bank_transfer',
          paymentReferenceNo: 'PAY-CB-3',
          channel: 'mock_bank',
          channelTransactionNo: 'BANK-CB-3'
        }
      })
    ).toEqual({ status: 'closed', message: '供应商结算单已关闭' })
    expect(
      buildIncidentVendorSettlementPaymentCallbackPlan({
        activeId: '',
        settlement,
        form: {
          paidAmount: 1280.01,
          paymentMethod: 'bank_transfer',
          paymentReferenceNo: 'PAY-CB-4',
          channel: 'mock_bank',
          channelTransactionNo: 'BANK-CB-4'
        }
      })
    ).toEqual({ status: 'invalid', message: '实付金额不能超过应付金额' })
    expect(
      buildIncidentVendorSettlementPaymentCallbackPlan({
        activeId: '',
        settlement,
        form: {
          paidAmount: 1280,
          paymentMethod: 'bank_transfer',
          paymentReferenceNo: 'PAY-CB-5',
          channel: ' ',
          channelTransactionNo: 'BANK-CB-5'
        }
      })
    ).toEqual({ status: 'invalid', message: '请输入回调渠道' })
    expect(
      buildIncidentVendorSettlementPaymentCallbackPlan({
        activeId: '',
        settlement,
        form: {
          paidAmount: 1280,
          paymentMethod: 'bank_transfer',
          paymentReferenceNo: 'PAY-CB-6',
          channel: 'mock_bank',
          channelTransactionNo: ' '
        }
      })
    ).toEqual({ status: 'invalid', message: '请输入渠道交易单号' })
  })

  it('normalizes incident reconciliation exports and builds export queries', () => {
    const payload = normalizeIncidentReconciliationExportPayload({
      exportBatchNo: ' ASX202605060001 ',
      generatedAt: ' 2026-05-06T03:00:00.000Z ',
      range: {
        from: ' 2026-01-01T00:00:00.000Z ',
        to: ' 2026-12-31T23:59:59.999Z '
      },
      summary: {
        expenseCount: 1,
        expenseAmount: 1330,
        settlementCount: 1,
        payableAmount: 1280,
        taxAmount: 156.6
      },
      rows: [
        {
          category: ' incident_expense ',
          recordId: ' expense-1 ',
          recordNo: ' EX1 ',
          orderNo: ' DD1 ',
          vendorName: ' Repair vendor Export, C ',
          expenseType: ' repair_invoice ',
          status: ' approved ',
          amount: 1330,
          payableAmount: 'bad',
          taxAmount: 79.8,
          channel: ' insurance_channel ',
          signatureStatus: ' verified ',
          processingStatus: ' processed ',
          retryCount: 0,
          debitAccountCode: ' 6602 ',
          creditAccountCode: ' 2202 ',
          occurredAt: ' 2026-05-06T00:00:00.000Z ',
          description: ' invoice export '
        },
        {
          recordId: ' missing-category '
        }
      ],
      csvText: ' category,recordId '
    } as any)

    expect(payload).toEqual({
      exportBatchNo: 'ASX202605060001',
      generatedAt: '2026-05-06T03:00:00.000Z',
      range: {
        from: '2026-01-01T00:00:00.000Z',
        to: '2026-12-31T23:59:59.999Z'
      },
      summary: {
        expenseCount: 1,
        expenseAmount: 1330,
        settlementCount: 1,
        payableAmount: 1280,
        taxAmount: 156.6
      },
      rows: [
        {
          category: 'incident_expense',
          recordId: 'expense-1',
          recordNo: 'EX1',
          expenseNo: '',
          settlementNo: '',
          orderNo: 'DD1',
          accountId: '',
          incidentId: '',
          reportNo: '',
          expenseType: 'repair_invoice',
          vendorName: 'Repair vendor Export, C',
          invoiceNo: '',
          status: 'approved',
          amount: 1330,
          payableAmount: 0,
          taxAmount: 79.8,
          channel: 'insurance_channel',
          signatureStatus: 'verified',
          processingStatus: 'processed',
          retryCount: 0,
          debitAccountCode: '6602',
          creditAccountCode: '2202',
          occurredAt: '2026-05-06T00:00:00.000Z',
          description: 'invoice export'
        }
      ],
      csvText: 'category,recordId'
    })

    expect(normalizeIncidentReconciliationExportPayload({})).toMatchObject({
      summary: {
        expenseCount: 0,
        expenseAmount: 0,
        settlementCount: 0,
        payableAmount: 0,
        taxAmount: 0
      },
      rows: [],
      csvText: ''
    })
    expect(
      buildIncidentReconciliationExportPlan({
        loading: true,
        from: '2026-01-01'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildIncidentReconciliationExportPlan({
        loading: false,
        from: ' 2026-01-01 ',
        to: ' 2026-12-31 ',
        status: ' all ',
        expenseType: ' repair_invoice ',
        orderNo: ' DD20260506001 ',
        vendorName: ' Repair vendor Export '
      })
    ).toEqual({
      status: 'ready',
      query: {
        from: '2026-01-01',
        to: '2026-12-31',
        expenseType: 'repair_invoice',
        orderNo: 'DD20260506001',
        vendorName: 'Repair vendor Export'
      }
    })
  })
})
import { getAftersaleLabel } from '@/modules/aftersale/aftersale-labels'

it('localizes aftersale table and detail codes with a Chinese fallback', () => {
  expect(getAftersaleLabel('renewal', 'pending_payment')).toBe('待支付')
  expect(getAftersaleLabel('incident', 'reported')).toBe('已申报')
  expect(getAftersaleLabel('expense', 'approved')).toBe('已通过')
  expect(getAftersaleLabel('reportType', 'breakdown')).toBe('故障')
  expect(getAftersaleLabel('reportType', 'unknown')).toBe('未分类')
  expect(getAftersaleLabel('reportType', 'new_report_code')).toBe('待核查')
  expect(getAftersaleLabel('reportType', '__proto__')).toBe('待核查')
  expect(getAftersaleLabel('expenseType', 'repair_invoice')).toBe('维修发票')
  expect(getAftersaleLabel('taxValidation', 'not_applicable')).toBe('不适用')
  expect(getAftersaleLabel('paymentMethod', 'bank_transfer')).toBe('银行转账')
  expect(getAftersaleLabel('vendor_settlement', 'paid')).toBe('已付款')
  expect(getAftersaleLabel('expense', 'future_code')).toBe('待核查')
})
