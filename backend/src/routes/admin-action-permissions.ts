import { ensureSalesAccess } from './sales-access.js'
import { channelDiffManage } from '../services/system-role-service.js'
import { parkingCustodyPermission } from '../services/static-parking-access.js'
import type { FastifyInstance } from 'fastify'
import { createHttpError, ensureAdminActionPermission } from './admin-helpers.js'

interface AdminActionRule {
  methods?: string[]
  pattern: RegExp
  actionCode: string
}

const adminActionRules: AdminActionRule[] = [
  { methods: ['POST'], pattern: /^\/v1\/finance\/service-refund-receipts\/[^/]+\/verify$/, actionCode: 'finance.service_refunds.verify' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/service-refund-receipts\/[^/]+$/, actionCode: 'finance.service_refunds.record' },
  { methods:['GET','POST'], pattern:/^\/v1\/handoff-services\/orders\/[^/]+\/extra-projects$/, actionCode:'handoff.orders.execute' },
  { methods:['POST'], pattern:/^\/v1\/handoff-services\/lines\/[^/]+\/(?:start|evidence\/upload|complete)$/, actionCode:'handoff.orders.execute' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-services\/(?:orders\/[^/]+\/finance|finance\/(?:orders|export))$/, actionCode: 'handoff.finance.view' },
  { methods: ['POST'], pattern: /^\/v1\/handoff-services\/lines\/[^/]+\/finance-movements$/, actionCode: 'handoff.finance.record' },
  { methods:['GET'], pattern:/^\/v1\/handoff-services\/discount-requests\/pending$/, actionCode:'handoff.discount.review' },
  { methods:['GET'], pattern:/^\/v1\/handoff-services\/lines\/[^/]+\/discount-requests$/, actionCode:'handoff.orders.view' },
  { methods:['POST'], pattern:/^\/v1\/handoff-services\/lines\/[^/]+\/discount-requests$/, actionCode:'handoff.discount.apply' },
  { pattern: /^\/v1\/handoff-services\/payer-discounts(?:\/[^/]+)?$/, actionCode: 'handoff.discounts.manage' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-services\/orders\/[^/]+\/parking-projects$/, actionCode: 'handoff.orders.execute' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-services\/(?:orders\/[^/]+\/parking|parking\/[^/]+\/quote)$/, actionCode: 'handoff.orders.view' },
  { methods: ['POST'], pattern: /^\/v1\/handoff-services\/(?:orders\/[^/]+\/parking-entry|parking\/[^/]+\/exit)$/, actionCode: 'handoff.orders.execute' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-services\/order-options$/, actionCode: 'handoff.orders.create' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-services\/orders(?:\/[^/]+)?$/, actionCode: 'handoff.orders.view' },
  { methods: ['POST'], pattern: /^\/v1\/handoff-services\/orders$/, actionCode: 'handoff.orders.create' },
  { methods: ['POST'], pattern: /^\/v1\/handoff-services\/orders\/[^/]+\/(?:cancel|correct-return)$/, actionCode: 'handoff.orders.create' },
  { methods: ['PATCH'], pattern: /^\/v1\/handoff-services\/orders\/[^/]+\/schedule$/, actionCode: 'handoff.orders.create' },
  { pattern: /^\/v1\/handoff-services\/projects(?:\/[^/]+)?$/, actionCode: 'handoff.catalog.manage' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-delegations$/, actionCode: 'rental.handoff.delegation.review' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-delegations\/[^/]+\/[^/]+\/evidence\/[^/]+$/, actionCode: 'rental.handoff.delegation.review' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-delegations\/[^/]+\/pending$/, actionCode: 'rental.handoff.delegation.review' },
  { methods: ['GET'], pattern: /^\/v1\/handoff-delegations\/[^/]+\/mine$/, actionCode: 'rental.handoff.delegation.request' },
  { methods: ['POST'], pattern: /^\/v1\/handoff-delegations\/[^/]+\/[^/]+\/review$/, actionCode: 'rental.handoff.delegation.review' },
  { methods: ['POST'], pattern: /^\/v1\/handoff-delegations\/[^/]+(?:\/evidence)?$/, actionCode: 'rental.handoff.delegation.request' },
  { pattern: /^\/v1\/commission(?:\/.*)?$/, actionCode: 'commission.manage' },
  { methods: ['GET'], pattern: /^\/v1\/finance\/cooperation(?:\/.*)?$/, actionCode: 'cooperation.finance.view' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/cooperation\/bills\/[^/]+\/adjustments\/[^/]+\/review$/, actionCode: 'cooperation.finance.adjustment.review' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/cooperation\/bills\/[^/]+\/adjustments(?:\/proofs)?$/, actionCode: 'cooperation.finance.adjustment.manage' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/cooperation\/bills\/[^/]+\/requests\/[^/]+\/review$/, actionCode: 'cooperation.finance.review' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/cooperation(?:\/.*)?$/, actionCode: 'cooperation.finance.manage' },
  { pattern: /^\/v1\/cooperation(?:\/.*)?$/, actionCode: 'cooperation.partners.manage' },
  { methods:['GET'], pattern:/^\/v1\/reception-channels(?:\/.*)?$/, actionCode:'content.reception_channels.view' },
  { methods:['POST'], pattern:/^\/v1\/reception-channels\/[^/]+\/(?:enable|disable)$/, actionCode:'content.reception_channels.activate' },
  { pattern:/^\/v1\/reception-channels(?:\/.*)?$/, actionCode:'content.reception_channels.edit' },
  { methods: ['POST'], pattern: /^\/v1\/holidays\/sync$/, actionCode: 'system.settings.manage' },
  { methods: ['GET'], pattern: /^\/v1\/system\/settings\/map\/client-config$/, actionCode: 'stores.view' },
  { methods: ['POST'], pattern: /^\/v1\/system\/settings\/map\/client-(?:failure|success)$/, actionCode: 'stores.view' },
  { pattern: /^\/v1\/vehicle-price-strategy(?:\/.*)?$/, actionCode: 'vehicles.manage' },
  { pattern: /^\/v1\/value-fees(?:\/.*)?$/, actionCode: 'value-fees.view' },
  { pattern: /^\/v1\/brand-models(?:\/.*)?$/, actionCode: 'vehicles.manage' },
  { pattern: /^\/v1\/vehicles\/[^/]+\/costs(?:\/.*)?$/, actionCode: 'finance.view' },
  { pattern: /^\/v1\/system\/contract-templates(?:\/.*)?$/, actionCode: 'system.settings.manage' },
  { pattern: /^\/v1\/workbench$/, actionCode: 'dashboard.view' },
  { pattern: /^\/v1\/stores(?:\/.*)?$/, actionCode: 'stores.view' },
  { methods: ['GET'], pattern: /^\/v1\/users\/[^/]+\/membership-summary$/, actionCode: 'membership.entitlements.view' },
  { pattern: /^\/v1\/users(?:\/.*)?$/, actionCode: 'users.manage' },
  { pattern: /^\/v1\/vehicles(?:\/.*)?$/, actionCode: 'vehicles.manage' },
  { pattern: /^\/v1\/vehicle-intakes(?:\/.*)?$/, actionCode: 'vehicles.manage' },
  { methods: ['GET'], pattern: /^\/v1\/orders$/, actionCode: 'orders.view' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/statuses$/, actionCode: 'orders.view' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/(?:archive|unarchive)$/, actionCode: 'orders.archive' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/[^/]+\/amount$/, actionCode: 'orders.amount.adjust' },
  { methods: ['GET','POST'], pattern: /^\/v1\/orders\/[^/]+\/return-receipt$/, actionCode: 'orders.decision.review' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/[^/]+\/return-charge-options$/, actionCode: 'orders.amount.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/return-charges$/, actionCode: 'orders.amount.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/return-charges\/[^/]+\/review$/, actionCode: 'orders.aftersale.expenses.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/additional-charges$/, actionCode: 'orders.amount.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/additional-charges\/[^/]+\/cancel$/, actionCode: 'orders.amount.adjust' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/[^/]+\/additional-charge-options$/, actionCode: 'orders.amount.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/delivery-additional-charges$/, actionCode: 'orders.amount.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/special-offer\/(?:wrong-return|transfer-complete)$/, actionCode: 'orders.amount.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/decision$/, actionCode: 'orders.decision.review' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/[^/]+\/vehicle-license-plate$/, actionCode: 'orders.decision.review' },
  { methods: ['PUT'], pattern: /^\/v1\/orders\/[^/]+\/(?:fulfillment-vehicle|in-use-vehicle)$/, actionCode: 'orders.decision.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/fulfillment-vehicle\/quote$/, actionCode: 'orders.decision.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/renewals\/[^/]+\/review$/, actionCode: 'orders.aftersale.renewals.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents$/, actionCode: 'orders.aftersale.incidents.handle' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/status$/, actionCode: 'orders.aftersale.incidents.handle' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/resolution$/, actionCode: 'orders.aftersale.resolutions.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/status$/, actionCode: 'orders.aftersale.resolutions.manage' },
  { methods: ['GET', 'POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/corrections$/, actionCode: 'orders.aftersale.resolutions.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/corrections\/[^/]+\/lines\/[^/]+\/review$/, actionCode: 'finance.refunds.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/corrections\/[^/]+\/lines\/[^/]+\/refresh$/, actionCode: 'finance.refunds.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/claim-callback$/, actionCode: 'orders.aftersale.claim_callbacks.submit' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/production-claim-callback$/, actionCode: 'orders.aftersale.claim_callbacks.submit' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/expenses$/, actionCode: 'orders.aftersale.expenses.create' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/assets(?:\/upload)?$/, actionCode: 'orders.aftersale.incidents.handle' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/assets\/upload$/, actionCode: 'orders.aftersale.resolutions.manage' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/assets\/upload$/, actionCode: 'orders.aftersale.expenses.create' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/review$/, actionCode: 'orders.aftersale.expenses.review' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/tax-validation$/, actionCode: 'orders.aftersale.tax_invoices.validate' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/vendor-settlement$/, actionCode: 'orders.aftersale.vendor_settlements.create' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/status$/, actionCode: 'orders.aftersale.vendor_settlements.manage' },
  { methods: ['POST','PATCH'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/(?:payment-proof|assets\/upload)$/, actionCode: 'orders.aftersale.vendor_payments.proof' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/(?:production-)?payment-callback$/, actionCode: 'orders.aftersale.vendor_payments.callback' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/incidents\/reconciliation\/export$/, actionCode: 'orders.aftersale.reconciliation.export' },
  { pattern: /^\/v1\/orders\/(?:renewals|incidents)(?:\/.*)?$/, actionCode: 'orders.aftersale.view' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/[^/]+$/, actionCode: 'orders.detail' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/cancel$/, actionCode: 'orders.detail' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/cancellation\/reject$/, actionCode: 'orders.detail' },
  { methods: ['DELETE'], pattern: /^\/v1\/orders\/[^/]+$/, actionCode: 'orders.detail' },
  { pattern: /^\/v1\/payments\/review$/, actionCode: 'payment.review' },
  { pattern: /^\/v1\/payments\/transfer-proof-assets\/[^/]+\/content$/, actionCode: 'payment.review' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/refunds$/, actionCode: 'finance.refunds.create' },
  { methods: ['PATCH'], pattern: /^\/v1\/finance\/refunds\/[^/]+\/review$/, actionCode: 'finance.refunds.review' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/refunds\/[^/]+\/query$/, actionCode: 'finance.refunds.review' },
  { methods: ['PATCH'], pattern: /^\/v1\/finance\/guarantees\/[^/]+\/refunds\/[^/]+\/review$/, actionCode: 'finance.guarantees.manage' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/guarantees\/[^/]+\/refunds\/[^/]+\/refresh$/, actionCode: 'finance.guarantees.manage' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/invite-rewards\/[^/]+\/settle$/, actionCode: 'finance.invite_rewards.settle' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/channel-callback-jobs\/[^/]+\/retry$/, actionCode: 'finance.channel_callbacks.retry' },
  { methods: ['GET'], pattern: /^\/v1\/finance\/reconciliation\/export$/, actionCode: 'finance.reconciliation.export' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/reconciliation\/channel-diffs$/, actionCode: channelDiffManage },
  { methods: ['PATCH'], pattern: /^\/v1\/finance\/reconciliation\/channel-differences\/[^/]+\/review$/, actionCode: channelDiffManage },
  { methods: ['POST'], pattern: /^\/v1\/finance\/reconciliation\/channel-differences\/[^/]+\/adjustment$/, actionCode: 'finance.reconciliation.adjust' },
  { methods: ['GET'], pattern: /^\/v1\/finance\/reconciliation\/files\/[^/]+\/download$/, actionCode: 'finance.reconciliation.export' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/wallet\/(?:recharges|reversals)$/, actionCode: 'finance.wallet.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/invite-reward-recoveries\/[^/]+\/recover$/, actionCode: 'finance.invite_rewards.settle' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/wallet-recharge-campaigns$/, actionCode: 'finance.wallet_campaigns.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/finance\/wallet-recharge-campaigns\/[^/]+\/status$/, actionCode: 'finance.wallet_campaigns.manage' },
  { pattern: /^\/v1\/finance(?:\/.*)?$/, actionCode: 'finance.view' },
  { methods: ['POST'], pattern: /^\/v1\/wallet\/withdrawals\/[^/]+\/review$/, actionCode: 'wallet.withdrawals.review' },
  { methods: ['POST'], pattern: /^\/v1\/wallet\/withdrawals\/[^/]+\/transfer$/, actionCode: 'wallet.withdrawals.review' },
  { pattern: /^\/v1\/wallet\/withdrawals(?:\/.*)?$/, actionCode: 'wallet.withdrawals.view' },
  { pattern: /^\/v1\/fulfillment(?:\/.*)?$/, actionCode: 'fulfillment.dispatch' },
  { pattern: /^\/v1\/service-work-orders(?:\/.*)?$/, actionCode: 'fulfillment.dispatch' },
  { pattern: /^\/v1\/service-packages(?:\/.*)?$/, actionCode: 'fulfillment.dispatch' },
  { methods: ['GET'], pattern: /^\/v1\/sales-orders(?:\/[^/]+)?$/, actionCode: 'sales_orders.view' },
  { methods: ['POST'], pattern: /^\/v1\/sales-orders(?:\/[^/]+\/(?:status|reserve|vehicle|transfer-evidence(?:\/upload)?|delivery))?$/, actionCode: 'sales_orders.manage' },
  { methods: ['POST'], pattern: /^\/v1\/sales-orders\/[^/]+\/payment$/, actionCode: 'sales_orders.payment' },
  { methods: ['POST'], pattern: /^\/v1\/sales-orders\/[^/]+\/refund$/, actionCode: 'sales_orders.refund' },
  { methods: ['POST'], pattern: /^\/v1\/sales-orders\/[^/]+\/complete$/, actionCode: 'sales_orders.complete' },
  { methods: ['GET'], pattern: /^\/v1\/mall\/listings\/options$/, actionCode: 'mall.listings.edit' },
  { methods: ['GET'], pattern: /^\/v1\/mall\/listings(?:\/.*)?$/, actionCode: 'mall.listings.view' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/listings\/[^/]+\/revisions\/[^/]+\/review$/, actionCode: 'mall.listings.review' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/listings\/[^/]+\/publish$/, actionCode: 'mall.listings.publish' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/listings\/[^/]+\/status$/, actionCode: 'mall.listings.view' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/listings(?:\/[^/]+\/(?:revisions|quotes))?$/, actionCode: 'mall.listings.edit' },
  { methods: ['PATCH'], pattern: /^\/v1\/mall\/listings\/[^/]+$/, actionCode: 'mall.listings.edit' },
  { pattern: /^\/v1\/mall\/leads(?:\/.*)?$/, actionCode: 'mall.leads.manage' },
  { pattern: /^\/v1\/mall\/viewing-appointments(?:\/.*)?$/, actionCode: 'mall.appointments.manage' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/consignment-mandates\/[^/]+\/settlement$/, actionCode: 'mall.settlements.submit' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/consignment-mandates\/[^/]+\/settlement\/review$/, actionCode: 'mall.settlements.review' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/consignment-mandates\/[^/]+\/settlement\/payment-(?:evidence\/upload|record)$/, actionCode: 'mall.settlements.payment-record' },
  { methods: ['GET'], pattern: /^\/v1\/mall\/consignment-mandates\/[^/]+\/signed-contracts$/, actionCode: 'mall.consignments.review' },
  { methods: ['POST'], pattern: /^\/v1\/mall\/consignment-mandates\/[^/]+\/authorization-asset$/, actionCode: 'mall.consignments.review' },
  { methods: ['GET'], pattern: /^\/v1\/mall\/(?:consignment-mandates|sell-applications)(?:\/.*)?$/, actionCode: 'mall.consignments.view' },
  { pattern: /^\/v1\/mall\/(?:consignment-mandates|sell-applications)(?:\/.*)?$/, actionCode: 'mall.consignments.manage' },
  { methods: ['GET'], pattern: /^\/v1\/hosting\/static-parking\/workbench(?:\/vehicles)?$/, actionCode: parkingCustodyPermission },
  { pattern: /^\/v1\/hosting\/static-parking\/[^/]+\/(?:intake|media(?:\/[^/]+)?|records(?:\/[^/]+\/updates)?)$/, actionCode: parkingCustodyPermission },
  { pattern: /^\/v1\/hosting\/static-parking(?:\/.*)?$/, actionCode: 'hosting.operations.manage' },
  { methods: ['POST'], pattern: /^\/v1\/enterprise-master-orders\/[^/]+\/guarantees$/, actionCode: 'enterprise.guarantees.create' },
  { methods: ['POST'], pattern: /^\/v1\/enterprise-guarantees\/[^/]+\/pay-wallet$/, actionCode: 'enterprise.guarantees.pay' },
  { methods: ['POST'], pattern: /^\/v1\/enterprise-guarantees\/[^/]+\/review$/, actionCode: 'enterprise.guarantees.review' },
  { methods: ['POST'], pattern: /^\/v1\/enterprise-guarantees\/[^/]+\/deduct$/, actionCode: 'enterprise.guarantees.deduct' },
  { methods: ['POST'], pattern: /^\/v1\/enterprise-guarantees\/[^/]+\/settle$/, actionCode: 'enterprise.guarantees.settle' },
  { methods: ['GET'], pattern: /^\/v1\/enterprise-transfer-proofs(?:\/[^/]+\/assets\/[^/]+\/content)?$/, actionCode: 'payment.review' },
  { methods: ['POST'], pattern: /^\/v1\/enterprise-transfer-proofs\/[^/]+\/review$/, actionCode: 'payment.review' },
  { methods: ['POST'], pattern: /^\/v1\/enterprise-sub-orders\/[^/]+\/requote$/, actionCode: 'enterprise.bookings.manage' },
  { pattern: /^\/v1\/enterprise-bookings(?:\/.*)?$/, actionCode: 'enterprise.bookings.manage' },
  { methods: ['GET'], pattern: /^\/v1\/enterprise-master-orders(?:\/[^/]+)?$/, actionCode: 'enterprise.bookings.manage' },
  { pattern: /^\/v1\/campsites\/bookings\/[^/]+\/status$/, actionCode: 'campsite.bookings.operate' },
  { pattern: /^\/v1\/campsites\/(?:bookings|booking-options)$/, actionCode: 'campsite.bookings.view' },
  { pattern: /^\/v1\/campsites(?:\/.*)?$/, actionCode: 'campsite.resources.manage' },
  { pattern: /^\/v1\/tours\/bookings$/, actionCode: 'tour.bookings.view' },
  { pattern: /^\/v1\/tours(?:\/.*)?$/, actionCode: 'tour.resources.manage' },
  { methods: ['POST'], pattern: /^\/v1\/coupons(?:\/[^/]+\/copy)?$/, actionCode: 'coupon.templates.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/coupons\/[^/]+\/status$/, actionCode: 'coupon.templates.manage' },
  { pattern: /^\/v1\/coupons(?:\/.*)?$/, actionCode: 'coupon.templates.view' },
  { methods: ['GET'], pattern: /^\/v1\/membership\/(?:packages|benefits|orders|refunds|growth-ledgers)$/, actionCode: 'membership.view' },
  { methods: ['GET'], pattern: /^\/v1\/membership\/user-entitlements$/, actionCode: 'membership.entitlements.view' },
  { methods: ['POST'], pattern: /^\/v1\/membership\/packages$/, actionCode: 'membership.packages.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/membership\/packages\/[^/]+$/, actionCode: 'membership.packages.manage' },
  { methods: ['POST'], pattern: /^\/v1\/membership\/benefits$/, actionCode: 'membership.benefits.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/membership\/benefits\/[^/]+$/, actionCode: 'membership.benefits.manage' },
  { methods: ['POST'], pattern: /^\/v1\/membership\/entitlements\/[^/]+\/consume$/, actionCode: 'membership.entitlements.consume' },
  { methods: ['POST'], pattern: /^\/v1\/membership\/entitlements\/[^/]+\/freeze$/, actionCode: 'membership.entitlements.freeze' },
  { methods: ['POST'], pattern: /^\/v1\/membership\/entitlements\/[^/]+\/revoke$/, actionCode: 'membership.entitlements.revoke' },
  { methods: ['POST'], pattern: /^\/v1\/membership\/refunds$/, actionCode: 'membership.refunds.create' },
  { methods: ['PATCH'], pattern: /^\/v1\/membership\/refunds\/[^/]+\/review$/, actionCode: 'membership.refunds.review' },
  { methods: ['POST'], pattern: /^\/v1\/membership\/growth-ledgers\/adjust$/, actionCode: 'membership.growth.adjust' },
  { pattern: /^\/v1\/special-offers(?:\/.*)?$/, actionCode: 'special-offer.products.manage' },
  { pattern: /^\/v1\/marketing(?:\/.*)?$/, actionCode: 'marketing.share_invite.manage' },
  { pattern: /^\/v1\/notifications(?:\/.*)?$/, actionCode: 'notifications.manage' },
  { methods: ['GET'], pattern: /^\/v1\/ratings$/, actionCode: 'content.ratings.review' },
  { methods: ['PATCH'], pattern: /^\/v1\/ratings\/[^/]+\/(?:review|reply)$/, actionCode: 'content.ratings.review' },
  { pattern: /^\/v1\/community\/posts(?:\/.*)?$/, actionCode: 'community.posts.review' },

  { pattern: /^\/v1\/community\/(?:topics|recommendations)(?:\/.*)?$/, actionCode: 'community.operations.manage' },
  { pattern: /^\/v1\/community\/(?:comments|reports)(?:\/.*)?$/, actionCode: 'community.reports.handle' },
  { pattern: /^\/v1\/content(?:\/.*)?$/, actionCode: 'content.page_decoration.manage' },
  { methods: ['POST'], pattern: /^\/v1\/media-library\/oss\/test-connection$/, actionCode: 'system.settings.manage' },
  { pattern: /^\/v1\/media-library(?:\/.*)?$/, actionCode: 'content.page_decoration.manage' },
  { pattern: /^\/v1\/help\/feedback(?:\/.*)?$/, actionCode: 'content.customer_service.manage' },
  { pattern: /^\/v1\/conversations(?:\/.*)?$/, actionCode: 'content.customer_service.manage' },
  { pattern: /^\/v1\/help(?:\/.*)?$/, actionCode: 'content.help_articles.manage' },
  { pattern: /^\/v1\/hosting\/cost-charges(?:\/.*)?$/, actionCode: 'finance.hosting_cost.collect' },
  { pattern: /^\/v1\/hosting\/(?:bindings\/[^/]+\/cost-charges|cost-operations(?:\/.*)?)$/, actionCode: 'hosting.cost.manage' },
  { pattern: /^\/v1\/hosting\/bindings\/[^/]+\/(?:income-payout-pause|terminate)$/, actionCode: 'hosting.operations.manage' },
  { pattern: /^\/v1\/hosting\/purchase-applications(?:\/.*)?$/, actionCode: 'hosting.purchase.review' },
  { pattern: /^\/v1\/hosting\/owner-car-applications(?:\/.*)?$/, actionCode: 'hosting.owner_car.review' },
  { pattern: /^\/v1\/hosting\/(?:vehicle-bindings|income-ledger)(?:\/.*)?$/, actionCode: 'hosting.operations.manage' },
  { pattern: /^\/v1\/system\/accounts(?:\/.*)?$/, actionCode: 'system.accounts.manage' },
  { pattern: /^\/v1\/system\/account-invitations(?:\/.*)?$/, actionCode: 'system.accounts.manage' },
  { pattern: /^\/v1\/system\/test-data(?:\/.*)?$/, actionCode: 'system.settings.manage' },
  { pattern: /^\/v1\/system\/settings(?:\/.*)?$/, actionCode: 'system.settings.manage' },
  { pattern: /^\/v1\/system\/roles(?:\/.*)?$/, actionCode: 'system.roles.manage' },
  { pattern: /^\/v1\/system\/audit-logs(?:\/.*)?$/, actionCode: 'system.audit.view' }
]

function normalizeAdminPath(rawUrl: string) {
  const path = rawUrl.split('?')[0]?.replace(/\/+$/, '') || '/'
  return path.replace(/^\/api\/admin(?=\/)/, '') || '/'
}

export function resolveAdminActionCode(method: string, rawUrl: string, body?: unknown) {
  const normalizedMethod = method.toUpperCase()
  const normalizedPath = normalizeAdminPath(rawUrl)
  if (normalizedMethod === 'POST' && /^\/v1\/handoff-services\/discount-requests\/[^/]+\/decision$/.test(normalizedPath)) {
    return (body as {action?:string} | undefined)?.action === 'withdraw' ? 'handoff.discount.apply' : 'handoff.discount.review'
  }
  if (normalizedMethod === 'POST' && /^\/v1\/mall\/consignment-mandates\/[^/]+\/status$/.test(normalizedPath) && (body as { status?: string } | undefined)?.status === 'authorized') return 'mall.consignments.review'
  if (/^\/v1\/electronic-contracts(?:\/.*)?$/.test(normalizedPath)) return 'system.settings.manage'
  if (normalizedMethod === 'POST' && /^\/v1\/orders\/incidents\/expenses\/[^/]+\/assets\/upload$/.test(normalizedPath) && new URLSearchParams(rawUrl.split('?')[1]).get('purpose') === 'evidence') return 'orders.aftersale.tax_invoices.validate'
  const rule = adminActionRules.find((item) =>
    (!item.methods || item.methods.includes(normalizedMethod)) && item.pattern.test(normalizedPath)
  )

  return rule?.actionCode ?? null
}

export function registerAdminActionPermissionHook(app: FastifyInstance) {
  app.addHook('preHandler', async (request) => {
    // This exact route authenticates and checks staff identity itself, with no administrative action.
    if (request.routeOptions.url === '/api/admin/v1/agreements/me') return
    await app.authenticate(request)

    if (request.method === 'GET' && /^\/v1\/media-library\/(folders|assets)$/.test(normalizeAdminPath(request.url)) && (request.query as { selectable?: unknown })?.selectable === 'true') {
      // The picker routes check their own allowlist of business permissions.
      return
    }

    // 两个只读回单入口在路由内核对录入或核验专权及平台范围。
    if (request.method === 'GET' && ['/api/admin/v1/finance/service-refund-receipts', '/api/admin/v1/finance/service-refund-receipts/:id/content'].includes(request.routeOptions.url ?? '')) return
    let actionCode = resolveAdminActionCode(request.method, request.url, request.body)
    const acceptance = /^\/v1\/fulfillment\/tasks\/[^/]+\/acceptance(?:\/|$)/.test(normalizeAdminPath(request.url))
    if (acceptance && actionCode === 'fulfillment.dispatch') {
      const path = normalizeAdminPath(request.url)
      if (/\/acceptance\/delegations\/[^/]+(?:\/sign)?$/.test(path)) {
        actionCode = 'rental.handoff.delegation.request'
      } else {
        const { id } = request.params as { id: string }
        const task = await app.prisma.fulfillmentTask.findUnique({ where: { id }, select: { taskType: true, orderId: true, cooperationServiceId: true, intake: { select: { id: true } } } })
        if (task?.intake) actionCode = 'vehicles.manage'
        else if (task?.orderId && !task.cooperationServiceId && ['pickup', 'return'].includes(task.taskType)) actionCode = 'rental.handoff.operate'
      }
    }
    if (!actionCode) {
      throw createHttpError(403, 'admin action permission required')
    }

    if (actionCode.startsWith('sales_orders.')) return ensureSalesAccess(app, request, actionCode)
    await ensureAdminActionPermission(app, request, actionCode)
  })
}
