<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand-card">
        <p class="brand-card__eyebrow">DAODAO RV</p>
        <strong>运营控制台</strong>
        <span>围绕真实联调链路，集中处理审核、履约、内容配置和 P2 新业务监控。</span>
      </div>

      <nav class="nav">
        <RouterLink v-for="item in menuItems" :key="item.to" :to="item.to" class="nav__item">
          <span>{{ item.label }}</span>
          <small>{{ item.helper }}</small>
        </RouterLink>
      </nav>
    </aside>

    <main class="content">
      <header class="content__header">
        <div>
          <p class="content__eyebrow">{{ currentSection }}</p>
          <h1>{{ currentTitle }}</h1>
        </div>
        <div class="account">
          <div class="account__meta">
            <strong>{{ authStore.displayName }}</strong>
            <span>{{ authStore.profile?.phone || '平台管理员' }}</span>
          </div>
          <button class="ghost-button" type="button" @click="handleLogout">退出</button>
        </div>
      </header>

      <section class="content__body">
        <RouterView />
      </section>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const menuItems = [
  { to: '/', label: '工作台', helper: '履约总览' },
  { to: '/crowdfunding/projects', label: '众筹运营', helper: '车型项目与份额' },
  { to: '/campsite/bookings', label: '营地预订', helper: 'P2 营地监控台' },
  { to: '/campsite/resources', label: '营地资源', helper: '营地与营位配置' },
  { to: '/tour/bookings', label: '旅游订单', helper: 'P2 旅游监控台' },
  { to: '/tour/resources', label: '旅游资源', helper: '路线与团期配置' },
  { to: '/stores', label: '城市门店', helper: '门店与资源' },
  { to: '/users', label: '用户中心', helper: '账号与驾照审核' },
  { to: '/vehicles', label: '车辆台账', helper: '资源状态与锁定' },
  { to: '/orders', label: '订单列表', helper: '交易主链路' },
  { to: '/orders/aftersale', label: '订单售后', helper: '续租与异常单' },
  { to: '/finance', label: '财务中心', helper: '支付单与流水' },
  { to: '/coupons', label: '优惠券中心', helper: '模板与库存' },
  { to: '/membership/packages', label: '会员中心', helper: '套餐与权益' },
  { to: '/special-offers', label: '特惠租车', helper: '套餐与库存' },
  { to: '/marketing/share-invite', label: '分享推广', helper: '邀请奖励与成就' },
  { to: '/notifications', label: '通知中心', helper: '模板与发送记录' },
  { to: '/community/posts', label: '社区审核', helper: '帖子审核与精选' },
  { to: '/community/reports', label: '评论举报', helper: '评论治理与举报处理' },
  { to: '/orders/review', label: '支付审核', helper: '线下转账回查' },
  { to: '/wallet/withdrawals', label: '提现审核', helper: '钱包资金流' },
  { to: '/hosting/purchase-applications', label: '托管购车', helper: '申请审核' },
  { to: '/hosting/owner-car-applications', label: '自有车托管', helper: '申请审核' },
  { to: '/hosting/self-use-requests', label: '托管自用', helper: '订单审核' },
  { to: '/hosting/operations', label: '托管运营', helper: '车辆合同与收益' },
  { to: '/fulfillment/tasks', label: '履约协同', helper: '任务调度' },
  { to: '/content/home', label: '首页内容', helper: 'Banner 与公告' },
  { to: '/content/rental-rules', label: '租车须知', helper: '文档配置' },
  { to: '/content/help', label: '帮助文章', helper: '分类与协议' },
  { to: '/system/accounts', label: '系统账号', helper: '账号与角色绑定' },
  { to: '/system/roles', label: '角色权限', helper: '动作权限配置' },
  { to: '/system/audit-logs', label: '审计日志', helper: '敏感操作追踪' }
]

const titleMap: Record<string, { title: string; section: string }> = {
  dashboard: { title: '履约工作台', section: '履约总览' },
  'crowdfunding-projects': { title: '众筹运营台账', section: '众筹托管' },
  'campsite-bookings': { title: '营地预订工作台', section: '营地预订' },
  'campsite-resources': { title: '营地与营位配置', section: '营地资源' },
  'tour-bookings': { title: '旅游订单工作台', section: '旅游订单' },
  'tour-resources': { title: '旅游路线与团期配置', section: '旅游资源' },
  stores: { title: '城市门店', section: '门店资源' },
  'admin-users': { title: '用户与驾驶证审核', section: '用户中心' },
  'admin-vehicles': { title: '车辆资源台账', section: '车辆中心' },
  orders: { title: '订单列表', section: '订单管理' },
  'admin-aftersale': { title: '续租与异常单', section: '订单售后' },
  'admin-finance': { title: '支付单与钱包流水', section: '财务中心' },
  'admin-coupons': { title: '优惠券模板与库存', section: '营销中心' },
  'membership-packages': { title: '会员套餐与权益配置', section: '会员中心' },
  'special-offers': { title: '特惠租车配置', section: '营销中心' },
  'admin-share-invite': { title: '分享推广与邀请奖励', section: '营销中心' },
  'admin-notifications': { title: '通知模板与发送记录', section: '通知中心' },
  'community-posts': { title: '社区帖子审核', section: '内容治理' },
  'community-reports': { title: '社区评论与举报处理', section: '内容治理' },
  'order-detail': { title: '订单详情', section: '订单管理' },
  'orders-review': { title: '支付审核联调页', section: '支付审核' },
  'wallet-withdrawals': { title: '钱包提现审核', section: '钱包资金' },
  'hosting-purchase-applications': { title: '托管购车申请审核台', section: '托管中心' },
  'hosting-owner-car-applications': { title: '自有车托管申请审核台', section: '托管中心' },
  'hosting-self-use-requests': { title: '托管自用申请审核台', section: '托管中心' },
  'hosting-operations': { title: '托管运营台账', section: '托管中心' },
  'fulfillment-tasks': { title: '履约协同任务', section: '履约协同' },
  'content-home': { title: '首页内容位', section: '内容配置' },
  'content-rental-rules': { title: '租车须知配置', section: '内容配置' },
  'content-help': { title: '帮助中心文章管理', section: '内容配置' },
  'system-accounts': { title: '系统账号与角色绑定', section: '系统管理' },
  'system-roles': { title: '角色权限配置', section: '系统管理' },
  'system-audit-logs': { title: '后台审计日志', section: '系统管理' }
}

const currentMeta = computed(() => {
  const routeName = String(route.name || '')
  return titleMap[routeName] ?? { title: '运营控制台', section: '运营管理' }
})

const currentTitle = computed(() => currentMeta.value.title)
const currentSection = computed(() => currentMeta.value.section)

function handleLogout() {
  authStore.logout()
  router.push('/login')
}
</script>

<style scoped>
.app-shell {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  min-height: 100vh;
}

.sidebar {
  display: grid;
  gap: 20px;
  padding: 20px;
  border-right: 1px solid var(--dd-line);
  background:
    linear-gradient(180deg, rgba(24, 48, 77, 0.95), rgba(34, 56, 84, 0.92)),
    radial-gradient(circle at top left, rgba(217, 111, 50, 0.22), transparent 38%);
  color: #fff8ee;
}

.brand-card {
  display: grid;
  gap: 10px;
  padding: 20px;
  border: 1px solid rgba(255, 248, 238, 0.12);
  border-radius: 24px;
  background: rgba(255, 255, 255, 0.06);
}

.brand-card__eyebrow,
.content__eyebrow {
  margin: 0;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
}

.brand-card strong {
  font-size: 24px;
}

.brand-card span {
  line-height: 1.6;
  color: rgba(255, 248, 238, 0.8);
}

.nav {
  display: grid;
  gap: 10px;
  align-content: start;
}

.nav__item {
  display: grid;
  gap: 6px;
  padding: 14px 16px;
  border-radius: 18px;
  color: rgba(255, 248, 238, 0.92);
  text-decoration: none;
  border: 1px solid transparent;
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.nav__item small {
  color: rgba(255, 248, 238, 0.68);
}

.nav__item.router-link-active {
  background: rgba(255, 248, 238, 0.12);
  border-color: rgba(255, 248, 238, 0.14);
}

.nav__item:hover {
  transform: translateX(2px);
  background: rgba(255, 248, 238, 0.08);
}

.content {
  display: grid;
  grid-template-rows: auto 1fr;
  gap: 20px;
  padding: 20px;
}

.content__header,
.content__body {
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.content__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
}

.content__header h1 {
  margin: 8px 0 0;
}

.content__eyebrow {
  color: rgba(22, 33, 47, 0.56);
}

.content__body {
  padding: 24px;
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
  border-radius: 999px;
  background: transparent;
  color: var(--dd-ink);
  cursor: pointer;
}

@media (max-width: 1080px) {
  .app-shell {
    grid-template-columns: 1fr;
  }

  .sidebar {
    border-right: 0;
    border-bottom: 1px solid var(--dd-line);
  }
}

@media (max-width: 720px) {
  .content,
  .sidebar {
    padding: 16px;
  }

  .content__header {
    flex-direction: column;
    align-items: flex-start;
  }

  .account {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
