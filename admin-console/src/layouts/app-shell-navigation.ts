export interface AppShellMenuItem {
  to: string
  label: string
  helper: string
  actionCode: string
  anyActionCodes?: string[]
}

export interface AppShellMenuGroup {
  key: string
  label: string
  helper: string
  items: AppShellMenuItem[]
}

const cooperationEnabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED !== 'false'
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED !== 'false'

// 唯一菜单定义：按当前业务事实源归属。
export const menuGroups: AppShellMenuGroup[] = [
  { key: 'workspace', label: '工作台', helper: '待办、风险与快捷入口', items: [
    { to: '/', label: '运营工作台', helper: '全局待办与关键风险', actionCode: 'dashboard.view' },
  ] },
  { key: 'value-fees', label: '费用与增值', helper: '所有客户增值费用统一配置', items: [
    { to: '/value-fees', label: '增值费用中心', helper: '保险、附加服务、门店服务与异地还车费用', actionCode: 'value-fees.view' },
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
  ] },
  { key: 'mall', label: '房车商城', helper: '新车、二手、寄售与配件交易', items: [
    { to: '/mall', label: '商城管理', helper: '销售分类、车源审核与交易订单', actionCode: 'finance.view', anyActionCodes: ['finance.view', 'mall.listings.view', 'mall.leads.manage', 'mall.appointments.manage', 'mall.consignments.view'] },
  ] },
  { key: 'hosting', label: '托管中心', helper: '托管申请、审核与资产运营', items: [
    { to: '/hosting/purchase-applications', label: '托管购车', helper: '申请审核', actionCode: 'hosting.purchase.review' },
    { to: '/hosting/owner-car-applications', label: '自有车托管', helper: '申请审核', actionCode: 'hosting.owner_car.review' },
    { to: '/hosting/operations', label: '托管运营', helper: '车辆合同与收益', actionCode: 'hosting.operations.manage' },
    { to: '/hosting/static-parking', label: '静态停放托管', helper: '车型套餐与申请审核', actionCode: 'hosting.operations.manage' },
    { to: '/hosting/crowdfunding', label: '众筹运营', helper: '托管车辆项目、认购与份额', actionCode: 'crowdfunding.operations.manage' },
  ] },
  { key: 'cooperation-services', label: '合作与服务', helper: '合作方、服务目录、服务订单与履约', items: [
    ...(cooperationEnabled ? [{ to: '/cooperation/service-inquiries', label: '供应商采购询价', helper: '维修维保、营地和旅游路线的定向询报价', actionCode: 'cooperation.services.manage' }] : []),
    ...(cooperationEnabled ? [{ to: '/cooperation/partners', label: '合作方档案', helper: '主体身份、资源关联、结算账户和服务能力', actionCode: 'cooperation.partners.manage' }] : []),
    ...(cooperationEnabled ? [{ to: '/cooperation/service-catalog', label: '平台服务项目目录', helper: '维护服务项目、业务类别和适用业务线', actionCode: 'cooperation.services.manage' }] : []),
    ...(cooperationEnabled ? [{ to: '/cooperation/service-center', label: '服务中心', helper: '服务预约、统一履约工单和验收状态', actionCode: 'cooperation.services.manage' }] : []),
    ...(cooperationEnabled ? [{ to: '/cooperation/vehicle-operating-assignments', label: '车辆经营分配', helper: '平台分配、转配和收回代理商经营车辆', actionCode: 'cooperation.partners.manage' }] : []),
  ] },
  { key: 'vehicles', label: '车辆资源', helper: '车型模板与车辆资源状态', items: [
    { to: '/brand-models', label: '品牌库', helper: '品牌型号资料与录入参考', actionCode: 'vehicles.manage' },
    { to: '/vehicle-models', label: '车型库', helper: '车辆分类字典', actionCode: 'vehicles.manage' },
    { to: '/vehicles', label: '车辆库', helper: '车辆台账、资源状态与锁定', actionCode: 'vehicles.manage' },
    { to: '/vehicle-calendar', label: '车辆使用日历', helper: '订单占用、调拨、整备和利用率', actionCode: 'vehicles.manage' },
  ] },
  { key: 'stores', label: '门店网络', helper: '城市、门店与服务网络', items: [
    { to: '/stores', label: '城市门店', helper: '门店与资源配置', actionCode: 'stores.view' },
  ] },
  { key: 'finance', label: '财务资金', helper: '收付款、分润、供应商应付与审核', items: [
    { to: '/finance/settlements', label: '对账与结算中心', helper: '合作应收、分润方案与结算、供应商应付分账处理', actionCode: 'finance.view', anyActionCodes: ['finance.view', ...(cooperationEnabled ? ['cooperation.finance.view'] : []), ...(commissionEnabled ? ['commission.manage'] : [])] },
    { to: '/finance', label: '财务中心', helper: '支付单与流水', actionCode: 'finance.view' },
    { to: '/orders/review', label: '支付审核', helper: '跨业务凭证审核', actionCode: 'payment.review' },
    { to: '/wallet/withdrawals', label: '提现审核', helper: '钱包资金流', actionCode: 'wallet.withdrawals.view' },
  ] },
  { key: 'users-membership', label: '用户与会员', helper: '账号、驾照与会员权益', items: [
    { to: '/users', label: '用户中心', helper: '账号与驾照审核', actionCode: 'users.manage' },
    { to: '/membership/packages', label: '会员中心', helper: '套餐与权益', actionCode: 'membership.packages.manage' },
  ] },
  { key: 'marketing', label: '营销与通知', helper: '优惠券、推广与消息触达', items: [
    { to: '/coupons', label: '优惠券中心', helper: '模板与库存', actionCode: 'coupon.templates.view' },
    { to: '/marketing/share-invite', label: '分享推广', helper: '邀请奖励与成就', actionCode: 'marketing.share_invite.manage' },
    { to: '/notifications', label: '通知中心', helper: '模板与发送记录', actionCode: 'notifications.manage' },
  ] },
  { key: 'content-community', label: '内容与社区', helper: '页面配置、帮助与社区治理', items: [
    { to: '/media/library', label: '媒体资源中心', helper: '图片、视频与 OSS 对象镜像', actionCode: 'content.page_decoration.manage' },
    { to: '/customer-service/reception', label: '统一接待', helper: '会话、回复与咨询需求', actionCode: 'content.customer_service.manage' },
    { to: '/content/home', label: '页面装修', helper: '首页与业务页资源统一管理', actionCode: 'content.page_decoration.manage' },
    { to: '/content/rental-rules', label: '租车须知', helper: '文档配置', actionCode: 'content.rental_rules' },
    { to: '/content/help', label: '帮助文章', helper: '分类与协议', actionCode: 'content.help_articles.manage' },
    { to: '/community/posts', label: '社区审核', helper: '帖子审核与精选', actionCode: 'community.posts.review' },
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
  { key: 'partner-workbench', label: '合作方工作台', helper: '本人收益与结算进度', items: [
    ...(cooperationEnabled ? [{ to: '/partner/service-inquiries', label: '我的询价', helper: '仅查看受邀采购需求并回复本人报价', actionCode: 'cooperation.inquiries.self' }] : []),
    ...(cooperationEnabled ? [{ to: '/partner/vehicles', label: '我的车辆', helper: '查看本人作为来源方或经营方的车辆', actionCode: 'cooperation.vehicles.self' }] : []),
    { to: '/partner/earnings', label: '我的分润', helper: '仅查看本人分润、调整和结算状态', actionCode: 'commission.earnings.self' },
  ] },
].filter(group => group.items.length > 0)

export const menuItems: AppShellMenuItem[] = menuGroups.flatMap(group => group.items)
function visible(item: AppShellMenuItem, permissions: Set<string>) {
  return (item.anyActionCodes ?? [item.actionCode]).some(code => permissions.has(code))
}
export function buildAuthorizedMenuItems(permissionSet: Set<string>) {
  return menuItems.filter(item => visible(item, permissionSet))
}
export function buildAuthorizedMenuGroups(permissionSet: Set<string>) {
  return menuGroups.map(group => ({ ...group, items: group.items.filter(item => visible(item, permissionSet)) })).filter(group => group.items.length > 0)
}
