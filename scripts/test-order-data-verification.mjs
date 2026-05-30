import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { PrismaClient } from '../backend/node_modules/@prisma/client/default.js'

export const EXPECTED_MANUAL_TEST_ORDER_DATA = Object.freeze({
  rental: Object.freeze([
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
  ]),
  campsite: Object.freeze([
    ['TEST-CAMP-ORDER-001', 'paid'],
    ['TEST-CAMP-ORDER-002', 'pending_payment'],
    ['TEST-CAMP-ORDER-003', 'confirmed'],
    ['TEST-CAMP-ORDER-004', 'checked_in'],
    ['TEST-CAMP-ORDER-005', 'checked_out'],
    ['TEST-CAMP-ORDER-006', 'completed']
  ]),
  tour: Object.freeze([
    ['TEST-TOUR-ORDER-001', 'paid'],
    ['TEST-TOUR-ORDER-002', 'pending_payment'],
    ['TEST-TOUR-ORDER-003', 'cancelled'],
    ['TEST-TOUR-ORDER-004', 'confirmed'],
    ['TEST-TOUR-ORDER-005', 'departed'],
    ['TEST-TOUR-ORDER-006', 'completed']
  ])
})

export const EXPECTED_MANUAL_TEST_DATA_READINESS = Object.freeze({
  systemSettings: Object.freeze({
    label: '系统配置',
    minimum: Object.freeze({ systemSettings: 8 })
  }),
  accounts: Object.freeze({
    label: '测试账号',
    minimum: Object.freeze({ accounts: 10 })
  }),
  operationalResources: Object.freeze({
    label: '门店车辆与库存资源',
    minimum: Object.freeze({
      stores: 2,
      vehicles: 8,
      vehicleLocks: 2,
      vehicleOperations: 5,
      vehicleTransfers: 1
    })
  }),
  telematics: Object.freeze({
    label: '车联网准备度',
    minimum: Object.freeze({
      telematicsSettings: 1,
      telematicsConfiguredVehicles: 1,
      telematicsBoundVehicles: 1,
      telematicsEventSamples: 1
    })
  }),
  membership: Object.freeze({
    label: '会员权益',
    minimum: Object.freeze({
      membershipOrders: 2,
      membershipRefunds: 1,
      membershipEntitlements: 1,
      membershipGrowthLedgers: 3
    })
  }),
  rentalOrders: Object.freeze({
    label: '租赁订单',
    minimum: Object.freeze({ orders: 12 })
  }),
  finance: Object.freeze({
    label: '财务资金',
    minimum: Object.freeze({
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
  }),
  fulfillment: Object.freeze({
    label: '现场履约',
    minimum: Object.freeze({
      fulfillmentTasks: 14,
      fulfillmentLogs: 10,
      fulfillmentCompletionResults: 3
    })
  }),
  aftersale: Object.freeze({
    label: '售后异常',
    minimum: Object.freeze({
      extensionRequests: 3,
      incidentReports: 4,
      incidentResolutions: 3,
      incidentExpenses: 5,
      incidentVendorSettlements: 3
    })
  }),
  hosting: Object.freeze({
    label: '托管业务',
    minimum: Object.freeze({
      hostingPurchaseApplications: 3,
      hostingOwnerCarApplications: 3,
      hostingVehicleBindings: 1,
      hostingSelfUseRequests: 3,
      hostingVerifyTasks: 1
    })
  }),
  crowdfunding: Object.freeze({
    label: '众筹业务',
    minimum: Object.freeze({
      crowdfundingProjects: 4,
      crowdfundingSubscriptions: 5,
      crowdfundingShareListings: 3,
      crowdfundingIncomeRecords: 3,
      crowdfundingIncomeWithdrawals: 1,
      crowdfundingSelfUseBookings: 1
    })
  }),
  campsiteTour: Object.freeze({
    label: '营地与旅游',
    minimum: Object.freeze({
      campsiteBookings: 6,
      campsitePayments: 5,
      campsiteRefunds: 1,
      tourBookings: 6,
      tourPayments: 4,
      tourRefunds: 1
    })
  }),
  enterpriseBookings: Object.freeze({
    label: '企业团建',
    minimum: Object.freeze({
      enterpriseBookings: 3,
      enterpriseApprovedBookings: 1,
      enterpriseBlockedReadiness: 1
    })
  }),
  contentCommunityMarketing: Object.freeze({
    label: '内容社区与营销',
    minimum: Object.freeze({
      contentPageVersions: 7,
      contentPagePublications: 6,
      agreementVersions: 3,
      notificationMessages: 3,
      feedbackTickets: 2,
      shareRecords: 2,
      shareViewLogs: 2,
      inviteRewards: 5,
      communityTopics: 3,
      communityRecommendations: 3,
      communityReports: 3
    })
  }),
  operationalAnalytics: Object.freeze({
    label: '运营分析摘要',
    minimum: Object.freeze({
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
  }),
  governance: Object.freeze({
    label: '审批权限与审计',
    minimum: Object.freeze({
      staffApplications: 3,
      approvalFlows: 4,
      approvalFlowNodes: 2,
      approvalFlowInstances: 3,
      approvalFlowInstanceNodes: 3,
      approvalFlowInstanceApprovals: 2,
      auditLogs: 10
    })
  })
})

function trimTrailingSlash(value) {
  return String(value ?? '').replace(/\/+$/, '')
}

function getCliOption(name) {
  const flag = `--${name}`
  const prefix = `${flag}=`
  const index = process.argv.indexOf(flag)
  if (index >= 0) {
    return process.argv[index + 1]
  }

  const match = process.argv.find((arg) => arg.startsWith(prefix))
  return match ? match.slice(prefix.length) : undefined
}

function getCliBooleanOption(name, defaultValue = true) {
  const value = getCliOption(name)
  if (value === undefined) {
    return defaultValue
  }

  const normalized = String(value).trim().toLowerCase()
  return normalized !== '0' && normalized !== 'false' && normalized !== 'no'
}

function unwrapCollection(payload, collectionKey) {
  const data = payload?.data ?? payload
  const collection = data?.[collectionKey]

  if (!Array.isArray(collection)) {
    throw new Error(`manual test data verification expected data.${collectionKey} to be an array`)
  }

  return collection
}

function normalizeRecordOrderNo(record) {
  return typeof record?.orderNo === 'string'
    ? record.orderNo
    : typeof record?.order_no === 'string'
      ? record.order_no
      : typeof record?.order_sn === 'string'
        ? record.order_sn
        : ''
}

function normalizeRecordStatus(record) {
  if (typeof record?.status === 'string') {
    return record.status
  }

  if (record?.status && typeof record.status === 'object' && typeof record.status.code === 'string') {
    return record.status.code
  }

  if (typeof record?.statusCode === 'string') {
    return record.statusCode
  }

  return ''
}

function assertMinimumCounts({ label, counts, minimum }) {
  const missing = []
  for (const [key, expected] of Object.entries(minimum)) {
    const actual = Number(counts[key] ?? 0)
    if (actual < expected) {
      missing.push(`${key}:${actual}<${expected}`)
    }
  }

  if (missing.length > 0) {
    throw new Error(`${label} manual test data readiness failed: ${missing.join(', ')}`)
  }

  return {
    label,
    ready: true,
    total: Object.values(counts).reduce((sum, value) => sum + Number(value ?? 0), 0),
    counts
  }
}

export function assertManualTestDataReadinessCounts(countsByDomain) {
  return Object.entries(EXPECTED_MANUAL_TEST_DATA_READINESS).map(([key, definition]) =>
    assertMinimumCounts({
      label: definition.label,
      counts: countsByDomain?.[key] ?? {},
      minimum: definition.minimum
    })
  )
}

export function assertExpectedRecordsInApiPayload({ label, payload, collectionKey, expected }) {
  const collection = unwrapCollection(payload, collectionKey)
  const actualByOrderNo = new Map()

  for (const record of collection) {
    const orderNo = normalizeRecordOrderNo(record)
    if (orderNo) {
      actualByOrderNo.set(orderNo, normalizeRecordStatus(record))
    }
  }

  const missing = []
  const statusMismatches = []

  for (const [orderNo, expectedStatus] of expected) {
    if (!actualByOrderNo.has(orderNo)) {
      missing.push(orderNo)
      continue
    }

    const actualStatus = actualByOrderNo.get(orderNo)
    if (actualStatus !== expectedStatus) {
      statusMismatches.push(`${orderNo}:${actualStatus || '<empty>'}->${expectedStatus}`)
    }
  }

  if (missing.length > 0) {
    throw new Error(`${label} manual test data missing expected orders: ${missing.join(', ')}`)
  }

  if (statusMismatches.length > 0) {
    throw new Error(`${label} manual test data status mismatch: ${statusMismatches.join(', ')}`)
  }

  return {
    label,
    total: collection.length,
    matched: expected.length,
    orderNos: expected.map(([orderNo]) => orderNo)
  }
}

async function requestJson(url, init) {
  const response = await fetch(url, init)
  const text = await response.text()
  let payload

  try {
    payload = JSON.parse(text)
  } catch {
    throw new Error(`request did not return JSON: ${url} -> ${response.status} ${text.slice(0, 200)}`)
  }

  if (!response.ok || payload.code !== 0) {
    throw new Error(`request failed: ${url} -> ${response.status} ${payload.message ?? text.slice(0, 200)}`)
  }

  return payload
}

async function login(apiBaseUrl, phone, password) {
  const payload = await requestJson(`${apiBaseUrl}/v1/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json'
    },
    body: JSON.stringify({ phone, password })
  })

  const token = payload?.data?.token
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error('manual test data verification login did not return a token')
  }

  return token
}

async function fetchApiPayloads(apiBaseUrl, { adminHeaders, opsHeaders }) {
  const [
    rentalPayload,
    campsitePayload,
    tourPayload,
    fulfillmentPayload,
    hostingPurchasePayload,
    hostingOwnerCarPayload,
    hostingSelfUsePayload,
    crowdfundingProjectsPayload,
    crowdfundingSubscriptionsPayload,
    crowdfundingSharesPayload,
    financePaymentsPayload,
    financeRefundsPayload,
    financeGuaranteesPayload,
    financeOperatingReportPayload,
    walletWithdrawalsPayload,
    incidentsPayload,
    incidentExpensesPayload,
    incidentSettlementsPayload,
    contentPagesPayload,
    notificationMessagesPayload,
    enterpriseBookingsPayload,
    vehiclesPayload,
    inventoryCalendarPayload,
    shareInviteSummaryPayload,
    systemAccountsPayload,
    staffApplicationsPayload,
    opsWorkbenchPayload,
    opsTasksPayload
  ] = await Promise.all([
    requestJson(`${apiBaseUrl}/v1/orders?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/campsites/bookings?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/tours/bookings?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/fulfillment/tasks?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/hosting/purchase-applications?status=pending&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/hosting/owner-car-applications?status=verify_pending&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/hosting/self-use-requests?status=pending&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/crowdfunding/projects?status=funding&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/crowdfunding/subscriptions?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/crowdfunding/share-ledger?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/finance/payments?orderNo=TEST-ORDER-&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/finance/refunds?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/finance/guarantees?orderNo=TEST-ORDER-&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/finance/operating-report?from=2026-05-01&to=2026-05-31`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/wallet/withdrawals?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/orders/incidents?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/orders/incidents/expenses?orderNo=TEST-ORDER-&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/orders/incidents/vendor-settlements?orderNo=TEST-ORDER-&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/content/pages?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/notifications/messages?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/enterprise-bookings?keyword=TEST-ENT-&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/vehicles?keyword=TEST&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/vehicles/inventory-calendar?startDate=2026-05-18&endDate=2026-05-23`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/marketing/share-invite/summary`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/system/accounts?keyword=TEST&page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/admin/v1/system/account-applications?page=1&pageSize=50`, { headers: adminHeaders }),
    requestJson(`${apiBaseUrl}/ops/v1/workbench`, { headers: opsHeaders }),
    requestJson(`${apiBaseUrl}/ops/v1/tasks?page=1&pageSize=50`, { headers: opsHeaders })
  ])

  return {
    rentalPayload,
    campsitePayload,
    tourPayload,
    fulfillmentPayload,
    hostingPurchasePayload,
    hostingOwnerCarPayload,
    hostingSelfUsePayload,
    crowdfundingProjectsPayload,
    crowdfundingSubscriptionsPayload,
    crowdfundingSharesPayload,
    financePaymentsPayload,
    financeRefundsPayload,
    financeGuaranteesPayload,
    financeOperatingReportPayload,
    walletWithdrawalsPayload,
    incidentsPayload,
    incidentExpensesPayload,
    incidentSettlementsPayload,
    contentPagesPayload,
    notificationMessagesPayload,
    enterpriseBookingsPayload,
    vehiclesPayload,
    inventoryCalendarPayload,
    shareInviteSummaryPayload,
    systemAccountsPayload,
    staffApplicationsPayload,
    opsWorkbenchPayload,
    opsTasksPayload
  }
}

function assertContainsField(collection, fieldName, expected, label) {
  const actual = new Set(collection.map((item) => item?.[fieldName]).filter((value) => typeof value === 'string'))
  const missing = expected.filter((value) => !actual.has(value))
  if (missing.length > 0) {
    throw new Error(`${label} manual test API data missing ${fieldName}: ${missing.join(', ')}`)
  }
}

function findByOrderNo(collection, orderNo, label) {
  const record = collection.find((item) => normalizeRecordOrderNo(item) === orderNo)
  if (!record) {
    throw new Error(`${label} manual test API data missing orderNo: ${orderNo}`)
  }
  return record
}

function assertBookingExtras(record, expectation, label) {
  const insurancePlan = record?.insurancePlan
  if (!insurancePlan || insurancePlan.id !== expectation.insurancePlanId || insurancePlan.name !== expectation.insurancePlanName) {
    throw new Error(`${label} manual test API data missing displayable insurance plan`)
  }

  if (!Array.isArray(record?.additionalServices)) {
    throw new Error(`${label} manual test API data additionalServices is not an array`)
  }

  const service = record.additionalServices.find((item) => item?.id === expectation.serviceId)
  if (!service || service.name !== expectation.serviceName || Number(service.quantity) < 1 || Number(service.totalPrice) <= 0) {
    throw new Error(`${label} manual test API data missing displayable additional service`)
  }

  return {
    label,
    orderNo: normalizeRecordOrderNo(record),
    insurancePlanId: insurancePlan.id,
    serviceId: service.id
  }
}

function getCollection(payload, collectionKey) {
  return unwrapCollection(payload, collectionKey)
}

function assertOpsWorkbenchCoverage(workbenchPayload, expectedTotal) {
  const data = workbenchPayload?.data ?? {}
  const summary = data?.summary ?? {}
  const total = Number(summary.total ?? 0)
  if (!Number.isFinite(total) || total < expectedTotal) {
    throw new Error(`mobile ops workbench manual test data total expected >=${expectedTotal}, got ${total || 0}`)
  }

  if (!Array.isArray(data.recentTasks)) {
    throw new Error('mobile ops workbench manual test data missing recentTasks')
  }

  return {
    label: 'mobile-ops-workbench-api',
    total,
    matched: expectedTotal
  }
}

function assertTaxReadinessMinimum(taxReadiness, key, expected) {
  const actual = Number(taxReadiness?.[key] ?? 0)
  if (!Number.isFinite(actual) || actual < expected) {
    throw new Error(`finance tax readiness manual test API data ${key} expected >=${expected}, got ${actual || 0}`)
  }
}

function assertFinanceTaxReadinessCoverage(taxReadiness) {
  if (!taxReadiness || typeof taxReadiness !== 'object') {
    throw new Error('finance tax readiness manual test API data missing taxReadiness')
  }

  assertTaxReadinessMinimum(taxReadiness, 'expenseCount', 5)
  assertTaxReadinessMinimum(taxReadiness, 'approvedExpenseCount', 3)
  assertTaxReadinessMinimum(taxReadiness, 'validTaxExpenseCount', 1)
  assertTaxReadinessMinimum(taxReadiness, 'invalidTaxExpenseCount', 1)
  assertTaxReadinessMinimum(taxReadiness, 'notApplicableTaxExpenseCount', 1)
  assertTaxReadinessMinimum(taxReadiness, 'readyExpenseCount', 2)
  assertTaxReadinessMinimum(taxReadiness, 'vendorSettlementCount', 3)
  assertTaxReadinessMinimum(taxReadiness, 'pendingVendorSettlementCount', 2)
  assertTaxReadinessMinimum(taxReadiness, 'expenseTaxAmount', 67)
  assertTaxReadinessMinimum(taxReadiness, 'vendorSettlementTaxAmount', 67)

  if (Number(taxReadiness.invoiceMissingCount ?? 0) !== 0) {
    throw new Error(`finance tax readiness manual test API data invoiceMissingCount expected 0, got ${taxReadiness.invoiceMissingCount}`)
  }

  const missingItems = Array.isArray(taxReadiness.missingItems) ? taxReadiness.missingItems : []
  if (!missingItems.some((item) => String(item).includes('税票异常费用'))) {
    throw new Error('finance tax readiness manual test API data missing invalid invoice warning')
  }
  if (!missingItems.some((item) => String(item).includes('待供应商结算'))) {
    throw new Error('finance tax readiness manual test API data missing pending vendor settlement warning')
  }

  return {
    label: 'finance-tax-readiness-api',
    total: Number(taxReadiness.expenseCount ?? 0) + Number(taxReadiness.vendorSettlementCount ?? 0),
    matched: 8,
    ready: Boolean(taxReadiness.ready),
    missingItems
  }
}

function assertNumberAtLeast(source, key, expected, label) {
  const actual = Number(source?.[key] ?? 0)
  if (!Number.isFinite(actual) || actual < expected) {
    throw new Error(`${label} manual test API data ${key} expected >=${expected}, got ${actual || 0}`)
  }
  return actual
}

function assertInventoryAnalyticsCoverage(payload) {
  const data = payload?.data ?? payload
  const summary = data?.summary ?? {}
  const transferFlowSummary = summary?.transferFlowSummary ?? {}
  const vehicleUtilization = Array.isArray(summary?.vehicleUtilization) ? summary.vehicleUtilization : []
  const days = Array.isArray(data?.days) ? data.days : []
  const routeRecords = Array.isArray(transferFlowSummary?.routeRecords) ? transferFlowSummary.routeRecords : []

  const vehicleCount = assertNumberAtLeast(summary, 'vehicleCount', 8, 'vehicle inventory analytics')
  assertNumberAtLeast(summary, 'totalVehicleDays', 48, 'vehicle inventory analytics')
  assertNumberAtLeast(summary, 'inTransitDays', 1, 'vehicle inventory analytics')
  assertNumberAtLeast(transferFlowSummary, 'transferCount', 1, 'vehicle inventory analytics')

  const agencyVehicle = vehicleUtilization.find((item) => item?.vehicleName === '[TEST] Agency V90')
  if (!agencyVehicle || Number(agencyVehicle.inTransitDays ?? 0) < 1) {
    throw new Error('vehicle inventory analytics manual test API data missing [TEST] Agency V90 transfer utilization')
  }

  const transferDay = days.find((item) => item?.date === '2026-05-23')
  if (!transferDay || Number(transferDay.inTransit ?? 0) < 1) {
    throw new Error('vehicle inventory analytics manual test API data missing 2026-05-23 transfer day')
  }

  if (!routeRecords.some((route) => Array.isArray(route?.reasons) && route.reasons.some((reason) => String(reason).includes('[TEST]')))) {
    throw new Error('vehicle inventory analytics manual test API data missing TEST transfer route reason')
  }

  return {
    label: 'vehicle-inventory-analytics-api',
    total: vehicleCount,
    matched: 3,
    transferCount: Number(transferFlowSummary.transferCount ?? 0)
  }
}

function assertShareInviteAnalyticsCoverage(payload) {
  const data = payload?.data ?? payload
  const attributionSummary = data?.attributionSummary ?? {}
  const conversionQualitySummary = data?.conversionQualitySummary ?? {}
  const shareSceneFunnels = Array.isArray(data?.shareSceneFunnels) ? data.shareSceneFunnels : []
  const topInviters = Array.isArray(data?.topInviters) ? data.topInviters : []

  const totalShares = assertNumberAtLeast(data, 'totalShares', 2, 'share invite analytics')
  assertNumberAtLeast(data, 'totalViews', 38, 'share invite analytics')
  assertNumberAtLeast(data, 'totalConversions', 6, 'share invite analytics')
  assertNumberAtLeast(data, 'totalRegistrations', 2, 'share invite analytics')
  assertNumberAtLeast(data, 'totalPaidOrders', 1, 'share invite analytics')
  assertNumberAtLeast(data, 'inviteRewardCount', 5, 'share invite analytics')
  assertNumberAtLeast(attributionSummary, 'attributedGrossRevenue', 1, 'share invite analytics')
  assertNumberAtLeast(attributionSummary, 'rewardPoolAmount', 1, 'share invite analytics')
  assertNumberAtLeast(conversionQualitySummary, 'viewToRegistrationRate', 0.01, 'share invite analytics')
  assertNumberAtLeast(conversionQualitySummary, 'registrationToPaidRate', 0.01, 'share invite analytics')

  const scenes = shareSceneFunnels.map((item) => item?.scene).filter((scene) => typeof scene === 'string')
  for (const expectedScene of ['invite_poster', 'community_post']) {
    if (!scenes.includes(expectedScene)) {
      throw new Error(`share invite analytics manual test API data missing scene: ${expectedScene}`)
    }
  }

  if (!topInviters.some((item) => Number(item?.registrationCount ?? 0) >= 1 && Number(item?.rewardPoolAmount ?? 0) > 0)) {
    throw new Error('share invite analytics manual test API data missing inviter ROI record')
  }

  return {
    label: 'share-invite-analytics-api',
    total: totalShares,
    matched: 4,
    attributedNetRevenue: Number(attributionSummary.attributedNetRevenue ?? 0),
    scenes
  }
}

export function assertApiCoverage(payloads) {
  const rentalOrders = getCollection(payloads.rentalPayload, 'orders')
  const campsiteBookings = getCollection(payloads.campsitePayload, 'bookings')
  const tourBookings = getCollection(payloads.tourPayload, 'bookings')
  const fulfillmentTasks = getCollection(payloads.fulfillmentPayload, 'tasks')
  const hostingPurchaseApplications = getCollection(payloads.hostingPurchasePayload, 'applications')
  const hostingOwnerCarApplications = getCollection(payloads.hostingOwnerCarPayload, 'applications')
  const hostingSelfUseApplications = getCollection(payloads.hostingSelfUsePayload, 'applications')
  const crowdfundingProjects = getCollection(payloads.crowdfundingProjectsPayload, 'projects')
  const crowdfundingSubscriptions = getCollection(payloads.crowdfundingSubscriptionsPayload, 'subscriptions')
  const crowdfundingShares = getCollection(payloads.crowdfundingSharesPayload, 'ledgers')
  const financePayments = getCollection(payloads.financePaymentsPayload, 'payments')
  const financeRefunds = getCollection(payloads.financeRefundsPayload, 'refunds')
  const financeGuarantees = getCollection(payloads.financeGuaranteesPayload, 'guarantees')
  const financeOperatingReport = payloads.financeOperatingReportPayload?.data ?? payloads.financeOperatingReportPayload
  const financeTaxReadiness = financeOperatingReport?.taxReadiness
  const walletWithdrawals = getCollection(payloads.walletWithdrawalsPayload, 'withdrawals')
  const incidents = getCollection(payloads.incidentsPayload, 'incidents')
  const incidentExpenses = getCollection(payloads.incidentExpensesPayload, 'expenses')
  const incidentSettlements = getCollection(payloads.incidentSettlementsPayload, 'settlements')
  const contentPages = getCollection(payloads.contentPagesPayload, 'pages')
  const notificationMessages = getCollection(payloads.notificationMessagesPayload, 'messages')
  const enterpriseBookings = getCollection(payloads.enterpriseBookingsPayload, 'requests')
  const vehicles = getCollection(payloads.vehiclesPayload, 'vehicles')
  const inventoryAnalyticsCoverage = assertInventoryAnalyticsCoverage(payloads.inventoryCalendarPayload)
  const shareInviteAnalyticsCoverage = assertShareInviteAnalyticsCoverage(payloads.shareInviteSummaryPayload)
  const systemAccounts = getCollection(payloads.systemAccountsPayload, 'accounts')
  const staffApplications = getCollection(payloads.staffApplicationsPayload, 'applications')
  const opsTasks = getCollection(payloads.opsTasksPayload, 'tasks')

  assertContainsField(fulfillmentTasks, 'taskNo', ['TEST-TASK-001', 'TEST-TASK-014'], 'fulfillment')
  assertContainsField(opsTasks, 'taskNo', ['TEST-TASK-001', 'TEST-TASK-014'], 'mobile ops tasks')
  assertContainsField(hostingPurchaseApplications, 'applicationNo', ['TEST-HPA-001'], 'hosting purchase')
  assertContainsField(hostingOwnerCarApplications, 'applicationNo', ['TEST-HOC-002'], 'hosting owner car')
  assertContainsField(hostingSelfUseApplications, 'applicationNo', ['TEST-HSU-001'], 'hosting self use')
  assertContainsField(crowdfundingProjects, 'projectNo', ['TEST-CF-003'], 'crowdfunding projects')
  assertContainsField(crowdfundingSubscriptions, 'subscriptionNo', ['TEST-CFS-001'], 'crowdfunding subscriptions')
  assertContainsField(crowdfundingShares, 'projectNo', ['TEST-CF-003', 'TEST-CF-004'], 'crowdfunding share ledger')
  assertContainsField(financePayments, 'paymentNo', ['TEST-PAY-001', 'TEST-PAY-011'], 'finance payments')
  assertContainsField(financeRefunds, 'refundNo', ['TEST-REFUND-001'], 'finance refunds')
  assertContainsField(financeGuarantees, 'guaranteeNo', ['TEST-GUARANTEE-001'], 'finance guarantees')
  const financeTaxReadinessCoverage = assertFinanceTaxReadinessCoverage(financeTaxReadiness)
  assertContainsField(walletWithdrawals, 'withdrawalNo', ['TEST-WALLET-WD-001'], 'wallet withdrawals')
  assertContainsField(incidents, 'reportNo', ['TEST-INC-001'], 'incidents')
  assertContainsField(incidentExpenses, 'expenseNo', ['TEST-EXP-001'], 'incident expenses')
  assertContainsField(incidentSettlements, 'settlementNo', ['TEST-VS-001'], 'incident settlements')
  assertContainsField(contentPages, 'key', ['home', 'membership'], 'content pages')
  assertContainsField(notificationMessages, 'id', ['test_notification_unread', 'test_notification_failed'], 'notifications')
  assertContainsField(enterpriseBookings, 'requestNo', ['TEST-ENT-001', 'TEST-ENT-002', 'TEST-ENT-003'], 'enterprise bookings')
  assertContainsField(vehicles, 'telematicsDeviceId', ['TEST-IOT-DEVICE-001'], 'vehicle telematics')
  assertContainsField(systemAccounts, 'phone', ['13800010001', '13900010001'], 'system accounts')
  assertContainsField(staffApplications, 'applicationNo', ['TEST-STAFF-001'], 'staff applications')
  const rentalExtras = assertBookingExtras(
    findByOrderNo(rentalOrders, 'TEST-ORDER-001', 'rental'),
    {
      insurancePlanId: 'basic',
      insurancePlanName: '测试租赁基础险',
      serviceId: 'gps_navigation',
      serviceName: 'GPS导航'
    },
    'rental extras'
  )
  const campsiteExtras = assertBookingExtras(
    findByOrderNo(campsiteBookings, 'TEST-CAMP-ORDER-001', 'campsite'),
    {
      insurancePlanId: 'test-campsite-basic',
      insurancePlanName: '测试营地基础险',
      serviceId: 'bbq',
      serviceName: '营地BBQ套餐'
    },
    'campsite extras'
  )
  const tourExtras = assertBookingExtras(
    findByOrderNo(tourBookings, 'TEST-TOUR-ORDER-001', 'tour'),
    {
      insurancePlanId: 'test-tour-basic',
      insurancePlanName: '测试旅游基础险',
      serviceId: 'equipment_pack',
      serviceName: '随车装备包'
    },
    'tour extras'
  )

  return [
    { label: 'rental-extras-api', total: rentalOrders.length, matched: 1, extras: [rentalExtras] },
    { label: 'campsite-tour-extras-api', total: campsiteBookings.length + tourBookings.length, matched: 2, extras: [campsiteExtras, tourExtras] },
    { label: 'fulfillment-api', total: fulfillmentTasks.length, matched: 2 },
    assertOpsWorkbenchCoverage(payloads.opsWorkbenchPayload, 14),
    { label: 'mobile-ops-tasks-api', total: opsTasks.length, matched: 2 },
    { label: 'hosting-api', total: hostingPurchaseApplications.length + hostingOwnerCarApplications.length + hostingSelfUseApplications.length, matched: 3 },
    { label: 'crowdfunding-api', total: crowdfundingProjects.length + crowdfundingSubscriptions.length + crowdfundingShares.length, matched: 4 },
    {
      label: 'finance-aftersale-api',
      total: financePayments.length + financeRefunds.length + financeGuarantees.length + walletWithdrawals.length + incidents.length + incidentExpenses.length + incidentSettlements.length,
      matched: 7
    },
    financeTaxReadinessCoverage,
    { label: 'enterprise-bookings-api', total: enterpriseBookings.length, matched: 3 },
    { label: 'vehicle-telematics-api', total: vehicles.length, matched: 1 },
    inventoryAnalyticsCoverage,
    shareInviteAnalyticsCoverage,
    { label: 'content-system-api', total: contentPages.length + notificationMessages.length + systemAccounts.length + staffApplications.length, matched: 8 }
  ]
}

async function collectDatabaseReadinessCounts(databaseUrl) {
  const prisma = new PrismaClient(
    databaseUrl
      ? {
          datasources: {
            db: {
              url: databaseUrl
            }
          }
        }
      : undefined
  )

  try {
    const [
      systemSettings,
      accounts,
      stores,
      vehicles,
      telematicsSettings,
      telematicsConfiguredVehicles,
      telematicsBoundVehicles,
      telematicsEventSamples,
      vehicleLocks,
      vehicleOperations,
      vehicleTransfers,
      membershipOrders,
      membershipRefunds,
      membershipEntitlements,
      membershipGrowthLedgers,
      orders,
      payments,
      transferProofs,
      paymentRefunds,
      guarantees,
      walletWithdrawals,
      walletFreezes,
      walletTransactions,
      financialPostings,
      channelCallbackJobs,
      taxReadyExpenses,
      taxInvalidExpenses,
      taxNotApplicableExpenses,
      vendorTaxSettlements,
      pendingVendorTaxSettlements,
      fulfillmentTasks,
      fulfillmentLogs,
      fulfillmentCompletionResults,
      extensionRequests,
      incidentReports,
      incidentResolutions,
      incidentExpenses,
      incidentVendorSettlements,
      hostingPurchaseApplications,
      hostingOwnerCarApplications,
      hostingVehicleBindings,
      hostingSelfUseRequests,
      hostingVerifyTasks,
      crowdfundingProjects,
      crowdfundingSubscriptions,
      crowdfundingShareListings,
      crowdfundingIncomeRecords,
      crowdfundingIncomeWithdrawals,
      crowdfundingSelfUseBookings,
      campsiteBookings,
      campsitePayments,
      campsiteRefunds,
      tourBookings,
      tourPayments,
      tourRefunds,
      enterpriseBookings,
      enterpriseApprovedBookings,
      enterpriseBlockedReadiness,
      contentPageVersions,
      contentPagePublications,
      agreementVersions,
      notificationMessages,
      feedbackTickets,
      shareRecords,
      shareViewLogs,
      inviteRewards,
      communityTopics,
      communityRecommendations,
      communityReports,
      inventoryCalendarVehicles,
      inventoryCalendarLocks,
      inventoryCalendarTransfers,
      shareAttributionRecords,
      shareAnalyticsViewLogs,
      inviteRewardLedgers,
      invitedActiveAccounts,
      attributedPaidOrders,
      attributedSuccessfulPayments,
      staffApplications,
      approvalFlows,
      approvalFlowNodes,
      approvalFlowInstances,
      approvalFlowInstanceNodes,
      approvalFlowInstanceApprovals,
      auditLogs
    ] = await Promise.all([
      prisma.systemConfig.count({ where: { category: { in: ['map', 'payment', 'store_fee', 'wechat', 'alipay', 'contract', 'notification', 'telematics'] } } }),
      prisma.account.count({ where: { nickname: { startsWith: '[TEST]' } } }),
      prisma.store.count({ where: { name: { startsWith: '[TEST]' } } }),
      prisma.vehicle.count({ where: { name: { startsWith: '[TEST]' } } }),
      prisma.systemConfig.count({ where: { category: 'telematics' } }),
      prisma.vehicle.count({
        where: {
          name: { startsWith: '[TEST]' },
          telematicsProvider: { not: null },
          telematicsDeviceId: { not: null }
        }
      }),
      prisma.vehicle.count({
        where: {
          name: { startsWith: '[TEST]' },
          telematicsBindingStatus: 'bound',
          telematicsProvider: { not: null },
          telematicsDeviceId: { not: null }
        }
      }),
      prisma.vehicle.count({
        where: {
          name: { startsWith: '[TEST]' },
          telematicsBindingStatus: 'bound',
          telematicsLastEventAt: { not: null }
        }
      }),
      prisma.vehicleLock.count({ where: { orderNo: { startsWith: 'TEST-LOCK-' } } }),
      prisma.vehicleOperationRecord.count({ where: { title: { startsWith: '[TEST]' } } }),
      prisma.vehicleTransferRecord.count({ where: { reason: { startsWith: '[TEST]' } } }),
      prisma.membershipOrder.count({ where: { orderNo: { startsWith: 'TEST-MEMBER-ORDER-' } } }),
      prisma.membershipRefund.count({ where: { refundNo: { startsWith: 'TEST-MEMBER-REFUND-' } } }),
      prisma.membershipEntitlement.count({ where: { id: { startsWith: 'test_membership_entitlement_' } } }),
      prisma.membershipGrowthLedger.count({ where: { id: { startsWith: 'test_membership_growth_' } } }),
      prisma.order.count({ where: { orderNo: { startsWith: 'TEST-ORDER-' } } }),
      prisma.payment.count({ where: { paymentNo: { startsWith: 'TEST-PAY-' } } }),
      prisma.transferProof.count({ where: { orderNo: { startsWith: 'TEST-ORDER-' } } }),
      prisma.paymentRefund.count({ where: { refundNo: { startsWith: 'TEST-REFUND-' } } }),
      prisma.orderGuaranteeLedger.count({ where: { guaranteeNo: { startsWith: 'TEST-GUARANTEE-' } } }),
      prisma.walletWithdrawal.count({ where: { withdrawalNo: { startsWith: 'TEST-WALLET-WD-' } } }),
      prisma.walletFreezeLedger.count({ where: { freezeNo: { startsWith: 'TEST-FREEZE-' } } }),
      prisma.walletTransaction.count({ where: { id: { startsWith: 'test_wallet_tx_' } } }),
      prisma.financialPostingLedger.count({ where: { postingNo: { startsWith: 'TEST-POSTING-' } } }),
      prisma.channelCallbackJob.count({ where: { jobNo: { startsWith: 'TEST-CALLBACK-JOB-' } } }),
      prisma.orderIncidentExpenseReview.count({
        where: {
          expenseNo: { startsWith: 'TEST-EXP-' },
          status: 'approved',
          taxValidationStatus: { in: ['valid', 'not_applicable'] }
        }
      }),
      prisma.orderIncidentExpenseReview.count({
        where: {
          expenseNo: { startsWith: 'TEST-EXP-' },
          status: 'approved',
          taxValidationStatus: 'invalid'
        }
      }),
      prisma.orderIncidentExpenseReview.count({
        where: {
          expenseNo: { startsWith: 'TEST-EXP-' },
          status: 'approved',
          taxValidationStatus: 'not_applicable'
        }
      }),
      prisma.orderIncidentVendorSettlementLedger.count({ where: { settlementNo: { startsWith: 'TEST-VS-' } } }),
      prisma.orderIncidentVendorSettlementLedger.count({
        where: {
          settlementNo: { startsWith: 'TEST-VS-' },
          status: { notIn: ['paid', 'cancelled'] }
        }
      }),
      prisma.fulfillmentTask.count({ where: { taskNo: { startsWith: 'TEST-TASK-' } } }),
      prisma.fulfillmentTaskLog.count({ where: { task: { is: { taskNo: { startsWith: 'TEST-TASK-' } } } } }),
      prisma.fulfillmentTaskCompletionResult.count({ where: { task: { is: { taskNo: { startsWith: 'TEST-TASK-' } } } } }),
      prisma.orderExtensionRequest.count({ where: { extensionNo: { startsWith: 'TEST-EXT-' } } }),
      prisma.orderIncidentReport.count({ where: { reportNo: { startsWith: 'TEST-INC-' } } }),
      prisma.orderIncidentResolutionLedger.count({ where: { resolutionNo: { startsWith: 'TEST-RES-' } } }),
      prisma.orderIncidentExpenseReview.count({ where: { expenseNo: { startsWith: 'TEST-EXP-' } } }),
      prisma.orderIncidentVendorSettlementLedger.count({ where: { settlementNo: { startsWith: 'TEST-VS-' } } }),
      prisma.hostingPurchaseApplication.count({ where: { applicationNo: { startsWith: 'TEST-HPA-' } } }),
      prisma.hostingOwnerCarApplication.count({ where: { applicationNo: { startsWith: 'TEST-HOC-' } } }),
      prisma.hostingVehicleBinding.count({ where: { contractNo: { startsWith: 'TEST-HOST-CONTRACT-' } } }),
      prisma.hostingSelfUseRequest.count({ where: { applicationNo: { startsWith: 'TEST-HSU-' } } }),
      prisma.fulfillmentTask.count({ where: { taskNo: 'TEST-TASK-014', taskType: 'hosting_verify' } }),
      prisma.crowdfundingProject.count({ where: { projectNo: { startsWith: 'TEST-CF-' } } }),
      prisma.crowdfundingSubscription.count({ where: { subscriptionNo: { startsWith: 'TEST-CFS-' } } }),
      prisma.crowdfundingShareListing.count({ where: { listingNo: { startsWith: 'TEST-CFL-' } } }),
      prisma.crowdfundingIncomeRecord.count({ where: { incomeNo: { startsWith: 'TEST-CFI-' } } }),
      prisma.crowdfundingIncomeWithdrawal.count({ where: { withdrawalNo: { startsWith: 'TEST-CFW-' } } }),
      prisma.crowdfundingSelfUseBooking.count({ where: { bookingNo: { startsWith: 'TEST-CFSU-' } } }),
      prisma.campsiteBooking.count({ where: { orderNo: { startsWith: 'TEST-CAMP-ORDER-' } } }),
      prisma.campsiteBookingPayment.count({ where: { paymentNo: { startsWith: 'TEST-CAMP-PAY-' } } }),
      prisma.campsiteBookingRefund.count({ where: { refundNo: { startsWith: 'TEST-CAMP-REFUND-' } } }),
      prisma.tourBooking.count({ where: { orderNo: { startsWith: 'TEST-TOUR-ORDER-' } } }),
      prisma.tourBookingPayment.count({ where: { paymentNo: { startsWith: 'TEST-TOUR-PAY-' } } }),
      prisma.tourBookingRefund.count({ where: { refundNo: { startsWith: 'TEST-TOUR-REFUND-' } } }),
      prisma.enterpriseBookingRequest.count({ where: { requestNo: { startsWith: 'TEST-ENT-' } } }),
      prisma.enterpriseBookingRequest.count({ where: { requestNo: { startsWith: 'TEST-ENT-' }, status: 'approved' } }),
      prisma.enterpriseBookingRequest.count({
        where: {
          requestNo: { startsWith: 'TEST-ENT-' },
          OR: [
            { contractStatus: 'blocked' },
            { invoiceStatus: 'blocked' },
            { creditStatus: 'blocked' },
            { settlementStatus: 'blocked' }
          ]
        }
      }),
      prisma.contentPageVersion.count({ where: { id: { startsWith: 'test_content_version_' } } }),
      prisma.contentPagePublication.count({ where: { id: { startsWith: 'test_content_publication_' } } }),
      prisma.agreementVersion.count({ where: { version: { contains: 'test' } } }),
      prisma.notificationMessage.count({ where: { id: { startsWith: 'test_notification_' } } }),
      prisma.userFeedbackTicket.count({ where: { id: { startsWith: 'test_feedback_' } } }),
      prisma.shareRecord.count({ where: { id: { startsWith: 'test_share_record_' } } }),
      prisma.shareViewLog.count({ where: { id: { startsWith: 'test_share_view_log_' } } }),
      prisma.inviteRewardLedger.count({ where: { id: { startsWith: 'test_invite_reward_' } } }),
      prisma.communityTopic.count({ where: { name: { startsWith: '[TEST]' } } }),
      prisma.communityRecommendation.count({ where: { title: { startsWith: '[TEST]' } } }),
      prisma.communityReport.count({ where: { id: { startsWith: 'test_community_report_' } } }),
      prisma.vehicle.count({ where: { name: { startsWith: '[TEST]' } } }),
      prisma.vehicleLock.count({ where: { orderNo: { startsWith: 'TEST-LOCK-' } } }),
      prisma.vehicleTransferRecord.count({ where: { reason: { startsWith: '[TEST]' } } }),
      prisma.shareRecord.count({ where: { id: { startsWith: 'test_share_record_' } } }),
      prisma.shareViewLog.count({ where: { id: { startsWith: 'test_share_view_log_' } } }),
      prisma.inviteRewardLedger.count({ where: { id: { startsWith: 'test_invite_reward_' } } }),
      prisma.account.count({
        where: {
          nickname: { startsWith: '[TEST]' },
          referredById: { not: null },
          inviteRelationStatus: 'active'
        }
      }),
      prisma.order.count({
        where: {
          status: { in: ['paid', 'confirmed', 'ready', 'in_use', 'completed'] },
          account: {
            nickname: { startsWith: '[TEST]' },
            referredById: { not: null },
            inviteRelationStatus: 'active'
          }
        }
      }),
      prisma.payment.count({
        where: {
          status: 'success',
          order: {
            account: {
              nickname: { startsWith: '[TEST]' },
              referredById: { not: null },
              inviteRelationStatus: 'active'
            }
          }
        }
      }),
      prisma.staffAccountApplication.count({ where: { applicationNo: { startsWith: 'TEST-STAFF-' } } }),
      prisma.approvalFlow.count({ where: { id: { startsWith: 'test_approval_flow_' } } }),
      prisma.approvalFlowNode.count({ where: { id: { startsWith: 'test_approval_flow_node_' } } }),
      prisma.approvalFlowInstance.count({ where: { id: { startsWith: 'test_approval_instance_' } } }),
      prisma.approvalFlowInstanceNode.count({ where: { id: { startsWith: 'test_approval_instance_node_' } } }),
      prisma.approvalFlowInstanceApproval.count({ where: { id: { startsWith: 'test_approval_action_' } } }),
      prisma.adminAuditLog.count({ where: { id: { startsWith: 'test_audit_log_' } } })
    ])

    return {
      systemSettings: { systemSettings },
      accounts: { accounts },
      operationalResources: { stores, vehicles, vehicleLocks, vehicleOperations, vehicleTransfers },
      telematics: {
        telematicsSettings,
        telematicsConfiguredVehicles,
        telematicsBoundVehicles,
        telematicsEventSamples
      },
      membership: { membershipOrders, membershipRefunds, membershipEntitlements, membershipGrowthLedgers },
      rentalOrders: { orders },
      finance: {
        payments,
        transferProofs,
        paymentRefunds,
        guarantees,
        walletWithdrawals,
        walletFreezes,
        walletTransactions,
        financialPostings,
        channelCallbackJobs,
        taxReadyExpenses,
        taxInvalidExpenses,
        taxNotApplicableExpenses,
        vendorTaxSettlements,
        pendingVendorTaxSettlements
      },
      fulfillment: { fulfillmentTasks, fulfillmentLogs, fulfillmentCompletionResults },
      aftersale: { extensionRequests, incidentReports, incidentResolutions, incidentExpenses, incidentVendorSettlements },
      hosting: { hostingPurchaseApplications, hostingOwnerCarApplications, hostingVehicleBindings, hostingSelfUseRequests, hostingVerifyTasks },
      crowdfunding: {
        crowdfundingProjects,
        crowdfundingSubscriptions,
        crowdfundingShareListings,
        crowdfundingIncomeRecords,
        crowdfundingIncomeWithdrawals,
        crowdfundingSelfUseBookings
      },
      campsiteTour: { campsiteBookings, campsitePayments, campsiteRefunds, tourBookings, tourPayments, tourRefunds },
      enterpriseBookings: { enterpriseBookings, enterpriseApprovedBookings, enterpriseBlockedReadiness },
      contentCommunityMarketing: {
        contentPageVersions,
        contentPagePublications,
        agreementVersions,
        notificationMessages,
        feedbackTickets,
        shareRecords,
        shareViewLogs,
        inviteRewards,
        communityTopics,
        communityRecommendations,
        communityReports
      },
      operationalAnalytics: {
        inventoryCalendarVehicles,
        inventoryCalendarLocks,
        inventoryCalendarTransfers,
        shareAttributionRecords,
        shareViewLogs: shareAnalyticsViewLogs,
        inviteRewardLedgers,
        invitedActiveAccounts,
        attributedPaidOrders,
        attributedSuccessfulPayments
      },
      governance: {
        staffApplications,
        approvalFlows,
        approvalFlowNodes,
        approvalFlowInstances,
        approvalFlowInstanceNodes,
        approvalFlowInstanceApprovals,
        auditLogs
      }
    }
  } finally {
    await prisma.$disconnect()
  }
}

export async function verifyManualTestOrderData(options = {}) {
  const apiBaseUrl = trimTrailingSlash(
    options.apiBaseUrl ??
      process.env.TEST_ORDER_API_BASE_URL ??
      process.env.API_BASE_URL ??
      'http://127.0.0.1:3001/api'
  )
  const phone = String(options.phone ?? process.env.TEST_ORDER_ADMIN_PHONE ?? '13900000000')
  const password = String(options.password ?? process.env.TEST_ORDER_ADMIN_PASSWORD ?? 'Passw0rd!')
  const mobilePhone = String(options.mobilePhone ?? process.env.TEST_ORDER_MOBILE_ADMIN_PHONE ?? '13700000000')
  const mobilePassword = String(options.mobilePassword ?? process.env.TEST_ORDER_MOBILE_ADMIN_PASSWORD ?? 'Passw0rd!')
  const [adminToken, mobileToken] = await Promise.all([
    login(apiBaseUrl, phone, password),
    login(apiBaseUrl, mobilePhone, mobilePassword)
  ])
  const adminHeaders = {
    authorization: `Bearer ${adminToken}`
  }
  const opsHeaders = {
    authorization: `Bearer ${mobileToken}`
  }

  const payloads = await fetchApiPayloads(apiBaseUrl, { adminHeaders, opsHeaders })
  const dbCounts = options.verifyDatabase === false
    ? null
    : await collectDatabaseReadinessCounts(options.databaseUrl ?? process.env.DATABASE_URL)

  return {
    status: dbCounts ? 'manual-test-data-verified' : 'manual-test-api-data-verified',
    apiBaseUrl,
    mobileApiBaseUrl: apiBaseUrl,
    checks: [
      assertExpectedRecordsInApiPayload({
        label: 'rental',
        payload: payloads.rentalPayload,
        collectionKey: 'orders',
        expected: EXPECTED_MANUAL_TEST_ORDER_DATA.rental
      }),
      assertExpectedRecordsInApiPayload({
        label: 'campsite',
        payload: payloads.campsitePayload,
        collectionKey: 'bookings',
        expected: EXPECTED_MANUAL_TEST_ORDER_DATA.campsite
      }),
      assertExpectedRecordsInApiPayload({
        label: 'tour',
        payload: payloads.tourPayload,
        collectionKey: 'bookings',
        expected: EXPECTED_MANUAL_TEST_ORDER_DATA.tour
      }),
      ...assertApiCoverage(payloads)
    ],
    databaseReadiness: dbCounts
      ? {
          status: 'manual-test-database-ready',
          checks: assertManualTestDataReadinessCounts(dbCounts)
        }
      : null
  }
}

const isDirectRun =
  process.argv[1] !== undefined &&
  path.resolve(process.cwd(), process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  verifyManualTestOrderData({
    apiBaseUrl: getCliOption('api-base-url'),
    phone: getCliOption('phone'),
    password: getCliOption('password'),
    mobilePhone: getCliOption('mobile-phone'),
    mobilePassword: getCliOption('mobile-password'),
    databaseUrl: getCliOption('database-url'),
    verifyDatabase: getCliBooleanOption('verify-database', true)
  })
    .then((result) => {
      console.log(JSON.stringify(result, null, 2))
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error)
      process.exit(1)
    })
}
