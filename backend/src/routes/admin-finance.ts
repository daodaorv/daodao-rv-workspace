import type { FastifyInstance } from 'fastify'
import { registerFinanceGetV1FinanceOperatingReportRoute } from './finance/operating-report.js'
import { registerFinanceGetV1FinancePaymentsRoute, registerFinanceGetV1FinancePaymentsByIdOrNoRoute } from './finance/payments.js'
import { registerFinanceGetV1FinanceRefundsRoute, registerFinancePostV1FinanceRefundsRoute, registerFinancePatchV1FinanceRefundsByIdReviewRoute, registerFinancePostV1FinanceRefundsByIdQueryRoute } from './finance/refunds.js'
import { registerFinanceGuaranteeRoutes } from './finance/guarantees.js'
import { registerFinanceGetV1FinanceInviteRewardsRoute, registerFinancePostV1FinanceInviteRewardsByIdSettleRoute, registerFinanceGetV1FinanceInviteRewardRecoveriesRoute, registerFinancePostV1FinanceInviteRewardRecoveriesByIdRecoverRoute } from './finance/invite-rewards.js'
import { registerFinanceGetV1FinanceWalletTransactionsRoute } from './finance/wallet-transactions.js'
import { registerFinanceWalletAdjustmentRoutes } from './finance/wallet-adjustments.js'
import { registerOpsReconciliationHistory, registerFinanceGetV1FinanceReconciliationExportRoute, registerFinancePostV1FinanceReconciliationChannelDiffsRoute, registerFinancePatchV1FinanceReconciliationChannelDifferencesByIdReviewRoute, registerFinancePostV1FinanceReconciliationChannelDifferencesByIdAdjustmentRoute, registerFinanceGetV1FinanceReconciliationFilesByIdDownloadRoute } from './finance/reconciliation.js'
import { registerFinancePostV1FinanceChannelCallbackJobsByIdRetryRoute } from './finance/channel-callbacks.js'
import { registerRechargeCampaignRoutes } from './finance/recharge-campaigns.js'

export async function registerAdminFinanceRoutes(app: FastifyInstance) {
  registerFinanceGetV1FinanceOperatingReportRoute(app)
  registerFinanceGetV1FinancePaymentsRoute(app)
  registerFinanceGetV1FinancePaymentsByIdOrNoRoute(app)
  registerFinanceGetV1FinanceRefundsRoute(app)
  registerFinanceGuaranteeRoutes(app)
  registerFinanceGetV1FinanceInviteRewardsRoute(app)
  registerFinancePostV1FinanceRefundsRoute(app)
  registerFinancePostV1FinanceInviteRewardsByIdSettleRoute(app)
  registerFinancePatchV1FinanceRefundsByIdReviewRoute(app)
  registerFinancePostV1FinanceRefundsByIdQueryRoute(app)
  registerFinanceGetV1FinanceInviteRewardRecoveriesRoute(app)
  registerFinancePostV1FinanceInviteRewardRecoveriesByIdRecoverRoute(app)
  registerFinanceGetV1FinanceWalletTransactionsRoute(app)
  registerFinanceWalletAdjustmentRoutes(app)
  registerFinanceGetV1FinanceReconciliationExportRoute(app)
  registerFinancePostV1FinanceReconciliationChannelDiffsRoute(app)
  registerFinancePatchV1FinanceReconciliationChannelDifferencesByIdReviewRoute(app)
  registerFinancePostV1FinanceReconciliationChannelDifferencesByIdAdjustmentRoute(app)
  registerFinanceGetV1FinanceReconciliationFilesByIdDownloadRoute(app)
  registerFinancePostV1FinanceChannelCallbackJobsByIdRetryRoute(app)
  registerRechargeCampaignRoutes(app)
}

export function registerOpsFinanceCenter(app: FastifyInstance) {
  registerRechargeCampaignRoutes(app, true)
  registerOpsReconciliationHistory(app)
  registerFinanceGetV1FinancePaymentsRoute(app, true)
  registerFinanceGetV1FinancePaymentsByIdOrNoRoute(app, true)
  registerFinanceGetV1FinanceWalletTransactionsRoute(app, true)
  registerFinanceGetV1FinanceOperatingReportRoute(app, true)
  registerFinanceGetV1FinanceInviteRewardsRoute(app, true)
  registerFinancePostV1FinanceInviteRewardsByIdSettleRoute(app, true)
  registerFinanceGetV1FinanceInviteRewardRecoveriesRoute(app, true)
  registerFinancePostV1FinanceInviteRewardRecoveriesByIdRecoverRoute(app, true)
  registerFinanceGetV1FinanceReconciliationExportRoute(app, true)
  registerFinancePostV1FinanceReconciliationChannelDiffsRoute(app, true)
  registerFinancePatchV1FinanceReconciliationChannelDifferencesByIdReviewRoute(app, true)
  registerFinancePostV1FinanceReconciliationChannelDifferencesByIdAdjustmentRoute(app, true)
  registerFinanceGetV1FinanceReconciliationFilesByIdDownloadRoute(app, true)
  registerFinanceWalletAdjustmentRoutes(app, true)
  registerFinanceGuaranteeRoutes(app, true)
}
