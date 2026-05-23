import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EXPECTED_MANUAL_TEST_ORDER_DATA,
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
