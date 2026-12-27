import type { RouteRecordRaw } from 'vue-router'
import { handoffServicesEnabled, cooperationManagementEnabled, cooperationServiceEnabled, rentalCommissionEnabled, rentalReconciliationEnabled } from '@/config/business-features'
export const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/modules/auth/pages/LoginPage.vue'),
    meta: {
      public: true
    }
  },
  ...(handoffServicesEnabled ? [
    { path: '/cooperation-services/apply', redirect: '/cooperation-services/orders' },
    { path: '/cooperation-services/apply/history', redirect: '/cooperation-services/orders' }
  ] : cooperationServiceEnabled ? [{
    path: '/cooperation-services/apply', name: 'partner-service-applications',
    component: () => import('@/modules/cooperation/PartnerServiceApplicationsPage.vue'), meta: { public: true }
  }] : []),
  {
    path: '/',
    component: () => import('@/layouts/AppShell.vue'),
    children: [
      ...(rentalReconciliationEnabled ? [{
        path: rentalCommissionEnabled ? 'finance/rental-settlements/:panel(plans|orders|reconciliation)?' : 'finance/rental-settlements/:panel(reconciliation)',
        name: 'rental-settlements',
        component: () => import('@/modules/cooperation/RentalSettlementsPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'commission', actionCode: 'commission.manage', dataScopeType: 'platform' }
      }] : []),
      ...(cooperationManagementEnabled ? [
        { path: 'cooperation-services/partners', name: 'cooperation-profiles', component: () => import('@/modules/cooperation/CooperationProfilesPage.vue'), meta: { requiresAuth: true, moduleCode: 'cooperation', actionCode: 'cooperation.partners.manage', dataScopeType: 'platform' } },
      ] : []),
      ...(handoffServicesEnabled || cooperationManagementEnabled ? [
        { path: 'cooperation-services/rules', redirect: '/value-fees/handoff-services' },
        { path: 'value-fees/handoff-services', name: 'cooperation-rules', component: handoffServicesEnabled ? () => import('@/modules/value-fees/pages/HandoffServicesPage.vue') : () => import('@/modules/cooperation/CooperationRulesPage.vue'), meta: { requiresAuth: true, moduleCode: handoffServicesEnabled ? 'value-fees' : 'cooperation', anyActionCodes: handoffServicesEnabled ? ['handoff.finance.view','handoff.orders.view','handoff.orders.create','handoff.discounts.manage','handoff.catalog.manage'] : undefined, actionCode: handoffServicesEnabled ? 'handoff.catalog.manage' : 'cooperation.partners.manage', dataScopeType: handoffServicesEnabled ? 'store_or_above' : 'platform' } },
      ] : []),
      ...(handoffServicesEnabled || cooperationServiceEnabled ? [{
        path: 'cooperation-services/orders',
        name: 'cooperation-service-orders',
        component: () => import('@/modules/cooperation/ServiceOrdersPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'cooperation', actionCode: 'cooperation.partners.manage', dataScopeType: 'store_or_above',
          anyActionCodes: handoffServicesEnabled ? [...(cooperationServiceEnabled ? ['cooperation.partners.manage'] : []),'handoff.orders.view','handoff.orders.create','handoff.finance.view','handoff.orders.self'] : undefined }
      }] : []),
      ...(cooperationServiceEnabled ? [{
        path: 'cooperation-services/orders/:id',
        name: 'cooperation-service-detail',
        component: () => import('@/modules/cooperation/CooperationServiceOrdersPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'cooperation', actionCode: 'cooperation.partners.manage', dataScopeType: 'store_or_above' }
      }] : []),
      { path: 'finance/settlements', name: 'settlement-center', component: () => import('@/modules/finance/pages/SettlementCenterPage.vue'), meta: { requiresAuth: true, moduleCode: 'finance', actionCode: 'finance.view', dataScopeType: 'store_or_above' } },
      { path: 'mall', name: 'mall', component: () => import('@/modules/finance/pages/SalesOrdersPage.vue'), meta: { requiresAuth: true, moduleCode: 'mall', actionCode: 'finance.view', anyActionCodes: ['finance.view', 'mall.listings.view', 'mall.leads.manage', 'mall.appointments.manage', 'mall.consignments.view'], dataScopeType: 'store_or_above' } },
      { path: 'value-fees', name: 'value-fees', component: () => import('@/modules/value-fees/pages/ValueFeeCenterPage.vue'), meta: { requiresAuth: true, moduleCode: 'value-fees', actionCode: 'value-fees.view', dataScopeType: 'platform' } },
      { path:'finance/sales-orders',name:'sales-orders',redirect: '/mall',meta:{requiresAuth:true,moduleCode:'finance',actionCode:'finance.view',dataScopeType:'platform'} },
      { path: 'media/library', name: 'media-library', component: () => import('@/modules/media/MediaLibraryPage.vue'), meta: { requiresAuth:true,moduleCode:'content',actionCode:'content.page_decoration.manage',dataScopeType:'platform' } },
      {
        path: '',
        name: 'dashboard',
        component: () => import('@/modules/dashboard/pages/DashboardPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'dashboard',
          actionCode: 'dashboard.view',
          dataScopeType: 'self_or_store'
        }
      },
      {
        path: 'stores',
        name: 'stores',
        component: () => import('@/modules/stores/pages/StoreListPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'stores',
          actionCode: 'stores.view',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'campsite/bookings',
        name: 'campsite-bookings',
        component: () => import('@/modules/campsite/pages/CampsiteBookingsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'campsite',
          actionCode: 'campsite.bookings.view',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'campsite/resources',
        name: 'campsite-resources',
        component: () => import('@/modules/campsite/pages/CampsiteResourcesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'campsite',
          actionCode: 'campsite.resources.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'tour/bookings',
        name: 'tour-bookings',
        component: () => import('@/modules/tour/pages/TourBookingsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'tour',
          actionCode: 'tour.bookings.view',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'tour/resources',
        name: 'tour-resources',
        component: () => import('@/modules/tour/pages/TourResourcesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'tour',
          actionCode: 'tour.resources.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'enterprise/bookings',
        name: 'enterprise-bookings',
        component: () => import('@/modules/enterprise/pages/EnterpriseBookingsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'enterprise',
          actionCode: 'enterprise.bookings.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'enterprise/master-orders',
        name: 'enterprise-master-orders',
        component: () => import('@/modules/enterprise/pages/EnterpriseMasterOrdersPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'enterprise', actionCode: 'enterprise.bookings.manage', dataScopeType: 'platform' }
      },
      {
        path: 'orders',
        name: 'orders',
        component: () => import('@/modules/orders/pages/OrderListPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'orders',
          actionCode: 'orders.view',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'users',
        name: 'admin-users',
        component: () => import('@/modules/users/pages/AdminUsersPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'users',
          actionCode: 'users.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'brand-models',
        name: 'admin-brand-models',
        component: () => import('@/modules/vehicles/pages/BrandModelLibraryPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'vehicles', actionCode: 'vehicles.manage', dataScopeType: 'store_or_above' }
      },
      {
        path: 'vehicle-pricing',
        name: 'admin-vehicle-pricing',
        component: () => import('@/modules/vehicles/pages/VehiclePricingStrategyPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'vehicles', actionCode: 'vehicles.manage', dataScopeType: 'platform' }
      },
      {
        path: 'vehicle-models',
        name: 'admin-vehicle-models',
        component: () => import('@/modules/vehicles/pages/VehicleTypeLibraryPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'vehicles',
          actionCode: 'vehicles.manage',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'vehicles',
        name: 'admin-vehicles',
        component: () => import('@/modules/vehicles/pages/AdminVehiclesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'vehicles',
          actionCode: 'vehicles.manage',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'vehicle-calendar',
        name: 'admin-vehicle-calendar',
        component: () => import('@/modules/vehicles/pages/AdminVehiclesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'vehicles',
          actionCode: 'vehicles.manage',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'orders/aftersale',
        name: 'admin-aftersale',
        component: () => import('@/modules/aftersale/pages/AdminAftersalePage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'orders',
          actionCode: 'orders.aftersale.view',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'finance',
        name: 'admin-finance',
        component: () => import('@/modules/finance/pages/AdminFinancePage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'finance',
          actionCode: 'finance.view',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'finance/recharge-campaigns',
        name: 'finance-recharge-campaigns',
        component: () => import('@/modules/finance/pages/RechargeCampaignPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'finance', actionCode: 'finance.view', dataScopeType: 'platform' }
      },
      {
        path: 'finance/service-refund-receipts',
        name: 'service-refund-receipts',
        component: () => import('@/modules/finance/pages/ServiceRefundReceiptsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'finance',
          actionCode: 'finance.service_refunds.record',
          anyActionCodes: ['finance.service_refunds.record', 'finance.service_refunds.verify'],
          dataScopeType: 'platform'
        }
      },
        {
          path: 'coupons',
          name: 'admin-coupons',
          component: () => import('@/modules/coupons/pages/AdminCouponsPage.vue'),
          meta: {
            requiresAuth: true,
            moduleCode: 'coupon',
            actionCode: 'coupon.templates.view',
            dataScopeType: 'platform'
          }
        },
      {
        path: 'membership/packages',
        name: 'membership-packages',
        component: () => import('@/modules/membership/pages/MembershipPackagesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'membership',
          actionCode: 'membership.view',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'special-offers',
        name: 'special-offers',
        component: () => import('@/modules/special-offers/pages/AdminSpecialOffersPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'special-offer',
          actionCode: 'special-offer.products.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'marketing/share-invite',
        name: 'admin-share-invite',
        component: () => import('@/modules/share-invite/pages/AdminShareInvitePage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'marketing',
          actionCode: 'marketing.share_invite.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'notifications',
        name: 'admin-notifications',
        component: () => import('@/modules/notifications/pages/AdminNotificationsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'notifications',
          actionCode: 'notifications.manage',
          dataScopeType: 'platform'
        }
      },
        {
        path: 'ratings',
        name: 'ratings-moderation',
        component: () => import('@/modules/ratings/pages/RatingModerationPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'content', actionCode: 'content.ratings.review', dataScopeType: 'platform' }
      },
      {
          path: 'community/posts',
          name: 'community-posts',
          component: () => import('@/modules/community/pages/CommunityPostsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'community',
          actionCode: 'community.posts.review',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'community/reports',
        name: 'community-reports',
        component: () => import('@/modules/community/pages/CommunityReportsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'community',
          actionCode: 'community.reports.handle',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'community/operations',
        name: 'community-operations',
        component: () => import('@/modules/community/pages/CommunityOperationsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'community',
          actionCode: 'community.operations.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'orders/:orderIdOrOrderNo',
        name: 'order-detail',
        component: () => import('@/modules/orders/pages/OrderDetailPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'orders',
          actionCode: 'orders.detail',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'orders/review',
        name: 'orders-review',
        component: () => import('@/modules/orders/pages/OrderReviewPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'orders',
          actionCode: 'payment.review',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'wallet/withdrawals',
        name: 'wallet-withdrawals',
        component: () => import('@/modules/wallet/pages/WithdrawalReviewPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'wallet',
          actionCode: 'wallet.withdrawals.view',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'hosting/purchase-applications',
        name: 'hosting-purchase-applications',
        component: () => import('@/modules/hosting/pages/HostingPurchaseReviewPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'hosting',
          actionCode: 'hosting.purchase.review',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'hosting/owner-car-applications',
        name: 'hosting-owner-car-applications',
        component: () => import('@/modules/hosting/pages/HostingOwnerCarReviewPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'hosting',
          actionCode: 'hosting.owner_car.review',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'hosting/static-parking',
        name: 'hosting-static-parking',
        component: () => import('@/modules/hosting/pages/HostingOperationsPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'hosting', actionCode: 'hosting.operations.manage', anyActionCodes: ['hosting.operations.manage', 'hosting.parking.intake'], dataScopeType: 'store_or_above' }
      },
      {
        path: 'hosting/operations',
        name: 'hosting-operations',
        component: () => import('@/modules/hosting/pages/HostingOperationsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'hosting',
          actionCode: 'hosting.operations.manage',
          anyActionCodes: ['hosting.operations.manage', 'hosting.cost.manage'],
          dataScopeType: 'platform'
        }
      },
      {
        path: 'hosting/cost-charges',
        name: 'hosting-cost-charges',
        component: () => import('@/modules/hosting/pages/HostingCostChargesPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'hosting', actionCode: 'finance.hosting_cost.collect', dataScopeType: 'platform' }
      },
      {
        path: 'customer-service/channels',
        name: 'reception-channels',
        component: () => import('@/modules/customer-service/pages/ReceptionChannelsPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'content', actionCode: 'content.reception_channels.view', dataScopeType: 'platform' }
      },
      {
        path: 'customer-service/reception',
        name: 'unified-reception',
        component: () => import('@/modules/customer-service/pages/UnifiedReceptionPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'content',
          actionCode: 'content.customer_service.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'content/home',
        name: 'content-home',
        component: () => import('@/modules/content/pages/HomeContentPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'content',
          actionCode: 'content.page_decoration.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'content/rental-rules',
        name: 'content-rental-rules',
        component: () => import('@/modules/content/pages/RentalRulesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'content',
          actionCode: 'content.rental_rules',
          dataScopeType: 'store_or_above'
        }
      },
      {
        path: 'content/help',
        name: 'content-help',
        component: () => import('@/modules/content/pages/HelpArticlesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'content',
          actionCode: 'content.help_articles.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'system/accounts',
        name: 'system-accounts',
        component: () => import('@/modules/system/pages/SystemAccountsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'system',
          actionCode: 'system.accounts.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'system/settings',
        name: 'system-settings',
        component: () => import('@/modules/system/pages/SystemSettingsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'system',
          actionCode: 'system.settings.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'system/contract-center', name: 'system-contract-center',
        component: () => import('@/modules/system/pages/ContractCenterPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'system', actionCode: 'system.settings.manage', dataScopeType: 'platform' }
      },
      {
        path: 'system/roles',
        name: 'system-roles',
        component: () => import('@/modules/system/pages/SystemRolesPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'system',
          actionCode: 'system.roles.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'system/audit-logs',
        name: 'system-audit-logs',
        component: () => import('@/modules/system/pages/SystemAuditLogsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'system',
          actionCode: 'system.audit.view',
          dataScopeType: 'platform'
        }
      }
    ]
  }
]
