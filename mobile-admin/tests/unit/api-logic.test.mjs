import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildFulfillmentTaskStatusPayload,
  buildHostingTaskVehiclesPath,
  buildFulfillmentTaskStatusPath,
  buildLoginPayload,
  buildOpsTaskListQueryParams,
  getOrderStatusCode,
  getOrderStatusName,
  getTaskStatusCode,
  getTaskStatusName,
  getTaskTypeName,
  normalizeOpsTaskPayload
} from '../../utils/api-logic.mjs'

test('order and task helpers map canonical status objects and fallback labels', () => {
  assert.equal(getOrderStatusCode('ready'), 'ready')
  assert.equal(getOrderStatusCode({ status: 'in_use' }), 'in_use')
  assert.equal(getOrderStatusCode({ status: { code: 'completed', name: '已完成' } }), 'completed')
  assert.equal(getOrderStatusName({ status: { code: 'ready', name: '待取车' } }), '已确认，待取车')
  assert.equal(getOrderStatusName(' SUSPENDED '), '还车异常处理中')
  assert.equal(getOrderStatusName('settled_pending_payment'), '异常费用待补款')
  assert.equal(getOrderStatusName({ status: { code: 'constructor', name: 'Raw label' } }), '未知状态')
  assert.equal(getOrderStatusName({ status: 'cancelled' }), '已取消')

  assert.equal(getTaskStatusCode({ status: { code: 'pending', name: '待接单' } }), 'pending')
  assert.equal(getTaskStatusName({ status: 'in_progress' }), '处理中')
  assert.equal(getTaskStatusName({ status: { code: 'accepted', name: '已接单' } }), '已接单')
  assert.equal(getTaskTypeName({ taskType: 'pickup' }), '取车交付记录')
  assert.equal(getTaskTypeName('return'), '还车回收记录')
  assert.equal(getTaskTypeName('hosting_verify'), '自有车现场核验')
})

test('task type helpers map incident work-order task labels', () => {
  assert.equal(getTaskTypeName('incident_followup'), '异常跟进记录')
  assert.equal(getTaskTypeName('repair'), '维修处理记录')
  assert.equal(getTaskTypeName('cleaning'), '整备清洁')
  assert.equal(getTaskTypeName('maintenance'), '维修保养')
  assert.equal(getTaskTypeName('inspection'), '巡检记录')
  assert.equal(getTaskTypeName('future_task'), '任务类型待核查')
  assert.equal(getTaskTypeName('constructor'), '任务类型待核查')
})

test('task status and type helpers normalize padded or malformed backend codes', () => {
  assert.equal(getTaskStatusCode(' in_progress '), 'in_progress')
  assert.equal(getTaskStatusCode({ status: ' accepted ' }), 'accepted')
  assert.equal(getTaskStatusCode({ status: { code: ' completed ', name: 'Done' } }), 'completed')
  assert.equal(getTaskStatusCode({ status: { code: 123, name: 'Bad code' } }), '')
  assert.equal(getTaskStatusName({ status: ' in_progress ' }), '处理中')
  assert.equal(getTaskStatusName(' IN_PROGRESS '), '处理中')
  assert.equal(getTaskStatusName({ status: 'constructor' }), '任务状态待核查')
  assert.equal(getTaskStatusName({ status: { code: 'new_state', name: 'new_state' } }), '任务状态待核查')
  assert.equal(getTaskStatusName({ status: { code: 'new_state', name: '待现场处理' } }), '待现场处理')
  assert.equal(getTaskTypeName({ taskType: ' hosting_verify ' }), '自有车现场核验')
  assert.equal(typeof getTaskTypeName('constructor'), 'string')
  assert.equal(getTaskTypeName(123), '--')
})

test('api path builders trim required path parameters before encoding', () => {
  assert.equal(buildFulfillmentTaskStatusPath('  task-1  '), '/ops/v1/tasks/task-1/status')
  assert.equal(buildHostingTaskVehiclesPath('  task-1  '), '/ops/v1/tasks/task-1/hosting-vehicles')
})

test('login payload builder trims credentials before request', () => {
  assert.deepEqual(
    buildLoginPayload({
      phone: ' 13700000000 ',
      password: ' Passw0rd! '
    }),
    {
      phone: '13700000000',
      password: 'Passw0rd!'
    }
  )
})

test('login payload builder rejects malformed credentials before request', () => {
  assert.throws(() => buildLoginPayload({ phone: '   ', password: 'Passw0rd!' }), /phone is required/)
  assert.throws(() => buildLoginPayload({ password: 'Passw0rd!' }), /phone is required/)
  assert.throws(() => buildLoginPayload({ phone: 13700000000, password: 'Passw0rd!' }), /phone is required/)
  assert.throws(() => buildLoginPayload({ phone: '13700000000', password: '   ' }), /password is required/)
  assert.throws(() => buildLoginPayload({ phone: '13700000000' }), /password is required/)
  assert.throws(() => buildLoginPayload({ phone: '13700000000', password: [] }), /password is required/)
})

test('api path builders reject blank and malformed path parameters before request', () => {
  const samples = ['   ', '', null, undefined, 123]

  for (const sample of samples) {
    assert.throws(() => buildFulfillmentTaskStatusPath(sample), /taskId is required/)
    assert.throws(() => buildHostingTaskVehiclesPath(sample), /taskId is required/)
  }
})

test('api query and body builders trim optional string parameters before request', () => {
  assert.deepEqual(buildFulfillmentTaskStatusPayload('  completed  ', '  all set  '), {
    status: 'completed',
    note: 'all set'
  })
  assert.deepEqual(
    buildFulfillmentTaskStatusPayload(
      ' completed ',
      '  已完成现场核验  ',
      {
        resultType: ' normal ',
        summary: ' 自有车现场核验完成 ',
        assetIds: [
          ' asset-evidence-a ',
          123,
          ' https://legacy.example/evidence.jpg ',
          'data:image/png;base64,legacy',
          'C:\\tmp\\legacy-evidence.jpg',
          '   '
        ],
        checklistResults: [
          { code: ' exterior ', checked: true, note: ' 已核验 ' },
          { code: 'bad', note: '缺 checked' }
        ]
      },
      {
        vehicleId: ' vehicle-hosting-1 ',
        licensePlate: ' ZJ-HOC-09 ',
        signatureAssetId: ' asset-signature-hoc-1 ',
        contractNo: ' HT-20260509-001 ',
        contractFileAssetId: ' asset-contract-hoc-1 ',
        photoAssetIds: [' asset-evidence-a ', 'wxfile://legacy-evidence.jpg'],
        revenueSharePercent: '65',
        ignoredNumber: 123
      }
    ),
    {
      status: 'completed',
      note: '已完成现场核验',
      completionResult: {
        resultType: 'normal',
        summary: '自有车现场核验完成',
        assetIds: ['asset-evidence-a'],
        checklist: [
          { code: 'exterior', passed: true, remark: '已核验' }
        ]
      },
      assetIntake: {
        vehicleId: 'vehicle-hosting-1',
        licensePlate: 'ZJ-HOC-09',
        signatureAssetId: 'asset-signature-hoc-1',
        contractNo: 'HT-20260509-001',
        contractFileAssetId: 'asset-contract-hoc-1',
        photoAssetIds: ['asset-evidence-a'],
        revenueSharePercent: 65
      }
    }
  )

  assert.deepEqual(buildFulfillmentTaskStatusPayload('completed', '   '), {
    status: 'completed'
  })
  assert.deepEqual(buildFulfillmentTaskStatusPayload('completed', '', 'bad-result'), {
    status: 'completed'
  })
})

test('fulfillment status payload preserves mobile onsite evidence metrics and issues', () => {
  assert.deepEqual(
    buildFulfillmentTaskStatusPayload(
      ' completed ',
      ' mobile inspection done ',
      {
        resultType: ' mobile_onsite_inspection ',
        taskType: ' pickup ',
        summary: ' 取车验车完成 ',
        metrics: {
          signature: {
            signerName: ' 张三 ',
            assetId: ' asset-pickup-signature '
          },
          location: {
            address: ' 杭州西湖门店 ',
            latitude: '30.2501',
            longitude: '120.1551'
          },
          offlineDraft: {
            id: ' pickup-draft-1 ',
            savedAt: '2026-05-26T09:00:00.000Z'
          },
          photoWatermark: {
            text: ' 叨叨房车现场验车 / 任务 TK1 / 时间 2026-05-26T09:00:00.000Z '
          }
        },
        issueReports: [
          {
            code: ' onsite_exception ',
            severity: ' normal ',
            resolved: false,
            remark: ' 遮阳棚轻微划痕 ',
            assetIds: [' asset-pickup-scratch ', 'https://legacy.example/pickup/scratch.jpg', '']
          },
          { code: ' ', remark: 'bad issue' }
        ],
        assetIds: [' asset-pickup-front ', 'file:///legacy-pickup.jpg']
      }
    ),
    {
      status: 'completed',
      note: 'mobile inspection done',
      completionResult: {
        resultType: 'mobile_onsite_inspection',
        taskType: 'pickup',
        summary: '取车验车完成',
        metrics: {
          signature: {
            signerName: '张三',
            assetId: 'asset-pickup-signature'
          },
          location: {
            address: '杭州西湖门店',
            latitude: 30.2501,
            longitude: 120.1551
          },
          offlineDraft: {
            id: 'pickup-draft-1',
            savedAt: '2026-05-26T09:00:00.000Z'
          },
          photoWatermark: {
            text: '叨叨房车现场验车 / 任务 TK1 / 时间 2026-05-26T09:00:00.000Z'
          }
        },
        issueReports: [
          {
            code: 'onsite_exception',
            severity: 'normal',
            resolved: false,
            remark: '遮阳棚轻微划痕',
            assetIds: ['asset-pickup-scratch']
          }
        ],
        assetIds: ['asset-pickup-front']
      }
    }
  )
})

test('api body builders require normalized status before request', () => {
  assert.deepEqual(buildFulfillmentTaskStatusPayload('  accepted  '), { status: 'accepted' })

  const samples = ['   ', '', null, undefined, 123]

  for (const sample of samples) {
    assert.throws(() => buildFulfillmentTaskStatusPayload(sample), /status is required/)
  }
})

test('ops task query builder trims filters and numeric pagination before request', () => {
  assert.deepEqual(
    buildOpsTaskListQueryParams({
      status: '  accepted  ',
      taskType: ' hosting_verify ',
      orderNo: ' DD001 ',
      domain: ' hosting ',
      page: '3',
      pageSize: 20
    }),
    {
      status: 'accepted',
      taskType: 'hosting_verify',
      orderNo: 'DD001',
      domain: 'hosting',
      page: 3,
      pageSize: 20
    }
  )
})

test('ops task query builder omits blank, all, malformed, and unknown list params', () => {
  assert.equal(
    buildOpsTaskListQueryParams({
      status: ' all ',
      taskType: ' ',
      page: '0',
      pageSize: '1.5',
      ignored: 'keep-out'
    }),
    undefined
  )
})

test('normalizeOpsTaskPayload trims task list fields and preserves nullable backend fields', () => {
  assert.deepEqual(
    normalizeOpsTaskPayload({
      id: ' task-1 ',
      taskNo: ' TK001 ',
      taskType: ' pickup ',
      taskTypeName: ' Pickup task ',
      status: {
        code: ' pending ',
        name: ' Pending '
      },
      orderId: null,
      orderNo: ' DD001 ',
      applicationId: null,
      applicationNo: ' HOC001 ',
      sourceType: ' hosting_owner_car_application ',
      sourceId: ' hoc-1 ',
      contactName: ' Alice ',
      contactPhone: ' 13800000000 ',
      assetIds: [' asset-a ', 123, ' https://legacy.example/a.jpg ', ' asset-b '],
      checklist: [
        { code: ' exterior ', label: ' 外观核验 ', required: true },
        { code: 'bad', label: '   ' },
        'bad-item'
      ],
      completionResult: {
        resultType: ' onsite_task_completion ',
        taskType: ' cleaning ',
        summary: ' 车厢清洁完成 ',
        assetIds: [' asset-clean-a ', 123, 'blob:legacy-clean.jpg'],
        checklistResults: [
          { code: ' interior ', checked: true, note: ' 已清洁 ' },
          { code: 'bad', note: '缺 checked' },
          'bad-item'
        ]
      },
      remarks: ' hosting-owner-car:HOC001 ',
      ignoredNumber: 123
    }),
    {
      id: 'task-1',
      taskNo: 'TK001',
      taskType: 'pickup',
      taskTypeName: 'Pickup task',
      status: {
        code: 'pending',
        name: 'Pending'
      },
      orderId: null,
      orderNo: 'DD001',
      applicationId: null,
      applicationNo: 'HOC001',
      sourceType: 'hosting_owner_car_application',
      sourceId: 'hoc-1',
      contactName: 'Alice',
      contactPhone: '13800000000',
      assetIds: ['asset-a', 'asset-b'],
      checklist: [
        { code: 'exterior', label: '外观核验', required: true }
      ],
      completionResult: {
        resultType: 'onsite_task_completion',
        taskType: 'cleaning',
        summary: '车厢清洁完成',
        assetIds: ['asset-clean-a'],
        checklist: [
          { code: 'interior', passed: true, remark: '已清洁' }
        ]
      },
      remarks: 'hosting-owner-car:HOC001',
      ignoredNumber: undefined
    }
  )
})

test('normalizeOpsTaskPayload filters malformed tasks and normalizes string status payloads', () => {
  assert.equal(normalizeOpsTaskPayload(null), null)
  assert.equal(normalizeOpsTaskPayload('task-1'), null)
  assert.equal(normalizeOpsTaskPayload(['task-1']), null)
  assert.deepEqual(normalizeOpsTaskPayload({ id: ' task-2 ', status: ' completed ' }), {
    id: 'task-2',
    status: 'completed'
  })
})

test('normalizeOpsTaskPayload keeps hosting private asset ids and drops legacy URL fields', () => {
  assert.deepEqual(
    normalizeOpsTaskPayload({
      id: ' task-hosting-1 ',
      taskType: ' hosting_verify ',
      licenseAssetId: ' license-asset-1 ',
      photoAssetIds: [' photo-asset-1 ', 42, ' ', 'photo-asset-2'],
      licenseImage: 'https://assets.example/legacy-license.jpg',
      photos: ['https://assets.example/legacy-photo.jpg'],
      assetIds: [' evidence-asset-1 ', false]
    }),
    {
      id: 'task-hosting-1',
      taskType: 'hosting_verify',
      licenseAssetId: 'license-asset-1',
      photoAssetIds: ['photo-asset-1', 'photo-asset-2'],
      assetIds: ['evidence-asset-1']
    }
  )

  assert.deepEqual(
    normalizeOpsTaskPayload({
      id: ' task-pickup-1 ',
      taskType: ' pickup ',
      licenseImage: 'https://assets.example/legacy-license.jpg'
    }),
    {
      id: 'task-pickup-1',
      taskType: 'pickup',
      licenseImage: 'https://assets.example/legacy-license.jpg'
    }
  )
})
