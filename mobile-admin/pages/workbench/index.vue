<template>
  <view class="screen direction-b-screen workbench-screen">
    <view class="workbench-heading">
      <view class="workbench-brand">
        <image class="workbench-logo" src="/static/brand/ddrv-1c-horizontal-darkbg.png" mode="aspectFit" aria-hidden="true" />
        <image class="workbench-wordmark" src="/static/brand/wordmark-official-transparent.png" mode="aspectFit" aria-label="叨叨房车" />
      </view>
      <picker v-if="workspace?.scope === 'store' || workspace?.stores?.length" :range="workspaceOptions" :value="selectedWorkspaceIndex" range-key="name" :disabled="switching" @change="changeStore">
        <view class="store-name">{{ selectedStoreName }} ▾</view>
      </picker>
      <view v-else-if="workspace?.scope === 'headquarters'" class="store-name">总部工作台</view>
    </view>
    <view v-if="identityError" class="error">{{ identityError }}</view>
    <button v-if="identityError" class="action" @tap="refresh">重新读取门店</button>
    <view v-if="error" class="error">{{ error }}</view>
    <button v-if="error" class="action" @tap="load">重试</button>

    <view v-if="summary" class="metrics">
      <button class="card metric" :class="{ selected: statusFilter === 'pending' }" :aria-pressed="statusFilter === 'pending'" @tap="selectStatus('pending')">
        <view>待办理</view>
        <text class="metric-count">{{ summary.pending }}</text>
      </button>
      <button class="card metric" :class="{ selected: statusFilter === 'active' }" :aria-pressed="statusFilter === 'active'" @tap="selectStatus('active')">
        <view>办理中</view>
        <text class="metric-count">{{ summary.inProgress }}</text>
      </button>
    </view>
    <view class="node-filter" aria-label="待办节点">
      <button
        v-for="(node, index) in nodeOptions"
        :key="node.code"
        class="action"
        :class="{ 'node-active': index === nodeIndex }"
        :aria-pressed="index === nodeIndex"
        @tap="selectNode(index)"
      >{{ node.label }}</button>
    </view>
    <view v-if="loading && !page" class="support">正在读取待办</view>
    <view v-for="group in groups" :key="group.code" class="task-group">
      <view class="section-title">{{ group.label }}</view>
      <view v-if="page && page >= totalPages && !group.tasks.length" class="support">暂无待办</view>
      <button v-for="task in group.tasks" :key="task.id" class="card action task-card" @tap="openTask(task)">
        <text class="status-pill">{{ group.label }} · {{ task.status.name }}</text>
        <text class="task-order">{{ task.orderNo || task.taskNo }}</text>
        <text>{{ task.vehicleName || '车辆待确认' }}</text>
        <text v-if="task.taskType !== 'incident_followup'" class="support">{{ appointmentLabel(task) }}</text>
      </button>
    </view>
    <view v-if="taskError" class="error">{{ taskError }}</view>
    <button v-if="taskError" class="action" :disabled="loading" @tap="loadTasks(failedPage)">重试待办</button>
    <button v-else-if="page < totalPages" class="action" :disabled="loading" @tap="loadTasks(page + 1)">加载更多待办</button>

    <view class="card">
      <view class="section-title">常用功能</view>
      <view class="quick-grid">
        <button v-if="identity?.hasStore && identity.permissions.includes('orders.aftersale.view')" class="action" @tap="openAftersale">订单售后</button>
        <button v-if="identity?.isPlatform && identity.permissions.includes('rental.handoff.delegation.review')" class="action" @tap="openDelegations">总部代办复核</button>
        <button v-if="identity?.permissions.includes('value-fees.view')" class="action" @tap="openValueFees">增值费用中心</button>
        <button v-if="handoffEnabled && identity?.permissions.some(code => ['handoff.orders.view','handoff.orders.create'].includes(code))" class="action" @tap="openHandoffOrders">取还车服务单</button>
        <button v-if="identity?.permissions.includes('vehicles.manage')" class="action" @tap="openVehicles">车辆档案</button>
        <button v-if="identity?.permissions.includes('vehicles.manage')" class="action" @tap="openCalendar">车辆使用日历</button>
        <button v-if="cooperationExecutionEnabled && identity?.hasStore" class="action" @tap="openCooperationExecution">合作商服务待办</button>
        <button v-if="identity?.canExecuteServiceWorkOrders" class="action" @tap="openServiceWorkOrders">整备维修工单</button>
        <button v-if="identity?.hasStore && identity.permissions.some(code => ['fulfillment.repair.record','fulfillment.partner.record'].includes(code))" class="action" @tap="openServiceRecords">门店工单代录</button>
        <button class="action" @tap="openMallTasks">商城现场任务</button>
        <button id="handoff-notifications" class="action" @tap="openNotifications">交接通知</button>
        <button class="action" :aria-expanded="showAllFunctions" @tap="showAllFunctions = !showAllFunctions">{{ showAllFunctions ? '收起功能' : '全部功能' }}</button>
      </view>
      <view v-if="showAllFunctions" class="all-functions">
        <view class="section-title">全部功能</view>
        <view class="quick-grid">
          <button v-if="(identity?.hasStore || identity?.isPlatform) && identity.permissions.includes('orders.aftersale.view')" class="action" @tap="openAftersaleLedger">售后费用与应付</button>
          <button v-if="identity?.isPlatformStaff && identity.permissions.includes('orders.aftersale.reconciliation.export')" class="action" @tap="openAftersaleExport">售后费用对账</button>
          <button v-if="identity?.permissions.includes('vehicles.manage')" class="action" @tap="openVehicleTypes">车型库</button>
          <button v-if="identity?.permissions.includes('vehicles.manage')" class="action" @tap="openBrands">品牌库</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('vehicles.manage')" class="action" @tap="openPricing">车辆价格策略</button>
          <button v-if="identity?.permissions.includes('content.rental_rules')" class="action" @tap="openRentalRules">租车须知</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('content.page_decoration.manage')" class="action" @tap="openDecoration">页面装修</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('content.help_articles.manage')" class="action" @tap="openHelp">帮助中心管理</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('finance.hosting_cost.collect')" class="action" @tap="openHostingCosts">托管成本收款</button>
          <button v-if="identity?.isPlatformStaff && identity.permissions.includes('finance.view')" class="action" @tap="openFinanceCenter">财务中心</button>
          <button v-if="identity?.isPlatformStaff && ['finance.view','payment.review','wallet.withdrawals.view'].some(code => identity.permissions.includes(code))" class="action" @tap="openFinanceOperations">充值运营与资金审核</button>
          <button v-if="identity?.hasStore && identity.permissions.includes('payment.review')" class="action" @tap="openFinanceOperations">本店转账凭证审核</button>
          <button v-if="canOpenReconciliation" class="action" @tap="openReconciliation">对账与结算</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('community.operations.manage')" class="action" @tap="openCommunityOperations">社区运营</button>
          <button v-if="canModerate" class="action" @tap="openModeration">内容审核</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('system.settings.manage')" class="action" @tap="openSystemSettings">系统配置</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('system.settings.manage')" class="action" @tap="openContractOffice">合同与协议中心</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('system.audit.view')" class="action" @tap="openAuditLogs">审计日志</button>
          <button v-if="identity?.permissions.includes('stores.view')" class="action" @tap="openStores">城市门店</button>
          <button v-if="identity?.permissions.includes('fulfillment.dispatch') && (identity.hasStore || identity.isPlatform)" class="action" @tap="openServiceDispatch">服务工单调度</button>
          <button v-if="identity?.permissions.includes('mall.leads.manage')" class="action" @tap="openSalesLeads">商城销售线索</button>
          <button v-if="identity?.permissions.includes('mall.appointments.manage')" class="action" @tap="openMallAppointments">商城预约管理</button>
          <button v-if="identity?.permissions.includes('mall.listings.view')" class="action" @tap="openMallListings">商城车源管理</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('mall.consignments.view')" class="action" @tap="openConsignments">商城寄售与结算</button>
          <button v-if="salesPermissions(identity).read" class="action" @tap="openMallSales">商城销售交易</button>
          <button v-if="acceptanceEnabled && identity?.permissions.includes('vehicles.manage')" class="action" @tap="openIntakes">车辆入场验收</button><button class="action" @tap="openHostingVerification">自有车托管核验</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('hosting.purchase.review')" class="action" @tap="openHostingPurchase">托管购车审核</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('hosting.owner_car.review')" class="action" @tap="openOwnerCarReview">自有车托管审核</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('hosting.operations.manage')" class="action" @tap="openParkingManagement">静态停放管理</button>
          <button v-if="identity?.permissions.includes('hosting.cost.manage') || (identity?.isPlatform && identity.permissions.includes('hosting.operations.manage'))" class="action" @tap="openHostingOperations">托管运营台账</button>
          <button v-if="canAccessParkingCustody(identity)" class="action" @tap="openStaticParking">静态停放托管</button>
          <button class="action" @tap="openEnterpriseOrders">企业租赁履约</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('enterprise.bookings.manage')" class="action" @tap="openEnterpriseBookings">企业需求管理</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('enterprise.bookings.manage')" class="action" @tap="openEnterprisePlatformOrders">企业主订单</button>
          <button v-if="identity?.permissions.includes('content.page_decoration.manage')" class="action" @tap="openMedia">媒体资源中心</button>
          <button v-if="identity?.permissions.includes('campsite.bookings.view') || (identity?.isPlatform && identity.permissions.includes('campsite.resources.manage'))" class="action" @tap="openCampsites">营地管理</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('notifications.manage')" class="action" @tap="openMessageCenter">通知中心</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('content.customer_service.manage')" class="action" @tap="openReception">统一接待</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('content.reception_channels.view')" class="action" @tap="openChannels">接待渠道设置</button>
          <button v-if="identity?.isPlatform && (identity.permissions.includes('system.accounts.manage') || identity.permissions.includes('system.roles.manage'))" class="action" @tap="openSystemIdentity">账号与角色</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('marketing.share_invite.manage')" class="action" @tap="openShare">分享推广</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('special-offer.products.manage')" class="action" @tap="openSpecialOffers">特惠租赁产品</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('coupon.templates.view')" class="action" @tap="openCoupons">优惠券中心</button>
          <button v-if="identity?.isPlatform && identity.permissions.some(code => ['tour.resources.manage', 'tour.bookings.view'].includes(code))" class="action" @tap="openTours">旅游管理</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('membership.view')" class="action" @tap="openMembership">会员套餐与权益</button>
          <button v-if="identity?.isPlatform && identity.permissions.includes('users.manage')" class="action" @tap="openUsers">用户中心</button>
        </view>
      </view>
    </view>
    <view v-for="notice in notifications" :key="notice.id" class="card">
      <view class="section-title">{{ notice.title }}</view>
      <view>{{ notice.content }}</view>
      <button v-if="notice.metadata?.orderId" class="action notice-action" @tap="openOrder(notice.metadata.orderId)">查看订单</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { salesPermissions } from '../../utils/sales-access.mjs'
import { useStaffIdentity, canAccessParkingCustody } from '../../utils/staff-identity.js'

const acceptanceEnabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
function openIntakes(){uni.navigateTo({url:'/pages/vehicles/acceptance'})}
const summary = ref(null)
const { identity, identityError, loadIdentity } = useStaffIdentity({ loadOnShow: false })
const canOpenReconciliation = computed(() => Boolean(identity.value?.isPlatformStaff && [
  'finance.view', 'finance.reconciliation.channel_diff.manage', 'finance.reconciliation.export', 'finance.reconciliation.adjust'
].some(code => identity.value.permissions.includes(code))))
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
const workspace = ref(null)
const switching = ref(false)
const workspaceOptions = computed(() => [
  ...(workspace.value?.headquartersAvailable ? [{ id: null, name: '总部工作台' }] : []),
  ...(workspace.value?.stores || [])
])
const selectedWorkspaceIndex = computed(() => workspaceOptions.value.findIndex(option => option.id === workspace.value?.currentStoreId))
const selectedStoreName = computed(() => workspaceOptions.value[selectedWorkspaceIndex.value]?.name || '请选择工作门店')
async function changeStore(event) {
  const selected = workspaceOptions.value[Number(event.detail.value)]
  if (!selected || switching.value) return
  switching.value = true
  try {
    await request('/v1/auth/workspace', { method: 'PUT', data: { storeId: selected.id } })
  } catch (err) {
    uni.showToast({ title: err.message || '切换门店失败', icon: 'none' })
  } finally {
    await refresh()
    switching.value = false
  }
}
const refreshedAt = ref(Date.now())
const nodeIndex = ref(0)
const statusFilter = ref('')
const showAllFunctions = ref(false)
const nodeOptions = [
  { code: '', label: '全部' },
  { code: 'pickup', label: '交车' },
  { code: 'return', label: '收车' },
  { code: 'incident_followup', label: '待处理异常' },
]
const groups = computed(() => nodeOptions.filter((node, index) => index && (!nodeIndex.value || index === nodeIndex.value))
  .map(group => ({ ...group, tasks: tasks.value.filter(task => task.taskType === group.code && task.orderId) })))

function selectStatus(status) {
  statusFilter.value = statusFilter.value === status ? '' : status
  nodeIndex.value = 0
  return resetTasks()
}

function selectNode(index) {
  if (nodeIndex.value === index) return
  nodeIndex.value = index
  return resetTasks()
}

function resetTasks() {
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
    const result = await request('/ops/v1/tasks', { data: { view: 'workbench', page: nextPage, pageSize: 20, ...(statusFilter.value ? { workbenchStatus: statusFilter.value } : {}), ...(taskType ? { taskType } : {}) } })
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
    summary.value = result.rentalSummary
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
  openOrder(task.orderId, task.id)
}

const cooperationExecutionEnabled = import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED === 'true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
function openCooperationExecution() { uni.navigateTo({ url: '/pages/cooperation/onsite' }) }

function openServiceWorkOrders() {
  uni.navigateTo({ url: '/pages/service-work-orders/index' })
}
function openServiceRecords() { uni.navigateTo({ url: '/pages/service-work-orders/index?mode=record' }) }
function openDelegations() { uni.navigateTo({ url: '/pages/workbench/delegations' }) }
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
function openReconciliation() {
  if (canOpenReconciliation.value) uni.navigateTo({ url: '/pages/finance/reconciliation' })
}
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
const handoffEnabled = import.meta.env.VITE_HANDOFF_SERVICES_ENABLED === 'true'
function openHandoffOrders() { uni.navigateTo({url:'/pages/value-fees/handoff-orders'}) }

function openNotifications() {
  uni.navigateTo({ url: '/pages/workbench/notifications' })
}

function openSalesLeads() { uni.navigateTo({ url: '/pages/mall/leads' }) }
function openMallAppointments() { uni.navigateTo({ url: '/pages/mall/appointments' }) }
function openMallListings() { uni.navigateTo({ url: '/pages/mall/listings' }) }
function openConsignments() { uni.navigateTo({ url: '/pages/mall/consignments' }) }
function openMallSales() { if (salesPermissions(identity.value).read) uni.navigateTo({ url: '/pages/mall/sales' }) }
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

async function refresh() {
  if (!requireSession()) return
  try {
    workspace.value = await request('/v1/auth/workspace')
  } catch (err) {
    workspace.value = null
    identityError.value = err.message || '读取工作门店失败'
  }
  const accountId = getSessionAccountId()
  const account = JSON.stringify([accountId, workspace.value?.scope, workspace.value?.currentStoreId])
  if (displayedAccount !== account) {
    identity.value = null
    summaryRequestVersion++
    taskRequestVersion++
    summary.value = null
    notifications.value = []
    tasks.value = []
    page.value = 0
    totalPages.value = 0
    nodeIndex.value = 0
    statusFilter.value = ''
    showAllFunctions.value = false
    error.value = ''
    taskError.value = ''
    loading.value = false
    displayedAccount = account
  }
  if (!workspace.value || (workspace.value.scope === 'store' && !workspace.value.currentStoreId)) return
  if (await loadIdentity(workspace.value)) return Promise.all([load(), loadTasks(1)])
}

onShow(refresh)
</script>

<style scoped>
.workbench-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 24rpx;
  padding: 20rpx 24rpx;
  border-radius: var(--dd-radius-lg);
  background: var(--dd-teal-800, #044A54);
  color: var(--dd-surface, #FFFFFF);
}
.workbench-brand {
  display: flex;
  align-items: flex-end;
  gap: 18rpx;
  min-width: 0;
}
.workbench-logo { width: 182rpx; height: 62rpx; flex-shrink: 0; }
.workbench-wordmark { width: 172rpx; height: 44rpx; flex-shrink: 0; filter: brightness(0) invert(1); }
.store-name {
  padding: 8rpx 18rpx;
  border: 1px solid rgba(255, 255, 255, 0.24);
  border-radius: var(--dd-radius);
  background: rgba(255, 255, 255, 0.12);
  color: var(--dd-surface, #FFFFFF);
  font-weight: 600;
}
.metrics, .node-filter, .quick-grid {
  display: grid;
  gap: 12rpx;
}
.metrics { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.metric { text-align: center; color: var(--dd-nav); }
.metric.selected { outline: 3rpx solid var(--dd-nav); }
.metric-count {
  display: block;
  color: var(--dd-ink);
  font-size: var(--dd-mobile-kpi);
  font-variant-numeric: tabular-nums;
  font-weight: 700;
  line-height: var(--dd-leading-title);
}
.node-filter {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  margin-bottom: 24rpx;
}
.node-filter .action, .quick-grid .action {
  padding-inline: 8rpx;
  font-size: var(--dd-mobile-body);
}
.node-filter .node-active {
  color: var(--dd-teal-800);
  background: var(--dd-teal-100);
  border-color: var(--dd-teal-600);
  font-weight: 700;
}
.task-group { margin-bottom: 24rpx; }
.task-group .task-card {
  width: 100%;
  flex-direction: column;
  align-items: flex-start;
  gap: 8rpx;
  margin-bottom: 12rpx;
  padding: 24rpx;
  text-align: left;
  color: var(--dd-ink);
  font-size: var(--dd-mobile-body);
}
.task-order { color: var(--dd-nav); font-weight: 700; overflow-wrap: anywhere; }
.quick-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.quick-grid .action { min-height: 100rpx; }
.all-functions {
  margin-top: 24rpx;
  padding-top: 24rpx;
  border-top: 1px solid var(--dd-line);
}
.all-functions .quick-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.workbench-screen > .action, .notice-action { margin-top: 12rpx; margin-bottom: 24rpx; }
</style>
