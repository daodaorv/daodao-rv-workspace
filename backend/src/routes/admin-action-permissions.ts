import type { FastifyInstance } from 'fastify'
import { createHttpError, ensureAdminActionPermission } from './admin-helpers.js'

interface AdminActionRule {
  methods?: string[]
  pattern: RegExp
  actionCode: string
}

const adminActionRules: AdminActionRule[] = [
  { methods: ['GET'], pattern: /^\/v1\/system\/settings\/map\/client-config$/, actionCode: 'stores.view' },
  { pattern: /^\/v1\/rental-price-rules(?:\/.*)?$/, actionCode: 'vehicles.manage' },
  { pattern: /^\/v1\/value-fees(?:\/.*)?$/, actionCode: 'value-fees.view' },
  { pattern: /^\/v1\/brand-models(?:\/.*)?$/, actionCode: 'vehicles.manage' },
  { pattern: /^\/v1\/vehicles\/[^/]+\/costs(?:\/.*)?$/, actionCode: 'finance.view' },
  { pattern: /^\/v1\/system\/contract-templates(?:\/.*)?$/, actionCode: 'system.settings.manage' },
  { methods:['GET'], pattern:/^\/v1\/finance\/cooperation(?:\/.*)?$/, actionCode:'cooperation.finance.view' },
  { methods:['POST'], pattern:/^\/v1\/finance\/cooperation\/bills\/[^/]+\/adjustments\/[^/]+\/review$/, actionCode:'cooperation.finance.adjustment.review' },
  { methods:['POST'], pattern:/^\/v1\/finance\/cooperation\/bills\/[^/]+\/adjustments(?:\/proofs)?$/, actionCode:'cooperation.finance.adjustment.manage' },
  { methods:['POST'], pattern:/^\/v1\/finance\/cooperation\/bills\/[^/]+\/(?:requests\/[^/]+\/review|dispute)$/, actionCode:'cooperation.finance.review' },
  { pattern:/^\/v1\/finance\/cooperation(?:\/.*)?$/, actionCode:'cooperation.finance.manage' },
  { pattern: /^\/v1\/cooperation\/parking-services(?:\/.*)?$/, actionCode: 'cooperation.services.manage' },
  { pattern: /^\/v1\/cooperation\/(?:services(?:\/.*)?|service-options)$/, actionCode: 'cooperation.services.manage' },
  { pattern: /^\/v1\/cooperation\/partners(?:\/.*)?$/, actionCode: 'cooperation.partners.manage' },
  { pattern: /^\/v1\/cooperation\/service-executors(?:\/.*)?$/, actionCode: 'cooperation.partners.manage' },
  { pattern: /^\/v1\/cooperation\/service-inquiries(?:\/.*)?$/, actionCode: 'cooperation.services.manage' },
  { pattern: /^\/v1\/cooperation\/procurement-orders(?:\/.*)?$/, actionCode: 'cooperation.services.manage' },
  { pattern: /^\/v1\/cooperation\/my-procurement-orders(?:\/.*)?$/, actionCode: 'cooperation.inquiries.self' },
  { pattern: /^\/v1\/cooperation\/vehicle-operating-assignments(?:\/.*)?$/, actionCode: 'cooperation.partners.manage' },
  { methods: ['GET'], pattern: /^\/v1\/cooperation\/my-vehicles$/, actionCode: 'cooperation.vehicles.self' },
  { methods: ['GET'], pattern: /^\/v1\/cooperation\/vehicle-operating-assignments$/, actionCode: 'cooperation.partners.manage' },
  { pattern: /^\/v1\/service-catalog(?:\/.*)?$/, actionCode: 'cooperation.services.manage' },
  { pattern: /^\/v1\/cooperation\/rules(?:\/.*)?$/, actionCode: 'cooperation.rules.manage' },
  { pattern: /^\/v1\/commission(?:\/.*)?$/, actionCode: 'commission.manage' },
  { pattern: /^\/v1\/workbench$/, actionCode: 'dashboard.view' },
  { pattern: /^\/v1\/stores(?:\/.*)?$/, actionCode: 'stores.view' },
  { pattern: /^\/v1\/users(?:\/.*)?$/, actionCode: 'users.manage' },
  { pattern: /^\/v1\/vehicles(?:\/.*)?$/, actionCode: 'vehicles.manage' },
  { methods: ['GET'], pattern: /^\/v1\/orders$/, actionCode: 'orders.view' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/statuses$/, actionCode: 'orders.view' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/(?:archive|unarchive)$/, actionCode: 'orders.archive' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/[^/]+\/amount$/, actionCode: 'orders.amount.adjust' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/decision$/, actionCode: 'orders.decision.review' },
  { methods: ['PUT'], pattern: /^\/v1\/orders\/[^/]+\/fulfillment-assignment$/, actionCode: 'orders.decision.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/renewals\/[^/]+\/review$/, actionCode: 'orders.aftersale.renewals.review' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents$/, actionCode: 'orders.aftersale.incidents.handle' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/status$/, actionCode: 'orders.aftersale.incidents.handle' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/resolution$/, actionCode: 'orders.aftersale.resolutions.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/status$/, actionCode: 'orders.aftersale.resolutions.manage' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/claim-callback$/, actionCode: 'orders.aftersale.claim_callbacks.submit' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/production-claim-callback$/, actionCode: 'orders.aftersale.claim_callbacks.submit' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/expenses$/, actionCode: 'orders.aftersale.expenses.create' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/[^/]+\/assets(?:\/upload)?$/, actionCode: 'orders.aftersale.incidents.handle' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/resolutions\/[^/]+\/assets\/upload$/, actionCode: 'orders.aftersale.resolutions.manage' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/assets\/upload$/, actionCode: 'orders.aftersale.expenses.create' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/assets\/upload$/, actionCode: 'orders.aftersale.vendor_settlements.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/review$/, actionCode: 'orders.aftersale.expenses.review' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/tax-validation$/, actionCode: 'orders.aftersale.tax_invoices.validate' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/expenses\/[^/]+\/vendor-settlement$/, actionCode: 'orders.aftersale.vendor_settlements.create' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/status$/, actionCode: 'orders.aftersale.vendor_settlements.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/payment-proof$/, actionCode: 'orders.aftersale.vendor_payments.proof' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/payment-callback$/, actionCode: 'orders.aftersale.vendor_payments.callback' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/incidents\/vendor-settlements\/[^/]+\/production-payment-callback$/, actionCode: 'orders.aftersale.vendor_payments.callback' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/incidents\/reconciliation\/export$/, actionCode: 'orders.aftersale.reconciliation.export' },
  { pattern: /^\/v1\/orders\/(?:renewals|incidents)(?:\/.*)?$/, actionCode: 'orders.aftersale.view' },
  { methods: ['GET'], pattern: /^\/v1\/orders\/[^/]+$/, actionCode: 'orders.detail' },
  { methods: ['POST'], pattern: /^\/v1\/orders\/[^/]+\/cancel$/, actionCode: 'orders.detail' },
  { methods: ['DELETE'], pattern: /^\/v1\/orders\/[^/]+$/, actionCode: 'orders.detail' },
  { pattern: /^\/v1\/payments\/review$/, actionCode: 'payment.review' },
  { pattern: /^\/v1\/payments\/transfer-proof-assets\/[^/]+\/content$/, actionCode: 'payment.review' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/refunds$/, actionCode: 'finance.refunds.create' },
  { methods: ['PATCH'], pattern: /^\/v1\/finance\/refunds\/[^/]+\/review$/, actionCode: 'finance.refunds.review' },
  { methods: ['POST', 'PATCH'], pattern: /^\/v1\/finance\/guarantees(?:\/.*)?$/, actionCode: 'finance.guarantees.manage' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/invite-rewards\/[^/]+\/settle$/, actionCode: 'finance.invite_rewards.settle' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/channel-callback-jobs\/[^/]+\/retry$/, actionCode: 'finance.channel_callbacks.retry' },
  { methods: ['GET'], pattern: /^\/v1\/finance\/reconciliation\/export$/, actionCode: 'finance.reconciliation.export' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/reconciliation\/channel-diffs$/, actionCode: 'finance.reconciliation.export' },
  { methods: ['PATCH'], pattern: /^\/v1\/finance\/reconciliation\/channel-differences\/[^/]+\/review$/, actionCode: 'finance.reconciliation.export' },
  { methods: ['POST'], pattern: /^\/v1\/finance\/reconciliation\/channel-differences\/[^/]+\/adjustment$/, actionCode: 'finance.reconciliation.adjust' },
  { methods: ['GET'], pattern: /^\/v1\/finance\/reconciliation\/files\/[^/]+\/download$/, actionCode: 'finance.reconciliation.export' },
  { pattern: /^\/v1\/finance(?:\/.*)?$/, actionCode: 'finance.view' },
  { methods: ['POST'], pattern: /^\/v1\/wallet\/withdrawals\/[^/]+\/review$/, actionCode: 'wallet.withdrawals.review' },
  { methods: ['POST'], pattern: /^\/v1\/wallet\/withdrawals\/[^/]+\/transfer$/, actionCode: 'wallet.withdrawals.review' },
  { pattern: /^\/v1\/wallet\/withdrawals(?:\/.*)?$/, actionCode: 'wallet.withdrawals.view' },
  { pattern: /^\/v1\/fulfillment(?:\/.*)?$/, actionCode: 'fulfillment.dispatch' },
  { pattern: /^\/v1\/service-work-orders(?:\/.*)?$/, actionCode: 'fulfillment.dispatch' },
  { pattern: /^\/v1\/service-packages(?:\/.*)?$/, actionCode: 'fulfillment.dispatch' },
  { methods: ['GET'], pattern: /^\/v1\/supplier-settlements(?:\/.*)?$/, actionCode: 'finance.view' },
  { methods: ['POST', 'PATCH', 'PUT', 'DELETE'], pattern: /^\/v1\/supplier-settlements(?:\/.*)?$/, actionCode: 'finance.supplier_settlements.manage' },
  { methods: ['POST', 'PATCH', 'PUT', 'DELETE'], pattern: /^\/v1\/settlement-batches(?:\/.*)?$/, actionCode: 'finance.supplier_settlements.manage' },
  { pattern: /^\/v1\/settlement-batches(?:\/.*)?$/, actionCode: 'finance.view' },
  { pattern: /^\/v1\/sales-orders(?:\/.*)?$/, actionCode: 'finance.view' },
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
  { methods: ['GET'], pattern: /^\/v1\/mall\/(?:consignment-mandates|sell-applications)(?:\/.*)?$/, actionCode: 'mall.consignments.view' },
  { pattern: /^\/v1\/mall\/(?:consignment-mandates|sell-applications)(?:\/.*)?$/, actionCode: 'mall.consignments.manage' },
  { pattern: /^\/v1\/hosting\/static-parking(?:\/.*)?$/, actionCode: 'hosting.operations.manage' },
  { pattern: /^\/v1\/crowdfunding(?:\/.*)?$/, actionCode: 'crowdfunding.operations.manage' },
  { pattern: /^\/v1\/enterprise-bookings(?:\/.*)?$/, actionCode: 'enterprise.bookings.manage' },
  { pattern: /^\/v1\/campsites\/bookings$/, actionCode: 'campsite.bookings.view' },
  { pattern: /^\/v1\/campsites(?:\/.*)?$/, actionCode: 'campsite.resources.manage' },
  { pattern: /^\/v1\/tours\/bookings$/, actionCode: 'tour.bookings.view' },
  { pattern: /^\/v1\/tours(?:\/.*)?$/, actionCode: 'tour.resources.manage' },
  { methods: ['PATCH'], pattern: /^\/v1\/coupons\/[^/]+\/status$/, actionCode: 'coupon.templates.manage' },
  { pattern: /^\/v1\/coupons(?:\/.*)?$/, actionCode: 'coupon.templates.view' },
  { pattern: /^\/v1\/membership(?:\/.*)?$/, actionCode: 'membership.packages.manage' },
  { pattern: /^\/v1\/special-offers(?:\/.*)?$/, actionCode: 'special-offer.products.manage' },
  { pattern: /^\/v1\/marketing(?:\/.*)?$/, actionCode: 'marketing.share_invite.manage' },
  { pattern: /^\/v1\/notifications(?:\/.*)?$/, actionCode: 'notifications.manage' },
  { pattern: /^\/v1\/community\/posts(?:\/.*)?$/, actionCode: 'community.posts.review' },

  { pattern: /^\/v1\/community\/(?:topics|recommendations)(?:\/.*)?$/, actionCode: 'community.operations.manage' },
  { pattern: /^\/v1\/community\/(?:comments|reports)(?:\/.*)?$/, actionCode: 'community.reports.handle' },
  { pattern: /^\/v1\/content(?:\/.*)?$/, actionCode: 'content.page_decoration.manage' },
  { pattern: /^\/v1\/media-library(?:\/.*)?$/, actionCode: 'content.page_decoration.manage' },
  { pattern: /^\/v1\/help\/feedback(?:\/.*)?$/, actionCode: 'content.customer_service.manage' },
  { pattern: /^\/v1\/conversations(?:\/.*)?$/, actionCode: 'content.customer_service.manage' },
  { pattern: /^\/v1\/help(?:\/.*)?$/, actionCode: 'content.help_articles.manage' },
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
  if (normalizedMethod === 'POST' && /^\/v1\/mall\/consignment-mandates\/[^/]+\/status$/.test(normalizedPath) && (body as { status?: string } | undefined)?.status === 'authorized') return 'mall.consignments.review'
  if (/^\/v1\/electronic-contracts(?:\/.*)?$/.test(normalizedPath)) return 'system.settings.manage'
  const rule = adminActionRules.find((item) =>
    (!item.methods || item.methods.includes(normalizedMethod)) && item.pattern.test(normalizedPath)
  )

  return rule?.actionCode ?? null
}

export function registerAdminActionPermissionHook(app: FastifyInstance) {
  app.addHook('preHandler', async (request) => {
    await app.authenticate(request)

    const actionCode = resolveAdminActionCode(request.method, request.url, request.body)
    if (!actionCode) {
      throw createHttpError(403, 'admin action permission required')
    }

    await ensureAdminActionPermission(app, request, actionCode)
  })
}
