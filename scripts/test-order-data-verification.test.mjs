import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EXPECTED_MANUAL_TEST_DATA_READINESS,
  EXPECTED_MANUAL_TEST_ORDER_DATA,
  assertManualTestDataReadinessCounts,
  assertExpectedRecordsInApiPayload,
  assertApiCoverage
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
    'telematics',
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
    'operationalAnalytics',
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
    channelCallbackJobs: 4,
    taxReadyExpenses: 2,
    taxInvalidExpenses: 1,
    taxNotApplicableExpenses: 1,
    vendorTaxSettlements: 3,
    pendingVendorTaxSettlements: 2
  })
  assert.deepEqual(EXPECTED_MANUAL_TEST_DATA_READINESS.telematics.minimum, {
    telematicsSettings: 1,
    telematicsConfiguredVehicles: 1,
    telematicsBoundVehicles: 1,
    telematicsEventSamples: 1
  })
  assert.equal(EXPECTED_MANUAL_TEST_DATA_READINESS.fulfillment.minimum.fulfillmentLogs, 10)
  assert.deepEqual(EXPECTED_MANUAL_TEST_DATA_READINESS.enterpriseBookings.minimum, {
    enterpriseBookings: 3,
    enterpriseApprovedBookings: 1,
    enterpriseBlockedReadiness: 1
  })
  assert.deepEqual(EXPECTED_MANUAL_TEST_DATA_READINESS.operationalAnalytics.minimum, {
    inventoryCalendarVehicles: 8,
    inventoryCalendarLocks: 2,
    inventoryCalendarTransfers: 1,
    shareAttributionRecords: 2,
    shareViewLogs: 2,
    inviteRewardLedgers: 5,
    invitedActiveAccounts: 2,
    attributedPaidOrders: 1,
    attributedSuccessfulPayments: 1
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

function makeApiCoveragePayloads(overrides = {}) {
  return {
    rentalPayload: {
      data: {
        orders: [
          {
            orderNo: 'TEST-ORDER-001',
            status: 'pending',
            insurancePlan: { id: 'basic', name: '测试租赁基础险' },
            additionalServices: [{ id: 'gps_navigation', name: 'GPS导航', quantity: 1, totalPrice: 60 }]
          }
        ]
      }
    },
    campsitePayload: {
      data: {
        bookings: [
          {
            orderNo: 'TEST-CAMP-ORDER-001',
            status: 'paid',
            insurancePlan: { id: 'test-campsite-basic', name: '测试营地基础险' },
            additionalServices: [{ id: 'bbq', name: '营地BBQ套餐', quantity: 1, totalPrice: 50 }]
          }
        ]
      }
    },
    tourPayload: {
      data: {
        bookings: [
          {
            orderNo: 'TEST-TOUR-ORDER-001',
            status: 'paid',
            insurancePlan: { id: 'test-tour-basic', name: '测试旅游基础险' },
            additionalServices: [{ id: 'equipment_pack', name: '随车装备包', quantity: 1, totalPrice: 120 }]
          }
        ]
      }
    },
    fulfillmentPayload: { data: { tasks: [{ taskNo: 'TEST-TASK-001' }, { taskNo: 'TEST-TASK-014' }] } },
    hostingPurchasePayload: { data: { applications: [{ applicationNo: 'TEST-HPA-001' }] } },
    hostingOwnerCarPayload: { data: { applications: [{ applicationNo: 'TEST-HOC-002' }] } },
    hostingSelfUsePayload: { data: { applications: [{ applicationNo: 'TEST-HSU-001' }] } },
    crowdfundingProjectsPayload: { data: { projects: [{ projectNo: 'TEST-CF-003' }] } },
    crowdfundingSubscriptionsPayload: { data: { subscriptions: [{ subscriptionNo: 'TEST-CFS-001' }] } },
    crowdfundingSharesPayload: { data: { ledgers: [{ projectNo: 'TEST-CF-003' }, { projectNo: 'TEST-CF-004' }] } },
    financePaymentsPayload: { data: { payments: [{ paymentNo: 'TEST-PAY-001' }, { paymentNo: 'TEST-PAY-011' }] } },
    financeRefundsPayload: { data: { refunds: [{ refundNo: 'TEST-REFUND-001' }] } },
    financeGuaranteesPayload: { data: { guarantees: [{ guaranteeNo: 'TEST-GUARANTEE-001' }] } },
    financeOperatingReportPayload: {
      data: {
        taxReadiness: {
          expenseCount: 5,
          approvedExpenseCount: 3,
          expenseTaxAmount: 67.2,
          validTaxExpenseCount: 1,
          invalidTaxExpenseCount: 1,
          uncheckedTaxExpenseCount: 0,
          notApplicableTaxExpenseCount: 1,
          invoiceMissingCount: 0,
          vendorSettlementCount: 3,
          pendingVendorSettlementCount: 2,
          vendorSettlementTaxAmount: 67.2,
          readyExpenseCount: 2,
          ready: false,
          missingItems: ['税票异常费用 1 条', '待供应商结算 2 条']
        }
      }
    },
    walletWithdrawalsPayload: { data: { withdrawals: [{ withdrawalNo: 'TEST-WALLET-WD-001' }] } },
    incidentsPayload: { data: { incidents: [{ reportNo: 'TEST-INC-001' }] } },
    incidentExpensesPayload: { data: { expenses: [{ expenseNo: 'TEST-EXP-001' }] } },
    incidentSettlementsPayload: { data: { settlements: [{ settlementNo: 'TEST-VS-001' }] } },
    contentPagesPayload: { data: { pages: [{ key: 'home' }, { key: 'membership' }] } },
    notificationMessagesPayload: { data: { messages: [{ id: 'test_notification_unread' }, { id: 'test_notification_failed' }] } },
    enterpriseBookingsPayload: {
      data: {
        requests: [{ requestNo: 'TEST-ENT-001' }, { requestNo: 'TEST-ENT-002' }, { requestNo: 'TEST-ENT-003' }]
      }
    },
    vehiclesPayload: {
      data: {
        vehicles: [
          {
            id: 'test_vehicle_agency_001',
            telematicsDeviceId: 'TEST-IOT-DEVICE-001',
            telematicsBindingStatus: 'bound'
          }
        ]
      }
    },
    inventoryCalendarPayload: {
      data: {
        summary: {
          vehicleCount: 8,
          totalVehicleDays: 48,
          inTransitDays: 1,
          transferFlowSummary: {
            transferCount: 1,
            routeRecords: [
              {
                routeKey: 'test_store_sh_agency->store_hz_001',
                reasons: ['[TEST] pre-holiday cross-city demand support']
              }
            ]
          },
          vehicleUtilization: [
            {
              vehicleName: '[TEST] Agency V90',
              inTransitDays: 1
            }
          ]
        },
        days: [
          {
            date: '2026-05-23',
            inTransit: 1
          }
        ]
      }
    },
    shareInviteSummaryPayload: {
      data: {
        totalShares: 2,
        totalViews: 38,
        totalConversions: 6,
        totalRegistrations: 2,
        totalPaidOrders: 1,
        inviteRewardCount: 5,
        attributionSummary: {
          attributedGrossRevenue: 1100,
          attributedRefundAmount: 960,
          attributedNetRevenue: 140,
          rewardPoolAmount: 18
        },
        conversionQualitySummary: {
          viewToRegistrationRate: 0.0526,
          registrationToPaidRate: 0.5
        },
        shareSceneFunnels: [
          { scene: 'invite_poster', shareCount: 1, viewCount: 12, conversionCount: 2 },
          { scene: 'community_post', shareCount: 1, viewCount: 26, conversionCount: 4 }
        ],
        topInviters: [
          {
            accountId: 'test_rental_user_a',
            registrationCount: 2,
            rewardPoolAmount: 18
          }
        ]
      }
    },
    systemAccountsPayload: { data: { accounts: [{ phone: '13800010001' }, { phone: '13900010001' }] } },
    staffApplicationsPayload: { data: { applications: [{ applicationNo: 'TEST-STAFF-001' }] } },
    opsWorkbenchPayload: {
      data: {
        summary: {
          total: 14,
          pending: 4,
          accepted: 3,
          inProgress: 2,
          completed: 5
        },
        recentTasks: [{ taskNo: 'TEST-TASK-014' }]
      }
    },
    opsTasksPayload: { data: { tasks: [{ taskNo: 'TEST-TASK-001' }, { taskNo: 'TEST-TASK-014' }] } },
    ...overrides
  }
}

test('manual API coverage verifier requires displayable rental, campsite and tour extras', () => {
  const checks = assertApiCoverage(makeApiCoveragePayloads())

  assert.deepEqual(checks[0], {
    label: 'rental-extras-api',
    total: 1,
    matched: 1,
    extras: [
      {
        label: 'rental extras',
        orderNo: 'TEST-ORDER-001',
        insurancePlanId: 'basic',
        serviceId: 'gps_navigation'
      }
    ]
  })

  assert.deepEqual(checks[1], {
    label: 'campsite-tour-extras-api',
    total: 2,
    matched: 2,
    extras: [
      {
        label: 'campsite extras',
        orderNo: 'TEST-CAMP-ORDER-001',
        insurancePlanId: 'test-campsite-basic',
        serviceId: 'bbq'
      },
      {
        label: 'tour extras',
        orderNo: 'TEST-TOUR-ORDER-001',
        insurancePlanId: 'test-tour-basic',
        serviceId: 'equipment_pack'
      }
    ]
  })
  assert.deepEqual(checks.find((item) => item.label === 'mobile-ops-workbench-api'), {
    label: 'mobile-ops-workbench-api',
    total: 14,
    matched: 14
  })
  assert.deepEqual(checks.find((item) => item.label === 'mobile-ops-tasks-api'), {
    label: 'mobile-ops-tasks-api',
    total: 2,
    matched: 2
  })
  assert.deepEqual(checks.find((item) => item.label === 'finance-tax-readiness-api'), {
    label: 'finance-tax-readiness-api',
    total: 8,
    matched: 8,
    ready: false,
    missingItems: ['税票异常费用 1 条', '待供应商结算 2 条']
  })
  assert.deepEqual(checks.find((item) => item.label === 'vehicle-telematics-api'), {
    label: 'vehicle-telematics-api',
    total: 1,
    matched: 1
  })
  assert.deepEqual(checks.find((item) => item.label === 'vehicle-inventory-analytics-api'), {
    label: 'vehicle-inventory-analytics-api',
    total: 8,
    matched: 3,
    transferCount: 1
  })
  assert.deepEqual(checks.find((item) => item.label === 'share-invite-analytics-api'), {
    label: 'share-invite-analytics-api',
    total: 2,
    matched: 4,
    attributedNetRevenue: 140,
    scenes: ['invite_poster', 'community_post']
  })
})

test('manual API coverage verifier fails when rental extras are not displayable', () => {
  assert.throws(
    () =>
      assertApiCoverage(
        makeApiCoveragePayloads({
          rentalPayload: {
            data: {
              orders: [
                {
                  orderNo: 'TEST-ORDER-001',
                  status: 'pending',
                  insurancePlan: { id: 'basic', name: '测试租赁基础险' },
                  additionalServices: [{ code: 'gps_navigation', price: 6000 }]
                }
              ]
            }
          }
        })
      ),
    /rental extras manual test API data missing displayable additional service/
  )
})

test('manual API coverage verifier fails when mobile ops task data is missing', () => {
  assert.throws(
    () =>
      assertApiCoverage(
        makeApiCoveragePayloads({
          opsTasksPayload: { data: { tasks: [{ taskNo: 'TEST-TASK-001' }] } }
        })
      ),
    /mobile ops tasks manual test API data missing taskNo/
  )
})

test('manual API coverage verifier fails when finance tax readiness is incomplete', () => {
  assert.throws(
    () =>
      assertApiCoverage(
        makeApiCoveragePayloads({
          financeOperatingReportPayload: {
            data: {
              taxReadiness: {
                expenseCount: 5,
                approvedExpenseCount: 3,
                expenseTaxAmount: 67.2,
                validTaxExpenseCount: 1,
                invalidTaxExpenseCount: 1,
                notApplicableTaxExpenseCount: 1,
                invoiceMissingCount: 1,
                vendorSettlementCount: 3,
                pendingVendorSettlementCount: 2,
                vendorSettlementTaxAmount: 67.2,
                readyExpenseCount: 2,
                missingItems: ['缺少发票号费用 1 条', '税票异常费用 1 条', '待供应商结算 2 条']
              }
            }
          }
        })
      ),
    /finance tax readiness manual test API data invoiceMissingCount expected 0/
  )
})

test('manual API coverage verifier fails when operational analytics are incomplete', () => {
  assert.throws(
    () =>
      assertApiCoverage(
        makeApiCoveragePayloads({
          inventoryCalendarPayload: {
            data: {
              summary: {
                vehicleCount: 8,
                totalVehicleDays: 48,
                inTransitDays: 0,
                transferFlowSummary: { transferCount: 0, routeRecords: [] },
                vehicleUtilization: []
              },
              days: []
            }
          }
        })
      ),
    /vehicle inventory analytics manual test API data inTransitDays expected >=1/
  )

  assert.throws(
    () =>
      assertApiCoverage(
        makeApiCoveragePayloads({
          shareInviteSummaryPayload: {
            data: {
              totalShares: 2,
              totalViews: 38,
              totalConversions: 6,
              totalRegistrations: 2,
              totalPaidOrders: 1,
              inviteRewardCount: 5,
              attributionSummary: { attributedGrossRevenue: 0, rewardPoolAmount: 18 },
              conversionQualitySummary: { viewToRegistrationRate: 0.0526, registrationToPaidRate: 0.5 },
              shareSceneFunnels: [{ scene: 'invite_poster' }],
              topInviters: []
            }
          }
        })
      ),
    /share invite analytics manual test API data attributedGrossRevenue expected >=1/
  )
})

test('manual API coverage verifier fails when campsite or tour extras are not displayable', () => {
  assert.throws(
    () =>
      assertApiCoverage(
        makeApiCoveragePayloads({
          tourPayload: {
            data: {
              bookings: [
                {
                  orderNo: 'TEST-TOUR-ORDER-001',
                  status: 'paid',
                  insurancePlan: { id: 'test-tour-basic', name: '测试旅游基础险' },
                  additionalServices: [{ code: 'equipment_pack', price: 12000 }]
                }
              ]
            }
          }
        })
      ),
    /tour extras manual test API data missing displayable additional service/
  )
})
