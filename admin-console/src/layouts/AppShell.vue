<template>
  <div class="app-shell" :class="{ 'app-shell--collapsed': sidebarCollapsed }">
    <aside class="sidebar">
      <div class="brand-card">
        <img v-if="sidebarCollapsed" class="brand-square" :src="brandSquare" alt="叨叨房车" width="36" height="36" />
        <div v-else class="brand-lockup">
          <img class="brand-logo" :src="brandLogo" alt="" aria-hidden="true" width="412" height="140" />
          <img class="brand-wordmark" :src="wordmark" alt="叨叨房车" width="3960" height="1020" />
        </div>
        <strong v-if="!sidebarCollapsed">运营控制台</strong>
        <button
          class="sidebar-toggle"
          type="button"
          :aria-label="sidebarToggleLabel"
          :title="sidebarToggleLabel"
          :aria-expanded="!sidebarCollapsed"
          aria-controls="admin-navigation"
          @click="sidebarCollapsed = !sidebarCollapsed"
        ><span aria-hidden="true">{{ sidebarCollapsed ? '»' : '«' }}</span></button>
      </div>

      <nav id="admin-navigation" class="nav" aria-label="PC 管理端导航">
        <section
          v-for="group in menuGroups"
          :key="group.key"
          class="nav__group"
          :class="{ 'nav__group--active': group.key === activeGroupKey }"
        >
          <p v-if="navigationSection(group.key) !== navigationSection(menuGroups[menuGroups.indexOf(group) - 1]?.key ?? '')" class="nav__section-label">
            {{ navigationSection(group.key) }}
          </p>
          <button
            class="nav__group-button"
            type="button"
            :aria-expanded="isGroupOpen(group.key)"
            :aria-label="group.label"
            :title="sidebarCollapsed ? group.label : undefined"
            @click="toggleGroup(group.key)"
          >
            <span class="nav__group-index" aria-hidden="true">{{ sidebarCollapsed ? group.label.slice(0, 2) : String(menuGroups.indexOf(group) + 1).padStart(2, '0') }}</span>
            <span class="nav__group-meta">
              <strong>{{ group.label }}</strong>
              <small>{{ group.helper }}</small>
            </span>
            <span class="nav__chevron" aria-hidden="true">⌄</span>
          </button>

          <div v-if="isGroupOpen(group.key)" class="nav__children">
            <RouterLink
              v-for="item in group.items"
              :key="item.to"
              :to="item.to"
              :aria-label="sidebarCollapsed ? item.label : undefined"
              :title="sidebarCollapsed ? item.label : undefined"
              class="nav__child"
              :class="{ 'nav__child--active': isActiveMenuItem(item.to) }"
            >
              <span class="nav__child-label">{{ sidebarCollapsed ? item.label.slice(0, 2) : item.label }}</span>
              <small class="nav__child-helper">{{ item.helper }}</small>
            </RouterLink>
          </div>
        </section>
      </nav>
    </aside>

    <main id="admin-workspace" class="content" :class="{ 'content--consents': showConsents && !isPartner }">
      <header class="content__top">
        <label v-if="workspace?.scope === 'store'">工作门店
          <select :value="workspace.currentStoreId || ''" :disabled="switching" @change="changeStore">
            <option disabled value="">请选择工作门店</option>
            <option v-for="store in workspace.stores" :key="store.id" :value="store.id">{{ store.name }}</option>
          </select>
        </label>
        <span v-if="workspace?.scope === 'headquarters'">总部工作台</span>
        <button v-if="workspaceError" type="button" @click="loadWorkspace">{{ workspaceError }}，重新读取</button>
        <div class="account account--header" aria-label="当前登录状态">
          <div class="account__avatar" aria-hidden="true">{{ authStore.displayName.slice(0, 1) || '管' }}</div>
          <div class="account__meta">
            <strong>{{ authStore.displayName }}</strong>
            <span>{{ authStore.profile?.phone || (isPartner ? '服务商' : '平台管理员') }}</span>
          </div>
          <button v-if="!isPartner" class="account-logout" type="button" :aria-expanded="showConsents" @click="showConsents = !showConsents">本人同意记录</button>
          <button class="account-logout" type="button" @click="handleLogout">退出</button>
        </div>
      </header>
      <ConsentPanel v-if="showConsents && !isPartner" class="content__consents" personal :account="consentAccount" />
      <section class="content__body" :data-page-title="currentTitle" :data-page-section="currentSection" :aria-label="currentItemHelper">
        <div v-if="childError" class="shell-error" role="alert">
          <strong>页面加载失败</strong>
          <p>{{ childError }}</p>
          <button type="button" class="ghost-button" @click="reloadCurrentPage">重新加载</button>
        </div>
        <p v-else-if="route.name === 'hosting-cost-charges' && workspace?.scope === 'store'" role="alert">请在总部工作范围办理收款</p>
        <p v-else-if="route.name === 'rental-settlements' && route.params.panel === 'reconciliation' && (isPartner || workspace?.scope === 'store')" role="alert">请在总部工作范围查看租赁对账</p>
        <p v-else-if="route.name === 'service-refund-receipts' && !canOpenServiceRefundReceipts" role="alert">请在总部工作范围查看工单客户银行退款回单</p>
        <el-config-provider v-else-if="!switching && (isPartner || workspace?.scope === 'headquarters' || workspace?.currentStoreId)" :locale="zhCn"><RouterView :key="workspace?.currentStoreId || 'headquarters'" /></el-config-provider>
      </section>
      <footer class="app-version">版本 {{ APP_VERSION }}</footer>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onErrorCaptured, onMounted, ref, watch } from 'vue'
import { fetchWorkspace, switchWorkspace } from '@/api/auth'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import ConsentPanel from '@/shared/components/ConsentPanel.vue'
import { buildAuthorizedMenuGroups } from './app-shell-navigation'
import { APP_VERSION } from '@/config/app-version'
import brandLogo from '@/assets/ddrv-1c-horizontal-darkbg.svg'
import brandSquare from '@/assets/ddrv-1c-square-darkbg.svg'
import wordmark from '@/assets/wordmark-official-transparent.png'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const workspace = ref<Awaited<ReturnType<typeof fetchWorkspace>>>()
const workspaceError = ref('')
const workspaceLoading = ref(false)
const switching = ref(false)

async function loadWorkspace() {
  workspaceError.value = ''
  workspaceLoading.value = true
  try {
    workspace.value = await fetchWorkspace()
    authStore.salesHeadquarters = workspace.value.scope === 'headquarters' && !workspace.value.currentStoreId
  } catch {
    authStore.salesHeadquarters = false
    workspace.value = undefined
    workspaceError.value = '工作门店读取失败'
  } finally {
    workspaceLoading.value = false
  }
}

async function changeStore(event: Event) {
  const storeId = (event.target as HTMLSelectElement).value
  switching.value = true
  workspaceError.value = ''
  try {
    await switchWorkspace(storeId)
    try {
      await authStore.refreshProfile()
    } catch (error) {
      await authStore.logout()
      await router.replace({ name: 'login' })
      throw error
    }
    await router.replace({ name: 'dashboard' })
    childError.value = ''
  } catch {
    workspaceError.value = '切换门店失败'
  } finally {
    const switchError = workspaceError.value
    await loadWorkspace()
    workspaceError.value ||= switchError
    switching.value = false
  }
}
const isPartner = computed(() => authStore.permissionSet.has('handoff.orders.self'))
const showConsents = ref(false)
const consentAccount = () => authStore.profile?.id ?? ''
watch(consentAccount, () => { showConsents.value = false })
onMounted(() => { if (!isPartner.value) void loadWorkspace() })

const sidebarCollapsed = ref(false)
const sidebarToggleLabel = computed(() => sidebarCollapsed.value ? '展开侧栏' : '折叠侧栏')
const expandedGroupKeys = ref(new Set<string>())
const childError = ref('')

const titleMap: Record<string, { title: string; section: string }> = {
  'rental-settlements': { title: '分润与结算', section: '财务资金' },
  'cooperation-profiles': { title: '合作方档案', section: '合作服务' },
  'cooperation-rules': { title: '取还车服务', section: '增值费用中心' },
  'cooperation-service-orders': { title: '服务单', section: '合作服务' },
  'settlement-center': { title: '对账与结算中心', section: '财务资金' },
  mall: { title: '房车商城', section: '房车商城' },
  dashboard: { title: '运营工作台', section: '工作台' },
  'campsite-bookings': { title: '营地预订工作台', section: '营地预订' },
  'campsite-resources': { title: '营地与营位配置', section: '营地资源' },
  'tour-bookings': { title: '旅游订单工作台', section: '旅游订单' },
  'tour-resources': { title: '可售旅游产品与团期', section: '营地与旅游' },
  'enterprise-bookings': { title: '企业租车与团建需求', section: '企业服务' },
  'enterprise-master-orders': { title: '企业主订单', section: '企业服务' },
  stores: { title: '城市门店', section: '门店网络' },
  'admin-users': { title: '用户账号与风险管理', section: '用户中心' },
  'admin-vehicle-models': { title: '车型库', section: '车辆资源' },
  'admin-vehicles': { title: '车辆库', section: '车辆资源' },
  'admin-vehicle-calendar': { title: '车辆使用日历', section: '车辆资源' },
  'admin-vehicle-pricing': { title: '车辆价格策略', section: '车辆资源' },
  orders: { title: '租赁订单处理台', section: '租赁运营' },
  'admin-aftersale': { title: '续租与异常单', section: '订单售后' },
  'admin-finance': { title: '支付单与钱包流水', section: '财务资金' },
  'service-refund-receipts': { title: '工单退款回单', section: '财务资金' },
  'admin-coupons': { title: '优惠券模板与库存', section: '营销与通知' },
  'membership-packages': { title: '会员套餐与权益配置', section: '会员中心' },
  'special-offers': { title: '特惠租赁产品', section: '租赁运营' },
  'admin-share-invite': { title: '分享推广与邀请奖励', section: '营销与通知' },
  'admin-notifications': { title: '通知模板与发送记录', section: '通知中心' },
  'community-posts': { title: '社区帖子审核', section: '内容治理' },
  'community-reports': { title: '社区评论与举报处理', section: '内容治理' },
  'community-operations': { title: '社区话题与推荐位', section: '内容治理' },
  'order-detail': { title: '订单详情', section: '租赁运营' },
  'orders-review': { title: '支付审核工作台', section: '财务资金' },
  'wallet-withdrawals': { title: '钱包提现审核', section: '钱包资金' },
  'hosting-purchase-applications': { title: '托管购车申请审核台', section: '托管中心' },
  'hosting-owner-car-applications': { title: '自有车托管申请审核台', section: '托管中心' },
  'hosting-operations': { title: '托管运营台账', section: '托管中心' },
  'hosting-cost-charges': { title: '托管成本收款', section: '托管中心' },
  'hosting-static-parking': { title: '静态停放托管', section: '托管中心' },
  'content-home': { title: '小程序页面装修', section: '内容配置' },
  'content-rental-rules': { title: '租车须知配置', section: '内容配置' },
  'content-help': { title: '帮助中心文章管理', section: '内容配置' },
  'reception-channels': { title: '渠道设置', section: '统一接待' },
  'unified-reception': { title: '统一接待', section: '内容与社区' },
  'system-accounts': { title: '系统账号与角色绑定', section: '系统管理' },
  'system-contract-center': { title: '合同与协议中心', section: '系统管理' },
  'system-settings': { title: '系统基础配置', section: '系统管理' },
  'system-roles': { title: '角色权限配置', section: '系统管理' },
  'system-audit-logs': { title: '后台审计日志', section: '系统管理' }
}

const currentMeta = computed(() => {
  const routeName = String(route.name || '')
  const group = menuGroups.value.find(group => group.items.some(item => item.to === activeMenuPath.value))
  const item = group?.items.find(item => item.to === activeMenuPath.value)
  return titleMap[routeName] ?? { title: item?.label ?? '运营控制台', section: group?.label ?? '运营管理' }
})

const currentTitle = computed(() => currentMeta.value.title)
const currentSection = computed(() => currentMeta.value.section)
const currentItemHelper = computed(() => {
  const group = menuGroups.value.find(group => group.items.some(item => item.to === activeMenuPath.value))
  return group?.items.find(item => item.to === activeMenuPath.value)?.helper ?? group?.helper ?? '集中处理当前业务工作'
})

const canOpenServiceRefundReceipts = computed(() =>
  workspace.value?.scope === 'headquarters' && !isPartner.value && !workspaceLoading.value && !switching.value && !workspaceError.value
)

const menuGroups = computed(() => buildAuthorizedMenuGroups(authStore.permissionSet, workspace.value?.scope === 'headquarters')
  .map(group => ({
    ...group,
    items: group.items.filter(item =>
      (item.to !== '/hosting/cost-charges' || workspace.value?.scope === 'headquarters') &&
      (item.to !== '/finance/service-refund-receipts' || canOpenServiceRefundReceipts.value)
    )
  }))
  .filter(group => group.items.length))

const activeMenuPath = computed(() => {
  if (route.name === 'order-detail') {
    return '/orders'
  }

  const candidates = menuGroups.value
    .flatMap(group => group.items.map(item => item.to))
    .filter(path => route.path === path || route.path.startsWith(`${path}/`))
    .sort((left, right) => right.length - left.length)

  return candidates[0] ?? route.path
})

const activeGroupKey = computed(() => {
  return menuGroups.value.find((group) => group.items.some((item) => item.to === activeMenuPath.value))?.key ?? ''
})

function isGroupOpen(groupKey: string) {
  return groupKey === activeGroupKey.value || expandedGroupKeys.value.has(groupKey)
}

function toggleGroup(groupKey: string) {
  if (sidebarCollapsed.value) {
    sidebarCollapsed.value = false
    expandedGroupKeys.value = new Set([...expandedGroupKeys.value, groupKey])
    return
  }
  const nextGroupKeys = new Set(expandedGroupKeys.value)
  if (nextGroupKeys.has(groupKey)) {
    nextGroupKeys.delete(groupKey)
  } else {
    nextGroupKeys.add(groupKey)
  }
  expandedGroupKeys.value = nextGroupKeys
}

function isActiveMenuItem(path: string) {
  return path === activeMenuPath.value
}


onErrorCaptured((error, _instance, info) => {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '页面组件发生未知错误'
  childError.value = message.includes('Maximum recursive updates exceeded') ? '资料更新异常，请重新加载当前页面。' : message
  console.error('[PC 管理端页面错误]', error, info)
  return false
})

watch(() => route.fullPath, () => {
  childError.value = ''
})

function reloadCurrentPage() {
  window.location.reload()
}

const navigationSectionMap: Record<string, string> = {
  workspace: '工作台',
  'value-fees': '交易运营',
  leasing: '交易运营',
  'travel-campsite': '交易运营',
  enterprise: '交易运营',
  mall: '交易运营',
  hosting: '资源中心',
  vehicles: '资源中心',
  stores: '资源中心',
  finance: '财务与合作',
  'rental-operations': '交易运营',
  'users-membership': '客户与内容',
  marketing: '客户与内容',
  'content-community': '客户与内容',
  system: '系统管理'
}

function navigationSection(groupKey: string) {
  return navigationSectionMap[groupKey] ?? '其他'
}

async function handleLogout() {
  try {
    await authStore.logout()
  } catch {
    window.alert('退出登录失败，请检查网络后重试')
    return
  }
  router.push('/login')
}
</script>

<style scoped>
.app-shell {
  display: grid;
  grid-template-columns: var(--dd-sidebar-width) minmax(0, 1fr);
  height: 100vh;
  overflow: hidden;
}

.sidebar {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  gap: 22px;
  min-height: 0;
  padding: 18px 14px 14px;
  border-right: 1px solid rgba(255,255,255,.08);
  background: var(--dd-teal-800);
  color: var(--dd-surface);
  overflow: hidden;
}

.brand-card {
  display: grid;
  align-content: start;
  justify-items: start;
  gap: 8px;
  padding: 12px 10px;
}

.brand-lockup {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  max-width: 100%;
}

.brand-logo {
  display: block;
  width: auto;
  height: 27px;
  flex: 0 0 auto;
}

.brand-wordmark {
  display: block;
  width: auto;
  height: 21px;
  max-width: 100%;
  flex: 0 0 auto;
  filter: brightness(0) invert(1);
}

.brand-card strong {
  font-size: var(--dd-pc-support);
  color: var(--dd-teal-100);
}

.nav {
  display: grid;
  gap: 5px;
  align-content: start;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding-right: 4px;
}

.nav__group {
  display: grid;
  gap: 4px;
}

.content__top {
  display: flex;
  justify-content: flex-end;
  align-items: center;
}

.account__avatar {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  flex: 0 0 32px;
  border-radius: 50%;
  background: var(--dd-teal-100);
  color: var(--dd-nav);
  font-weight: 700;
}

.account--header {
  min-width: 0;
}

.account--header .account__meta {
  min-width: 0;
}

.account--header .account__meta strong,
.account--header .account__meta span {
  overflow-wrap: anywhere;
}

.account--header .account__meta span {
  font-size: var(--dd-pc-support);
}

.account-logout {
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-link);
  cursor: pointer;
}

.nav__section-label {
  margin: 10px 10px 2px;
  color: var(--dd-teal-100);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}

.nav__group-button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  width: 100%;
  padding: 11px 10px;
  border: 1px solid transparent;
  border-radius: 10px;
  background: transparent;
  color: rgba(247, 249, 252, 0.9);
  text-align: left;
  cursor: pointer;
}

.nav__group-meta {
  display: grid;
  gap: 4px;
  flex: 1;
  min-width: 0;
  flex-wrap: nowrap;
}

.nav__group-index {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  border: 1px solid rgba(255,255,255,.12);
  border-radius: 7px;
  color: rgba(247,249,252,.48);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}

.nav__group-button strong {
  font-size: 15px;
  white-space: nowrap;
}

.nav__group-button small,
.nav__child small {
  color: rgba(247, 249, 252, 0.62);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav__group-button:hover,
.nav__group--active .nav__group-button {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(255, 255, 255, 0.12);
}

.nav__chevron {
  flex-shrink: 0;
  transform: rotate(-90deg);
  transition: transform 0.18s ease;
}

.nav__group-button[aria-expanded='true'] .nav__chevron {
  transform: rotate(0deg);
}

.nav__children {
  display: grid;
  gap: 4px;
  padding: 2px 0 6px 10px;
  border-left: 1px solid rgba(247, 249, 252, 0.14);
  margin-left: 12px;
}

.nav__child {
  display: grid;
  gap: 4px;
  min-width: 0;
  padding: 9px 11px;
  border-radius: 8px;
  color: rgba(247, 249, 252, 0.88);
  text-decoration: none;
  border: 1px solid transparent;
}

.nav__child-label,
.nav__child-helper {
  min-width: 0;
}

.nav__child-helper {
  text-align: left;
}

.nav__child:hover,
.nav__child--active {
  background: var(--dd-nav);
  color: var(--dd-surface);
}

.nav__child--active {
  border-left: 3px solid var(--dd-teal-100);
}

.content {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: 16px;
  min-width: 0;
  min-height: 0;
  padding: 18px 22px 12px;
  overflow: hidden;
}

.content--consents {
  grid-template-rows: auto auto minmax(0, 1fr) auto;
}

.content__consents {
  max-height: min(50vh, 420px);
  overflow: auto;
}

.app-version {
  padding: 8px 24px 12px;
  color: var(--dd-muted, #8b95a7);
  font-size: 12px;
  text-align: right;
}

.content__body {
  background: var(--dd-bg);
  padding: 0;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}

.shell-error {
  display: grid;
  place-items: start;
  gap: 10px;
  min-height: 220px;
  padding: 28px;
  border: 1px solid rgba(201, 53, 53, .22);
  border-radius: 12px;
  background: #fff7f7;
  color: var(--dd-danger);
}

.shell-error p {
  margin: 0;
  color: var(--dd-text-secondary);
}

.account {
  display: flex;
  align-items: center;
  gap: 12px;
}

.account__meta {
  display: grid;
  gap: 4px;
  text-align: right;
}

.account__meta span {
  color: var(--dd-text-secondary);
}

.ghost-button {
  padding: 10px 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  box-shadow: 0 8px 20px rgba(23,32,51,.025);
  color: var(--dd-ink);
  cursor: pointer;
}

@media (max-width: 900px) {
  .app-shell {
    grid-template-columns: 1fr;
    height: auto;
    min-height: 100vh;
    overflow: visible;
  }

  .sidebar {
    border-right: 0;
    border-bottom: 1px solid var(--dd-line);
    overflow: visible;
  }

  .nav {
    overflow: visible;
    max-height: 48vh;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding-right: 0;
  }

  .content {
    overflow: visible;
  }

  .content__body {
    overflow: visible;
  }
}

@media (max-width: 720px) {
  .content,
  .sidebar {
    padding: 16px;
  }

}
.sidebar-toggle {
  min-width: 32px;
  min-height: 32px;
  border: 1px solid var(--dd-teal-100);
  border-radius: var(--dd-radius);
  background: transparent;
  color: var(--dd-surface);
  cursor: pointer;
}

.sidebar :is(button, a):focus-visible {
  outline-color: var(--dd-teal-100);
  outline-offset: -2px;
}

.app-shell--collapsed .sidebar { padding-inline: 4px; }
.app-shell--collapsed .brand-card { justify-items: center; padding-inline: 0; }
.brand-square { display: block; width: 36px; height: 36px; }
.app-shell--collapsed :is(.nav__section-label, .nav__group-meta, .nav__chevron, .nav__child-helper) { display: none; }
.app-shell--collapsed :is(.nav__group-button, .nav__child) { justify-content: center; padding-inline: 0; }
.app-shell--collapsed .nav__group-index {
  width: auto;
  flex-basis: auto;
  border: 0;
  color: var(--dd-surface);
  font-size: var(--dd-pc-support);
}
.app-shell--collapsed .nav__children { margin-left: 0; padding-left: 0; border: 0; }

@media (min-width: 901px) {
  .app-shell--collapsed :is(.nav__group-button, .nav__child)[title]:is(:hover, :focus-visible)::after {
    position: fixed;
    z-index: var(--dd-z-sticky);
    left: var(--dd-pc-sidebar-collapsed);
    padding: var(--dd-space-1) var(--dd-space-2);
    border-radius: var(--dd-radius-sm);
    background: var(--dd-teal-800);
    color: var(--dd-surface);
    content: attr(title);
    pointer-events: none;
  }
}
</style>
