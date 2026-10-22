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
import { registerAdminCrowdfundingProjectRoutes } from './routes/crowdfunding-projects.js'
import { registerAdminCampsiteRoutes } from './routes/campsites.js'
import { registerAdminCommunityRoutes } from './routes/admin-community.js'
import { registerAdminContentRoutes } from './routes/admin-content.js'
import { registerAdminMediaLibraryRoutes } from './routes/admin-media-library.js'
import { registerAdminCouponRoutes } from './routes/admin-coupons.js'
import { registerAdminEnterpriseBookingRoutes } from './routes/admin-enterprise-bookings.js'
import { registerCooperationManagementRoutes } from './routes/cooperation-management.js'
import { registerCooperationAccountBindingRoutes } from './routes/cooperation-account-bindings.js'
import { registerVehicleOperatingAssignmentReadRoutes, registerVehicleOperatingAssignmentRoutes } from './routes/vehicle-operating-assignments.js'
import { registerAdminCooperationInquiryRoutes, registerPartnerCooperationInquiryRoutes } from './routes/cooperation-service-inquiries.js'
import { registerCooperationServiceOrderRoutes } from './routes/cooperation-service-orders.js'
import { registerCooperationParkingRoutes } from './routes/cooperation-parking.js'
import { registerCooperationFinanceRoutes } from './routes/cooperation-finance.js'
import { registerAdminCommissionRoutes } from './routes/admin-commission.js'
import { registerAdminSalesOrderRoutes } from './routes/admin-sales-orders.js'
import { registerAdminMallRoutes } from './routes/admin-mall.js'
import { registerCooperationPartnerServiceRoutes } from './routes/v1/cooperation-partner-services.js'
import { registerAdminServiceWorkOrderRoutes } from './routes/admin-service-work-orders.js'
import { registerOpsServiceWorkOrderRoutes } from './routes/ops-service-work-orders.js'
import { registerOpsMallRoutes } from './routes/ops-mall.js'
import { registerAdminServiceExecutorRoutes } from './routes/admin-service-executors.js'
import { registerAdminServiceCatalogRoutes } from './routes/admin-service-catalog.js'
import { registerAdminSupplierSettlementRoutes } from './routes/admin-supplier-settlements.js'
import { registerAdminFinanceRoutes } from './routes/admin-finance.js'
import { registerAdminHelpRoutes } from './routes/admin-help.js'
import { registerAdminConversationRoutes } from './routes/admin-conversations.js'
import { registerWechatCustomerMessageRoutes } from './routes/wechat-customer-message.js'
import { registerAdminMarketingShareInviteRoutes } from './routes/admin-marketing-share-invite.js'
import { registerAdminMembershipRoutes } from './routes/admin-membership.js'
import { registerAdminNotificationRoutes } from './routes/admin-notifications.js'
import { registerAdminSpecialOfferRoutes } from './routes/admin-special-offers.js'
import { registerAdminSystemRoutes } from './routes/admin-system.js'
import { registerJunziqianReadinessRoutes } from './routes/junziqian-readiness.js'
import { registerElectronicContractAdminRoutes, registerElectronicContractUserRoutes, registerElectronicContractCallback, registerElectronicContractOpsRoutes } from './routes/electronic-contracts.js'
import { registerAdminOrderRoutes } from './routes/admin-orders.js'
import { registerAdminOrderAftersaleRoutes } from './routes/admin-order-aftersale.js'
import { registerAdminStoreRoutes } from './routes/admin-stores.js'
import { registerAdminUserRoutes } from './routes/admin-users.js'
import { registerAdminVehicleRoutes } from './routes/admin-vehicles.js'
import { registerAdminBrandModelRoutes } from './routes/admin-brand-models.js'
import { registerAdminVehicleCostRoutes } from './routes/admin-vehicle-costs.js'
import { registerAdminRentalPricingRoutes } from './routes/admin-rental-pricing.js'
import { registerAdminValueFeeRoutes } from './routes/admin-value-fees.js'
import { registerHealthRoutes } from './routes/health.js'
import { registerCustomerAcceptanceRoutes } from './routes/vehicle-acceptance.js'
import { registerAdminHostingOwnerCarApplicationRoutes } from './routes/hosting-owner-car-applications.js'
import { registerAdminHostingOperationsRoutes } from './routes/hosting-operations.js'
import { registerPublicStaticParkingCustody, registerAdminStaticParkingCustody, registerStaffStaticParkingCustody } from './routes/static-parking-custody.js'
import { registerAdminFulfillmentRoutes, registerOpsFulfillmentRoutes } from './routes/fulfillment.js'
import { registerAdminHostingPurchaseApplicationRoutes } from './routes/hosting-purchase-applications.js'
import { registerAdminPaymentReviewRoutes } from './routes/payment-review.js'
import { registerAdminTourRoutes } from './routes/tours.js'
import { registerAdminWalletWithdrawalRoutes } from './routes/wallet-withdrawals.js'
import { registerAuthRoutes } from './routes/v1/auth.js'
import { registerCampsiteRoutes } from './routes/v1/campsites.js'
import { registerContactRoutes } from './routes/v1/contacts.js'
import { registerAddressRoutes } from './routes/v1/addresses.js'
import { registerCommunityRoutes } from './routes/v1/community.js'
import { registerContentRoutes } from './routes/v1/content.js'
import { registerCouponRoutes } from './routes/v1/coupons.js'
import { registerCrowdfundingRoutes } from './routes/v1/crowdfunding.js'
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
import { registerRuleRoutes } from './routes/v1/rules.js'
import { registerShareRoutes } from './routes/v1/share.js'
import { registerSpecialOfferRoutes } from './routes/v1/special-offers.js'
import { registerStoreRoutes } from './routes/v1/stores.js'
import { registerTourRoutes } from './routes/v1/tours.js'
import { registerUploadRoutes } from './routes/v1/upload.js'
import { registerMediaUploadSessionRoutes } from './routes/v1/media-upload-sessions.js'
import { registerMediaAssetRoutes } from './routes/v1/media-assets.js'
import { registerUserRoutes } from './routes/v1/users.js'
import { registerVehicleRoutes } from './routes/v1/vehicles.js'
import { registerWalletRoutes } from './routes/v1/wallet.js'
import { registerBusinessPaymentRoutes } from './routes/v1/business-payments.js'
import { registerMallRoutes } from './routes/v1/mall.js'
import type { AppConfig } from './config.js'
import { validateSecurityConfig } from './config/security.js'
import { safeLoggerOptions } from './lib/safe-logger.js'

export async function buildApp(config: AppConfig) {
  const allowedOrigins = validateSecurityConfig(config.nodeEnv, config.jwtSecret, config.corsAllowedOrigins.join(','))
  const app = Fastify({
    logger: {
      ...safeLoggerOptions,
      level: config.nodeEnv === 'development' ? 'info' : 'warn'
    }
  })

  await app.register(cors, {
    origin: allowedOrigins.length > 0
      ? allowedOrigins
      : config.nodeEnv !== 'production',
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
      return accountId ? `account:${accountId}` : `ip:${request.ip}`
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
  await app.register(fastifyStatic, {
    root: path.resolve(config.uploadBaseDir),
    prefix: '/uploads/',
    allowedPath: isPublicUploadPath,
    decorateReply: false
  })
  await app.register(prismaPlugin)
  await app.register(responsePlugin)
  await app.register(authPlugin, { jwtSecret: config.jwtSecret })
  await registerPaymentNotifications(app)
  await registerWechatCustomerMessageRoutes(app)
  await registerHealthRoutes(app, config)
  await registerElectronicContractCallback(app)

  const registerV1Routes = async (instance: FastifyInstance) => {
    await registerCooperationParkingRoutes(instance, 'customer')
    await registerCustomerAcceptanceRoutes(instance)
    await registerAuthRoutes(instance, { refreshTokenTtlDays: config.refreshTokenTtlDays })
    await registerPublishedAgreementRoutes(instance)
    await registerElectronicContractUserRoutes(instance)
    await registerUserRoutes(instance)
    await registerStoreRoutes(instance)
    await registerRuleRoutes(instance)
    await registerContactRoutes(instance)
    await registerAddressRoutes(instance)
    await registerVehicleRoutes(instance)
    await registerCouponRoutes(instance)
    await registerWalletRoutes(instance)
    await registerBusinessPaymentRoutes(instance)
    await registerMallRoutes(instance)
    await registerMembershipRoutes(instance)
    await registerHostingRoutes(instance)
    await registerCrowdfundingRoutes(instance)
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
    await registerPublicStaticParkingCustody(instance)
  }

  const registerV1RoutesPlugin: FastifyPluginAsync = async (instance) => {
    await registerV1Routes(instance)
    await registerVehicleOperatingAssignmentReadRoutes(instance)
    await registerCooperationPartnerServiceRoutes(instance)
    await registerPartnerCooperationInquiryRoutes(instance)
  }

  const registerAdminRoutesPlugin: FastifyPluginAsync = async (instance) => {
    registerAdminActionPermissionHook(instance)
    await registerAdminUserRoutes(instance)
    await registerAdminStoreRoutes(instance)
    await registerAdminVehicleRoutes(instance)
    await registerAdminBrandModelRoutes(instance)
    await registerAdminVehicleCostRoutes(instance)
    await registerAdminRentalPricingRoutes(instance)
    await registerAdminValueFeeRoutes(instance)
    await registerAdminOrderRoutes(instance)
    await registerAdminOrderAftersaleRoutes(instance)
    await registerAdminFinanceRoutes(instance)
    await registerAdminCrowdfundingProjectRoutes(instance)
    await registerAdminEnterpriseBookingRoutes(instance)
    await registerCooperationManagementRoutes(instance)
    await registerCooperationAccountBindingRoutes(instance)
    await registerVehicleOperatingAssignmentRoutes(instance)
    await registerAdminCooperationInquiryRoutes(instance)
    await registerCooperationServiceOrderRoutes(instance)
    await registerCooperationParkingRoutes(instance, 'admin')
    await registerCooperationFinanceRoutes(instance)
    await registerAdminCommissionRoutes(instance)
    await registerAdminSalesOrderRoutes(instance)
    await registerAdminMallRoutes(instance)
    await registerAdminServiceWorkOrderRoutes(instance)
    await registerAdminServiceExecutorRoutes(instance)
    await registerAdminServiceCatalogRoutes(instance)
    await registerAdminSupplierSettlementRoutes(instance)
    await registerAdminCampsiteRoutes(instance)
    await registerAdminCommunityRoutes(instance)
    await registerAdminContentRoutes(instance)
    await registerAdminMediaLibraryRoutes(instance)
    await registerAdminCouponRoutes(instance)
    await registerAdminHelpRoutes(instance)
    await registerAdminConversationRoutes(instance)
    await registerAdminMarketingShareInviteRoutes(instance)
    await registerAdminNotificationRoutes(instance)
    await registerAdminMembershipRoutes(instance)
    await registerAdminSpecialOfferRoutes(instance)
    await registerAdminSystemRoutes(instance)
    await registerJunziqianReadinessRoutes(instance)
    await registerElectronicContractAdminRoutes(instance)
    await registerAdminTourRoutes(instance)
    await registerAdminFulfillmentRoutes(instance)
    await registerAdminHostingOwnerCarApplicationRoutes(instance)
    await registerAdminHostingOperationsRoutes(instance)
    await registerAdminStaticParkingCustody(instance)
    await registerAdminHostingPurchaseApplicationRoutes(instance)
    await registerAdminPaymentReviewRoutes(instance)
    await registerAdminWalletWithdrawalRoutes(instance)
  }

  const registerOpsRoutesPlugin: FastifyPluginAsync = async (instance) => {
    await registerCooperationParkingRoutes(instance, 'ops')
    await registerElectronicContractOpsRoutes(instance)
    await registerOpsFulfillmentRoutes(instance)
    await registerOpsServiceWorkOrderRoutes(instance)
    await registerOpsMallRoutes(instance)
    await registerStaffStaticParkingCustody(instance)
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
