import type { PrismaClient } from '@prisma/client'
import { systemSettingsCategories } from './system-settings-service.js'

export interface ManualVerificationDomainSummary {
  key: string
  label: string
  total: number
  ready: boolean
  checks: Record<string, number>
  required: Record<string, number>
  missing: Record<string, { actual: number; expected: number }>
}

export interface ManualVerificationSummary {
  orders: number
  payments: number
  fulfillmentTasks: number
  accounts: number
  domainsReady: number
  domainsTotal: number
  totalRecords: number
  domains: ManualVerificationDomainSummary[]
}

type ManualVerificationDomainRequirement = {
  key: string
  label: string
  minimum: Record<string, number>
}

const MANUAL_VERIFICATION_DOMAIN_REQUIREMENTS: ManualVerificationDomainRequirement[] = [
  { key: 'systemSettings', label: '系统配置', minimum: { systemSettings: 8 } },
  { key: 'accounts', label: '测试账号', minimum: { accounts: 10 } },
  {
    key: 'operationalResources',
    label: '门店车辆与库存资源',
    minimum: {
      stores: 2,
      vehicles: 8,
      vehicleLocks: 2,
      vehicleOperations: 5,
      vehicleTransfers: 1
    }
  },
  {
    key: 'telematics',
    label: '车联网准备度',
    minimum: {
      telematicsSettings: 1,
      telematicsConfiguredVehicles: 1,
      telematicsBoundVehicles: 1,
      telematicsEventSamples: 1
    }
  },
  {
    key: 'membership',
    label: '会员权益',
    minimum: {
      membershipOrders: 2,
      membershipRefunds: 1,
      membershipEntitlements: 1,
      membershipGrowthLedgers: 3
    }
  },
  { key: 'rentalOrders', label: '租赁订单', minimum: { orders: 12 } },
  {
    key: 'finance',
    label: '财务资金',
    minimum: {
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
    }
  },
  {
    key: 'fulfillment',
    label: '现场履约',
    minimum: {
      fulfillmentTasks: 14,
      fulfillmentLogs: 10,
      fulfillmentCompletionResults: 3
    }
  },
  {
    key: 'aftersale',
    label: '售后异常',
    minimum: {
      extensionRequests: 3,
      incidentReports: 4,
      incidentResolutions: 3,
      incidentExpenses: 5,
      incidentVendorSettlements: 3
    }
  },
  {
    key: 'hosting',
    label: '托管业务',
    minimum: {
      hostingPurchaseApplications: 3,
      hostingOwnerCarApplications: 3,
      hostingVehicleBindings: 1,
      hostingSelfUseRequests: 3,
      hostingVerifyTasks: 1
    }
  },
  {
    key: 'crowdfunding',
    label: '众筹业务',
    minimum: {
      crowdfundingProjects: 4,
      crowdfundingSubscriptions: 5,
      crowdfundingShareListings: 3,
      crowdfundingIncomeRecords: 3,
      crowdfundingIncomeWithdrawals: 1,
      crowdfundingSelfUseBookings: 1
    }
  },
  {
    key: 'campsiteTour',
    label: '营地与旅游',
    minimum: {
      campsiteBookings: 6,
      campsitePayments: 5,
      campsiteRefunds: 1,
      tourBookings: 6,
      tourPayments: 4,
      tourRefunds: 1
    }
  },
  {
    key: 'enterpriseBookings',
    label: '企业团建',
    minimum: {
      enterpriseBookings: 3,
      enterpriseApprovedBookings: 1,
      enterpriseBlockedReadiness: 1
    }
  },
  {
    key: 'contentCommunityMarketing',
    label: '内容社区与营销',
    minimum: {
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
    }
  },
  {
    key: 'operationalAnalytics',
    label: '运营分析摘要',
    minimum: {
      inventoryCalendarVehicles: 8,
      inventoryCalendarLocks: 2,
      inventoryCalendarTransfers: 1,
      shareAttributionRecords: 2,
      shareViewLogs: 2,
      inviteRewardLedgers: 5,
      invitedActiveAccounts: 2,
      attributedPaidOrders: 1,
      attributedSuccessfulPayments: 1
    }
  },
  {
    key: 'governance',
    label: '审批权限与审计',
    minimum: {
      staffApplications: 3,
      approvalFlows: 4,
      approvalFlowNodes: 2,
      approvalFlowInstances: 3,
      approvalFlowInstanceNodes: 3,
      approvalFlowInstanceApprovals: 2,
      auditLogs: 10
    }
  }
]

function createDomainSummary(
  requirement: ManualVerificationDomainRequirement,
  rawChecks: Record<string, number>
): ManualVerificationDomainSummary {
  const checks = Object.fromEntries(
    Object.entries(rawChecks).map(([key, value]) => [key, Number(value ?? 0)])
  )
  const missing = Object.fromEntries(
    Object.entries(requirement.minimum)
      .filter(([key, minimum]) => Number(checks[key] ?? 0) < minimum)
      .map(([key, minimum]) => [key, { actual: Number(checks[key] ?? 0), expected: minimum }])
  )
  const values = Object.values(checks)
  return {
    key: requirement.key,
    label: requirement.label,
    total: values.reduce((sum, value) => sum + value, 0),
    ready: Object.keys(missing).length === 0,
    checks,
    required: { ...requirement.minimum },
    missing
  }
}

function getDomainRequirement(key: string) {
  const requirement = MANUAL_VERIFICATION_DOMAIN_REQUIREMENTS.find((item) => item.key === key)
  if (!requirement) {
    throw new Error(`manual verification domain requirement missing: ${key}`)
  }
  return requirement
}

export async function getManualVerificationSummary(prisma: PrismaClient): Promise<ManualVerificationSummary> {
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
    prisma.systemConfig.count({ where: { category: { in: [...systemSettingsCategories] } } }),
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

  const domains = [
    createDomainSummary(getDomainRequirement('systemSettings'), { systemSettings }),
    createDomainSummary(getDomainRequirement('accounts'), { accounts }),
    createDomainSummary(getDomainRequirement('operationalResources'), {
      stores,
      vehicles,
      vehicleLocks,
      vehicleOperations,
      vehicleTransfers
    }),
    createDomainSummary(getDomainRequirement('telematics'), {
      telematicsSettings,
      telematicsConfiguredVehicles,
      telematicsBoundVehicles,
      telematicsEventSamples
    }),
    createDomainSummary(getDomainRequirement('membership'), {
      membershipOrders,
      membershipRefunds,
      membershipEntitlements,
      membershipGrowthLedgers
    }),
    createDomainSummary(getDomainRequirement('rentalOrders'), {
      orders
    }),
    createDomainSummary(getDomainRequirement('finance'), {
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
    }),
    createDomainSummary(getDomainRequirement('fulfillment'), {
      fulfillmentTasks,
      fulfillmentLogs,
      fulfillmentCompletionResults
    }),
    createDomainSummary(getDomainRequirement('aftersale'), {
      extensionRequests,
      incidentReports,
      incidentResolutions,
      incidentExpenses,
      incidentVendorSettlements
    }),
    createDomainSummary(getDomainRequirement('hosting'), {
      hostingPurchaseApplications,
      hostingOwnerCarApplications,
      hostingVehicleBindings,
      hostingSelfUseRequests,
      hostingVerifyTasks
    }),
    createDomainSummary(getDomainRequirement('crowdfunding'), {
      crowdfundingProjects,
      crowdfundingSubscriptions,
      crowdfundingShareListings,
      crowdfundingIncomeRecords,
      crowdfundingIncomeWithdrawals,
      crowdfundingSelfUseBookings
    }),
    createDomainSummary(getDomainRequirement('campsiteTour'), {
      campsiteBookings,
      campsitePayments,
      campsiteRefunds,
      tourBookings,
      tourPayments,
      tourRefunds
    }),
    createDomainSummary(getDomainRequirement('enterpriseBookings'), {
      enterpriseBookings,
      enterpriseApprovedBookings,
      enterpriseBlockedReadiness
    }),
    createDomainSummary(getDomainRequirement('contentCommunityMarketing'), {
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
    }),
    createDomainSummary(getDomainRequirement('operationalAnalytics'), {
      inventoryCalendarVehicles,
      inventoryCalendarLocks,
      inventoryCalendarTransfers,
      shareAttributionRecords,
      shareViewLogs: shareAnalyticsViewLogs,
      inviteRewardLedgers,
      invitedActiveAccounts,
      attributedPaidOrders,
      attributedSuccessfulPayments
    }),
    createDomainSummary(getDomainRequirement('governance'), {
      staffApplications,
      approvalFlows,
      approvalFlowNodes,
      approvalFlowInstances,
      approvalFlowInstanceNodes,
      approvalFlowInstanceApprovals,
      auditLogs
    })
  ]

  return {
    orders,
    payments,
    fulfillmentTasks,
    accounts,
    domainsReady: domains.filter((domain) => domain.ready).length,
    domainsTotal: domains.length,
    totalRecords: domains.reduce((sum, domain) => sum + domain.total, 0),
    domains
  }
}
