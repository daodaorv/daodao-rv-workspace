import type { Prisma } from '@prisma/client'

export interface SystemRoleDefinition {
  id: number
  code: string
  name: string
  type: 'admin' | 'customer'
  description: string
  defaultPermissions: string[]
}

export interface SystemPermissionCatalogItem {
  actionCode: string
  moduleCode: string
  label: string
  dataScopeType: string
  riskLevel?: 'normal' | 'high'
  requiresSecondConfirm?: boolean
}

export interface SystemRoleRecord {
  id: number
  code: string
  name: string
  type: 'admin' | 'customer'
}

export interface PermissionSourceRecord {
  actionCode: string
  moduleCode: string
  label: string
  dataScopeType: string
  riskLevel: 'normal' | 'high'
  requiresSecondConfirm: boolean
  role: SystemRoleRecord
  source: 'stored_role_permission' | 'default_role_definition'
}

export const channelDiffManage = 'finance.reconciliation.channel_diff.manage'

const salesFinancePermissions = ['sales_orders.payment', 'sales_orders.refund', 'sales_orders.complete']
export const salesReadPermissions = ['sales_orders.view', 'sales_orders.manage', ...salesFinancePermissions]

export const permissionCatalog: SystemPermissionCatalogItem[] = [
  { actionCode: 'sales_orders.view', moduleCode: 'finance', label: '平台销售订单查看', dataScopeType: 'platform' },
  { actionCode: 'sales_orders.manage', moduleCode: 'finance', label: '平台销售订单跟进履约', dataScopeType: 'platform' },
  { actionCode: 'sales_orders.payment', moduleCode: 'finance', label: '平台销售订单收款', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'sales_orders.refund', moduleCode: 'finance', label: '平台销售订单退款', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'sales_orders.complete', moduleCode: 'finance', label: '平台销售订单完结', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'mall.consignments.view', moduleCode: 'mall', label: '商城寄售申请与委托查看', dataScopeType: 'platform' },
  { actionCode: 'mall.consignments.manage', moduleCode: 'mall', label: '商城寄售评估与委托维护', dataScopeType: 'platform' },
  { actionCode: 'mall.consignments.review', moduleCode: 'mall', label: '商城寄售授权独立复核', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'mall.leads.manage', moduleCode: 'mall', label: '商城销售线索接待与分配', dataScopeType: 'store_or_above' },
  { actionCode: 'mall.appointments.manage', moduleCode: 'mall', label: '商城看车预约接待', dataScopeType: 'store_or_above' },
  { actionCode: 'mall.listings.view', moduleCode: 'mall', label: '商城车源查看', dataScopeType: 'store_or_above' },
  { actionCode: 'mall.listings.edit', moduleCode: 'mall', label: '商城车源及报价维护', dataScopeType: 'store_or_above' },
  { actionCode: 'mall.listings.review', moduleCode: 'mall', label: '商城车源独立审核', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'mall.listings.publish', moduleCode: 'mall', label: '商城车源发布与下架', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'mall.settlements.submit', moduleCode: 'mall', label: '商城寄售结算申请', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'mall.settlements.review', moduleCode: 'mall', label: '商城寄售结算复核', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'mall.settlements.payment-record', moduleCode: 'mall', label: '商城寄售付款凭证登记', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'dashboard.view', moduleCode: 'dashboard', label: '履约工作台', dataScopeType: 'self_or_store' },
  { actionCode: 'stores.view', moduleCode: 'stores', label: '城市门店查看', dataScopeType: 'store_or_above' },
  { actionCode: 'campsite.bookings.operate', moduleCode: 'campsite', label: '营地预订办理', dataScopeType: 'store' },
  { actionCode: 'campsite.bookings.view', moduleCode: 'campsite', label: '营地预订查看', dataScopeType: 'store_or_above' },
  { actionCode: 'campsite.resources.manage', moduleCode: 'campsite', label: '营地资源管理', dataScopeType: 'platform' },
  { actionCode: 'tour.bookings.view', moduleCode: 'tour', label: '旅游订单查看', dataScopeType: 'platform' },
  { actionCode: 'tour.resources.manage', moduleCode: 'tour', label: '旅游资源管理', dataScopeType: 'platform' },
  { actionCode: 'enterprise.guarantees.create', moduleCode: 'enterprise', label: '建立企业保证金', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'enterprise.guarantees.pay', moduleCode: 'enterprise', label: '企业保证金授权代付', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'enterprise.guarantees.review', moduleCode: 'enterprise', label: '复核企业保证金代付', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'enterprise.guarantees.deduct', moduleCode: 'enterprise', label: '企业保证金扣罚', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'enterprise.guarantees.settle', moduleCode: 'enterprise', label: '企业保证金结清退余', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'enterprise.bookings.manage', moduleCode: 'enterprise', label: '企业团建需求管理', dataScopeType: 'platform' },
  { actionCode: 'orders.view', moduleCode: 'orders', label: '订单列表查看', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.detail', moduleCode: 'orders', label: '订单详情查看', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.contact.call', moduleCode: 'orders', label: '联系租赁客户', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.archive', moduleCode: 'orders', label: '订单归档', dataScopeType: 'store_or_above' },
  {
    actionCode: 'orders.amount.adjust',
    moduleCode: 'orders',
    label: '订单金额调整',
    dataScopeType: 'store_or_above',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  { actionCode: 'orders.aftersale.view', moduleCode: 'orders', label: '订单售后查看', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.aftersale.renewals.review', moduleCode: 'orders', label: '续租审核', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.aftersale.incidents.handle', moduleCode: 'orders', label: '异常单处理', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.aftersale.work_orders.create', moduleCode: 'orders', label: '售后工单创建', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.aftersale.resolutions.manage', moduleCode: 'orders', label: '理赔赔付处理', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.aftersale.claim_callbacks.submit', moduleCode: 'orders', label: '理赔回调登记', dataScopeType: 'platform' },
  { actionCode: 'orders.aftersale.expenses.create', moduleCode: 'orders', label: '费用凭证创建', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.aftersale.expenses.review', moduleCode: 'orders', label: '费用凭证审核（总部）与还车附加费审核', dataScopeType: 'store_or_above' },
  { actionCode: 'orders.aftersale.tax_invoices.validate', moduleCode: 'orders', label: '税票校验', dataScopeType: 'platform' },
  { actionCode: 'orders.aftersale.vendor_settlements.create', moduleCode: 'orders', label: '生成售后供应商结算', dataScopeType: 'platform' },
  { actionCode: 'orders.aftersale.vendor_settlements.manage', moduleCode: 'orders', label: '确认或取消供应商结算', dataScopeType: 'platform' },
  { actionCode: 'orders.aftersale.vendor_payments.proof', moduleCode: 'orders', label: '供应商付款凭证登记', dataScopeType: 'platform' },
  { actionCode: 'orders.aftersale.vendor_payments.callback', moduleCode: 'orders', label: '供应商付款回调登记', dataScopeType: 'platform' },
  { actionCode: 'orders.aftersale.reconciliation.export', moduleCode: 'orders', label: '售后对账导出', dataScopeType: 'platform' },
  { actionCode: 'payment.review', moduleCode: 'orders', label: '线下支付审核', dataScopeType: 'store_or_above' },
  { actionCode: 'users.manage', moduleCode: 'users', label: '用户中心管理', dataScopeType: 'platform' },
  {
    actionCode: 'vehicles.manage',
    moduleCode: 'vehicles',
    label: '车辆台账管理 / 上下架',
    dataScopeType: 'store_or_above',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  { actionCode: 'commission.manage', moduleCode: 'finance', label: '分润与结算管理', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'cooperation.partners.manage', moduleCode: 'cooperation', label: '合作方档案与服务管理', dataScopeType: 'platform' },
  { actionCode: 'cooperation.finance.view', moduleCode: 'finance', label: '合作服务账单查看', dataScopeType: 'store_or_above' },
  { actionCode: 'cooperation.finance.manage', moduleCode: 'finance', label: '合作服务账单登记', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'cooperation.finance.review', moduleCode: 'finance', label: '合作服务收款复核', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'cooperation.finance.adjustment.manage', moduleCode: 'finance', label: '合作服务账单调整', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'cooperation.finance.adjustment.review', moduleCode: 'finance', label: '合作服务账单调整复核', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'finance.view', moduleCode: 'finance', label: '财务中心查看', dataScopeType: 'platform' },
  { actionCode: 'finance.hosting_cost.collect', moduleCode: 'finance', label: '托管成本授权收款', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'finance.wallet_campaigns.manage', moduleCode: 'finance', label: '钱包充值奖励方案管理', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'finance.wallet.adjust', moduleCode: 'finance', label: '钱包充值与冲正', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  {
    actionCode: 'finance.refunds.create',
    moduleCode: 'finance',
    label: '退款单创建',
    dataScopeType: 'platform',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  {
    actionCode: 'finance.service_refunds.record', moduleCode: 'finance', label: '工单客户退款回单录入', dataScopeType: 'platform', riskLevel: 'high'
  },
  {
    actionCode: 'finance.service_refunds.verify', moduleCode: 'finance', label: '工单客户退款回单核验', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true
  },
  {
    actionCode: 'finance.refunds.review',
    moduleCode: 'finance',
    label: '退款审核',
    dataScopeType: 'platform',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  {
    actionCode: 'finance.guarantees.manage',
    moduleCode: 'finance',
    label: '保证金 / 订单金额调整',
    dataScopeType: 'store_or_above',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  { actionCode: 'finance.invite_rewards.settle', moduleCode: 'finance', label: '邀请奖励结算', dataScopeType: 'platform' },
  { actionCode: 'finance.channel_callbacks.retry', moduleCode: 'finance', label: '生产渠道回调重试', dataScopeType: 'platform' },
  { actionCode: channelDiffManage, moduleCode: 'finance', label: '渠道对账差异管理', dataScopeType: 'platform' },
  { actionCode: 'finance.reconciliation.export', moduleCode: 'finance', label: '财务对账导出', dataScopeType: 'platform' },
  {
    actionCode: 'finance.reconciliation.adjust',
    moduleCode: 'finance',
    label: '渠道对账调整凭证',
    dataScopeType: 'platform',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  { actionCode: 'wallet.withdrawals.view', moduleCode: 'wallet', label: '提现列表查看', dataScopeType: 'platform' },
  {
    actionCode: 'wallet.withdrawals.review',
    moduleCode: 'wallet',
    label: '提现审核',
    dataScopeType: 'platform',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  { actionCode: 'coupon.templates.view', moduleCode: 'coupon', label: '优惠券模板查看', dataScopeType: 'platform' },
  {
    actionCode: 'coupon.templates.manage',
    moduleCode: 'coupon',
    label: '优惠券生命周期管理 / 作废',
    dataScopeType: 'platform',
    riskLevel: 'high',
    requiresSecondConfirm: true
  },
  { actionCode: 'membership.packages.manage', moduleCode: 'membership', label: '会员套餐管理', dataScopeType: 'platform' },
  { actionCode: 'membership.view', moduleCode: 'membership', label: '会员中心查看', dataScopeType: 'platform' },
  { actionCode: 'membership.benefits.manage', moduleCode: 'membership', label: '会员权益模板管理', dataScopeType: 'platform' },
  { actionCode: 'membership.entitlements.view', moduleCode: 'membership', label: '会员用户权益查看', dataScopeType: 'platform' },
  { actionCode: 'membership.entitlements.consume', moduleCode: 'membership', label: '会员权益核销', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'membership.entitlements.freeze', moduleCode: 'membership', label: '会员权益冻结', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'membership.entitlements.revoke', moduleCode: 'membership', label: '会员权益撤销', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'membership.refunds.create', moduleCode: 'membership', label: '会员退款申请', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'membership.refunds.review', moduleCode: 'membership', label: '会员退款审核', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'membership.growth.adjust', moduleCode: 'membership', label: '会员成长值调整', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'handoff.orders.view', moduleCode: 'value-fees', label: '取还车服务单查看', dataScopeType: 'store_or_above' },
  { actionCode: 'handoff.finance.view', moduleCode: 'value-fees', label: '查看取还车服务账务', dataScopeType: 'store_or_above' },
  { actionCode: 'handoff.finance.record', moduleCode: 'value-fees', label: '登记取还车服务收付款凭证', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'handoff.orders.execute', moduleCode: 'value-fees', label: '办理本店取还车服务', dataScopeType: 'store' },
  { actionCode: 'handoff.orders.create', moduleCode: 'value-fees', label: '取还车服务单代录', dataScopeType: 'store_or_above' },
  { actionCode: 'handoff.catalog.manage', moduleCode: 'value-fees', label: '取还车项目与双价维护', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'handoff.discounts.manage', moduleCode: 'value-fees', label: '取还车付款方折扣名单维护', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'handoff.discount.apply', moduleCode: 'value-fees', label: '门店申请服务项目减免', dataScopeType: 'store_or_above' },
  { actionCode: 'handoff.discount.review', moduleCode: 'value-fees', label: '总部审核服务项目减免', dataScopeType: 'platform', riskLevel:'high' },
  { actionCode: 'value-fees.view', moduleCode: 'value-fees', label: '增值费用查看', dataScopeType: 'store_or_above' },
  { actionCode: 'value-fees.create', moduleCode: 'value-fees', label: '增值费用新增', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'value-fees.update', moduleCode: 'value-fees', label: '增值费用编辑', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'value-fees.disable', moduleCode: 'value-fees', label: '增值费用停用', dataScopeType: 'store_or_above', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'value-fees.delete', moduleCode: 'value-fees', label: '增值费用删除', dataScopeType: 'platform', riskLevel: 'high', requiresSecondConfirm: true },
  { actionCode: 'special-offer.products.manage', moduleCode: 'special-offer', label: '特惠租车配置', dataScopeType: 'platform' },
  { actionCode: 'marketing.share_invite.manage', moduleCode: 'marketing', label: '分享推广管理', dataScopeType: 'platform' },
  { actionCode: 'notifications.manage', moduleCode: 'notifications', label: '通知中心管理', dataScopeType: 'platform' },
  { actionCode: 'community.posts.review', moduleCode: 'community', label: '社区帖子审核', dataScopeType: 'platform' },
  { actionCode: 'content.ratings.review', moduleCode: 'content', label: '车辆营地路线评价审核', dataScopeType: 'platform' },
  { actionCode: 'community.operations.manage', moduleCode: 'community', label: '社区运营管理', dataScopeType: 'platform' },
  { actionCode: 'community.reports.handle', moduleCode: 'community', label: '评论举报处理', dataScopeType: 'platform' },
  { actionCode: 'hosting.purchase.review', moduleCode: 'hosting', label: '托管购车审核', dataScopeType: 'platform' },
  { actionCode: 'hosting.owner_car.review', moduleCode: 'hosting', label: '自有车托管审核', dataScopeType: 'platform' },
  { actionCode: 'hosting.operations.manage', moduleCode: 'hosting', label: '托管运营管理', dataScopeType: 'platform' },
  { actionCode: 'fulfillment.dispatch', moduleCode: 'fulfillment', label: '现场执行记录', dataScopeType: 'store_or_above' },
  { actionCode: 'content.home', moduleCode: 'content', label: '首页内容配置', dataScopeType: 'store_or_above' },
  { actionCode: 'content.page_decoration.manage', moduleCode: 'content', label: '页面装修管理', dataScopeType: 'platform' },
  { actionCode: 'content.rental_rules', moduleCode: 'content', label: '租车须知配置', dataScopeType: 'store_or_above' },
  { actionCode: 'content.help_articles.manage', moduleCode: 'content', label: '帮助文章管理', dataScopeType: 'platform' },
  { actionCode: 'content.reception_channels.view', moduleCode:'content', label:'查看接待渠道', dataScopeType:'platform' },
  { actionCode: 'content.reception_channels.edit', moduleCode:'content', label:'编辑接待渠道', dataScopeType:'platform' },
  { actionCode: 'content.reception_channels.activate', moduleCode:'content', label:'启停接待渠道', dataScopeType:'platform' },
  { actionCode: 'content.customer_service.manage', moduleCode: 'content', label: '客服工单处理', dataScopeType: 'platform' },
  { actionCode: 'system.accounts.manage', moduleCode: 'system', label: '系统账号管理', dataScopeType: 'platform' },
  { actionCode: 'system.settings.manage', moduleCode: 'system', label: '系统配置管理', dataScopeType: 'platform' },
  { actionCode: 'system.roles.manage', moduleCode: 'system', label: '角色权限配置', dataScopeType: 'platform' },
  { actionCode: 'system.audit.view', moduleCode: 'system', label: '审计日志查看', dataScopeType: 'platform' }
]

const pcAdminRoleCodes = new Set(['pc_admin', 'store_operator', 'finance_admin', 'content_admin'])
const additionalPermissionCatalogItems: SystemPermissionCatalogItem[] = [
  { actionCode: 'fulfillment.acceptance.reopen', moduleCode: 'fulfillment', label: '更正冻结验收版本', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'hosting.cost.manage', moduleCode: 'hosting', label: '办理托管成本单与服务', dataScopeType: 'store_or_above', riskLevel: 'high' },
  { actionCode: 'rental.handoff.delegation.request', moduleCode: 'fulfillment', label: '总部发起取还车代办', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'rental.handoff.delegation.review', moduleCode: 'fulfillment', label: '总部复核取还车代办', dataScopeType: 'platform', riskLevel: 'high' },
  { actionCode: 'fulfillment.repair.record', moduleCode: 'fulfillment', label: '代录本店维修完工', dataScopeType: 'store' },
  { actionCode: 'fulfillment.partner.record', moduleCode: 'fulfillment', label: '代录本店合作服务履约', dataScopeType: 'store' },
  { actionCode: 'hosting.parking.intake', moduleCode: 'fulfillment', label: '办理本店静态停放入场', dataScopeType: 'store' },
  { actionCode: 'ops.fulfillment.view', moduleCode: 'fulfillment', label: '查看本店履约任务', dataScopeType: 'store' },
  { actionCode: 'ops.fulfillment.update', moduleCode: 'fulfillment', label: '处理本店履约任务', dataScopeType: 'store' },
  { actionCode: 'rental.handoff.operate', moduleCode: 'fulfillment', label: '办理本店取还车', dataScopeType: 'store' },
  {
    actionCode: 'orders.decision.review',
    moduleCode: 'orders',
    label: '订单确认 / 拒单',
    dataScopeType: 'store_or_above',
    riskLevel: 'high',
    requiresSecondConfirm: true
  }
]

permissionCatalog.push(...additionalPermissionCatalogItems)

const allPcAdminPermissions = permissionCatalog.filter(item => !salesFinancePermissions.includes(item.actionCode) && !item.actionCode.startsWith('finance.service_refunds.')).map((item) => item.actionCode)
const storeBusinessPermissions = permissionCatalog.filter(item => ['store', 'store_or_above', 'self_or_store'].includes(item.dataScopeType)).map(item => item.actionCode)

// 还车附加费审核须显式授权，不能随门店工作区白名单自动授予经理。
const defaultManagerPermissions = storeBusinessPermissions.filter(code => code !== 'orders.aftersale.expenses.review')

export function allowsStaffRoleScope(code: string, scope: string) {
  if (['store_manager', 'regional_manager', 'store_finance', 'store_customer_service', 'store_operator', 'mobile_admin'].includes(code)) return scope === 'store'
  if (['platform_customer_service', 'finance_admin', 'pc_admin'].includes(code)) return scope === 'headquarters'
  return true
}

export const roleDefinitions: SystemRoleDefinition[] = [
  {
    id: 2,
    code: 'pc_admin',
    name: '平台管理员',
    type: 'admin',
    description: '平台全量后台管理角色',
    defaultPermissions: allPcAdminPermissions
  },
  {
    id: 3,
    code: 'mobile_admin',
    name: '现场员工',
    type: 'admin',
    description: '移动履约执行角色',
    defaultPermissions: ['handoff.orders.view', 'handoff.orders.create',
      'handoff.orders.execute', 'handoff.discount.apply', 'hosting.parking.intake',
      'rental.handoff.operate',
      'ops.fulfillment.view',
      'ops.fulfillment.update',
      'value-fees.view',
      'value-fees.create',
      'value-fees.update',
      'value-fees.disable'
    ]
  },
  {
    id: 9,
    code: 'service_cleaning_executor',
    name: '整备执行人员',
    type: 'admin',
    description: '仅执行整备、清洁和维护工单，不得访问财务审批',
    defaultPermissions: ['fulfillment.dispatch']
  },
  {
    id: 10,
    code: 'service_repair_executor',
    name: '维修执行人员',
    type: 'admin',
    description: '仅执行维修工单，不得访问财务审批',
    defaultPermissions: ['fulfillment.dispatch']
  },
  {
    id: 5,
    code: 'store_operator',
    name: '门店运营',
    type: 'admin',
    description: '门店资料、任务与现场履约协同角色',
    defaultPermissions: ['handoff.discount.apply', 'handoff.orders.view', 'handoff.orders.create', 'handoff.orders.execute', 'hosting.parking.intake', 'rental.handoff.operate', 'stores.view', 'fulfillment.dispatch', 'orders.view', 'orders.detail', 'value-fees.view', 'value-fees.create', 'value-fees.update', 'value-fees.disable']
  },
  {
    id: 11, code: 'store_customer_service', name: '门店客服', type: 'admin',
    description: '处理本店客户订单和现场取还车',
    defaultPermissions: ['handoff.discount.apply', 'handoff.orders.view', 'handoff.orders.create', 'handoff.orders.execute', 'orders.view', 'rental.handoff.operate']
  },
  {
    id: 12, code: 'platform_customer_service', name: '平台客服', type: 'admin',
    description: '处理全平台客服工单、订单咨询和售后，不办理门店取还车',
    defaultPermissions: ['handoff.orders.view', 'handoff.orders.create', 'content.customer_service.manage', 'orders.view', 'orders.detail', 'orders.contact.call', 'orders.aftersale.view', 'orders.aftersale.renewals.review', 'orders.aftersale.incidents.handle', 'orders.aftersale.work_orders.create']
  },
  {
    id: 14, code: 'store_manager', name: '门店经理', type: 'admin',
    description: '管理授权门店的业务及财务审核，不包含平台专属操作',
    defaultPermissions: [...defaultManagerPermissions]
  },
  {
    id: 15, code: 'regional_manager', name: '区域经理', type: 'admin',
    description: '管理明确授权的多家门店，与门店经理使用相同业务权限，不自动获得其他门店权限',
    defaultPermissions: [...defaultManagerPermissions]
  },
  {
    id: 13, code: 'store_finance', name: '门店财务', type: 'admin',
    description: '处理授权门店的合作账单登记、调整与独立复核，不授予平台钱包权限',
    defaultPermissions: ['handoff.finance.view', 'payment.review', 'cooperation.finance.view', 'cooperation.finance.manage', 'cooperation.finance.review', 'cooperation.finance.adjustment.manage', 'cooperation.finance.adjustment.review']
  },
  {
    id: 6,
    code: 'finance_admin',
    name: '总部财务',
    type: 'admin',
    description: '支付单、退款、钱包与对账处理角色',
    defaultPermissions: [
      'payment.review',
      'cooperation.finance.view',
      'cooperation.finance.review',
      'cooperation.finance.adjustment.review',
      'finance.view', ...salesFinancePermissions,
      'handoff.finance.view', 'handoff.finance.record',
      'finance.hosting_cost.collect',
      'finance.wallet.adjust',
      'finance.refunds.create',
      'finance.refunds.review',
      'finance.guarantees.manage',
      'finance.invite_rewards.settle',
      'finance.reconciliation.export',
      channelDiffManage,
      'finance.reconciliation.adjust',
      'wallet.withdrawals.view',
      'wallet.withdrawals.review'
    ]
  },
  {
    id: 7,
    code: 'content_admin',
    name: '内容运营',
    type: 'admin',
    description: '内容配置、帮助文章和社区治理角色',
    defaultPermissions: ['content.home', 'content.page_decoration.manage', 'content.help_articles.manage', 'content.customer_service.manage', 'community.posts.review', 'content.ratings.review', 'community.operations.manage']
  },
  {
    id: 1,
    code: 'normal',
    name: '普通用户',
    type: 'customer',
    description: '小程序 C 端默认用户角色',
    defaultPermissions: []
  }
]

export function findSystemRoleDefinition(roleCode: string) {
  return roleDefinitions.find((role) => role.code === roleCode)
}

export function toSystemRoleRecord(role: SystemRoleDefinition): SystemRoleRecord {
  return {
    id: role.id,
    code: role.code,
    name: role.name,
    type: role.type
  }
}

export function getDefaultCustomerRole() {
  const role = findSystemRoleDefinition('normal')
  if (!role) {
    throw new Error('normal role definition missing')
  }
  return toSystemRoleRecord(role)
}

export function resolveAccountUserTypeForRole(roleCode: string) {
  if (roleCode === 'mobile_admin') {
    return 'mobile_admin'
  }
  if (pcAdminRoleCodes.has(roleCode)) {
    return 'pc_admin'
  }
  return 'customer'
}

export function isStaffApplicationRoleAllowed(targetUserType: string, roleCode: string) {
  if (targetUserType === 'mobile_admin') {
    return roleCode === 'mobile_admin'
  }
  if (targetUserType === 'pc_admin') {
    return pcAdminRoleCodes.has(roleCode)
  }
  return false
}

export function normalizePermissionValues(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  const permissions: string[] = []
  const seen = new Set<string>()

  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }
    const permission = item.trim()
    if (!permission || seen.has(permission)) {
      continue
    }
    seen.add(permission)
    permissions.push(permission)
  }

  return permissions
}

export function normalizeRoleValues(value: unknown): SystemRoleRecord[] {
  if (!Array.isArray(value)) {
    return []
  }

  const roles: SystemRoleRecord[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item && typeof item === 'object' ? item as Partial<SystemRoleRecord> : {}
    const id = Number(input.id)
    const code = typeof input.code === 'string' ? input.code.trim() : ''
    const name = typeof input.name === 'string' ? input.name.trim() : ''
    const type = input.type === 'customer' ? 'customer' : 'admin'

    if (!Number.isInteger(id) || id <= 0 || !code || !name || seen.has(code)) {
      continue
    }

    seen.add(code)
    roles.push({ id, code, name, type })
  }

  return roles
}

export function toPermissionCatalogPayload(item: SystemPermissionCatalogItem) {
  return {
    actionCode: item.actionCode,
    moduleCode: item.moduleCode,
    label: item.label,
    dataScopeType: item.dataScopeType,
    riskLevel: item.riskLevel ?? 'normal',
    requiresSecondConfirm: item.requiresSecondConfirm === true
  }
}

export async function resolveRolePermissionSources(
  client: Pick<Prisma.TransactionClient, 'adminRolePermission'>,
  rolesInput: unknown
): Promise<PermissionSourceRecord[]> {
  const roles = normalizeRoleValues(rolesInput)
  const roleCodes = roles.map((role) => role.code)

  if (roleCodes.length === 0) {
    return []
  }

  const records = await client.adminRolePermission.findMany({
    where: {
      roleCode: {
        in: roleCodes
      }
    }
  })
  const recordByCode = new Map(records.map((record) => [record.roleCode, record]))
  const catalogByActionCode = new Map(permissionCatalog.map((item) => [item.actionCode, item]))
  const sources: PermissionSourceRecord[] = []
  const seen = new Set<string>()

  for (const role of roles) {
    const definition = findSystemRoleDefinition(role.code)
    const record = recordByCode.get(role.code)
    const rolePermissions = record
      ? normalizePermissionValues(record.permissions)
      : definition?.defaultPermissions ?? []
    const source = record ? 'stored_role_permission' : 'default_role_definition'

    for (const actionCode of rolePermissions) {
      const key = `${role.code}:${actionCode}`
      const catalogItem = catalogByActionCode.get(actionCode)
      if (seen.has(key)) {
        continue
      }
      const catalogPayload = catalogItem
        ? toPermissionCatalogPayload(catalogItem)
        : {
            actionCode,
            moduleCode: actionCode.split('.')[0] ?? '',
            label: actionCode,
            dataScopeType: 'platform',
            riskLevel: 'normal' as const,
            requiresSecondConfirm: false
          }

      seen.add(key)
      sources.push({
        ...catalogPayload,
        role,
        source
      })
    }
  }

  return sources
}

export async function resolveRolePermissions(
  client: Pick<Prisma.TransactionClient, 'adminRolePermission'>,
  rolesInput: unknown,
  workspaceScope?: string | null
) {
  const sources = await resolveRolePermissionSources(client, rolesInput)
  const permissions = normalizePermissionValues(sources.map((source) => source.actionCode))
  return workspaceScope === 'store' ? permissions.filter(code => storeBusinessPermissions.includes(code)) : permissions
}
