export interface AppShellMenuItem {
  to: string
  label: string
  helper: string
  actionCode: string
}

export interface AppShellMenuGroup {
  key: string
  label: string
  helper: string
  items: AppShellMenuItem[]
}

export const menuGroups: AppShellMenuGroup[] = [
  ...(import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' ? [{ key:'cooperation',label:'合作业务',helper:'合作方、服务预约与收费规则',items:[{to:'/cooperation/partners',label:'合作方档案',helper:'主体、适用门店与状态审核',actionCode:'cooperation.partners.manage'},{to:'/cooperation/channel-codes',label:'分销渠道码',helper:'渠道码、主体与比例配置',actionCode:'cooperation.partners.manage'},{to:'/cooperation/supplier-cost-rules',label:'供应商底价',helper:'营地旅游内部应付报价',actionCode:'finance.view'},{to:'/cooperation/services',label:'合作服务预约',helper:'预约、付款责任方与规则快照',actionCode:'cooperation.services.manage'},{to:'/cooperation/service-work-orders',label:'整备维修工单',helper:'发布、验收、退回整改与执行应付',actionCode:'fulfillment.dispatch'},{to:'/cooperation/rules',label:'收费与分润规则',helper:'按业务类型设置规则版本',actionCode:'cooperation.rules.manage'}] }] : []),
  {
    key: 'workspace',
    label: '工作台',
    helper: '待办、风险与快捷入口',
    items: [
      { to: '/', label: '运营工作台', helper: '全局待办与关键风险', actionCode: 'dashboard.view' }
    ]
  },
  {
    key: 'leasing',
    label: '租赁运营',
    helper: '订单流转、售后与异常兜底',
    items: [
      { to: '/orders', label: '租赁订单', helper: '支付确认、取还车节点与订单流转', actionCode: 'orders.view' },
      { to: '/orders/aftersale', label: '订单售后', helper: '续租与异常单', actionCode: 'orders.aftersale.view' },
      { to: '/fulfillment/tasks', label: '履约记录汇总', helper: '订单节点汇总与异常兜底', actionCode: 'fulfillment.dispatch' }
    ]
  },
  {
    key: 'vehicles',
    label: '车辆资源',
    helper: '车型模板与车辆资源状态',
    items: [
      { to: '/vehicle-models', label: '车型库', helper: '车型模板与配置', actionCode: 'vehicles.manage' },
      { to: '/vehicles', label: '车辆库', helper: '车辆台账、资源状态与锁定', actionCode: 'vehicles.manage' }
    ]
  },
  {
    key: 'stores',
    label: '门店网络',
    helper: '城市、门店与服务网络',
    items: [
      { to: '/stores', label: '城市门店', helper: '门店与资源配置', actionCode: 'stores.view' }
    ]
  },
  {
    key: 'users-membership',
    label: '用户与会员',
    helper: '账号、驾照与会员权益',
    items: [
      { to: '/users', label: '用户中心', helper: '账号与驾照审核', actionCode: 'users.manage' },
      { to: '/membership/packages', label: '会员中心', helper: '套餐与权益', actionCode: 'membership.packages.manage' }
    ]
  },
  {
    key: 'finance',
    label: '财务资金',
      helper: '收款、审核、提现与流水',
      items: [
        ...(import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED==='true'?[{to:'/finance/cooperation',label:'合作对账与收款',helper:'实际费用、收款凭证与减免复核',actionCode:'cooperation.finance.view'}]:[]),
      { to: '/finance/commission', label: '分润与供应商结算', helper: '分润方案、供应商应付与审批', actionCode: 'finance.view' },
      { to: '/finance', label: '财务中心', helper: '支付单与流水', actionCode: 'finance.view' },
      { to: '/orders/review', label: '支付审核', helper: '跨业务凭证审核', actionCode: 'payment.review' },
      { to: '/wallet/withdrawals', label: '提现审核', helper: '钱包资金流', actionCode: 'wallet.withdrawals.view' }
    ]
  },
  {
    key: 'hosting',
    label: '托管中心',
    helper: '托管申请、审核与资产运营',
    items: [
      { to: '/hosting/purchase-applications', label: '托管购车', helper: '申请审核', actionCode: 'hosting.purchase.review' },
      { to: '/hosting/owner-car-applications', label: '自有车托管', helper: '申请审核', actionCode: 'hosting.owner_car.review' },
      { to: '/hosting/self-use-requests', label: '托管自用', helper: '订单审核', actionCode: 'hosting.self_use.review' },
      { to: '/hosting/operations', label: '托管运营', helper: '车辆合同与收益', actionCode: 'hosting.operations.manage' }
      ,{ to: '/hosting/static-parking', label: '静态停放托管', helper: '车型套餐与申请审核', actionCode: 'hosting.operations.manage' }
    ]
  },
  {
    key: 'crowdfunding',
    label: '众筹中心',
    helper: '众筹项目、份额与运营',
    items: [
      { to: '/crowdfunding/projects', label: '众筹运营', helper: '车型项目与份额', actionCode: 'crowdfunding.operations.manage' }
    ]
  },
  {
    key: 'travel-campsite',
    label: '营地与旅游',
    helper: '营地预订、旅游报名与业务节点',
    items: [
      { to: '/campsite/bookings', label: '营地预订', helper: '确认预订、入住离营与退款', actionCode: 'campsite.bookings.view' },
      { to: '/campsite/resources', label: '营地资源', helper: '营地与营位配置', actionCode: 'campsite.resources.manage' },
      { to: '/tour/bookings', label: '旅游订单', helper: '成团确认、出发完成与退款', actionCode: 'tour.bookings.view' },
      { to: '/tour/resources', label: '旅游资源', helper: '路线与团期配置', actionCode: 'tour.resources.manage' },
      { to: '/enterprise/bookings', label: '企业团建', helper: '合同、发票、授信与对公结算准备度', actionCode: 'enterprise.bookings.manage' }
    ]
  },
  {
    key: 'marketing',
    label: '营销与通知',
    helper: '优惠、活动、分享与消息触达',
    items: [
      { to: '/coupons', label: '优惠券中心', helper: '模板与库存', actionCode: 'coupon.templates.view' },
      { to: '/special-offers', label: '特惠租车', helper: '套餐与库存', actionCode: 'special-offer.products.manage' },
      { to: '/marketing/share-invite', label: '分享推广', helper: '邀请奖励与成就', actionCode: 'marketing.share_invite.manage' },
      { to: '/notifications', label: '通知中心', helper: '模板与发送记录', actionCode: 'notifications.manage' }
    ]
  },
  {
    key: 'content-community',
    label: '内容与社区',
    helper: '页面配置、帮助与社区治理',
    items: [
      { to: '/content/home', label: '页面装修', helper: '首页与业务页资源统一管理', actionCode: 'content.page_decoration.manage' },
      { to: '/content/rental-rules', label: '租车须知', helper: '文档配置', actionCode: 'content.rental_rules' },
      { to: '/content/help', label: '帮助文章', helper: '分类与协议', actionCode: 'content.help_articles.manage' },
      { to: '/content/help-operations', label: '帮助运营', helper: '协议与反馈', actionCode: 'content.customer_service.manage' },
      { to: '/community/posts', label: '社区审核', helper: '帖子审核与精选', actionCode: 'community.posts.review' },
      { to: '/community/reports', label: '评论举报', helper: '评论治理与举报处理', actionCode: 'community.reports.handle' },
      { to: '/community/operations', label: '社区运营', helper: '话题与推荐位', actionCode: 'community.posts.review' }
    ]
  },
  {
    key: 'system',
    label: '系统管理',
    helper: '账号、配置、角色与审计',
    items: [
      { to: '/system/accounts', label: '系统账号', helper: '账号与角色绑定', actionCode: 'system.accounts.manage' },
      { to: '/system/settings', label: '系统配置', helper: '地图、支付与平台参数', actionCode: 'system.settings.manage' },
      { to: '/system/contracts', label: '电子合同', helper: '合同准备、签署与归档', actionCode: 'system.settings.manage' },
      { to: '/system/contract-templates', label: '合同与协议模板', helper: '统一管理PDF模板', actionCode: 'system.settings.manage' },
      { to: '/system/roles', label: '角色权限', helper: '动作权限配置', actionCode: 'system.roles.manage' },
      { to: '/system/audit-logs', label: '审计日志', helper: '敏感操作追踪', actionCode: 'system.audit.view' }
    ]
  }
]

export const menuItems: AppShellMenuItem[] = menuGroups.flatMap((group) => group.items)

export function buildAuthorizedMenuItems(permissionSet: Set<string>) {
  return menuItems.filter((item) => permissionSet.has(item.actionCode))
}

export function buildAuthorizedMenuGroups(permissionSet: Set<string>) {
  return menuGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => permissionSet.has(item.actionCode))
    }))
    .filter((group) => group.items.length > 0)
}
