<template>
  <view class="screen">
    <view class="title">工作台</view>
    <view v-if="identity">所属门店：{{ identity.store }}</view>
    <view v-if="identityError" class="error">{{ identityError }}</view>
    <button v-if="identityError" size="mini" @tap="loadIdentity">重新读取门店</button>
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" size="mini" @tap="load">重试</button>
    <view v-if="summary" class="card">
      <view>待办理 {{ summary.pending }}</view>
      <view>办理中 {{ summary.inProgress }}</view>
    </view>
    <picker :range="nodeOptions" range-key="label" :value="nodeIndex" @change="selectNode"><view>待办节点：{{ nodeOptions[nodeIndex].label }}</view></picker>
    <view v-if="loading && !page">正在读取待办</view>
    <view v-for="group in groups" :key="group.code" class="card">
      <view>{{ group.label }}</view>
      <view v-if="page && page >= totalPages && !group.tasks.length">暂无待办</view>
      <button v-for="task in group.tasks" :key="task.id" size="mini" @tap="openTask(task)">
        <view>{{ task.orderNo || task.taskNo }} · {{ task.vehicleName || '车辆待确认' }}</view>
        <view v-if="task.taskType !== 'incident_followup'">{{ appointmentLabel(task) }}</view>
      </button>
    </view>
    <view v-if="taskError" class="error">{{ taskError }}</view>
    <button v-if="taskError" size="mini" :disabled="loading" @tap="loadTasks(failedPage)">重试待办</button>
    <button v-else-if="page < totalPages" :disabled="loading" @tap="loadTasks(page + 1)">加载更多待办</button>
    <button id="handoff-notifications" size="mini" @tap="openNotifications">查看全部交接通知</button>
    <view v-for="notice in notifications" :key="notice.id" class="card">
      <view>{{ notice.title }}</view>
      <view>{{ notice.content }}</view>
      <button v-if="notice.metadata?.orderId" size="mini" @tap="openOrder(notice.metadata.orderId)">查看订单</button>
    </view>
    <view class="card">
      <view>业务办理</view>
    <button v-if="(identity?.hasStore || identity?.isPlatform) && identity.permissions.includes('orders.aftersale.view')" size="mini" @tap="openAftersaleLedger">售后费用与应付</button>
    <button v-if="identity?.isPlatformStaff && identity.permissions.includes('orders.aftersale.reconciliation.export')" size="mini" @tap="openAftersaleExport">售后费用对账</button>
    <button v-if="identity?.hasStore && identity.permissions.includes('orders.aftersale.view')" size="mini" @tap="openAftersale">订单售后</button>
    <button v-if="identity?.permissions.includes('value-fees.view')" size="mini" @tap="openValueFees">增值费用中心</button>
    <button v-if="identity?.permissions.includes('vehicles.manage')" size="mini" @tap="openVehicles">车辆档案</button>
    <button v-if="identity?.permissions.includes('vehicles.manage')" size="mini" @tap="openCalendar">车辆使用日历</button>
    <button v-if="identity?.permissions.includes('vehicles.manage')" size="mini" @tap="openVehicleTypes">车型库</button>
    <button v-if="identity?.permissions.includes('vehicles.manage')" size="mini" @tap="openBrands">品牌库</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('vehicles.manage')" size="mini" @tap="openPricing">车辆价格策略</button>
    <button v-if="identity?.permissions.includes('content.rental_rules')" size="mini" @tap="openRentalRules">租车须知</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('content.page_decoration.manage')" size="mini" @tap="openDecoration">页面装修</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('content.help_articles.manage')" size="mini" @tap="openHelp">帮助中心管理</button>
    <button v-if="identity?.permissions.includes('finance.hosting_cost.collect')" size="mini" @tap="openHostingCosts">托管成本收款</button>
    <button v-if="identity?.isPlatformStaff && identity.permissions.includes('finance.view')" size="mini" @tap="openFinanceCenter">财务中心</button>
    <button v-if="identity?.isPlatformStaff && ['finance.view','payment.review','wallet.withdrawals.view'].some(code => identity.permissions.includes(code))" size="mini" @tap="openFinanceOperations">充值运营与资金审核</button>
    <button v-if="identity?.isPlatformStaff && identity.permissions.includes('finance.reconciliation.export')" size="mini" @tap="openReconciliation">对账与结算</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('community.operations.manage')" size="mini" @tap="openCommunityOperations">社区运营</button>
    <button v-if="canModerate" size="mini" @tap="openModeration">内容审核</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('system.settings.manage')" size="mini" @tap="openSystemSettings">系统配置</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('system.settings.manage')" size="mini" @tap="openContractOffice">合同与协议中心</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('system.audit.view')" size="mini" @tap="openAuditLogs">审计日志</button>
    <button v-if="identity?.permissions.includes('stores.view')" size="mini" @tap="openStores">城市门店</button>
    <button size="mini" @tap="openServiceWorkOrders">整备维修工单</button>
    <button v-if="identity?.permissions.includes('fulfillment.dispatch') && (identity.hasStore || identity.isPlatform)" size="mini" @tap="openServiceDispatch">服务工单调度</button>
    <button size="mini" @tap="openMallTasks">商城现场任务</button>
    <button v-if="identity?.permissions.includes('mall.leads.manage')" size="mini" @tap="openSalesLeads">商城销售线索</button>
    <button v-if="identity?.permissions.includes('mall.appointments.manage')" size="mini" @tap="openMallAppointments">商城预约管理</button>
    <button v-if="identity?.permissions.includes('mall.listings.view')" size="mini" @tap="openMallListings">商城车源管理</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('mall.consignments.view')" size="mini" @tap="openConsignments">商城寄售与结算</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('finance.view')" size="mini" @tap="openMallSales">商城销售交易</button>
    <button size="mini" @tap="openHostingVerification">自有车托管核验</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('hosting.purchase.review')" size="mini" @tap="openHostingPurchase">托管购车审核</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('hosting.owner_car.review')" size="mini" @tap="openOwnerCarReview">自有车托管审核</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('hosting.operations.manage')" size="mini" @tap="openParkingManagement">静态停放管理</button>
    <button v-if="identity?.permissions.includes('hosting.cost.manage') || (identity?.isPlatform && identity.permissions.includes('hosting.operations.manage'))" size="mini" @tap="openHostingOperations">托管运营台账</button>
    <button size="mini" @tap="openStaticParking">静态停放托管</button>
    <button size="mini" @tap="openEnterpriseOrders">企业租赁履约</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('enterprise.bookings.manage')" size="mini" @tap="openEnterpriseBookings">企业需求管理</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('enterprise.bookings.manage')" size="mini" @tap="openEnterprisePlatformOrders">企业主订单</button>
    <button v-if="identity?.permissions.includes('content.page_decoration.manage')" size="mini" @tap="openMedia">媒体资源中心</button>
    <button v-if="identity?.permissions.includes('campsite.bookings.view') || (identity?.isPlatform && identity.permissions.includes('campsite.resources.manage'))" size="mini" @tap="openCampsites">营地管理</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('notifications.manage')" size="mini" @tap="openMessageCenter">通知中心</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('content.customer_service.manage')" size="mini" @tap="openReception">统一接待</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('content.reception_channels.view')" size="mini" @tap="openChannels">接待渠道设置</button>
    <button v-if="identity?.isPlatform && (identity.permissions.includes('system.accounts.manage') || identity.permissions.includes('system.roles.manage'))" size="mini" @tap="openSystemIdentity">账号与角色</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('marketing.share_invite.manage')" size="mini" @tap="openShare">分享推广</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('special-offer.products.manage')" size="mini" @tap="openSpecialOffers">特惠租赁产品</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('coupon.templates.view')" size="mini" @tap="openCoupons">优惠券中心</button>
    <button v-if="identity?.isPlatform && identity.permissions.some(code => ['tour.resources.manage', 'tour.bookings.view'].includes(code))" size="mini" @tap="openTours">旅游管理</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('membership.view')" size="mini" @tap="openMembership">会员套餐与权益</button>
    <button v-if="identity?.isPlatform && identity.permissions.includes('users.manage')" size="mini" @tap="openUsers">用户中心</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'

const summary = ref(null)
const { identity, identityError, loadIdentity } = useStaffIdentity()
const canModerate = computed(() => identity.value?.isPlatform && identity.value.permissions.some(code =>
  ['community.posts.review', 'community.reports.handle', 'content.ratings.review'].includes(code)))
const notifications = ref([])
const error = ref('')
const tasks = ref([])
const page = ref(0)
const totalPages = ref(0)
const loading = ref(false)
const taskError = ref('')
const failedPage = ref(1)
let taskRequestVersion = 0
let summaryRequestVersion = 0
let displayedAccount = ''
const refreshedAt = ref(Date.now())
const nodeIndex = ref(0)
const nodeOptions = [
  { code: '', label: '全部' },
  { code: 'pickup', label: '交车' },
  { code: 'return', label: '收车' },
  { code: 'incident_followup', label: '待处理异常' },
]
const groups = computed(() => nodeOptions.filter((node, index) => index && (!nodeIndex.value || index === nodeIndex.value))
  .map(group => ({ ...group, tasks: tasks.value.filter(task => task.taskType === group.code && task.orderId) })))

function selectNode(event) {
  nodeIndex.value = Number(event.detail.value)
  tasks.value = []
  page.value = 0
  totalPages.value = 0
  return loadTasks(1)
}

async function loadTasks(nextPage) {
  if ((loading.value && nextPage !== 1) || !requireSession()) return
  const version = ++taskRequestVersion
  loading.value = true
  taskError.value = ''
  try {
    const taskType = nodeOptions[nodeIndex.value].code
    const result = await request('/ops/v1/tasks', { data: { view: 'workbench', page: nextPage, pageSize: 20, ...(taskType ? { taskType } : {}) } })
    if (version !== taskRequestVersion) return
    refreshedAt.value = Date.now()
    tasks.value = nextPage === 1 ? result.tasks : [...tasks.value, ...result.tasks]
    page.value = nextPage
    totalPages.value = result.pagination.pages
  } catch (cause) {
    if (version === taskRequestVersion) {
      if (cause.statusCode === 403 || cause.statusCode === 401) {
        tasks.value = []
        page.value = 0
        totalPages.value = 0
      }
      failedPage.value = page.value ? nextPage : 1
      taskError.value = cause.message
    }
  } finally {
    if (version === taskRequestVersion) loading.value = false
  }
}
async function load() {
  if (!requireSession()) return
  const version = ++summaryRequestVersion
  error.value = ''
  try {
    const result = await request('/ops/v1/workbench')
    if (version !== summaryRequestVersion) return
    summary.value = result.summary
    notifications.value = result.notifications || []
  } catch (cause) {
    if (version !== summaryRequestVersion) return
    if (cause.statusCode === 403 || cause.statusCode === 401) {
      summary.value = null
      notifications.value = []
    }
    error.value = cause.message
  }
}

function appointmentLabel(task) {
  const appointment = Date.parse(task.taskType === 'pickup' ? task.pickupTime : task.returnTime)
  if (!Number.isFinite(appointment)) return '预约时间待确认'
  const formatted = new Date(appointment + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
  return (appointment < refreshedAt.value ? '已逾期 · ' : '预约 · ') + formatted
}

function openTask(task) {
  if (task.taskType === 'incident_followup') {
    openOrder(task.orderId)
    return
  }
  uni.navigateTo({ url: '/pages/orders/handoff?id=' + encodeURIComponent(task.id) })
}

function openServiceWorkOrders() {
  uni.navigateTo({ url: '/pages/service-work-orders/index' })
}
function openServiceDispatch() { uni.navigateTo({ url: '/pages/service-work-orders/manage' }) }

function openCalendar() { uni.navigateTo({ url: '/pages/vehicles/calendar' }) }
function openAftersaleLedger() { uni.navigateTo({ url: '/pages/orders/aftersale-ledger' }) }
function openAftersaleExport() { uni.navigateTo({ url: '/pages/orders/aftersale-export' }) }
function openAftersale() { uni.navigateTo({ url: '/pages/orders/aftersale' }) }
function openVehicleTypes() { uni.navigateTo({ url: '/pages/vehicles/types' }) }
function openBrands() { uni.navigateTo({ url: '/pages/vehicles/brands' }) }
function openPricing() { uni.navigateTo({ url: '/pages/vehicles/pricing' }) }
function openRentalRules() { uni.navigateTo({ url: '/pages/content/rental-rules' }) }
function openHostingCosts() { uni.navigateTo({ url: '/pages/finance/hosting-costs' }) }
function openDecoration() { uni.navigateTo({ url: '/pages/content/decoration' }) }
function openFinanceCenter() { uni.navigateTo({ url: '/pages/finance/center' }) }
function openFinanceOperations() { uni.navigateTo({ url: '/pages/finance/operations' }) }
function openReconciliation() { uni.navigateTo({ url: '/pages/finance/reconciliation' }) }
function openHelp() { uni.navigateTo({ url: '/pages/content/help' }) }
function openCommunityOperations() { uni.navigateTo({ url: '/pages/content/community-operations' }) }
function openModeration() { uni.navigateTo({ url: '/pages/content/moderation' }) }
function openReception() { uni.navigateTo({ url: '/pages/reception/conversations' }) }
function openShare() { uni.navigateTo({ url: '/pages/marketing/share' }) }
function openSpecialOffers() { uni.navigateTo({ url: '/pages/special-offers/index' }) }
function openCoupons() { uni.navigateTo({ url: '/pages/coupons/index' }) }
function openMedia() { uni.navigateTo({ url: '/pages/media/index' }) }
function openCampsites() { uni.navigateTo({ url: '/pages/campsites/index' }) }
function openMessageCenter() { uni.navigateTo({ url: '/pages/notifications/index' }) }
function openUsers() { uni.navigateTo({ url: '/pages/users/index' }) }
function openMembership() { uni.navigateTo({ url: '/pages/membership/catalog' }) }
function openTours() { uni.navigateTo({ url: '/pages/tours/index' }) }
function openSystemIdentity() { uni.navigateTo({ url: '/pages/system/identity' }) }
function openChannels() { uni.navigateTo({ url: '/pages/reception/channels' }) }
function openSystemSettings() { uni.navigateTo({ url: '/pages/system/settings' }) }
function openContractOffice() { uni.navigateTo({ url: '/pages/system/contracts' }) }
function openAuditLogs() { uni.navigateTo({ url: '/pages/system/audit-logs' }) }
function openStores() { uni.navigateTo({ url: '/pages/stores/index' }) }
function openVehicles() { uni.navigateTo({ url: '/pages/vehicles/index' }) }
function openValueFees() {
  uni.navigateTo({ url: '/pages/value-fees/index' })
}

function openNotifications() {
  uni.navigateTo({ url: '/pages/workbench/notifications' })
}

function openSalesLeads() { uni.navigateTo({ url: '/pages/mall/leads' }) }
function openMallAppointments() { uni.navigateTo({ url: '/pages/mall/appointments' }) }
function openMallListings() { uni.navigateTo({ url: '/pages/mall/listings' }) }
function openConsignments() { uni.navigateTo({ url: '/pages/mall/consignments' }) }
function openMallSales() { uni.navigateTo({ url: '/pages/mall/sales' }) }
function openMallTasks() {
  uni.navigateTo({ url: '/pages/mall/onsite' })
}

function openHostingVerification() {
  uni.navigateTo({ url: '/pages/hosting/verify' })
}
function openHostingPurchase() { uni.navigateTo({ url: '/pages/hosting/purchase' }) }
function openOwnerCarReview() { uni.navigateTo({ url: '/pages/hosting/owner-car' }) }
function openParkingManagement() { uni.navigateTo({ url: '/pages/hosting/static-parking-management' }) }
function openHostingOperations() {
  const canManageOperations = identity.value?.isPlatform && identity.value.permissions.includes('hosting.operations.manage')
  uni.navigateTo({ url: '/pages/hosting/operations' + (canManageOperations ? '' : '?mode=costs') })
}

function openStaticParking() {
  uni.navigateTo({ url: '/pages/hosting/static-parking' })
}

function openEnterpriseBookings() { uni.navigateTo({ url: '/pages/enterprise-orders/bookings' }) }
function openEnterprisePlatformOrders() { uni.navigateTo({ url: '/pages/enterprise-orders/platform' }) }
function openEnterpriseOrders() {
  uni.navigateTo({ url: '/pages/enterprise-orders/index' })
}

function openOrder(id, taskId) {
  const target = taskId ? '&taskId=' + encodeURIComponent(taskId) : ''
  uni.navigateTo({ url: '/pages/orders/detail?id=' + encodeURIComponent(id) + target })
}

function refresh() {
  const account = getSessionAccountId()
  if (displayedAccount !== account) {
    summaryRequestVersion++
    taskRequestVersion++
    summary.value = null
    notifications.value = []
    tasks.value = []
    page.value = 0
    totalPages.value = 0
    nodeIndex.value = 0
    error.value = ''
    taskError.value = ''
    loading.value = false
    displayedAccount = account
  }
  return Promise.all([load(), loadTasks(1)])
}

onShow(refresh)
</script>
