import type { RouteRecordRaw } from 'vue-router'

export const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/modules/auth/pages/LoginPage.vue'),
    meta: {
      public: true
    }
  },
  {
    path: '/',
    component: () => import('@/layouts/AppShell.vue'),
    children: [
      { path:'finance/cooperation',name:'cooperation-finance',component:()=>import('@/modules/cooperation/CooperationFinancePage.vue'),meta:{requiresAuth:true,moduleCode:'finance',actionCode:'cooperation.finance.view',dataScopeType:'store_or_above'} },
      { path:'finance/commission',name:'commission-settlement',component:()=>import('@/modules/cooperation/CommissionSettlementPage.vue'),meta:{requiresAuth:true,moduleCode:'finance',actionCode:'finance.view',dataScopeType:'platform'} },
      { path: 'cooperation/partners', name: 'cooperation-partners', component: () => import('@/modules/cooperation/CooperationPartnersPage.vue'), meta: { requiresAuth:true,moduleCode:'cooperation',actionCode:'cooperation.partners.manage',dataScopeType:'platform' } },
      { path: 'cooperation/channel-codes', name: 'cooperation-channel-codes', component: () => import('@/modules/cooperation/DistributionChannelCodesPage.vue'), meta: { requiresAuth:true,moduleCode:'cooperation',actionCode:'cooperation.partners.manage',dataScopeType:'platform' } },
      { path: 'cooperation/supplier-cost-rules', name: 'cooperation-supplier-cost-rules', component: () => import('@/modules/cooperation/SupplierCostRulesPage.vue'), meta: { requiresAuth:true,moduleCode:'cooperation',actionCode:'finance.view',dataScopeType:'platform' } },
      { path: 'cooperation/services', name: 'cooperation-services', component: () => import('@/modules/cooperation/CooperationServicesPage.vue'), meta: { requiresAuth:true,moduleCode:'cooperation',actionCode:'cooperation.services.manage',dataScopeType:'store' } },
      { path: 'cooperation/service-work-orders', name: 'cooperation-service-work-orders', component: () => import('@/modules/cooperation/ServiceWorkOrdersPage.vue'), meta: { requiresAuth:true,moduleCode:'fulfillment',actionCode:'fulfillment.dispatch',dataScopeType:'store_or_above' } },
      { path: 'cooperation/rules', name: 'cooperation-rules', component: () => import('@/modules/cooperation/CooperationRulesPage.vue'), meta: { requiresAuth:true,moduleCode:'cooperation',actionCode:'cooperation.rules.manage',dataScopeType:'platform' } },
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
        path: 'crowdfunding/projects',
        name: 'crowdfunding-projects',
        component: () => import('@/modules/crowdfunding/pages/CrowdfundingProjectReviewPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'crowdfunding',
          actionCode: 'crowdfunding.operations.manage',
          dataScopeType: 'platform'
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
        path: 'vehicle-models',
        name: 'admin-vehicle-models',
        component: () => import('@/modules/vehicles/pages/AdminVehiclesPage.vue'),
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
          actionCode: 'membership.packages.manage',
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
          actionCode: 'community.posts.review',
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
        path: 'hosting/self-use-requests',
        name: 'hosting-self-use-requests',
        component: () => import('@/modules/hosting/pages/HostingSelfUseReviewPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'hosting',
          actionCode: 'hosting.self_use.review',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'hosting/static-parking',
        name: 'hosting-static-parking',
        component: () => import('@/modules/hosting/pages/HostingOperationsPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'hosting', actionCode: 'hosting.operations.manage', dataScopeType: 'platform' }
      },
      {
        path: 'hosting/operations',
        name: 'hosting-operations',
        component: () => import('@/modules/hosting/pages/HostingOperationsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'hosting',
          actionCode: 'hosting.operations.manage',
          dataScopeType: 'platform'
        }
      },
      {
        path: 'fulfillment/tasks',
        name: 'fulfillment-tasks',
        component: () => import('@/modules/fulfillment/pages/FulfillmentTasksPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'fulfillment',
          actionCode: 'fulfillment.dispatch',
          dataScopeType: 'store_or_above'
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
        path: 'content/help-operations',
        name: 'content-help-operations',
        component: () => import('@/modules/content/pages/HelpOperationsPage.vue'),
        meta: {
          requiresAuth: true,
          moduleCode: 'content',
          actionCode: 'content.customer_service.manage',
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
        path: 'system/contracts', name: 'system-contracts',
        component: () => import('@/modules/system/pages/ElectronicContractsPage.vue'),
        meta: { requiresAuth: true, moduleCode: 'system', actionCode: 'system.settings.manage', dataScopeType: 'platform' }
      },
      {
        path: 'system/contract-templates', name: 'system-contract-templates',
        component: () => import('@/modules/system/pages/ContractTemplateManagerPage.vue'),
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
