import { describe, expect, it } from 'vitest'
import {
  buildAgreementVersionSavePlan,
  buildFeedbackTicketHandlePlan,
  createEditableAgreementVersionDraft,
  createEditableFeedbackTicketDraft,
  evaluateHelpOperationsLoad,
  normalizeAgreementVersionListPayload,
  normalizeAgreementVersionPayload,
  normalizeFeedbackTicketListPayload,
  normalizeFeedbackTicketPayload,
  normalizeFeedbackTicketRecordPayload,
  normalizeHelpOperationsFilter
} from '@/modules/content/help-operations-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('help operations page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateHelpOperationsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateHelpOperationsLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeHelpOperationsFilter(' pending ')).toBe('pending')
    expect(normalizeHelpOperationsFilter('   ')).toBeUndefined()
  })

  it('normalizes agreement versions and feedback tickets', () => {
    expect(
      normalizeAgreementVersionPayload({
        id: ' agreement_001 ',
        type: ' user_terms ',
        version: ' v2026.05 ',
        title: ' 用户协议 ',
        summary: ' 摘要 ',
        content: ' 正文 ',
        status: 'published',
        effectiveAt: '2026-05-10T00:00:00.000Z',
        publishedAt: '',
        createdAt: '2026-05-10T00:00:00.000Z',
        updatedAt: '2026-05-10T01:00:00.000Z'
      })
    ).toEqual({
      id: 'agreement_001',
      type: 'user_terms',
      version: 'v2026.05',
      title: '用户协议',
      summary: '摘要',
      content: '正文',
      status: 'published',
      effectiveAt: '2026-05-10T00:00:00.000Z',
      publishedAt: null,
      createdAt: '2026-05-10T00:00:00.000Z',
      updatedAt: '2026-05-10T01:00:00.000Z'
    })

    expect(
      normalizeFeedbackTicketPayload({
        id: ' ticket_001 ',
        accountId: ' account_001 ',
        account: { id: ' account_001 ', phone: ' 13800000000 ', nickname: ' 用户 ' },
        category: ' help_article ',
        title: ' 反馈 ',
        content: ' 内容 ',
        contactPhone: ' 13800000000 ',
        images: [' https://example.com/a.png ', 123],
        status: 'waiting_user',
        priority: 'urgent',
        assigneeId: '',
        handledById: ' admin_001 ',
        handleRemark: ' 已处理 ',
        tags: [' 押金 ', 1, ' 取还车 '],
        sla: { firstResponseDueAt: '2026-05-10T01:00:00.000Z', overdue: true },
        linkedOrder: { id: ' order_001 ', orderNo: ' DDR20260510001 ' },
        linkedVehicle: { id: ' vehicle_001 ', name: ' 房车A ' },
        linkedAftersale: { id: ' aftersale_001 ', incidentNo: ' AS20260510001 ' },
        records: [{ id: ' record_001 ', action: ' content.customer_service.assign ', remark: ' 已分派 ' }],
        quickReplies: [{ id: ' deposit_explained ', title: ' 押金说明 ', content: ' 押金规则说明 ' }],
        handledAt: '2026-05-10T02:00:00.000Z',
        createdAt: '2026-05-10T00:00:00.000Z',
        updatedAt: '2026-05-10T02:00:00.000Z'
      })
    ).toMatchObject({
      id: 'ticket_001',
      accountId: 'account_001',
      category: 'help_article',
      images: ['https://example.com/a.png'],
      status: 'waiting_user',
      statusText: '待用户回复',
      priority: 'urgent',
      assigneeId: null,
      handledById: 'admin_001',
      handleRemark: '已处理',
      tags: ['押金', '取还车'],
      sla: { firstResponseDueAt: '2026-05-10T01:00:00.000Z', overdue: true },
      linkedOrder: { id: 'order_001', orderNo: 'DDR20260510001' },
      linkedVehicle: { id: 'vehicle_001', name: '房车A' },
      linkedAftersale: { id: 'aftersale_001', incidentNo: 'AS20260510001' },
      records: [expect.objectContaining({ id: 'record_001', remark: '已分派' })],
      quickReplies: [expect.objectContaining({ id: 'deposit_explained', title: '押金说明' })]
    })
  })

  it('normalizes list payloads with pagination', () => {
    expect(
      normalizeAgreementVersionListPayload(
        { agreements: [{ id: 'agreement_001' }], pagination: { current: 2, pageSize: 10, total: 11, pages: 2 } },
        fallbackPagination
      )
    ).toEqual({
      agreements: [expect.objectContaining({ id: 'agreement_001' })],
      pagination: { current: 2, pageSize: 10, total: 11, pages: 2 }
    })
    expect(normalizeFeedbackTicketListPayload({ tickets: null, pagination: {} }, fallbackPagination)).toEqual({
      tickets: [],
      pagination: fallbackPagination
    })
  })

  it('builds guarded agreement save plans', () => {
    expect(buildAgreementVersionSavePlan({ activeAgreementId: 'agreement_001', draft: createEditableAgreementVersionDraft({}) })).toEqual({ status: 'busy' })
    expect(buildAgreementVersionSavePlan({ activeAgreementId: '', draft: createEditableAgreementVersionDraft({ title: '' }) })).toEqual({
      status: 'invalid',
      message: '请填写协议标题'
    })
    expect(
      buildAgreementVersionSavePlan({
        activeAgreementId: '',
        draft: createEditableAgreementVersionDraft({ type: ' user_terms ', version: ' v1 ', title: ' 标题 ', content: ' 正文 ', status: 'published' })
      })
    ).toEqual({
      status: 'ready',
      mode: 'create',
      payload: {
        title: '标题',
        content: '正文',
        status: 'published',
        type: 'user_terms',
        version: 'v1'
      }
    })
  })

  it('builds guarded feedback ticket handle plans', () => {
    expect(buildFeedbackTicketHandlePlan({ activeTicketId: 'ticket_001', ticketId: 'ticket_001', draft: createEditableFeedbackTicketDraft({}) })).toEqual({ status: 'busy' })
    expect(buildFeedbackTicketHandlePlan({ activeTicketId: '', ticketId: '', draft: createEditableFeedbackTicketDraft({}) })).toEqual({
      status: 'invalid',
      message: 'missing feedback ticket id'
    })
    expect(
      buildFeedbackTicketHandlePlan({
        activeTicketId: '',
        ticketId: ' ticket_001 ',
        draft: createEditableFeedbackTicketDraft({
          status: 'waiting_user',
          priority: 'urgent',
          assigneeId: ' admin_001 ',
          handleRemark: ' 已处理 ',
          tags: [' 押金 ', ' 取还车 '],
          linkedOrderId: ' order_001 ',
          linkedVehicleId: ' vehicle_001 ',
          linkedAftersaleId: ' aftersale_001 ',
          quickReplyId: ' deposit_explained '
        })
      })
    ).toEqual({
      status: 'ready',
      ticketId: 'ticket_001',
      payload: {
        status: 'waiting_user',
        priority: 'urgent',
        assigneeId: 'admin_001',
        handleRemark: '已处理',
        tags: ['押金', '取还车'],
        linkedOrderId: 'order_001',
        linkedVehicleId: 'vehicle_001',
        linkedAftersaleId: 'aftersale_001',
        quickReplyId: 'deposit_explained'
      }
    })
  })
})
