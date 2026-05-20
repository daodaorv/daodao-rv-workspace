import { beforeEach, describe, expect, it, vi } from 'vitest'

const fetchMock = vi.fn<typeof fetch>()

vi.stubGlobal('fetch', fetchMock)

function createSuccessPayload<T>(data: T) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      code: 0,
      message: 'success',
      data
    })
  } as Response
}

describe('admin notifications api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem('daodao-admin-auth', JSON.stringify({ token: 'token-notifications' }))
  })

  it('requests templates, messages, and manual sends with sanitized payloads', async () => {
    const {
      createAdminNotificationTemplate,
      fetchAdminNotificationMessages,
      fetchAdminNotificationTemplates,
      sendAdminNotificationMessage,
      updateAdminNotificationTemplate
    } = await import('@/api/notifications')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ templates: [] }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'template/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'template/1' }))
      .mockResolvedValueOnce(createSuccessPayload({ messages: [], pagination: { current: 1, pageSize: 10, total: 0, pages: 0 } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'message/1' }))

    await fetchAdminNotificationTemplates()
    await createAdminNotificationTemplate({
      id: ' template/1 ',
      code: ' order_payment_success ',
      name: ' Payment success ',
      type: ' order ',
      channel: ' in_app ',
      title: ' Paid ',
      content: ' Order {{orderNo}} paid ',
      active: true,
      sort: '5' as any,
      reason: ' create template '
    })
    await updateAdminNotificationTemplate(' template/1 ', {
      title: ' Payment received ',
      active: false,
      reason: ' pause template '
    })
    await fetchAdminNotificationMessages({
      type: ' order ',
      status: ' sent ',
      keyword: ' 13800000000 ',
      page: '1' as any,
      pageSize: '10' as any
    })
    await sendAdminNotificationMessage({
      templateId: ' template/1 ',
      recipientAccountId: ' account/1 ',
      metadata: {
        orderNo: 'DD-API-001'
      },
      reason: ' manual send '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/notifications/templates')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/notifications/templates')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        id: 'template/1',
        code: 'order_payment_success',
        name: 'Payment success',
        type: 'order',
        channel: 'in_app',
        title: 'Paid',
        content: 'Order {{orderNo}} paid',
        active: true,
        sort: 5,
        reason: 'create template'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/notifications/templates/template%2F1')
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('PATCH')
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        title: 'Payment received',
        active: false,
        reason: 'pause template'
      })
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/notifications/messages?type=order&status=sent&keyword=13800000000&page=1&pageSize=10'
    )
    expect(fetchMock.mock.calls[4]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/notifications/messages/send')
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[4]?.[1]?.body).toBe(
      JSON.stringify({
        templateId: 'template/1',
        recipientAccountId: 'account/1',
        metadata: {
          orderNo: 'DD-API-001'
        },
        reason: 'manual send'
      })
    )
    expect(new Headers(fetchMock.mock.calls[4]?.[1]?.headers).get('authorization')).toBe('Bearer token-notifications')
  })

  it('omits empty filters and rejects malformed template/send payloads before fetch', async () => {
    const {
      createAdminNotificationTemplate,
      fetchAdminNotificationMessages,
      sendAdminNotificationMessage,
      updateAdminNotificationTemplate
    } = await import('@/api/notifications')

    fetchMock.mockResolvedValueOnce(
      createSuccessPayload({ messages: [], pagination: { current: 1, pageSize: 20, total: 0, pages: 0 } })
    )

    await fetchAdminNotificationMessages({
      type: 'all',
      status: '',
      keyword: '   ',
      page: 0,
      pageSize: ''
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/notifications/messages')

    expect(() =>
      createAdminNotificationTemplate({
        code: '',
        name: 'Template',
        type: 'order',
        title: 'Title',
        content: 'Content',
        reason: 'ok'
      })
    ).toThrow('code is required')
    expect(() => updateAdminNotificationTemplate('', { title: 'Title', reason: 'ok' })).toThrow('templateId is required')
    expect(() => updateAdminNotificationTemplate('template-1', { reason: 'ok' })).toThrow(
      'notification template update payload is required'
    )
    expect(() => sendAdminNotificationMessage({ templateId: 'template-1', reason: 'ok' })).toThrow(
      'recipientAccountId or storeId is required'
    )
    expect(() => sendAdminNotificationMessage({ recipientAccountId: 'account-1', reason: 'ok' })).toThrow(
      'templateId or custom type/title/content is required'
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('requests variable preview, status toggles, and test sends with sanitized payloads', async () => {
    const {
      previewAdminNotificationTemplate,
      retryAdminNotificationMessage,
      testSendAdminNotificationMessage,
      updateAdminNotificationTemplateStatus
    } = await import('@/api/notifications')

    fetchMock
      .mockResolvedValueOnce(createSuccessPayload({ templateId: 'template/1', rendered: { title: 'Paid', content: 'Done' } }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'template/1', active: false }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'message/1', status: 'sent' }))
      .mockResolvedValueOnce(createSuccessPayload({ id: 'message/1', status: 'failed', retryCount: 1 }))

    await previewAdminNotificationTemplate(' template/1 ', {
      variables: {
        orderNo: 'DD-API-002'
      }
    })
    await updateAdminNotificationTemplateStatus(' template/1 ', {
      active: false,
      reason: ' pause template '
    })
    await testSendAdminNotificationMessage({
      templateId: ' template/1 ',
      recipientAccountId: ' account/1 ',
      variables: {
        orderNo: 'DD-API-002'
      },
      reason: ' test send '
    })
    await retryAdminNotificationMessage(' message/1 ', {
      reason: ' retry send '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/notifications/templates/template%2F1/preview'
    )
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        variables: {
          orderNo: 'DD-API-002'
        }
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/notifications/templates/template%2F1/status'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        active: false,
        reason: 'pause template'
      })
    )
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/notifications/messages/test-send'
    )
    expect(fetchMock.mock.calls[2]?.[1]?.body).toBe(
      JSON.stringify({
        templateId: 'template/1',
        recipientAccountId: 'account/1',
        variables: {
          orderNo: 'DD-API-002'
        },
        reason: 'test send'
      })
    )
    expect(fetchMock.mock.calls[3]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/notifications/messages/message%2F1/retry'
    )
    expect(fetchMock.mock.calls[3]?.[1]?.body).toBe(JSON.stringify({ reason: 'retry send' }))
  })
})
