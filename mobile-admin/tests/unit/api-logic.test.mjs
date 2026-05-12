import test from 'node:test'
import assert from 'node:assert/strict'

import {
  buildFulfillmentTaskStatusPayload,
  buildFulfillmentTaskStatusPath,
  buildLoginPayload,
  buildOpsTaskListQueryParams,
  buildOrderCancelPayload,
  buildOrderCancelPath,
  buildOrderDeletePath,
  buildOrderDetailPath,
  buildOrderListQueryParams,
  buildOrderStatusPayload,
  buildOrderStatusPath,
  buildStoreQueryParams,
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
  assert.equal(getOrderStatusName({ status: { code: 'ready', name: '待取车' } }), '待取车')
  assert.equal(getOrderStatusName({ status: 'cancelled' }), '已取消')

  assert.equal(getTaskStatusCode({ status: { code: 'pending', name: '待接单' } }), 'pending')
  assert.equal(getTaskStatusName({ status: 'in_progress' }), '处理中')
  assert.equal(getTaskStatusName({ status: { code: 'accepted', name: '已接单' } }), '已接单')
  assert.equal(getTaskTypeName({ taskType: 'pickup' }), '取车任务')
  assert.equal(getTaskTypeName('return'), '还车任务')
  assert.equal(getTaskTypeName('hosting_verify'), '自有车现场核验')
})

test('task type helpers map incident work-order task labels', () => {
  assert.equal(getTaskTypeName('incident_followup'), 'Incident follow-up')
  assert.equal(getTaskTypeName('repair'), 'Repair work order')
  assert.equal(getTaskTypeName('cleaning'), 'Cleaning work order')
  assert.equal(getTaskTypeName('maintenance'), 'Maintenance work order')
  assert.equal(getTaskTypeName('inspection'), 'Inspection work order')
})

test('task status and type helpers normalize padded or malformed backend codes', () => {
  assert.equal(getTaskStatusCode(' in_progress '), 'in_progress')
  assert.equal(getTaskStatusCode({ status: ' accepted ' }), 'accepted')
  assert.equal(getTaskStatusCode({ status: { code: ' completed ', name: 'Done' } }), 'completed')
  assert.equal(getTaskStatusCode({ status: { code: 123, name: 'Bad code' } }), '')
  assert.equal(getTaskStatusName({ status: ' in_progress ' }), '处理中')
  assert.equal(getTaskTypeName({ taskType: ' hosting_verify ' }), '自有车现场核验')
  assert.equal(getTaskTypeName(123), '--')
})

test('api path builders trim required path parameters before encoding', () => {
  assert.equal(buildOrderDetailPath('  DD202604270001  '), '/v1/orders/DD202604270001')
  assert.equal(buildOrderStatusPath('  DD202604270001  '), '/v1/orders/DD202604270001/status')
  assert.equal(buildOrderCancelPath('  order-1  '), '/v1/orders/order-1/cancel')
  assert.equal(buildOrderDeletePath('  order-1  '), '/v1/orders/order-1')
  assert.equal(buildFulfillmentTaskStatusPath('  task-1  '), '/ops/v1/tasks/task-1/status')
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
    assert.throws(() => buildOrderDetailPath(sample), /orderIdOrOrderNo is required/)
    assert.throws(() => buildOrderStatusPath(sample), /orderNo is required/)
    assert.throws(() => buildOrderCancelPath(sample), /orderId is required/)
    assert.throws(() => buildOrderDeletePath(sample), /orderId is required/)
    assert.throws(() => buildFulfillmentTaskStatusPath(sample), /taskId is required/)
  }
})

test('api query and body builders trim optional string parameters before request', () => {
  assert.deepEqual(buildStoreQueryParams('  city-1  '), { cityId: 'city-1' })
  assert.equal(buildStoreQueryParams('   '), undefined)
  assert.equal(buildStoreQueryParams(null), undefined)
  assert.equal(buildStoreQueryParams(123), undefined)

  assert.deepEqual(buildOrderCancelPayload('  customer changed plan  '), {
    reason: 'customer changed plan'
  })
  assert.deepEqual(buildOrderCancelPayload('   '), {})
  assert.deepEqual(buildOrderCancelPayload(null), {})

  assert.deepEqual(buildFulfillmentTaskStatusPayload('  completed  ', '  all set  '), {
    status: 'completed',
    note: 'all set'
  })
  assert.deepEqual(buildFulfillmentTaskStatusPayload('completed', '   '), {
    status: 'completed'
  })
})

test('api body builders require normalized status before request', () => {
  assert.deepEqual(buildOrderStatusPayload('  ready  '), { status: 'ready' })
  assert.deepEqual(buildFulfillmentTaskStatusPayload('  accepted  '), { status: 'accepted' })

  const samples = ['   ', '', null, undefined, 123]

  for (const sample of samples) {
    assert.throws(() => buildOrderStatusPayload(sample), /status is required/)
    assert.throws(() => buildFulfillmentTaskStatusPayload(sample), /status is required/)
  }
})

test('api list query builders trim filters and numeric pagination before request', () => {
  assert.deepEqual(
    buildOrderListQueryParams({
      status: '  pending_payment  ',
      page: ' 2 ',
      pageSize: ' 10 ',
      limit: 5
    }),
    {
      status: 'pending_payment',
      page: 2,
      pageSize: 10,
      limit: 5
    }
  )

  assert.deepEqual(
    buildOpsTaskListQueryParams({
      status: '  accepted  ',
      taskType: ' hosting_verify ',
      page: '3',
      pageSize: 20
    }),
    {
      status: 'accepted',
      taskType: 'hosting_verify',
      page: 3,
      pageSize: 20
    }
  )
})

test('api list query builders omit blank, all, malformed, and unknown list params', () => {
  assert.equal(buildOrderListQueryParams(null), undefined)
  assert.equal(buildOrderListQueryParams('status=pending'), undefined)
  assert.equal(buildOrderListQueryParams({ status: ' all ', page: ' ', pageSize: 'abc' }), undefined)
  assert.deepEqual(
    buildOrderListQueryParams({
      status: ' paid ',
      page: 0,
      pageSize: -1,
      limit: 1.5,
      ignored: 'keep-out'
    }),
    {
      status: 'paid'
    }
  )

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
      contactName: ' Alice ',
      contactPhone: ' 13800000000 ',
      photos: [' /a.jpg ', 123, ' /b.jpg '],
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
      contactName: 'Alice',
      contactPhone: '13800000000',
      photos: ['/a.jpg', '/b.jpg'],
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


test('fulfillment task status payload preserves structured completion result and hosting asset intake', () => {
  assert.deepEqual(
    buildFulfillmentTaskStatusPayload(' completed ', '  structured  ', {
      completionResult: {
        resultType: 'normal',
        summary: '  checked  ',
        costCents: 0,
        attachments: ['https://cdn.example.com/photo.jpg']
      },
      assetIntake: {
        vin: ' lfv3a24g0n1234567 ',
        licensePlate: ' 沪A12345 ',
        signatureAssetUrl: 'https://cdn.example.com/signature.png',
        contractNo: ' HC-001 ',
        contractFileUrl: 'https://cdn.example.com/contract.pdf'
      },
      ignored: 'drop-me'
    }),
    {
      status: 'completed',
      note: 'structured',
      completionResult: {
        resultType: 'normal',
        summary: 'checked',
        costCents: 0,
        attachments: ['https://cdn.example.com/photo.jpg']
      },
      assetIntake: {
        vin: 'LFV3A24G0N1234567',
        licensePlate: '沪A12345',
        signatureAssetUrl: 'https://cdn.example.com/signature.png',
        contractNo: 'HC-001',
        contractFileUrl: 'https://cdn.example.com/contract.pdf'
      }
    }
  )
})
