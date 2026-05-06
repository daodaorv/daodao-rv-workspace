import { describe, expect, it } from 'vitest'
import {
  buildAdminNotificationSendPlan,
  buildAdminNotificationTemplateCreatePlan,
  buildAdminNotificationTemplateUpdatePlan,
  evaluateAdminNotificationsLoad,
  normalizeAdminNotificationFilter,
  normalizeAdminNotificationMessageListPayload,
  normalizeAdminNotificationMessagePayload,
  normalizeAdminNotificationTemplateListPayload,
  normalizeAdminNotificationTemplatePayload
} from '@/modules/notifications/notifications-page-logic'

describe('admin notifications page flow', () => {
  it('guards duplicate loads and normalizes filters', () => {
    expect(evaluateAdminNotificationsLoad({ loading: true })).toEqual({ status: 'busy' })
    expect(evaluateAdminNotificationsLoad({ loading: false })).toEqual({ status: 'ready' })
    expect(normalizeAdminNotificationFilter(' all ')).toBeUndefined()
    expect(normalizeAdminNotificationFilter(' sent ')).toBe('sent')
  })

  it('normalizes template and message payloads', () => {
    expect(
      normalizeAdminNotificationTemplateListPayload({
        templates: [
          {
            id: ' template-1 ',
            code: ' order_payment_success ',
            name: ' Payment success ',
            type: ' order ',
            channel: ' in_app ',
            title: ' Paid ',
            content: ' Order {{orderNo}} paid ',
            active: true,
            sort: 1,
            createdAt: ' 2026-05-05T08:00:00.000Z ',
            updatedAt: ' 2026-05-05T09:00:00.000Z '
          },
          { id: '   ' }
        ]
      })
    ).toEqual({
      templates: [
        {
          id: 'template-1',
          code: 'order_payment_success',
          name: 'Payment success',
          type: 'order',
          channel: 'in_app',
          title: 'Paid',
          content: 'Order {{orderNo}} paid',
          active: true,
          sort: 1,
          createdAt: '2026-05-05T08:00:00.000Z',
          updatedAt: '2026-05-05T09:00:00.000Z'
        }
      ]
    })

    expect(
      normalizeAdminNotificationMessageListPayload(
        {
          messages: [
            {
              id: ' message-1 ',
              templateId: ' template-1 ',
              recipientAccountId: ' account-1 ',
              storeId: null,
              type: ' order ',
              channel: ' in_app ',
              title: ' Paid ',
              content: ' Order DD-001 paid ',
              status: ' sent ',
              readAt: null,
              sentAt: ' 2026-05-05T09:00:00.000Z ',
              metadata: { orderNo: 'DD-001' },
              createdAt: ' 2026-05-05T09:00:00.000Z ',
              updatedAt: ' 2026-05-05T09:00:00.000Z ',
              recipient: {
                id: ' account-1 ',
                phone: ' 13800000000 ',
                nickname: ' User A '
              },
              template: {
                id: ' template-1 ',
                code: ' order_payment_success ',
                name: ' Payment success '
              }
            },
            { id: '' }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        { current: 1, pageSize: 20, total: 0, pages: 0 }
      )
    ).toEqual({
      messages: [
        {
          id: 'message-1',
          templateId: 'template-1',
          recipientAccountId: 'account-1',
          storeId: '',
          type: 'order',
          channel: 'in_app',
          title: 'Paid',
          content: 'Order DD-001 paid',
          status: 'sent',
          readAt: '',
          sentAt: '2026-05-05T09:00:00.000Z',
          metadata: { orderNo: 'DD-001' },
          createdAt: '2026-05-05T09:00:00.000Z',
          updatedAt: '2026-05-05T09:00:00.000Z',
          recipient: {
            id: 'account-1',
            phone: '13800000000',
            nickname: 'User A',
            avatar: ''
          },
          store: null,
          template: {
            id: 'template-1',
            code: 'order_payment_success',
            name: 'Payment success'
          }
        }
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 1,
        pages: 1
      }
    })
  })

  it('defaults malformed records to safe values', () => {
    expect(normalizeAdminNotificationTemplatePayload({ id: 123, sort: '1' })).toMatchObject({
      id: '',
      channel: 'in_app',
      active: false,
      sort: 0
    })
    expect(normalizeAdminNotificationMessagePayload({ id: 123, metadata: 'bad' })).toMatchObject({
      id: '',
      channel: 'in_app',
      status: '',
      recipient: null,
      store: null,
      template: null,
      metadata: {}
    })
  })

  it('builds guarded template create and update plans', () => {
    const createOptions = {
      activeTemplateId: '',
      id: ' template-1 ',
      code: ' order_payment_success ',
      name: ' Payment success ',
      type: ' order ',
      channel: ' in_app ',
      title: ' Paid ',
      content: ' Order {{orderNo}} paid ',
      active: true,
      sort: '1',
      reason: ' create template '
    }

    expect(buildAdminNotificationTemplateCreatePlan({ ...createOptions, activeTemplateId: 'template-1' })).toEqual({
      status: 'busy'
    })
    expect(buildAdminNotificationTemplateCreatePlan({ ...createOptions, code: '' })).toEqual({
      status: 'invalid',
      message: 'code is required'
    })
    expect(buildAdminNotificationTemplateCreatePlan({ ...createOptions, sort: '-1' })).toEqual({
      status: 'invalid',
      message: 'sort must be non-negative'
    })
    expect(buildAdminNotificationTemplateCreatePlan(createOptions)).toEqual({
      status: 'ready',
      payload: {
        id: 'template-1',
        code: 'order_payment_success',
        name: 'Payment success',
        type: 'order',
        channel: 'in_app',
        title: 'Paid',
        content: 'Order {{orderNo}} paid',
        active: true,
        sort: 1,
        reason: 'create template'
      }
    })

    expect(
      buildAdminNotificationTemplateUpdatePlan({
        activeTemplateId: 'template-1',
        templateId: 'template-1',
        title: 'Title',
        reason: 'ok'
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildAdminNotificationTemplateUpdatePlan({
        activeTemplateId: '',
        templateId: '',
        title: 'Title',
        reason: 'ok'
      })
    ).toEqual({ status: 'invalid', message: 'template id is required' })
    expect(
      buildAdminNotificationTemplateUpdatePlan({
        activeTemplateId: '',
        templateId: 'template-1',
        active: false,
        reason: ' pause '
      })
    ).toEqual({
      status: 'ready',
      templateId: 'template-1',
      payload: {
        active: false,
        reason: 'pause'
      }
    })
  })

  it('builds guarded manual send plans', () => {
    const readyOptions = {
      sending: false,
      templateId: ' template-1 ',
      recipientAccountId: ' account-1 ',
      storeId: '',
      type: '',
      channel: ' in_app ',
      title: '',
      content: '',
      metadataText: '{ "orderNo": "DD-001" }',
      reason: ' manual send '
    }

    expect(buildAdminNotificationSendPlan({ ...readyOptions, sending: true })).toEqual({ status: 'busy' })
    expect(buildAdminNotificationSendPlan({ ...readyOptions, recipientAccountId: '', storeId: '' })).toEqual({
      status: 'invalid',
      message: 'recipient account or store is required'
    })
    expect(buildAdminNotificationSendPlan({ ...readyOptions, templateId: '', type: '', title: '', content: '' })).toEqual({
      status: 'invalid',
      message: 'template or custom message is required'
    })
    expect(buildAdminNotificationSendPlan({ ...readyOptions, metadataText: '{bad' })).toEqual({
      status: 'invalid',
      message: 'metadata must be valid JSON object'
    })
    expect(buildAdminNotificationSendPlan(readyOptions)).toEqual({
      status: 'ready',
      payload: {
        templateId: 'template-1',
        recipientAccountId: 'account-1',
        channel: 'in_app',
        metadata: {
          orderNo: 'DD-001'
        },
        reason: 'manual send'
      }
    })
  })
})
