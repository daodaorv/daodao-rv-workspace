import test from 'node:test'
import assert from 'node:assert/strict'

import {
  createHostingAssetIntakeDraft,
  createHostingCards,
  createHostingEmptyStateText,
  createHostingSummary,
  buildHostingVerifyCompleteAction,
  canCompleteHostingTask,
  filterHostingTasksByView,
  formatHostingTime,
  getHostingApplicationNo,
  getHostingVerificationChecklist,
  getHostingTaskScopeLabel,
  isHostingTask,
  normalizeHostingVehicleCandidates,
  selectHostingVehicleCandidate,
  validateHostingAssetIntakeDraft
} from '../../utils/hosting-logic.mjs'

test('hosting vehicle candidates keep only complete vehicle identity without VIN data', () => {
  assert.deepEqual(normalizeHostingVehicleCandidates({
    vehicles: [
      { id: 'vehicle-1', name: '自有房车', licensePlate: '浙A12345', storeName: '杭州门店', status: 'offline' },
      { id: '', name: '无效车辆', licensePlate: '浙A00000' }
    ]
  }), [
    { id: 'vehicle-1', name: '自有房车', licensePlate: '浙A12345', storeName: '杭州门店', status: 'offline', label: '浙A12345 · 自有房车 · 杭州门店' }
  ])
})

test('selecting a hosting vehicle sets the canonical id and plate for completion', () => {
  assert.deepEqual(selectHostingVehicleCandidate({ signerName: '王师傅', vehicleId: 'old' }, [
    { id: 'vehicle-1', licensePlate: '浙A12345' }
  ], 0), { signerName: '王师傅', vehicleId: 'vehicle-1', licensePlate: '浙A12345' })
  assert.equal(selectHostingVehicleCandidate({}, [], 0), null)
})

const hostingPickupTask = {
  id: 'task-hosting-pickup',
  taskType: 'pickup',
  status: 'pending',
  remarks: 'hosting-owner-car:HSU202604230001'
}

const hostingReturnTask = {
  id: 'task-hosting-return',
  taskType: 'return',
  status: {
    code: 'completed',
    name: '已完成'
  },
  remarks: 'hosting-owner-car:HSU202604230002'
}

const hostingVerifyTask = {
  id: 'task-hosting-verify',
  taskType: 'hosting_verify',
  status: 'in_progress',
  applicationNo: 'HOC202604230001',
  vehicleId: 'vehicle-hosting-1',
  licenseAssetId: 'asset-license-1',
  photoAssetIds: ['asset-photo-1', 'asset-photo-2'],
  remarks: 'hosting-owner-car:HOC202604230001'
}

const hostingAcceptedTask = {
  id: 'task-hosting-accepted',
  taskType: 'pickup',
  status: 'accepted',
  remarks: 'hosting-owner-car:HSU202604230003'
}

const hostingCancelledTask = {
  id: 'task-hosting-cancelled',
  taskType: 'return',
  status: 'cancelled',
  remarks: 'hosting-owner-car:HSU202604230004'
}

const normalTask = {
  id: 'task-normal',
  taskType: 'pickup',
  status: 'accepted',
  remarks: 'standard-order'
}

test('isHostingTask and getHostingApplicationNo match owner-car verification tasks', () => {
  assert.equal(isHostingTask(hostingPickupTask), true)
  assert.equal(isHostingTask(hostingVerifyTask), true)
  assert.equal(isHostingTask(normalTask), false)
  assert.equal(getHostingApplicationNo(hostingPickupTask), 'HSU202604230001')
  assert.equal(getHostingApplicationNo(hostingVerifyTask), 'HOC202604230001')
  assert.equal(getHostingApplicationNo(normalTask), '')
})

test('filterHostingTasksByView keeps only hosting tasks and respects view filters', () => {
  const tasks = [
    hostingPickupTask,
    hostingAcceptedTask,
    hostingReturnTask,
    hostingVerifyTask,
    hostingCancelledTask,
    normalTask
  ]

  assert.deepEqual(
    filterHostingTasksByView(tasks, 'all').map((task) => task.id),
    [
      'task-hosting-pickup',
      'task-hosting-accepted',
      'task-hosting-return',
      'task-hosting-verify',
      'task-hosting-cancelled'
    ]
  )
  assert.deepEqual(
    filterHostingTasksByView(tasks, 'open').map((task) => task.id),
    ['task-hosting-pickup', 'task-hosting-accepted', 'task-hosting-verify']
  )
  assert.deepEqual(filterHostingTasksByView(tasks, 'completed').map((task) => task.id), ['task-hosting-return'])
  assert.deepEqual(
    filterHostingTasksByView(tasks, 'invalid-view').map((task) => task.id),
    [
      'task-hosting-pickup',
      'task-hosting-accepted',
      'task-hosting-return',
      'task-hosting-verify',
      'task-hosting-cancelled'
    ]
  )
})

test('hosting task filters and summary normalize padded task status codes', () => {
  const tasks = [
    {
      ...hostingPickupTask,
      id: 'task-hosting-padded-pending',
      status: ' pending '
    },
    {
      ...hostingVerifyTask,
      id: 'task-hosting-padded-progress',
      status: {
        code: ' in_progress ',
        name: 'In progress'
      }
    },
    {
      ...hostingReturnTask,
      id: 'task-hosting-padded-completed',
      status: ' completed '
    }
  ]

  assert.deepEqual(
    filterHostingTasksByView(tasks, 'open').map((task) => task.id),
    ['task-hosting-padded-pending', 'task-hosting-padded-progress']
  )
  assert.deepEqual(
    filterHostingTasksByView(tasks, 'completed').map((task) => task.id),
    ['task-hosting-padded-completed']
  )
  assert.deepEqual(createHostingSummary(tasks), {
    total: 3,
    open: 2,
    inProgress: 1,
    completed: 1
  })
  assert.equal(canCompleteHostingTask(tasks[1]), true)
})

test('createHostingSummary and cards report totals for hosting-only tasks', () => {
  const summary = createHostingSummary([hostingPickupTask, hostingReturnTask, hostingVerifyTask, normalTask])

  assert.deepEqual(summary, {
    total: 3,
    open: 2,
    inProgress: 1,
    completed: 1
  })
  assert.deepEqual(createHostingCards(summary), [
    {
      label: '托管任务',
      value: 3,
      tip: '当前现场人员可见的托管现场记录。'
    },
    {
      label: '待处理',
      value: 2,
      tip: '待接单、已接单和处理中记录仍需现场动作。'
    },
    {
      label: '已完成',
      value: 1,
      tip: '已通过标准取还车或核验流程闭环。'
    }
  ])
})

test('formatHostingTime, task scope labels, and empty states stay stable', () => {
  assert.equal(formatHostingTime('2026-04-23T08:30:45.000Z'), '2026-04-23 08:30')
  assert.equal(formatHostingTime(''), '--')
  assert.equal(getHostingTaskScopeLabel(hostingPickupTask), '托管取车现场任务')
  assert.equal(getHostingTaskScopeLabel(hostingReturnTask), '托管还车现场任务')
  assert.equal(getHostingTaskScopeLabel(hostingVerifyTask), '自有车现场核验')
  assert.equal(
    createHostingEmptyStateText('all', 'All'),
    '当前暂无托管现场任务，自有车核验任务生成后会显示在这里。'
  )
  assert.equal(createHostingEmptyStateText('open', '待处理'), '当前没有待处理托管任务。')
})

test('owner-car verification tasks expose a safe completion action while open', () => {
  assert.equal(canCompleteHostingTask(hostingVerifyTask), true)
  assert.equal(canCompleteHostingTask(hostingPickupTask), false)
  assert.equal(canCompleteHostingTask({ ...hostingVerifyTask, status: 'completed' }), false)

  const intakeDraft = createHostingAssetIntakeDraft(hostingVerifyTask, {
    vehicleId: ' vehicle-hosting-1 ',
    licensePlate: ' ZJ-HOC-09 ',
    signerName: ' 王师傅 ',
    signatureAssetId: ' asset-signature-1 ',
    contractConfirmed: true,
    contractArchiveNo: ' HT-20260509-001 ',
    contractFileAssetId: ' asset-contract-1 ',
    vehicleEntryConfirmed: true,
    inventoryLocation: ' 上海中心仓 ',
    note: ' 车况正常 '
  })

  assert.deepEqual(buildHostingVerifyCompleteAction(hostingVerifyTask, intakeDraft, {
    now: () => '2026-05-09T14:30:00.000Z'
  }), {
    nextStatus: 'completed',
    note: '移动管理端已完成自有车现场核验：HOC202604230001；车辆 vehicle-hosting-1；合同归档 HT-20260509-001；车辆已入库',
    title: '确认完成核验',
    content: '确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 task-hosting-verify？',
    completionResult: {
      resultType: 'normal',
      summary: '自有车现场核验完成，车辆 vehicle-hosting-1，合同归档 HT-20260509-001，车辆已入库',
      assetIds: ['asset-signature-1', 'asset-contract-1'],
      note: '车况正常'
    },
    assetIntake: {
      vehicleId: 'vehicle-hosting-1',
      licensePlate: 'ZJ-HOC-09',
      signatureAssetId: 'asset-signature-1',
      contractNo: 'HT-20260509-001',
      contractFileAssetId: 'asset-contract-1',
      contractSignedAt: '2026-05-09T14:30:00.000Z'
    },
    successMessage: '核验已完成'
  })
})

test('hosting asset intake draft normalizes and validates formal fields', () => {
  const draft = createHostingAssetIntakeDraft(
    { taskType: 'hosting_verify', contactName: ' 默认签字人 ', storeName: ' 默认库位 ', licensePlate: ' 默认车牌 ' },
    {
      vehicleId: ' vehicle-hosting-1 ',
      signatureAssetId: ' asset-signature-1 ',
      contractArchiveNo: ' HT-20260509-001 ',
      contractFileAssetId: ' asset-contract-1 ',
      contractConfirmed: true,
      vehicleEntryConfirmed: true,
      note: ' 车况正常 '
    }
  )

  assert.deepEqual(draft, {
    vehicleId: 'vehicle-hosting-1',
    licensePlate: '默认车牌',
    signerName: '默认签字人',
    signatureAssetId: 'asset-signature-1',
    contractConfirmed: true,
    contractArchiveNo: 'HT-20260509-001',
    contractFileAssetId: 'asset-contract-1',
    vehicleEntryConfirmed: true,
    inventoryLocation: '默认库位',
    note: '车况正常'
  })
  assert.deepEqual(validateHostingAssetIntakeDraft(draft), {
    valid: true,
    missingFields: [],
    message: ''
  })
  assert.deepEqual(validateHostingAssetIntakeDraft({ ...draft, vehicleId: '', contractConfirmed: false }), {
    valid: false,
    missingFields: ['vehicleId', 'contractConfirmed'],
    message: '请补全 已选车辆 和合同确认后再完成核验'
  })
})

test('hosting verification checklist prefers backend structured checklist and falls back to baseline items', () => {
  assert.deepEqual(
    getHostingVerificationChecklist({
      taskType: 'hosting_verify',
      checklist: [
        { code: ' exterior ', label: ' 外观核验 ', required: true, copy: ' 拍摄车身四周 ' },
        { code: 'obsolete_field', label: '   ', required: true },
        'bad-item'
      ]
    }),
    [
      { code: 'exterior', label: '外观核验', required: true, copy: '拍摄车身四周' }
    ]
  )

  assert.deepEqual(
    getHostingVerificationChecklist({ taskType: 'hosting_verify' }).map((item) => item.code),
    ['exterior', 'certificate', 'cabin_equipment', 'vehicle_signature', 'signature', 'contract_archive', 'vehicle_entry']
  )
  assert.deepEqual(getHostingVerificationChecklist(hostingPickupTask), [])
})

test('hosting application number helpers tolerate missing and padded identity fields', () => {
  assert.equal(getHostingApplicationNo({ taskType: 'hosting_verify' }), '')
  assert.equal(getHostingApplicationNo({ taskType: 'hosting_verify', applicationNo: ' HOC001 ' }), 'HOC001')
  assert.equal(getHostingApplicationNo({ taskType: 'pickup', remarks: 'hosting-owner-car: HSU001 ' }), 'HSU001')
  assert.equal(
    getHostingApplicationNo({ taskType: 'hosting_verify', remarks: 'hosting-owner-car: HOC002 ' }),
    'HOC002'
  )
})

test('owner-car verification completion action falls back when application number is missing', () => {
  assert.deepEqual(
    buildHostingVerifyCompleteAction({
      id: 'task-1',
      taskNo: 'TK001',
      taskType: 'hosting_verify',
      status: 'pending'
    }, {
      vehicleId: 'vehicle-hosting-1',
      licensePlate: 'ZJ-HOC-09',
      signerName: '王师傅',
      signatureAssetId: 'asset-signature-1',
      contractConfirmed: true,
      contractArchiveNo: 'HT-20260509-001',
      contractFileAssetId: 'asset-contract-1',
      vehicleEntryConfirmed: true,
      inventoryLocation: '上海中心仓',
      note: ''
    }, {
      now: () => '2026-05-09T14:30:00.000Z'
    }),
    {
      nextStatus: 'completed',
      note: '移动管理端已完成自有车现场核验：TK001；车辆 vehicle-hosting-1；合同归档 HT-20260509-001；车辆已入库',
      title: '确认完成核验',
      content: '确认提交已选车辆、电子签字、合同归档和车辆入库结果，并完成自有车现场核验 TK001？',
      completionResult: {
        resultType: 'normal',
        summary: '自有车现场核验完成，车辆 vehicle-hosting-1，合同归档 HT-20260509-001，车辆已入库',
        assetIds: ['asset-signature-1', 'asset-contract-1']
      },
      assetIntake: {
        vehicleId: 'vehicle-hosting-1',
        licensePlate: 'ZJ-HOC-09',
        signatureAssetId: 'asset-signature-1',
        contractNo: 'HT-20260509-001',
        contractFileAssetId: 'asset-contract-1',
        contractSignedAt: '2026-05-09T14:30:00.000Z'
      },
      successMessage: '核验已完成'
    }
  )
})
