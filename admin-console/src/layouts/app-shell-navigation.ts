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

const cooperationEnabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true'
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'

// 唯一菜单定义：按业务域归属，旧地址只在路由中保留兼容。
export const menuGroups: AppShellMenuGroup[] = [
  { key: 'workspace', label: '工作台', helper: '待办、风险与快捷入口', items: [
    { to: '/', label: '运营工作台', helper: '全局待办与关键风险', actionCode: 'dashboard.view' },
  ] },
  { key: 'leasing', label: '租赁运营', helper: '普通租赁、特惠产品与订单履约', items: [
    { to: '/orders', label: '租赁订单', helper: '支付确认、取还车节点与订单流转', actionCode: 'orders.view' },
    { to: '/special-offers', label: '特惠租赁产品', helper: '套餐与库存', actionCode: 'special-offer.products.manage' },
    { to: '/orders/aftersale', label: '订单售后', helper: '续租与异常单', actionCode: 'orders.aftersale.view' },
    { to: '/fulfillment/tasks', label: '履约记录汇总', helper: '订单节点汇总与异常兜底', actionCode: 'fulfillment.dispatch' },
  ] },
  { key: 'travel-campsite', label: '营地与旅游', helper: '营地资源、旅游产品与订单履约', items: [
    { to: '/campsite/bookings', label: '营地预订', helper: '确认预订、入住离营与退款', actionCode: 'campsite.bookings.view' },
    { to: '/campsite/resources', label: '营地资源', helper: '营地与营位配置', actionCode: 'campsite.resources.manage' },
    { to: '/tour/bookings', label: '旅游订单', helper: '成团确认、出发完成与退款', actionCode: 'tour.bookings.view' },
    { to: '/tour/resources', label: '旅游产品', helper: '可售线路、价格与团期配置', actionCode: 'tour.resources.manage' },
    ...(cooperationEnabled ? [{ to: '/cooperation/directories', label: '导游与线路合作目录', helper: '导游及合作线路资料，不是可售旅游产品', actionCode: 'cooperation.partners.manage' }] : []),
  ] },
  { key: 'enterprise', label: '企业服务', helper: '企业租车、团建与长期用车需求', items: [
    { to: '/enterprise/bookings', label: '企业租车与团建', helper: '合同、发票、授信与对公结算准备度', actionCode: 'enterprise.bookings.manage' },
  ] },
  { key: 'mall', label: '房车商城', helper: '新车、二手、寄售与配件交易', items: [
    { to: '/mall', label: '商城管理', helper: '销售分类、交易订单与建设进度', actionCode: 'finance.view' },
  ] },
  { key: 'hosting', label: '托管中心', helper: '托管申请、审核与资产运营', items: [
    { to: '/hosting/purchase-applications', label: '托管购车', helper: '申请审核', actionCode: 'hosting.purchase.review' },
    { to: '/hosting/owner-car-applications', label: '自有车托管', helper: '申请审核', actionCode: 'hosting.owner_car.review' },
    { to: '/hosting/self-use-requests', label: '托管自用', helper: '订单审核', actionCode: 'hosting.self_use.review' },
    { to: '/hosting/operations', label: '托管运营', helper: '车辆合同与收益', actionCode: 'hosting.operations.manage' },
    { to: '/hosting/static-parking', label: '静态停放托管', helper: '车型套餐与申请审核', actionCode: 'hosting.operations.manage' },
  ] },
  { key: 'crowdfunding', label: '众筹中心', helper: '众筹项目、认购与份额运营', items: [
    { to: '/crowdfunding/projects', label: '众筹运营', helper: '车型项目与份额', actionCode: 'crowdfunding.operations.manage' },
  ] },
  { key: 'cooperation-services', label: '合作服务', helper: '合作预约、停车及成组取还', items: [
    ...(cooperationEnabled ? [{ to: '/cooperation/services', label: '合作服务预约', helper: '预约、付款责任方与规则快照', actionCode: 'cooperation.services.manage' }] : []),
    ...(cooperationEnabled ? [{ to: '/cooperation/rules', label: '历史合作收费规则', helper: '取还车、代运营、寄售合作规则；分润方案请到财务资金配置', actionCode: 'cooperation.rules.manage' }] : []),
  ] },
  { key: 'service-fulfillment', label: '履约与售后服务', helper: '整备维修工单与服务执行资源', items: [
    ...(cooperationEnabled ? [{ to: '/cooperation/service-work-orders', label: '整备维修工单', helper: '发布、验收、退回整改与执行应付', actionCode: 'fulfillment.dispatch' }] : []),
    ...(cooperationEnabled ? [{ to: '/cooperation/service-executors', label: '服务执行目录', helper: '整备、维修执行主体与服务范围', actionCode: 'cooperation.partners.manage' }] : []),
  ] },
  { key: 'vehicles', label: '车辆资源', helper: '车型模板与车辆资源状态', items: [
    { to: '/brand-models', label: '品牌库', helper: '品牌型号资料与录入参考', actionCode: 'vehicles.manage' },
    { to: '/vehicle-models', label: '车型库', helper: '车辆分类字典', actionCode: 'vehicles.manage' },
    { to: '/vehicles', label: '车辆库', helper: '车辆台账、资源状态与锁定', actionCode: 'vehicles.manage' },
  ] },
  { key: 'stores', label: '门店网络', helper: '城市、门店与服务网络', items: [
    { to: '/stores', label: '城市门店', helper: '门店与资源配置', actionCode: 'stores.view' },
  ] },
  { key: 'cooperation', label: '合作方与渠道', helper: '主体身份、资源关联与分销渠道', items: [
    ...(cooperationEnabled ? [{ to: '/cooperation/partners', label: '合作方档案（供应商/分销商/门店）', helper: '先录入主体，再维护身份、账户和产品资源关联', actionCode: 'cooperation.partners.manage' }] : []),
    ...(cooperationEnabled ? [{ to: '/cooperation/channel-codes', label: '分销渠道码', helper: '推广归因码与渠道分成规则', actionCode: 'cooperation.partners.manage' }] : []),
  ] },
  { key: 'finance', label: '财务资金', helper: '收付款、分润、供应商应付与审核', items: [
    { to: '/finance/settlements', label: '对账与结算中心', helper: '合作应收、分润结算和供应商应付', actionCode: 'finance.view', anyActionCodes: ['finance.view', ...(cooperationEnabled ? ['cooperation.finance.view', ...(commissionEnabled ? ['commission.manage'] : [])] : [])] },
    ...(cooperationEnabled ? [{ to: '/cooperation/supplier-cost-rules', label: '供应商底价', helper: '营地旅游内部应付报价，不进入对外分润', actionCode: 'finance.view' }] : []),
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
    { to: '/content/help-operations', label: '帮助运营', helper: '协议与反馈', actionCode: 'content.customer_service.manage' },
    { to: '/community/posts', label: '社区审核', helper: '帖子审核与精选', actionCode: 'community.posts.review' },
    { to: '/community/reports', label: '评论举报', helper: '评论治理与举报处理', actionCode: 'community.reports.handle' },
    { to: '/community/operations', label: '社区运营', helper: '话题与推荐位', actionCode: 'community.posts.review' },
  ] },
  { key: 'system', label: '系统管理', helper: '账号、配置、合同、角色与审计', items: [
    { to: '/system/accounts', label: '系统账号', helper: '账号与角色绑定', actionCode: 'system.accounts.manage' },
    { to: '/system/settings', label: '系统配置', helper: '地图、支付与平台参数', actionCode: 'system.settings.manage' },
    { to: '/system/contract-center', label: '合同与协议中心', helper: '模板、签署记录与电子签对接', actionCode: 'system.settings.manage' },
    { to: '/system/roles', label: '角色权限', helper: '动作权限配置', actionCode: 'system.roles.manage' },
    { to: '/system/audit-logs', label: '审计日志', helper: '敏感操作追踪', actionCode: 'system.audit.view' },
  ] },
  { key: 'partner-workbench', label: '合作方工作台', helper: '本人收益与结算进度', items: [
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
