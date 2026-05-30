import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EXPECTED_MANUAL_TEST_DATA_READINESS,
  EXPECTED_MANUAL_TEST_ORDER_DATA,
  assertManualTestDataReadinessCounts,
  assertExpectedRecordsInApiPayload
} from './test-order-data-verification.mjs'

test('manual acceptance order set covers rental, campsite, and tour flows', () => {
  assert.deepEqual(EXPECTED_MANUAL_TEST_ORDER_DATA.rental, [
    ['TEST-ORDER-001', 'pending'],
    ['TEST-ORDER-002', 'pending'],
    ['TEST-ORDER-003', 'paid'],
    ['TEST-ORDER-004', 'confirmed'],
    ['TEST-ORDER-005', 'ready'],
    ['TEST-ORDER-006', 'in_use'],
    ['TEST-ORDER-007', 'completed'],
    ['TEST-ORDER-008', 'cancelled'],
    ['TEST-ORDER-009', 'refunded'],
    ['TEST-ORDER-010', 'confirmed'],
    ['TEST-ORDER-011', 'paid'],
    ['TEST-ORDER-012', 'paid']
  ])
  assert.deepEqual(EXPECTED_MANUAL_TEST_ORDER_DATA.campsite, [
    ['TEST-CAMP-ORDER-001', 'paid'],
    ['TEST-CAMP-ORDER-002', 'pending_payment'],
    ['TEST-CAMP-ORDER-003', 'confirmed'],
    ['TEST-CAMP-ORDER-004', 'checked_in'],
    ['TEST-CAMP-ORDER-005', 'checked_out'],
    ['TEST-CAMP-ORDER-006', 'completed']
  ])
  assert.deepEqual(EXPECTED_MANUAL_TEST_ORDER_DATA.tour, [
    ['TEST-TOUR-ORDER-001', 'paid'],
    ['TEST-TOUR-ORDER-002', 'pending_payment'],
    ['TEST-TOUR-ORDER-003', 'cancelled'],
    ['TEST-TOUR-ORDER-004', 'confirmed'],
    ['TEST-TOUR-ORDER-005', 'departed'],
    ['TEST-TOUR-ORDER-006', 'completed']
  ])
})

test('manual acceptance readiness set covers current cross-domain fixture groups', () => {
  assert.deepEqual(Object.keys(EXPECTED_MANUAL_TEST_DATA_READINESS), [
    'systemSettings',
    'accounts',
    'operationalResources',
    'membership',
    'rentalOrders',
    'finance',
    'fulfillment',
    'aftersale',
    'hosting',
    'crowdfunding',
    'campsiteTour',
    'enterpriseBookings',
    'contentCommunityMarketing',
    'governance'
  ])
  assert.deepEqual(EXPECTED_MANUAL_TEST_DATA_READINESS.finance.minimum, {
    payments: 11,
    transferProofs: 4,
    paymentRefunds: 3,
    guarantees: 3,
    walletWithdrawals: 3,
    walletFreezes: 3,
    walletTransactions: 11,
    financialPostings: 7,
    channelCallbackJobs: 4
  })
  assert.equal(EXPECTED_MANUAL_TEST_DATA_READINESS.fulfillment.minimum.fulfillmentLogs, 10)
  assert.deepEqual(EXPECTED_MANUAL_TEST_DATA_READINESS.enterpriseBookings.minimum, {
    enterpriseBookings: 3,
    enterpriseApprovedBookings: 1,
    enterpriseBlockedReadiness: 1
  })
  assert.equal(EXPECTED_MANUAL_TEST_DATA_READINESS.governance.minimum.approvalFlowNodes, 2)
})

test('manual readiness verifier fails when a domain is below its minimum', () => {
  assert.throws(
    () =>
      assertManualTestDataReadinessCounts({
        ...Object.fromEntries(
          Object.entries(EXPECTED_MANUAL_TEST_DATA_READINESS).map(([key, definition]) => [
            key,
            Object.fromEntries(Object.keys(definition.minimum).map((name) => [name, 99]))
          ])
        ),
        hosting: {
          hostingPurchaseApplications: 3,
          hostingOwnerCarApplications: 3,
          hostingVehicleBindings: 0,
          hostingSelfUseRequests: 3,
          hostingVerifyTasks: 1
        }
      }),
    /托管业务 manual test data readiness failed/
  )
})

test('manual readiness verifier accepts complete domain counts', () => {
  const checks = assertManualTestDataReadinessCounts(
    Object.fromEntries(
      Object.entries(EXPECTED_MANUAL_TEST_DATA_READINESS).map(([key, definition]) => [
        key,
        Object.fromEntries(Object.entries(definition.minimum).map(([name, value]) => [name, value]))
      ])
    )
  )

  assert.equal(checks.length, Object.keys(EXPECTED_MANUAL_TEST_DATA_READINESS).length)
  assert.deepEqual(checks.find((item) => item.label === '租赁订单'), {
    label: '租赁订单',
    ready: true,
    total: 12,
    counts: {
      orders: 12
    }
  })
})

test('manual order API verifier fails when a payload is missing test orders', () => {
  assert.throws(
    () =>
      assertExpectedRecordsInApiPayload({
        label: 'rental',
        payload: {
          data: {
            orders: [
              {
                orderNo: 'TEST-ORDER-001',
                status: 'pending'
              }
            ]
          }
        },
        collectionKey: 'orders',
        expected: EXPECTED_MANUAL_TEST_ORDER_DATA.rental
      }),
    /rental manual test data missing expected orders/
  )
})

test('manual order API verifier accepts complete payloads with expected statuses', () => {
  const summary = assertExpectedRecordsInApiPayload({
    label: 'tour',
    payload: {
      data: {
        bookings: EXPECTED_MANUAL_TEST_ORDER_DATA.tour.map(([orderNo, status]) => ({
          orderNo,
          status
        }))
      }
    },
    collectionKey: 'bookings',
    expected: EXPECTED_MANUAL_TEST_ORDER_DATA.tour
  })

  assert.deepEqual(summary, {
    label: 'tour',
    total: 6,
    matched: 6,
    orderNos: [
      'TEST-TOUR-ORDER-001',
      'TEST-TOUR-ORDER-002',
      'TEST-TOUR-ORDER-003',
      'TEST-TOUR-ORDER-004',
      'TEST-TOUR-ORDER-005',
      'TEST-TOUR-ORDER-006'
    ]
  })
})
