import type { FastifyInstance } from 'fastify'
import { registerFinanceGetV1FinanceOperatingReportRoute } from './finance/operating-report.js'
import { registerFinanceGetV1FinancePaymentsRoute, registerFinanceGetV1FinancePaymentsByIdOrNoRoute } from './finance/payments.js'
import { registerFinanceGetV1FinanceRefundsRoute, registerFinancePostV1FinanceRefundsRoute, registerFinancePatchV1FinanceRefundsByIdReviewRoute, registerFinancePostV1FinanceRefundsByIdQueryRoute } from './finance/refunds.js'
import { registerFinanceGuaranteeRoutes } from './finance/guarantees.js'
import { registerFinanceGetV1FinanceInviteRewardsRoute, registerFinancePostV1FinanceInviteRewardsByIdSettleRoute, registerFinanceGetV1FinanceInviteRewardRecoveriesRoute, registerFinancePostV1FinanceInviteRewardRecoveriesByIdRecoverRoute } from './finance/invite-rewards.js'
import { registerFinanceGetV1FinanceWalletTransactionsRoute } from './finance/wallet-transactions.js'
import { registerFinanceWalletAdjustmentRoutes } from './finance/wallet-adjustments.js'
import { registerFinanceGetV1FinanceReconciliationExportRoute, registerFinancePostV1FinanceReconciliationChannelDiffsRoute, registerFinancePatchV1FinanceReconciliationChannelDifferencesByIdReviewRoute, registerFinancePostV1FinanceReconciliationChannelDifferencesByIdAdjustmentRoute, registerFinanceGetV1FinanceReconciliationFilesByIdDownloadRoute } from './finance/reconciliation.js'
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
