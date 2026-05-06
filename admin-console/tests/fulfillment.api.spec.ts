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

describe('fulfillment api', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    localStorage.clear()
    localStorage.setItem(
      'daodao-admin-auth',
      JSON.stringify({
        token: 'token-fulfillment'
      })
    )
  })

  it('requests admin workbench, assignees, and task list with auth header', async () => {
    const {
      fetchAdminWorkbench,
      fetchFulfillmentAssignees,
      fetchFulfillmentTasks
    } = await import('@/api/fulfillment')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          summary: {
            total: 1,
            pending: 1,
            accepted: 0,
            inProgress: 0,
            completed: 0,
            unassigned: 0
          },
          recentTasks: []
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload([
          {
            id: 'mobile-admin-1',
            nickname: '现场执行员',
            phone: '13700000000'
          }
        ])
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          tasks: [],
          pagination: {
            current: 2,
            pageSize: 20,
            total: 0,
            pages: 0
          }
        })
      )

    await fetchAdminWorkbench()
    await fetchFulfillmentAssignees()
    await fetchFulfillmentTasks({
      status: 'pending',
      taskType: 'pickup',
      page: 2,
      pageSize: 20
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/workbench')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/fulfillment/assignees')
    expect(fetchMock.mock.calls[2]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/fulfillment/tasks?status=pending&taskType=pickup&page=2&pageSize=20'
    )

    for (const [, init] of fetchMock.mock.calls) {
      const headers = new Headers(init?.headers)
      expect(headers.get('authorization')).toBe('Bearer token-fulfillment')
    }
  })

  it('normalizes fulfillment task list query params before request', async () => {
    const { fetchFulfillmentTasks } = await import('@/api/fulfillment')

    fetchMock.mockResolvedValue(
      createSuccessPayload({
        tasks: [],
        pagination: {
          current: 1,
          pageSize: 20,
          total: 0,
          pages: 0
        }
      })
    )

    await fetchFulfillmentTasks({
      status: ' accepted ',
      taskType: ' pickup ',
      page: ' 2 ',
      pageSize: '20',
      ignored: 'keep-out'
    } as any)
    await fetchFulfillmentTasks({
      status: ' all ',
      taskType: ' all ',
      page: 0,
      pageSize: 'abc',
      ignored: 'keep-out'
    } as any)

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/fulfillment/tasks?status=accepted&taskType=pickup&page=2&pageSize=20'
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/fulfillment/tasks')
  })

  it('creates a fulfillment task and assigns an existing task against the admin endpoints', async () => {
    const { assignFulfillmentTask, createFulfillmentTask } = await import('@/api/fulfillment')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'task-1',
          taskNo: 'TK202604180001',
          orderNo: 'DD202604180001'
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'task-1',
          taskNo: 'TK202604180001',
          orderNo: 'DD202604180001',
          assigneeId: 'mobile-admin-1'
        })
      )

    await createFulfillmentTask({
      orderNo: 'DD202604180001',
      taskType: 'pickup',
      assigneeId: 'mobile-admin-1',
      dueAt: '2026-04-18T18:00:00.000Z'
    })
    await assignFulfillmentTask('task-1', {
      assigneeId: 'mobile-admin-1',
      dueAt: '2026-04-18T20:00:00.000Z'
    })

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/fulfillment/tasks')
    expect(fetchMock.mock.calls[1]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/fulfillment/tasks/task-1/assign')

    const createInit = fetchMock.mock.calls[0]?.[1]
    expect(createInit?.method).toBe('POST')
    expect(new Headers(createInit?.headers).get('content-type')).toBe('application/json')
    expect(createInit?.body).toBe(
      JSON.stringify({
        orderNo: 'DD202604180001',
        taskType: 'pickup',
        assigneeId: 'mobile-admin-1',
        dueAt: '2026-04-18T18:00:00.000Z'
      })
    )

    const assignInit = fetchMock.mock.calls[1]?.[1]
    expect(assignInit?.method).toBe('PUT')
    expect(new Headers(assignInit?.headers).get('content-type')).toBe('application/json')
    expect(assignInit?.body).toBe(
      JSON.stringify({
        assigneeId: 'mobile-admin-1',
        dueAt: '2026-04-18T20:00:00.000Z'
      })
    )
  })

  it('normalizes fulfillment task path and body params before request', async () => {
    const { assignFulfillmentTask, createFulfillmentTask } = await import('@/api/fulfillment')

    fetchMock
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'task-1',
          taskNo: 'TK202604290001',
          orderNo: 'DD202604290001'
        })
      )
      .mockResolvedValueOnce(
        createSuccessPayload({
          id: 'task/1',
          taskNo: 'TK202604290001',
          orderNo: 'DD202604290001',
          assigneeId: 'mobile-admin-1'
        })
      )

    await createFulfillmentTask({
      orderNo: ' DD202604290001 ',
      taskType: ' pickup ' as any,
      assigneeId: '   ',
      dueAt: ' 2026-04-29T18:00:00.000Z '
    })
    await assignFulfillmentTask(' task/1 ', {
      assigneeId: ' mobile-admin-1 ',
      dueAt: '   '
    })

    expect(fetchMock.mock.calls[0]?.[0]).toBe('http://127.0.0.1:3001/api/admin/v1/fulfillment/tasks')
    expect(fetchMock.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({
        orderNo: 'DD202604290001',
        taskType: 'pickup',
        dueAt: '2026-04-29T18:00:00.000Z'
      })
    )
    expect(fetchMock.mock.calls[1]?.[0]).toBe(
      'http://127.0.0.1:3001/api/admin/v1/fulfillment/tasks/task%2F1/assign'
    )
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBe(
      JSON.stringify({
        assigneeId: 'mobile-admin-1'
      })
    )
  })

  it('rejects malformed fulfillment task params before request', async () => {
    const { assignFulfillmentTask, createFulfillmentTask } = await import('@/api/fulfillment')
    const samples = ['   ', '', null, undefined, 123]

    for (const sample of samples) {
      await expect(
        Promise.resolve().then(() =>
          createFulfillmentTask({
            orderNo: sample,
            taskType: 'pickup'
          } as any)
        )
      ).rejects.toThrow('orderNo is required')
      await expect(
        Promise.resolve().then(() =>
          createFulfillmentTask({
            orderNo: 'DD202604290001',
            taskType: sample
          } as any)
        )
      ).rejects.toThrow('taskType is required')
      await expect(
        Promise.resolve().then(() =>
          assignFulfillmentTask(sample as any, {
            assigneeId: 'mobile-admin-1'
          })
        )
      ).rejects.toThrow('taskId is required')
      await expect(
        Promise.resolve().then(() =>
          assignFulfillmentTask('task-1', {
            assigneeId: sample
          } as any)
        )
      ).rejects.toThrow('assigneeId is required')
    }

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
