import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildTaskQueryParams,
  buildTaskDetailExpansionPlan,
  canCompleteTask,
  createTaskCardDisplay,
  createTaskCardRow,
  createTaskCardRows,
  createTaskEmptyStateText,
  formatTaskContractRecords,
  getTaskContractStatusText,
  getTaskContractStartEndpoint,
  getServiceWorkOrderSourceText,
  getServiceWorkOrderStatusText,
  formatTaskPageTime,
  getNextTaskStatusCode,
  getTaskAdvanceLabel,
  isTaskBusy,
  isTaskExpanded,
  normalizeTaskStatusCode,
  resolveExpandedTaskId
} from '../../utils/task-page-logic.mjs'

test('localizes rental incident work order sources and execution states', () => {
  assert.equal(getServiceWorkOrderSourceText('order_incident_report'), '租赁异常单')
  assert.equal(getServiceWorkOrderSourceText('manual'), '人工任务')
  assert.equal(getServiceWorkOrderSourceText('new_source'), '来源待核查')
  assert.equal(getServiceWorkOrderStatusText('pending_acceptance'), '待验收')
  assert.equal(getServiceWorkOrderStatusText('new_status'), '状态待核查')
})

test('offers contract initiation only for matching active task and rental states', () => {
  assert.equal(getTaskContractStartEndpoint({ taskType: 'pickup', status: { code: 'accepted' }, orderStatus: { code: 'ready' } }), 'electronic-contracts')
  assert.equal(getTaskContractStartEndpoint({ taskType: 'incident_followup', status: 'in_progress', orderStatus: 'suspended' }), 'incident-agreement')
  assert.equal(getTaskContractStartEndpoint({ taskType: 'pickup', status: 'completed', orderStatus: 'ready' }), '')
  assert.equal(getTaskContractStartEndpoint({ taskType: 'pickup', status: 'pending', orderStatus: 'confirmed' }), '')
  assert.equal(getTaskContractStartEndpoint({ taskType: 'incident_followup', status: 'accepted', orderStatus: 'completed' }), '')
})

test('formats unwrapped task contract records and reports uncertain submissions accurately', () => {
  assert.equal(formatTaskContractRecords([{ title: '租赁主合同', status: 'pending' }, { title: '异常协议', status: 'uncertain' }]), '租赁主合同：待签署\n异常协议：待核实')
  assert.match(formatTaskContractRecords([]), /暂无电子合同/)
  assert.equal(getTaskContractStatusText('__proto__'), '待核实')
})

test('buildTaskQueryParams omits status for all and includes it for filtered views', () => {
  assert.deepEqual(buildTaskQueryParams('all'), {
    domain: 'rental',
    page: 1,
    pageSize: 20
  })
  assert.deepEqual(buildTaskQueryParams('pending'), {
    domain: 'rental',
    status: 'pending',
    page: 1,
    pageSize: 20
  })
  assert.deepEqual(buildTaskQueryParams('unexpected'), {
    domain: 'rental',
    page: 1,
    pageSize: 20
  })
  assert.deepEqual(buildTaskQueryParams(' accepted '), {
    domain: 'rental',
    status: 'accepted',
    page: 1,
    pageSize: 20
  })
})

test('normalizeTaskStatusCode keeps supported task filters and falls back to all', () => {
  assert.equal(normalizeTaskStatusCode('pending'), 'pending')
  assert.equal(normalizeTaskStatusCode('accepted'), 'accepted')
  assert.equal(normalizeTaskStatusCode('in_progress'), 'in_progress')
  assert.equal(normalizeTaskStatusCode('completed'), 'completed')
  assert.equal(normalizeTaskStatusCode(' pending '), 'pending')
  assert.equal(normalizeTaskStatusCode('unexpected'), 'all')
  assert.equal(normalizeTaskStatusCode(''), 'all')
  assert.equal(normalizeTaskStatusCode(null), 'all')
})

test('formatTaskPageTime returns display text for ISO timestamps and fallback for empty values', () => {
  assert.equal(formatTaskPageTime('2026-04-22T08:30:45.000Z'), '2026-04-22 08:30')
  assert.equal(formatTaskPageTime(''), '--')
})

test('createTaskEmptyStateText distinguishes all-status and filtered empty states', () => {
  assert.equal(
    createTaskEmptyStateText('all', 'All'),
    '当前暂无订单现场执行记录，下拉刷新可同步后端最新节点。'
  )
  assert.equal(createTaskEmptyStateText('accepted', '已接单'), '当前没有已接单订单现场执行记录。')
})

test('task status helpers preserve the pending -> accepted -> in_progress flow', () => {
  assert.equal(getNextTaskStatusCode('pending'), 'accepted')
  assert.equal(getNextTaskStatusCode({ status: ' accepted ' }), 'in_progress')
  assert.equal(getNextTaskStatusCode('in_progress'), '')
  for (const status of ['future_status', 'constructor', '__proto__']) {
    assert.equal(getNextTaskStatusCode({ status }), '')
    assert.equal(canCompleteTask({ status }), false)
  }
  assert.equal(getTaskAdvanceLabel({ status: 'pending' }), '记录为已接单')
})

test('canCompleteTask only allows in-flight task states', () => {
  assert.equal(canCompleteTask(' pending '), true)
  assert.equal(canCompleteTask({ status: 'accepted' }), true)
  assert.equal(canCompleteTask({ status: ' completed ' }), false)
  assert.equal(canCompleteTask('cancelled'), false)
})

test('resolveExpandedTaskId keeps valid expanded ids and clears stale ones', () => {
  assert.equal(resolveExpandedTaskId('task-1', [{ id: 'task-1' }, { id: 'task-2' }]), 'task-1')
  assert.equal(resolveExpandedTaskId('task-3', [{ id: 'task-1' }, { id: 'task-2' }]), '')
  assert.equal(resolveExpandedTaskId('', [{ id: 'task-1' }]), '')
})

test('buildTaskDetailExpansionPlan expands and collapses with trimmed task ids', () => {
  assert.deepEqual(buildTaskDetailExpansionPlan('', { id: ' task-1 ' }), {
    kind: 'expanded',
    expandedTaskId: 'task-1'
  })
  assert.deepEqual(buildTaskDetailExpansionPlan('task-1', { id: ' task-1 ' }), {
    kind: 'collapsed',
    expandedTaskId: ''
  })
})

test('buildTaskDetailExpansionPlan preserves current expansion for malformed task ids', () => {
  assert.deepEqual(buildTaskDetailExpansionPlan('existing-task', undefined), {
    kind: 'invalid',
    reason: 'missing_task_id',
    expandedTaskId: 'existing-task'
  })
  assert.deepEqual(buildTaskDetailExpansionPlan('existing-task', { id: '   ' }), {
    kind: 'invalid',
    reason: 'missing_task_id',
    expandedTaskId: 'existing-task'
  })
  assert.deepEqual(buildTaskDetailExpansionPlan('existing-task', { id: 123 }), {
    kind: 'invalid',
    reason: 'missing_task_id',
    expandedTaskId: 'existing-task'
  })
})

test('createTaskCardDisplay normalizes summary and detail fields for rendering', () => {
  assert.deepEqual(
    createTaskCardDisplay({
      id: ' task-1 ',
      taskNo: ' TK001 ',
      orderNo: ' DD001 ',
      vehicleName: ' Roadvan ',
      vehicleType: 'motorhome_t',
      storeName: ' Hangzhou Store ',
      contactName: ' Alice ',
      contactPhone: ' 13800000000 ',
      dueAt: '2026-04-22T08:30:45.000Z',
      orderStatus: {
        code: ' paid ',
        name: ' Paid '
      },
      pickupTime: '2026-04-23T09:00:00.000Z',
      returnTime: '2026-04-24T18:00:00.000Z',
      remarks: ' bring license ',
      note: ' call before pickup ',
      updatedAt: '2026-04-22T10:11:12.000Z'
    }),
    {
      taskId: 'task-1',
      taskNo: 'TK001',
      orderNo: 'DD001',
      vehicleName: 'Roadvan',
      vehicleTypeLabel: '房车类型待完善',
      storeName: 'Hangzhou Store',
      contactName: 'Alice',
      contactPhone: '13800000000',
      contactText: 'Alice / 13800000000',
      dueAtText: '2026-04-22 08:30',
      orderStatusName: '已支付，待确认',
      pickupTimeText: '2026-04-23 09:00',
      returnTimeText: '2026-04-24 18:00',
      remarks: 'bring license',
      note: 'call before pickup',
      updatedAtText: '2026-04-22 10:11'
    }
  )
})

test('createTaskCardDisplay falls back safely for malformed optional fields', () => {
  assert.deepEqual(
    createTaskCardDisplay({
      id: 123,
      taskNo: '   ',
      orderNo: null,
      vehicleName: [],
      storeName: undefined,
      contactName: '   ',
      contactPhone: null,
      orderStatus: ' custom_order_status ',
      remarks: 42,
      note: '',
      createdAt: '2026-04-22T10:11:12.000Z'
    }),
    {
      taskId: '',
      taskNo: '--',
      orderNo: '--',
      vehicleName: '--',
      vehicleTypeLabel: '房车类型待完善',
      storeName: '--',
      contactName: '--',
      contactPhone: '--',
      contactText: '-- / --',
      dueAtText: '--',
      orderStatusName: '未知状态',
      pickupTimeText: '--',
      returnTimeText: '--',
      remarks: '--',
      note: '--',
      updatedAtText: '2026-04-22 10:11'
    }
  )
})

test('task card row helpers keep only tasks with stable ids for rendering', () => {
  assert.deepEqual(
    createTaskCardRow(
      {
        id: ' task-1 ',
        taskNo: ' TK001 ',
        taskType: ' pickup ',
        orderNo: ' DD001 '
      },
      2
    ),
    {
      task: {
        id: ' task-1 ',
        taskNo: ' TK001 ',
        taskType: ' pickup ',
        orderNo: ' DD001 '
      },
      display: {
        taskId: 'task-1',
        taskNo: 'TK001',
        orderNo: 'DD001',
        vehicleName: '--',
      vehicleTypeLabel: '房车类型待完善',
        storeName: '--',
        contactName: '--',
        contactPhone: '--',
        contactText: '-- / --',
        dueAtText: '--',
        orderStatusName: '--',
        pickupTimeText: '--',
        returnTimeText: '--',
        remarks: '--',
        note: '--',
        updatedAtText: '--'
      },
      rowKey: 'task-task-1'
    }
  )

  assert.equal(createTaskCardRow({ id: '   ', taskNo: 'TK002' }, 0), null)
  assert.deepEqual(
    createTaskCardRows([
      { id: ' task-1 ', taskNo: ' TK1 ' },
      { id: '   ', taskNo: ' TK2 ' },
      'bad-task',
      { id: 'task-3', taskNo: 'TK3' }
    ]).map((row) => row.rowKey),
    ['task-task-1', 'task-task-3']
  )
})

test('task card id guards compare normalized ids for expanded and busy states', () => {
  assert.equal(isTaskExpanded('task-1', { id: ' task-1 ' }), true)
  assert.equal(isTaskExpanded('task-1', { id: 'task-2' }), false)
  assert.equal(isTaskExpanded('task-1', { id: 123 }), false)
  assert.equal(isTaskBusy('task-1', { id: ' task-1 ' }), true)
  assert.equal(isTaskBusy('task-1', { id: '   ' }), false)
  assert.equal(isTaskBusy('', { id: ' task-1 ' }), false)
})
