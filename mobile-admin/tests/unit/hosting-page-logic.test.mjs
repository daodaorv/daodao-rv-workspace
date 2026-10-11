import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createHostingTaskCardDisplay,
  getHostingPageInitialState,
  HOSTING_MAX_PAGES,
  HOSTING_PAGE_SIZE,
  isHostingTaskBusy,
  loadAllOpsTasks,
  loadHostingPageData
} from '../../utils/hosting-page-logic.mjs'

test('getHostingPageInitialState requires login when token is missing', () => {
  assert.deepEqual(getHostingPageInitialState({ token: 'token-1' }), {
    shouldRedirectToLogin: false
  })
  assert.deepEqual(getHostingPageInitialState(null), {
    shouldRedirectToLogin: true
  })
  assert.deepEqual(getHostingPageInitialState({ token: '   ' }), {
    shouldRedirectToLogin: true
  })
})

test('loadAllOpsTasks paginates through the ops task list until all pages are loaded', async () => {
  const calls = []
  const tasks = await loadAllOpsTasks({
    pageSize: HOSTING_PAGE_SIZE,
    maxPages: HOSTING_MAX_PAGES,
    async fetchOpsTasks(params) {
      calls.push(params)

      if (params.page === 1) {
        return {
          tasks: [{ id: 'task-1' }],
          pagination: {
            pages: 2
          }
        }
      }

      return {
        tasks: [{ id: 'task-2' }],
        pagination: {
          pages: 2
        }
      }
    }
  })

  assert.deepEqual(tasks, [{ id: 'task-1' }, { id: 'task-2' }])
  assert.deepEqual(calls, [
    { domain: 'hosting', page: 1, pageSize: 50 },
    { domain: 'hosting', page: 2, pageSize: 50 }
  ])
})

test('loadAllOpsTasks stops after the current page when pagination pages is malformed', async () => {
  const calls = []
  const tasks = await loadAllOpsTasks({
    pageSize: HOSTING_PAGE_SIZE,
    maxPages: 3,
    async fetchOpsTasks(params) {
      calls.push(params)

      return {
        tasks: [{ id: `task-${params.page}` }],
        pagination: {
          pages: '3'
        }
      }
    }
  })

  assert.deepEqual(tasks, [{ id: 'task-1' }])
  assert.deepEqual(calls, [{ domain: 'hosting', page: 1, pageSize: 50 }])
})

test('loadAllOpsTasks filters and normalizes task payloads from every page', async () => {
  const tasks = await loadAllOpsTasks({
    pageSize: HOSTING_PAGE_SIZE,
    maxPages: 3,
    async fetchOpsTasks(params) {
      if (params.page === 1) {
        return {
          tasks: [
            {
              id: ' task-1 ',
              taskNo: ' TK1 ',
              taskType: ' hosting_verify ',
              status: {
                code: ' in_progress ',
                name: ' In progress '
              },
              applicationNo: ' HOC001 ',
              assetIds: [' asset-a ', false],
              checklist: [{ code: ' exterior ', label: ' 外观核验 ', required: true }]
            },
            'bad-task'
          ],
          pagination: {
            pages: 2
          }
        }
      }

      return {
        tasks: [
          null,
          {
            id: ' task-2 ',
            taskNo: ' TK2 ',
            taskType: ' return ',
            status: ' completed ',
            remarks: ' hosting-owner-car:HSU001 '
          }
        ],
        pagination: {
          pages: 2
        }
      }
    }
  })

  assert.deepEqual(tasks, [
    {
      id: 'task-1',
      taskNo: 'TK1',
      taskType: 'hosting_verify',
      status: {
        code: 'in_progress',
        name: 'In progress'
      },
      applicationNo: 'HOC001',
      assetIds: ['asset-a'],
      checklist: [{ code: 'exterior', label: '外观核验', required: true }]
    },
    {
      id: 'task-2',
      taskNo: 'TK2',
      taskType: 'return',
      status: 'completed',
      remarks: 'hosting-owner-car:HSU001'
    }
  ])
})

test('createHostingTaskCardDisplay normalizes hosting task summary fields for rendering', () => {
  const display = createHostingTaskCardDisplay({
    id: ' task-1 ',
    taskNo: ' TK001 ',
    taskType: ' custom_hosting_type ',
    applicationNo: ' HOC001 ',
    orderNo: ' DD001 ',
    vehicleName: ' Roadvan ',
    storeName: ' Hangzhou Store ',
    contactName: ' Alice ',
    contactPhone: ' 13800000000 ',
    dueAt: '2026-04-22T08:30:45.000Z',
    updatedAt: '2026-04-22T10:11:12.000Z',
    remarks: ' hosting-owner-car: HSU001 ',
    checklist: [{ code: ' exterior ', label: ' 外观核验 ', required: true }]
  })

  assert.equal(display.taskId, 'task-1')
  assert.equal(display.taskNo, 'TK001')
  assert.equal(display.taskTypeName, 'custom_hosting_type')
  assert.equal(display.applicationNo, 'HSU001')
  assert.equal(display.orderNo, 'DD001')
  assert.equal(display.vehicleName, 'Roadvan')
  assert.equal(display.storeName, 'Hangzhou Store')
  assert.equal(display.contactName, 'Alice')
  assert.equal(display.contactPhone, '13800000000')
  assert.equal(display.contactText, 'Alice / 13800000000')
  assert.equal(display.dueAtText, '2026-04-22 08:30')
  assert.equal(display.updatedAtText, '2026-04-22 10:11')
  assert.deepEqual(display.checklist, [{ code: 'exterior', label: '外观核验', required: true }])
})

test('createHostingTaskCardDisplay falls back safely for malformed optional fields', () => {
  const display = createHostingTaskCardDisplay({
    id: 123,
    taskNo: '   ',
    taskType: null,
    applicationNo: '   ',
    orderNo: null,
    vehicleName: [],
    storeName: undefined,
    contactName: '   ',
    contactPhone: 42,
    dueAt: '',
    createdAt: '2026-04-22T10:11:12.000Z',
    remarks: 'hosting-owner-car:   '
  })

  assert.equal(display.taskId, '')
  assert.equal(display.taskNo, '--')
  assert.equal(display.taskTypeName, '--')
  assert.equal(display.applicationNo, '--')
  assert.equal(display.orderNo, '--')
  assert.equal(display.vehicleName, '--')
  assert.equal(display.storeName, '--')
  assert.equal(display.contactName, '--')
  assert.equal(display.contactPhone, '--')
  assert.equal(display.contactText, '-- / --')
  assert.equal(display.dueAtText, '--')
  assert.equal(display.updatedAtText, '2026-04-22 10:11')
})

test('hosting task busy guard compares normalized task ids', () => {
  assert.equal(isHostingTaskBusy('task-1', { id: ' task-1 ' }), true)
  assert.equal(isHostingTaskBusy(' task-1 ', { id: ' task-1 ' }), true)
  assert.equal(isHostingTaskBusy('task-1', { id: 'task-2' }), false)
  assert.equal(isHostingTaskBusy('task-1', { id: 123 }), false)
  assert.equal(isHostingTaskBusy('task-1', { id: '   ' }), false)
  assert.equal(isHostingTaskBusy('', { id: ' task-1 ' }), false)
})

test('loadHostingPageData keeps only hosting tasks and returns a summary', async () => {
  const result = await loadHostingPageData({
    async fetchOpsTasks({ page, pageSize }) {
      assert.equal(pageSize, 50)

      if (page === 1) {
        return {
          tasks: [
            {
              id: 'hosting-1',
              taskType: 'pickup',
              status: 'pending',
              remarks: 'hosting-owner-car:HSU001'
            },
            {
              id: 'plain-1',
              taskType: 'pickup',
              status: 'accepted',
              remarks: 'standard-order'
            },
            {
              id: 'hosting-verify-1',
              taskType: 'hosting_verify',
              status: 'in_progress',
              applicationNo: 'HOC001',
              remarks: 'hosting-owner-car:HOC001'
            }
          ],
          pagination: {
            pages: 2
          }
        }
      }

      return {
        tasks: [
          {
            id: 'hosting-2',
            taskType: 'return',
            status: 'completed',
            remarks: 'hosting-owner-car:HSU002'
          }
        ],
        pagination: {
          pages: 2
        }
      }
    },
    clearSession() {
      throw new Error('clearSession should not run')
    },
    now: () => 1700000000000
  })

  assert.deepEqual(result, {
    kind: 'success',
    tasks: [
      {
        id: 'hosting-1',
        taskType: 'pickup',
        status: 'pending',
        remarks: 'hosting-owner-car:HSU001'
      },
      {
        id: 'hosting-verify-1',
        taskType: 'hosting_verify',
        status: 'in_progress',
        applicationNo: 'HOC001',
        remarks: 'hosting-owner-car:HOC001'
      },
      {
        id: 'hosting-2',
        taskType: 'return',
        status: 'completed',
        remarks: 'hosting-owner-car:HSU002'
      }
    ],
    summary: {
      total: 3,
      open: 2,
      inProgress: 1,
      completed: 1
    },
    loadedAt: 1700000000000
  })
})

test('loadHostingPageData clears the session on unauthorized responses', async () => {
  let cleared = 0

  const result = await loadHostingPageData({
    async fetchOpsTasks() {
      const error = new Error('session expired')
      error.statusCode = 401
      throw error
    },
    clearSession() {
      cleared += 1
    }
  })

  assert.deepEqual(result, {
    kind: 'unauthorized',
    message: 'session expired'
  })
  assert.equal(cleared, 1)
})

test('loadHostingPageData keeps the session on ordinary errors', async () => {
  let cleared = 0

  const result = await loadHostingPageData({
    async fetchOpsTasks() {
      const error = new Error('service unavailable')
      error.code = 500
      throw error
    },
    clearSession() {
      cleared += 1
    }
  })

  assert.deepEqual(result, {
    kind: 'error',
    message: 'service unavailable'
  })
  assert.equal(cleared, 0)
})
