<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand-card">
        <span class="brand-mark" aria-hidden="true">D</span>
        <div class="brand-card__copy">
        <p class="brand-card__eyebrow">DAODAO RV</p>
        <strong>运营控制台</strong>
        <span>按业务办理订单、审核与履约，集中管理资源和资金。</span>
        </div>
      </div>

      <div class="account account--sidebar" aria-label="当前登录状态">
        <div class="account__avatar" aria-hidden="true">{{ authStore.displayName.slice(0, 1) || '管' }}</div>
        <div class="account__meta">
          <strong>{{ authStore.displayName }}</strong>
          <span>{{ authStore.profile?.phone || '平台管理员' }}</span>
        </div>
        <button class="sidebar-logout" type="button" @click="handleLogout">退出</button>
      </div>

      <nav class="nav" aria-label="PC 管理端导航">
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
            @click="toggleGroup(group.key)"
          >
            <span class="nav__group-index" aria-hidden="true">{{ String(menuGroups.indexOf(group) + 1).padStart(2, '0') }}</span>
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
              class="nav__child"
              :class="{ 'nav__child--active': isActiveMenuItem(item.to) }"
            >
              <span class="nav__child-label">{{ item.label }}</span>
              <small class="nav__child-helper">{{ item.helper }}</small>
            </RouterLink>
          </div>
        </section>
      </nav>
    </aside>

    <main class="content">
      <section class="content__body" :data-page-title="currentTitle" :data-page-section="currentSection" :aria-label="currentItemHelper">
        <div v-if="childError" class="shell-error" role="alert">
          <strong>页面加载失败</strong>
          <p>{{ childError }}</p>
          <button type="button" class="ghost-button" @click="reloadCurrentPage">重新加载</button>
        </div>
        <el-config-provider v-else :locale="zhCn"><RouterView /></el-config-provider>
      </section>
      <footer class="app-version">版本 {{ APP_VERSION }}</footer>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onErrorCaptured, ref, watch } from 'vue'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { buildAuthorizedMenuGroups } from './app-shell-navigation'
import { APP_VERSION } from '@/config/app-version'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const expandedGroupKeys = ref(new Set<string>())
const childError = ref('')

const titleMap: Record<string, { title: string; section: string }> = {
  'settlement-center': { title: '对账与结算中心', section: '财务资金' },
  mall: { title: '房车商城', section: '房车商城' },
  'partner-earnings': { title: '我的分润', section: '合作方工作台' },
  'partner-vehicles': { title: '我的车辆', section: '合作方工作台' },
  'cooperation-partners': { title: '合作方档案', section: '合作与服务' },
  'cooperation-service-catalog': { title: '平台服务项目目录', section: '合作与服务' },
  'cooperation-service-center': { title: '服务履约中心', section: '合作与服务' },
  'partner-service-inquiries': { title: '我的询价', section: '合作方工作台' },
  dashboard: { title: '运营工作台', section: '工作台' },
  'crowdfunding-projects': { title: '众筹运营台账', section: '托管中心' },
  'campsite-bookings': { title: '营地预订工作台', section: '营地预订' },
  'campsite-resources': { title: '营地与营位配置', section: '营地资源' },
  'tour-bookings': { title: '旅游订单工作台', section: '旅游订单' },
  'tour-resources': { title: '可售旅游产品与团期', section: '营地与旅游' },
  'enterprise-bookings': { title: '企业租车与团建需求', section: '企业服务' },
  stores: { title: '城市门店', section: '门店网络' },
  'admin-users': { title: '用户与驾驶证审核', section: '用户中心' },
  'admin-vehicle-models': { title: '车型库', section: '车辆资源' },
  'admin-vehicles': { title: '车辆库', section: '车辆资源' },
  'admin-vehicle-calendar': { title: '车辆使用日历', section: '车辆资源' },
  orders: { title: '租赁订单处理台', section: '租赁运营' },
  'admin-aftersale': { title: '续租与异常单', section: '订单售后' },
  'admin-finance': { title: '支付单与钱包流水', section: '财务资金' },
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
  'hosting-static-parking': { title: '静态停放托管', section: '托管中心' },
  'content-home': { title: '小程序页面装修', section: '内容配置' },
  'content-rental-rules': { title: '租车须知配置', section: '内容配置' },
  'content-help': { title: '帮助中心文章管理', section: '内容配置' },
  'unified-reception': { title: '统一接待', section: '内容与社区' },
  'system-accounts': { title: '系统账号与角色绑定', section: '系统管理' },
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

const menuGroups = computed(() => buildAuthorizedMenuGroups(authStore.permissionSet))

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
  'cooperation-services': '财务与合作',
  'partner-workbench': '财务与合作',
  'users-membership': '客户与内容',
  marketing: '客户与内容',
  'content-community': '客户与内容',
  system: '系统管理'
}

function navigationSection(groupKey: string) {
  return navigationSectionMap[groupKey] ?? '其他'
}

function handleLogout() {
  authStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.app-shell {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  height: 100vh;
  overflow: hidden;
}

.sidebar {
  display: grid;
  grid-template-rows: auto auto minmax(0, 1fr);
  gap: 22px;
  min-height: 0;
  padding: 18px 14px 14px;
  border-right: 1px solid rgba(255,255,255,.08);
  background: linear-gradient(180deg, #172033 0%, #101827 100%);
  color: #f7f9fc;
  overflow: hidden;
}

.brand-card {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 15px 14px;
  border: 1px solid rgba(255, 248, 238, 0.12);
  border-radius: var(--dd-radius);
  background: linear-gradient(145deg, rgba(255,255,255,.10), rgba(255,255,255,.035));
  box-shadow: 0 12px 28px rgba(0,0,0,.12);
}

.brand-mark {
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  flex: 0 0 34px;
  border-radius: 10px;
  background: #f2b84b;
  color: #182234;
  font-size: 18px;
  font-weight: 800;
}

.brand-card__copy {
  display: grid;
  gap: 6px;
  min-width: 0;
}

.brand-card__eyebrow,
.content__eyebrow {
  margin: 0;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
}

.brand-card strong {
  font-size: 20px;
  line-height: 1.2;
}

.brand-card span {
  display: -webkit-box;
  line-height: 1.6;
  font-size: 13px;
  color: rgba(247, 249, 252, 0.78);
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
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

.account--sidebar {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 10px 11px;
  border: 1px solid rgba(255,255,255,.10);
  border-radius: 10px;
  background: rgba(255,255,255,.055);
}

.account__avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: 0 0 28px;
  border-radius: 50%;
  background: #f2b84b;
  color: #172033;
  font-size: 13px;
  font-weight: 700;
}

.account--sidebar .account__meta {
  flex: 1;
  min-width: 0;
  text-align: left;
}

.account--sidebar .account__meta strong,
.account--sidebar .account__meta span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account--sidebar .account__meta strong {
  color: #fff;
  font-size: 13px;
}

.account--sidebar .account__meta span {
  color: rgba(247,249,252,.58);
  font-size: 11px;
}

.sidebar-logout {
  border: 0;
  background: transparent;
  color: rgba(247,249,252,.68);
  font-size: 12px;
  cursor: pointer;
}

.sidebar-logout:hover {
  color: #f2b84b;
}

.nav__section-label {
  margin: 10px 10px 2px;
  color: rgba(247, 249, 252, 0.42);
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
  background: linear-gradient(90deg, rgba(242,184,75,.22), rgba(242,184,75,.07));
  border-color: rgba(242,184,75,.28);
  color: #fff;
  box-shadow: inset 3px 0 0 #f2b84b;
}

.content {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 16px;
  min-width: 0;
  min-height: 0;
  padding: 18px 22px 12px;
  overflow: hidden;
}

.app-version {
  padding: 8px 24px 12px;
  color: var(--dd-muted, #8b95a7);
  font-size: 12px;
  text-align: right;
}

.content__body {
  border: 1px solid var(--dd-line);
  border-radius: 14px;
  background: var(--dd-card);
}

.content__eyebrow {
  color: rgba(22, 33, 47, 0.56);
}

.content__body {
  padding: 22px;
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
  color: rgba(22, 33, 47, 0.64);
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
</style>
