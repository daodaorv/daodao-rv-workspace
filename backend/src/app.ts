import { registerVehicleIntakeRoutes, registerCustomerIntakeRoutes } from './routes/vehicle-intakes.js'
import { registerAftersaleGetV1OrdersIncidentsVendorSettlementsRoute, registerAftersalePostV1OrdersIncidentsExpensesByIdVendorSettlementRoute, registerAftersalePatchV1OrdersIncidentsVendorSettlementsByIdPaymentProofRoute, registerAftersalePatchV1OrdersIncidentsVendorSettlementsByIdStatusRoute } from './routes/aftersale/vendor-settlements.js'
import { registerAftersaleGetV1OrdersIncidentsExpensesRoute, registerAftersalePostV1OrdersIncidentsByIdExpensesRoute, registerAftersalePatchV1OrdersIncidentsExpensesByIdReviewRoute, registerAftersalePatchV1OrdersIncidentsExpensesByIdTaxValidationRoute } from './routes/aftersale/expenses.js'
import { registerAftersaleGetV1OrdersIncidentsReconciliationExportRoute } from './routes/aftersale/reconciliation.js'
import { registerAftersaleGetV1OrdersIncidentsRoute, registerAftersalePostV1OrdersIncidentsRoute } from './routes/aftersale/incidents.js'
import { registerAftersaleGetV1OrdersRenewalsRoute, registerAftersalePostV1OrdersRenewalsByIdReviewRoute } from './routes/aftersale/renewals.js'
import { registerAftersalePatchV1OrdersIncidentsResolutionsByIdStatusRoute, registerAftersalePostV1OrdersIncidentsByIdResolutionRoute } from './routes/aftersale/resolutions.js'
import { registerFinanceGetV1FinanceRefundsRoute, registerFinancePatchV1FinanceRefundsByIdReviewRoute, registerFinancePostV1FinanceRefundsByIdQueryRoute, registerFinancePostV1FinanceRefundsRoute, registerMobileFinanceRefundCapabilitiesRoute } from './routes/finance/refunds.js'
import { consentDraftEnabled, registerAgreementConsents } from './routes/agreement-consents.js'
import { registerPublishedAgreementRoutes } from './routes/published-agreements.js'
import { registerPaymentNotifications } from './routes/payment-notifications.js'
import { isPublicUploadPath } from './lib/public-upload-policy.js'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import Fastify from 'fastify'
import type { FastifyInstance, FastifyPluginAsync } from 'fastify'
import cors from '@fastify/cors'
import rateLimit from '@fastify/rate-limit'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import { getConfig } from './config.js'
import authPlugin from './plugins/auth.js'
import prismaPlugin from './plugins/prisma.js'
import responsePlugin from './plugins/response.js'
import { registerAdminActionPermissionHook } from './routes/admin-action-permissions.js'
import { registerAdminCampsiteRoutes } from './routes/campsites.js'
import { registerAdminCommunityRoutes, registerOpsCommunityRoutes } from './routes/admin-community.js'
import { registerAdminRatingRoutes, registerOpsRatingRoutes } from './routes/admin-ratings.js'
import { registerAdminContentRoutes, registerOpsContentRoutes } from './routes/admin-content.js'
import { registerOpsOssSettings } from './routes/ops-oss-settings.js'
import { registerAdminMediaLibraryRoutes } from './routes/admin-media-library.js'
import { registerAdminCouponRoutes, registerOpsCouponRoutes } from './routes/admin-coupons.js'
import { registerAdminEnterpriseBookingRoutes, registerOpsEnterpriseBookingManagement } from './routes/admin-enterprise-bookings.js'
import { registerAdminSalesOrderRoutes, registerOpsSalesOrderRoutes } from './routes/admin-sales-orders.js'
import { registerAdminMallRoutes } from './routes/admin-mall.js'
import { registerServiceRefundReceipts } from './routes/service-refund-receipts.js'
import { registerAdminServiceWorkOrderRoutes } from './routes/admin-service-work-orders.js'
import { registerOpsServiceWorkOrderRoutes } from './routes/ops-service-work-orders.js'
import { registerOpsMallRoutes } from './routes/ops-mall.js'
import { registerOpsEnterpriseOrders } from './routes/ops-enterprise-orders.js'
import { registerAdminFinanceRoutes, registerOpsFinanceCenter } from './routes/admin-finance.js'
import { registerAdminHelpRoutes, registerOpsHelpRoutes } from './routes/admin-help.js'
import { registerAdminReceptionChannels, registerOpsReceptionChannels } from './routes/admin-reception-channels.js'
import { registerCustomerReception } from './routes/v1/reception.js'
import { registerAdminConversationRoutes } from './routes/admin-conversations.js'
import { registerWechatCustomerMessageRoutes } from './routes/wechat-customer-message.js'
import { registerAdminMarketingShareInviteRoutes } from './routes/admin-marketing-share-invite.js'
import { registerAdminMembershipRoutes, registerOpsMembershipRoutes } from './routes/admin-membership.js'
import { registerAdminNotificationRoutes, registerOpsNotificationRoutes } from './routes/admin-notifications.js'
import { registerAdminSpecialOfferRoutes } from './routes/admin-special-offers.js'
import { registerAdminSystemRoutes, registerOpsSystemRoutes } from './routes/admin-system.js'
import { registerAdminHolidayRoutes } from './routes/admin-holidays.js'
import { registerContractTemplateRoutes } from './routes/contract-template-management.js'
import { registerJunziqianReadinessRoutes } from './routes/junziqian-readiness.js'
import { registerElectronicContractAdminRoutes, registerElectronicContractUserRoutes, registerElectronicContractCallback, registerElectronicContractOpsRoutes } from './routes/electronic-contracts.js'
import { registerAdminOrderRoutes, registerOpsInventoryDecisionRoute, registerOpsVehicleChangeRoutes } from './routes/admin-orders.js'
import { registerAdminOrderVehiclePlateRoutes } from './routes/admin-order-vehicle-plate.js'
import { registerAdminOrderAftersaleRoutes } from './routes/admin-order-aftersale.js'
import { registerAdminStoreRoutes, registerOpsStoreDirectory } from './routes/admin-stores.js'
import { registerAdminUserRoutes, registerUserDirectory } from './routes/admin-users.js'
import { registerRentalReconciliationRoutes } from './routes/rental-reconciliation.js'
import { registerAdminCommissionRoutes } from './routes/admin-commission.js'
import { registerAdminVehicleRoutes } from './routes/admin-vehicles.js'
import { registerAdminBrandModelRoutes } from './routes/admin-brand-models.js'
import { registerAdminVehicleCostRoutes } from './routes/admin-vehicle-costs.js'
import { registerAdminRentalPricingRoutes } from './routes/admin-rental-pricing.js'
import { registerHandoffExtras } from './routes/handoff-extras.js'
import { registerHandoffExecution } from './routes/handoff-execution.js'
import { registerHandoffReturnCorrection, registerHandoffOrderRoutes } from './routes/handoff-orders.js'
import { registerPartnerHandoffRoutes } from './routes/v1/partner-handoff-services.js'
import { registerHandoffFinanceRoutes } from './routes/handoff-finance.js'
import { registerHandoffParkingRoutes } from './routes/handoff-parking.js'
import { registerHandoffProjectRoutes } from './routes/handoff-projects.js'
import { registerHandoffDiscountRequests } from './routes/handoff-discount-requests.js'
import { registerAdminValueFeeRoutes } from './routes/admin-value-fees.js'
import { registerIntakeSourceOwnerRoute, registerOpsVehicleLibraryRoutes } from './routes/ops-vehicle-library.js'
import { registerOpsVehicleLockRoutes } from './routes/ops-vehicle-locks.js'
import { registerOpsVehicleOperationRoutes } from './routes/ops-vehicle-operations.js'
import { registerOpsValueFeeRoutes } from './routes/ops-value-fees.js'
import { registerHealthRoutes } from './routes/health.js'
import { registerCustomerAcceptanceRoutes } from './routes/vehicle-acceptance.js'
import { registerCooperationManagementRoutes } from './routes/cooperation-management.js'
import { registerCooperationAccountBindingRoutes } from './routes/cooperation-account-bindings.js'
import { registerCooperationFinanceRoutes } from './routes/cooperation-finance.js'
import { registerCooperationServiceOrderRoutes } from './routes/cooperation-service-orders.js'
import { registerCooperationParkingRoutes } from './routes/cooperation-parking.js'
import { registerCooperationPartnerPortalLogin } from './services/cooperation-partner-portal-auth.js'
import { registerCooperationPartnerServiceRoutes } from './routes/v1/cooperation-partner-services.js'
import { registerAdminHostingOwnerCarApplicationRoutes } from './routes/hosting-owner-car-applications.js'
import { registerHostingCostOperations } from './routes/hosting-cost-operations.js'
import { registerFinanceHostingCosts, registerOwnerHostingCosts } from './routes/hosting-cost-authorization.js'
import { registerAdminHostingOperationsRoutes, registerOpsHostingOperations, registerOpsStaticParkingManagement } from './routes/hosting-operations.js'
import { registerPublicStaticParkingCustody, registerAdminStaticParkingCustody, registerStaffStaticParkingCustody, registerOpsParkingDeliveryManagement } from './routes/static-parking-custody.js'
import { registerAdminFulfillmentRoutes, registerOpsFulfillmentRoutes } from './routes/fulfillment.js'
import { registerAdminHostingPurchaseApplicationRoutes } from './routes/hosting-purchase-applications.js'
import { registerAdminPaymentReviewRoutes } from './routes/payment-review.js'
import { registerAdminTourRoutes, registerOpsTourRoutes } from './routes/tours.js'
import { registerAdminWalletWithdrawalRoutes } from './routes/wallet-withdrawals.js'
import { registerAuthRoutes } from './routes/v1/auth.js'
import { registerCampsiteRoutes } from './routes/v1/campsites.js'
import { registerContactRoutes } from './routes/v1/contacts.js'
import { registerDriverLicenseOcrRoutes } from './routes/v1/driver-license-ocr.js'
import { registerCommunityRoutes } from './routes/v1/community.js'
import { registerContentRoutes } from './routes/v1/content.js'
import { registerCouponRoutes } from './routes/v1/coupons.js'
import { registerEnterpriseBookingRoutes } from './routes/v1/enterprise-bookings.js'
import { registerHostingRoutes } from './routes/v1/hosting.js'
import { registerHelpRoutes } from './routes/v1/help.js'
import { registerLogRoutes } from './routes/v1/logs.js'
import { registerLocationRoutes } from './routes/v1/location.js'
import { registerMembershipRoutes } from './routes/v1/membership.js'
import { registerNotificationRoutes } from './routes/v1/notifications.js'
import { registerOrderRoutes } from './routes/v1/orders.js'
import { registerCustomerValueFeeRoutes } from './routes/v1/value-fees.js'
import { registerPaymentRoutes } from './routes/v1/payments.js'
import { registerRatingRoutes } from './routes/v1/ratings.js'
import { registerRuleRoutes, registerOpsRentalRuleRoutes } from './routes/v1/rules.js'
import { registerShareRoutes } from './routes/v1/share.js'
import { registerSpecialOfferRoutes } from './routes/v1/special-offers.js'
import { registerStoreRoutes } from './routes/v1/stores.js'
import { registerHolidayRoutes } from './routes/v1/holidays.js'
import { registerTourRoutes } from './routes/v1/tours.js'
import { registerUploadRoutes } from './routes/v1/upload.js'
import { registerMediaUploadSessionRoutes } from './routes/v1/media-upload-sessions.js'
import { registerMediaAssetRoutes, registerPaymentReviewAssetRoute } from './routes/v1/media-assets.js'
import { registerUserRoutes } from './routes/v1/users.js'
import { registerVehicleRoutes } from './routes/v1/vehicles.js'
import { registerWalletRoutes } from './routes/v1/wallet.js'
import { registerBusinessPaymentRoutes } from './routes/v1/business-payments.js'
import { registerMallRoutes } from './routes/v1/mall.js'
import type { AppConfig } from './config.js'
import { validateSecurityConfig } from './config/security.js'
import { buildProxyTrust, normalizeIp } from './config/trusted-proxy.js'
import { safeLoggerOptions } from './lib/safe-logger.js'

export async function buildApp(config: AppConfig, options: { consentDraftDatabase?: string } = {}) {
  const allowedOrigins = validateSecurityConfig(config.nodeEnv, config.jwtSecret, config.corsAllowedOrigins.join(','))
  const pcOrigins = allowedOrigins.length ? allowedOrigins : ['http://127.0.0.1:5183', 'http://localhost:5183']
  const app = Fastify({
    trustProxy: buildProxyTrust(process.env.TRUST_PROXY_CIDRS),
    logger: {
      ...safeLoggerOptions,
      level: config.nodeEnv === 'development' ? 'info' : 'warn'
    }
  })

  await app.register(cors, {
    origin: pcOrigins,
    credentials: true,
    exposedHeaders: ['X-Request-Id'],
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']
  })

  await app.register(rateLimit, {
    global: false,
    hook: 'preHandler',
    keyGenerator: (request) => {
      const contractNamespace = config.nodeEnv !== 'production'
        ? request.headers['x-contract-test']
        : undefined
      if (typeof contractNamespace === 'string' && contractNamespace.trim()) {
        return `contract:${contractNamespace.trim()}`
      }
      const accountId = typeof request.user?.sub === 'string' ? request.user.sub : undefined
      return accountId ? `account:${accountId}` : `ip:${normalizeIp(request.ip)}`
    },
    timeWindow: '1 minute',
    errorResponseBuilder: () => ({
      statusCode: 429,
      code: 429,
      message: '请求过于频繁，请稍后再试',
      data: null
    })
  })

  mkdirSync(path.resolve(config.uploadBaseDir), { recursive: true })

  await app.register(multipart, {
    limits: {
      files: 1,
      fileSize: 10 * 1024 * 1024
    }
  })
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin')
    reply.header('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=(self)')
    if (/^\/(?:api\/)?(?:admin\/)?v1\/auth\//.test(request.routeOptions.url ?? '') && !reply.hasHeader('cache-control')) {
      reply.header('Cache-Control', 'no-store')
    }
    const type = String(reply.getHeader('content-type') ?? '').split(';')[0].toLowerCase()
    if (Buffer.isBuffer(payload) || (payload && typeof payload === 'object' && 'pipe' in payload)) {
      if (String(reply.getHeader('cache-control')).includes('private') && !['image/jpeg', 'image/png', 'image/webp'].includes(type) && !reply.hasHeader('content-disposition')) {
        reply.header('Content-Disposition', 'attachment')
      }
    }
    return payload
  })
  await app.register(fastifyStatic, {
    root: path.resolve(config.uploadBaseDir),
    prefix: '/uploads/',
    allowedPath: isPublicUploadPath,
    setHeaders(reply) {
      reply.header('X-Content-Type-Options', 'nosniff')
      reply.header('Content-Security-Policy', 'sandbox')
    },
    decorateReply: false
  })
  await app.register(prismaPlugin)
  const enableConsents = await consentDraftEnabled(app, config, options.consentDraftDatabase)
  await app.register(responsePlugin)
  await app.register(authPlugin, { jwtSecret: config.jwtSecret })
  await registerPaymentNotifications(app)
  await registerWechatCustomerMessageRoutes(app)
  await registerHealthRoutes(app, config)
  await registerElectronicContractCallback(app)

  const registerV1Routes = async (instance: FastifyInstance) => {
    await registerCustomerAcceptanceRoutes(instance)
    await registerCustomerIntakeRoutes(instance)
    await registerCooperationParkingRoutes(instance, 'customer')
    await registerCooperationPartnerPortalLogin(instance)
    if (process.env.HANDOFF_SERVICES_ENABLED === 'true') await registerPartnerHandoffRoutes(instance)
    await registerCooperationPartnerServiceRoutes(instance)
    await registerAuthRoutes(instance, { jwtSecret: config.jwtSecret, refreshTokenTtlDays: config.refreshTokenTtlDays, pcOrigins, secure: config.nodeEnv === 'production' })
    await registerPublishedAgreementRoutes(instance, enableConsents)
    registerAgreementConsents(instance, 'miniprogram', enableConsents)
    await registerElectronicContractUserRoutes(instance)
    await registerUserRoutes(instance)
    await registerStoreRoutes(instance)
    await registerHolidayRoutes(instance)
    await registerRuleRoutes(instance)
    await registerContactRoutes(instance)
    await registerDriverLicenseOcrRoutes(instance)
    await registerVehicleRoutes(instance)
    await registerCustomerReception(instance)
    await registerCouponRoutes(instance)
    await registerWalletRoutes(instance)
    await registerBusinessPaymentRoutes(instance)
    await registerMallRoutes(instance)
    await registerMembershipRoutes(instance)
    await registerHostingRoutes(instance)
    registerOwnerHostingCosts(instance)
    await registerEnterpriseBookingRoutes(instance)
    await registerCampsiteRoutes(instance)
    await registerTourRoutes(instance)
    await registerSpecialOfferRoutes(instance)
    await registerHelpRoutes(instance)
    await registerNotificationRoutes(instance)
    await registerCommunityRoutes(instance)
    await registerContentRoutes(instance)
    await registerShareRoutes(instance)
    await registerLogRoutes(instance)
    await registerLocationRoutes(instance)
    await registerRatingRoutes(instance)
    await registerOrderRoutes(instance)
    await registerCustomerValueFeeRoutes(instance)
    await registerPaymentRoutes(instance)
    await registerUploadRoutes(instance)
    await registerMediaUploadSessionRoutes(instance)
    await registerMediaAssetRoutes(instance)
    registerPaymentReviewAssetRoute(instance)
    await registerPublicStaticParkingCustody(instance)
  }

  const registerV1RoutesPlugin: FastifyPluginAsync = async (instance) => {
    await registerV1Routes(instance)
  }

  const registerAdminRoutesPlugin: FastifyPluginAsync = async (instance) => {
    registerAdminActionPermissionHook(instance)
    registerAgreementConsents(instance, 'admin', enableConsents)
    await registerCooperationManagementRoutes(instance)
    await registerCooperationAccountBindingRoutes(instance)
    await registerCooperationFinanceRoutes(instance)
    await registerCooperationServiceOrderRoutes(instance)
    await registerCooperationParkingRoutes(instance, 'admin')
    await registerAdminUserRoutes(instance)
    await registerAdminStoreRoutes(instance)
    await registerAdminVehicleRoutes(instance)
    registerIntakeSourceOwnerRoute(instance)
    await registerVehicleIntakeRoutes(instance)
    await registerAdminCommissionRoutes(instance)
    await registerRentalReconciliationRoutes(instance)
    await registerAdminBrandModelRoutes(instance)
    await registerAdminVehicleCostRoutes(instance)
    await registerAdminRentalPricingRoutes(instance)
    await registerAdminValueFeeRoutes(instance)
    if (process.env.HANDOFF_SERVICES_ENABLED === 'true') {
      await registerHandoffProjectRoutes(instance)
      await registerHandoffDiscountRequests(instance)
      await registerHandoffExtras(instance)
      await registerHandoffExecution(instance)
      await registerHandoffOrderRoutes(instance)
      await registerHandoffReturnCorrection(instance)
      await registerHandoffParkingRoutes(instance)
      await registerHandoffFinanceRoutes(instance)
    }
    await registerAdminOrderRoutes(instance)
    await registerAdminOrderVehiclePlateRoutes(instance)
    await registerAdminOrderAftersaleRoutes(instance)
    await registerAdminFinanceRoutes(instance)
    await registerAdminEnterpriseBookingRoutes(instance)
    await registerAdminSalesOrderRoutes(instance)
    await registerAdminMallRoutes(instance)
    registerServiceRefundReceipts(instance)
    await registerAdminServiceWorkOrderRoutes(instance)
    await registerAdminCampsiteRoutes(instance)
    await registerAdminCommunityRoutes(instance)
    await registerAdminRatingRoutes(instance)
    await registerAdminContentRoutes(instance)
    await registerAdminMediaLibraryRoutes(instance)
    await registerAdminCouponRoutes(instance)
    await registerAdminHelpRoutes(instance)
    await registerAdminConversationRoutes(instance)
    await registerAdminReceptionChannels(instance)
    await registerAdminMarketingShareInviteRoutes(instance)
    await registerAdminNotificationRoutes(instance)
    await registerAdminMembershipRoutes(instance)
    await registerAdminSpecialOfferRoutes(instance)
    await registerAdminSystemRoutes(instance)
    await registerAdminHolidayRoutes(instance)
    await registerJunziqianReadinessRoutes(instance)
    await registerElectronicContractAdminRoutes(instance)
    await registerAdminTourRoutes(instance)
    await registerAdminFulfillmentRoutes(instance)
    await registerAdminHostingOwnerCarApplicationRoutes(instance)
    await registerAdminHostingOperationsRoutes(instance)
    registerFinanceHostingCosts(instance)
    registerHostingCostOperations(instance)
    await registerAdminStaticParkingCustody(instance)
    await registerAdminHostingPurchaseApplicationRoutes(instance)
    await registerAdminPaymentReviewRoutes(instance)
    await registerAdminWalletWithdrawalRoutes(instance)
  }

  const registerOpsRoutesPlugin: FastifyPluginAsync = async (instance) => {
    if (process.env.HANDOFF_SERVICES_ENABLED === 'true') {
      await registerHandoffExtras(instance)
      await registerHandoffExecution(instance)
      await registerHandoffOrderRoutes(instance)
      await registerHandoffParkingRoutes(instance)
      await registerHandoffFinanceRoutes(instance)
      await registerHandoffDiscountRequests(instance)
    }
    await registerElectronicContractOpsRoutes(instance)
    registerAgreementConsents(instance, 'ops', enableConsents)
    await registerContractTemplateRoutes(instance, true)
    await registerElectronicContractAdminRoutes(instance, true)
    await registerJunziqianReadinessRoutes(instance, true)
    registerFinanceHostingCosts(instance)
    registerHostingCostOperations(instance)
    await registerOpsFulfillmentRoutes(instance)
    await registerCooperationParkingRoutes(instance, 'ops')
    registerAftersaleGetV1OrdersIncidentsReconciliationExportRoute(instance, true)
    registerAftersaleGetV1OrdersIncidentsExpensesRoute(instance, true)
    registerAftersalePostV1OrdersIncidentsByIdExpensesRoute(instance, true)
    registerAftersalePatchV1OrdersIncidentsExpensesByIdReviewRoute(instance, true)
    registerAftersalePatchV1OrdersIncidentsExpensesByIdTaxValidationRoute(instance, true)
    registerAftersaleGetV1OrdersIncidentsVendorSettlementsRoute(instance, true)
    registerAftersalePostV1OrdersIncidentsExpensesByIdVendorSettlementRoute(instance, true)
    registerAftersalePatchV1OrdersIncidentsVendorSettlementsByIdPaymentProofRoute(instance, true)
    registerAftersalePatchV1OrdersIncidentsVendorSettlementsByIdStatusRoute(instance, true)
    registerAftersaleGetV1OrdersIncidentsRoute(instance, true)
    registerAftersaleGetV1OrdersRenewalsRoute(instance, true)
    registerAftersalePostV1OrdersIncidentsRoute(instance, true)
    registerAftersalePostV1OrdersRenewalsByIdReviewRoute(instance, true)
    registerAftersalePostV1OrdersIncidentsByIdResolutionRoute(instance, true)
    registerAftersalePatchV1OrdersIncidentsResolutionsByIdStatusRoute(instance, true)
    registerPaymentReviewAssetRoute(instance)
    await registerAdminWalletWithdrawalRoutes(instance, true)
    await registerAdminPaymentReviewRoutes(instance, true)
    registerOpsFinanceCenter(instance)
    registerMobileFinanceRefundCapabilitiesRoute(instance)
    registerFinanceGetV1FinanceRefundsRoute(instance, true)
    registerFinancePostV1FinanceRefundsRoute(instance, true)
    registerFinancePatchV1FinanceRefundsByIdReviewRoute(instance, true)
    registerFinancePostV1FinanceRefundsByIdQueryRoute(instance, true)
    registerOpsInventoryDecisionRoute(instance)
    await registerAdminOrderVehiclePlateRoutes(instance, true)
    registerOpsVehicleChangeRoutes(instance)
    await registerOpsServiceWorkOrderRoutes(instance)
    await registerAdminServiceWorkOrderRoutes(instance)
    await registerOpsMallRoutes(instance)
    registerOpsSalesOrderRoutes(instance)
    await registerAdminMallRoutes(instance)
    registerOpsEnterpriseOrders(instance)
    registerOpsEnterpriseBookingManagement(instance)
    await registerOpsValueFeeRoutes(instance)
    await registerOpsVehicleLibraryRoutes(instance)
    await registerVehicleIntakeRoutes(instance)
    registerOpsCouponRoutes(instance)
    registerOpsHelpRoutes(instance)
    await registerOpsContentRoutes(instance)
    registerOpsCommunityRoutes(instance)
    registerOpsRatingRoutes(instance)
    registerOpsRentalRuleRoutes(instance)
    registerOpsReceptionChannels(instance)
    registerOpsNotificationRoutes(instance)
    await registerAdminCampsiteRoutes(instance, true)
    registerUserDirectory(instance, true)
    await registerAdminSpecialOfferRoutes(instance, true)
    await registerAdminMarketingShareInviteRoutes(instance, true)
    await registerAdminConversationRoutes(instance)
    await registerAdminMediaLibraryRoutes(instance, true)
    registerOpsOssSettings(instance)
    registerOpsMembershipRoutes(instance)
    registerOpsTourRoutes(instance)
    registerOpsSystemRoutes(instance)
    registerOpsStoreDirectory(instance)
    await registerOpsVehicleLockRoutes(instance)
    await registerOpsVehicleOperationRoutes(instance)
    await registerAdminRentalPricingRoutes(instance, 'mobile')
    await registerAdminHolidayRoutes(instance, 'mobile')
    await registerStaffStaticParkingCustody(instance)
    await registerOpsParkingDeliveryManagement(instance)
    await registerOpsStaticParkingManagement(instance)
    await registerOpsHostingOperations(instance)
    await registerAdminHostingPurchaseApplicationRoutes(instance, true)
    await registerAdminHostingOwnerCarApplicationRoutes(instance, true)
  }

  await registerV1Routes(app)
  await app.register(registerV1RoutesPlugin, { prefix: '/api' })
  await app.register(registerAdminRoutesPlugin, { prefix: '/api/admin' })
  await app.register(registerOpsRoutesPlugin, { prefix: '/api/ops' })

  return app
}

export async function createApp() {
  return buildApp(getConfig())
}
