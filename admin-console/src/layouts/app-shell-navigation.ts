import { mallCodes, salesCodes } from '@/stores/sales-access'
import { handoffServicesEnabled, cooperationManagementEnabled, cooperationServiceEnabled, rentalCommissionEnabled, rentalReconciliationEnabled } from '@/config/business-features'

export interface AppShellMenuItem {
  to: string
  label: string
  helper: string
  actionCode: string
  anyActionCodes?: string[]
  platformOnly?: boolean
}

export interface AppShellMenuGroup {
  key: string
  label: string
  helper: string
  items: AppShellMenuItem[]
}

// 唯一菜单定义：按当前业务事实源归属。
export const menuGroups: AppShellMenuGroup[] = [
  { key: 'workspace', label: '工作台', helper: '待办、风险与快捷入口', items: [
    { to: '/', label: '运营工作台', helper: '全局待办与关键风险', actionCode: 'dashboard.view' },
  ] },
  { key: 'value-fees', label: '费用与增值', helper: '所有客户增值费用统一配置', items: [
    { to: '/value-fees', label: '增值费用中心', helper: '保险、附加服务、门店服务与异地还车费用', actionCode: 'value-fees.view' },
    ...(handoffServicesEnabled || cooperationManagementEnabled ? [{ to: '/value-fees/handoff-services', label: '取还车服务', helper: handoffServicesEnabled ? '服务项目、服务单与逐项结算' : '取还与停车计费规则', anyActionCodes: handoffServicesEnabled ? ['handoff.finance.view','handoff.orders.view','handoff.orders.create','handoff.discounts.manage','handoff.catalog.manage'] : undefined, actionCode: handoffServicesEnabled ? 'handoff.catalog.manage' : 'cooperation.partners.manage' }] : []),
  ] },
  { key: 'leasing', label: '租赁运营', helper: '普通租赁、特惠产品与订单履约', items: [
    { to: '/orders', label: '租赁订单', helper: '支付确认、取还车节点与订单流转', actionCode: 'orders.view' },
    { to: '/special-offers', label: '特惠租赁产品', helper: '套餐与库存', actionCode: 'special-offer.products.manage' },
    { to: '/orders/aftersale', label: '订单售后', helper: '续租与异常单', actionCode: 'orders.aftersale.view' },
  ] },
  { key: 'travel-campsite', label: '营地与旅游', helper: '营地资源、旅游产品与订单履约', items: [
    { to: '/campsite/bookings', label: '营地预订', helper: '确认预订、入住离营与退款', actionCode: 'campsite.bookings.view' },
    { to: '/campsite/resources', label: '营地资源', helper: '营地与营位配置', actionCode: 'campsite.resources.manage' },
    { to: '/tour/bookings', label: '旅游订单', helper: '成团确认、出发完成与退款', actionCode: 'tour.bookings.view' },
    { to: '/tour/resources', label: '旅游产品', helper: '可售线路、价格与团期配置', actionCode: 'tour.resources.manage' },
  ] },
  { key: 'enterprise', label: '企业服务', helper: '企业租车、团建与长期用车需求', items: [
    { to: '/enterprise/bookings', label: '企业租车与团建', helper: '合同、发票、授信与对公结算准备度', actionCode: 'enterprise.bookings.manage' },
    { to: '/enterprise/master-orders', label: '企业主订单', helper: '查询主订单与租赁子订单', actionCode: 'enterprise.bookings.manage' },
  ] },
  { key: 'mall', label: '房车商城', helper: '新车、二手、寄售与配件交易', items: [
    { to: '/mall', label: '商城管理', helper: '销售分类、车源审核与交易订单', actionCode: 'sales_orders.view', anyActionCodes: mallCodes },
  ] },
  { key: 'hosting', label: '托管中心', helper: '托管申请、审核与资产运营', items: [
    { to: '/hosting/purchase-applications', label: '托管购车', helper: '申请审核', actionCode: 'hosting.purchase.review' },
    { to: '/hosting/owner-car-applications', label: '自有车托管', helper: '申请审核', actionCode: 'hosting.owner_car.review' },
    { to: '/hosting/cost-charges', label: '托管成本收款', helper: '授权收款与车主待付查询', actionCode: 'finance.hosting_cost.collect' },
    { to: '/hosting/operations', label: '托管运营', helper: '车辆合同、收益与成本服务', actionCode: 'hosting.operations.manage', anyActionCodes: ['hosting.operations.manage', 'hosting.cost.manage'] },
    { to: '/hosting/static-parking', label: '静态停放托管', helper: '申请、验车与停放记录', actionCode: 'hosting.operations.manage', anyActionCodes: ['hosting.operations.manage', 'hosting.parking.intake'] },
  ] },
  { key: 'vehicles', label: '车辆资源', helper: '车型模板与车辆资源状态', items: [
    { to: '/brand-models', label: '品牌库', helper: '品牌型号资料与录入参考', actionCode: 'vehicles.manage' },
    { to: '/vehicle-pricing', label: '车辆价格策略', helper: '手动时段规则与逐日挂牌价', actionCode: 'vehicles.manage' },
    { to: '/vehicle-models', label: '车型库', helper: '车辆分类字典', actionCode: 'vehicles.manage' },
    { to: '/vehicles', label: '车辆库', helper: '车辆台账、资源状态与锁定', actionCode: 'vehicles.manage' },
    { to: '/vehicle-calendar', label: '车辆使用日历', helper: '订单占用、调拨、整备和利用率', actionCode: 'vehicles.manage' },
  ] },
  ...(rentalReconciliationEnabled ? [{ key: 'rental-settlements', label: rentalCommissionEnabled ? '分润与结算' : '租赁对账', helper: rentalCommissionEnabled ? '租赁订单和合作服务对账' : '核对租赁订单结算明细', items: [
    ...(rentalCommissionEnabled ? [
      { to: '/finance/rental-settlements/plans', label: 'B端分润方案', helper: '维护车辆结算与服务方分润', actionCode: 'commission.manage' },
      { to: '/finance/rental-settlements/orders', label: '订单分账', helper: '核对租赁主单分账', actionCode: 'commission.manage' },
    ] : []),
    { to: '/finance/rental-settlements/reconciliation', label: rentalCommissionEnabled ? '结算明细与导出' : '租赁结算明细', helper: '按科目查阅及导出总表', actionCode: 'commission.manage', platformOnly: true },
  ] }] : []),
  ...(cooperationManagementEnabled || handoffServicesEnabled ? [{ key: 'cooperation-services', label: '合作服务', helper: '合作方建档和履约', items: [
    ...(cooperationManagementEnabled ? [{ to: '/cooperation-services/partners', label: '合作方档案', helper: '组织、用途和结算账户', actionCode: 'cooperation.partners.manage' }] : []),
    ...(cooperationServiceEnabled || handoffServicesEnabled ? [{ to: '/cooperation-services/orders', label: '服务单', helper: '服务进度、费用与车辆订单', actionCode: 'cooperation.partners.manage', anyActionCodes: handoffServicesEnabled ? [...(cooperationServiceEnabled ? ['cooperation.partners.manage'] : []),'handoff.orders.view','handoff.orders.create','handoff.finance.view','handoff.orders.self'] : undefined }] : []),
  ] }] : []),
  { key: 'stores', label: '门店网络', helper: '城市、门店与服务网络', items: [
    { to: '/stores', label: '城市门店', helper: '门店与资源配置', actionCode: 'stores.view' },
  ] },
  { key: 'finance', label: '财务资金', helper: '收付款、对账与审核', items: [
    { to: '/finance/settlements', label: '对账与结算中心', helper: '平台收付款、对账与基础结算', actionCode: 'finance.view' },
    { to: '/finance', label: '财务中心', helper: '支付单与流水', actionCode: 'finance.view' },
    { to: '/finance/service-refund-receipts', label: '工单退款回单', helper: '录入与核验客户银行退款回单', actionCode: 'finance.service_refunds.record', anyActionCodes: ['finance.service_refunds.record', 'finance.service_refunds.verify'], platformOnly: true },
    { to: '/finance/recharge-campaigns', label: '充值奖励方案', helper: '配置充值本金与奖励规则', actionCode: 'finance.view' },
    { to: '/orders/review', label: '支付审核', helper: '跨业务凭证审核', actionCode: 'payment.review' },
    { to: '/wallet/withdrawals', label: '提现审核', helper: '钱包资金流', actionCode: 'wallet.withdrawals.view' },
  ] },
  { key: 'users-membership', label: '用户与会员', helper: '账号、驾照与会员权益', items: [
    { to: '/users', label: '用户中心', helper: '账号与驾照审核', actionCode: 'users.manage' },
    { to: '/membership/packages', label: '会员中心', helper: '套餐与权益', actionCode: 'membership.view' },
  ] },
  { key: 'marketing', label: '营销与通知', helper: '优惠券、推广与消息触达', items: [
    { to: '/coupons', label: '优惠券中心', helper: '模板与库存', actionCode: 'coupon.templates.view' },
    { to: '/marketing/share-invite', label: '分享推广', helper: '邀请奖励与成就', actionCode: 'marketing.share_invite.manage' },
    { to: '/notifications', label: '通知中心', helper: '模板与发送记录', actionCode: 'notifications.manage' },
  ] },
  { key: 'content-community', label: '内容与社区', helper: '页面配置、帮助与社区治理', items: [
    { to: '/media/library', label: '媒体资源中心', helper: '图片、视频与 OSS 对象镜像', actionCode: 'content.page_decoration.manage' },
    { to: '/customer-service/channels', label: '渠道设置', helper: '统一接待的渠道应用与凭据', actionCode: 'content.reception_channels.view' },
    { to: '/customer-service/reception', label: '统一接待', helper: '会话、回复与咨询需求', actionCode: 'content.customer_service.manage' },
    { to: '/content/home', label: '页面装修', helper: '首页与业务页资源统一管理', actionCode: 'content.page_decoration.manage' },
    { to: '/content/rental-rules', label: '租车须知', helper: '文档配置', actionCode: 'content.rental_rules' },
    { to: '/content/help', label: '帮助文章', helper: '分类与协议', actionCode: 'content.help_articles.manage' },
    { to: '/community/posts', label: '社区审核', helper: '帖子审核与精选', actionCode: 'community.posts.review' },
    { to: '/ratings', label: '评价审核', helper: '车辆、营地与旅行路线评价', actionCode: 'content.ratings.review' },
    { to: '/community/reports', label: '评论举报', helper: '评论治理与举报处理', actionCode: 'community.reports.handle' },
    { to: '/community/operations', label: '社区运营', helper: '话题与推荐位', actionCode: 'community.operations.manage' },
  ] },
  { key: 'system', label: '系统管理', helper: '账号、配置、合同、角色与审计', items: [
    { to: '/system/accounts', label: '系统账号', helper: '账号与角色绑定', actionCode: 'system.accounts.manage' },
    { to: '/system/settings', label: '系统配置', helper: '地图、支付与平台参数', actionCode: 'system.settings.manage' },
    { to: '/system/contract-center', label: '合同与协议中心', helper: '模板、签署记录与电子签对接', actionCode: 'system.settings.manage' },
    { to: '/system/roles', label: '角色权限', helper: '动作权限配置', actionCode: 'system.roles.manage' },
    { to: '/system/audit-logs', label: '审计日志', helper: '敏感操作追踪', actionCode: 'system.audit.view' },
  ] },
].filter(group => group.items.length > 0)

export const menuItems: AppShellMenuItem[] = menuGroups.flatMap(group => group.items)
function visible(item: AppShellMenuItem, permissions: Set<string>, isPlatform: boolean) {
  if (item.platformOnly && !isPlatform) return false
  if (permissions.has('handoff.orders.self')) return item.to === '/cooperation-services/orders'
  return (item.anyActionCodes ?? [item.actionCode]).some(code => (isPlatform || !salesCodes.includes(code)) && permissions.has(code))
}
export function buildAuthorizedMenuItems(permissionSet: Set<string>, isPlatform = false) {
  return menuItems.filter(item => visible(item, permissionSet, isPlatform))
}
export function buildAuthorizedMenuGroups(permissionSet: Set<string>, isPlatform = false) {
  return menuGroups.map(group => ({ ...group, items: group.items.filter(item => visible(item, permissionSet, isPlatform)) })).filter(group => group.items.length > 0)
}
