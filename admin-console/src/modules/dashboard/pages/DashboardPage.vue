<template>
  <div class="dashboard">
    <section class="hero-card">
      <div class="hero-card__main">
        <div>
          <p class="eyebrow">运营工作台</p>
          <h2>把待办、风险和关键审核放在同一眼就能看见的位置</h2>
        </div>
        <p class="summary">
          当前工作台直接读取真实履约数据，并把资金审核与运营协同入口集中到首页，方便 PC 管理端接住移动端之外的关键管理动作。
        </p>
      </div>

      <div class="hero-card__side">
        <article v-for="item in overviewCards" :key="item.title" class="hero-stat">
          <span class="hero-stat__label">{{ item.title }}</span>
          <strong>{{ item.value }}</strong>
          <p>{{ item.description }}</p>
        </article>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="dashboard-grid">
      <article class="panel">
        <div class="panel__header">
          <div>
            <p class="eyebrow">今日待办</p>
            <h3>关键任务面板</h3>
          </div>
          <el-button :loading="loading" @click="loadWorkbench">刷新</el-button>
        </div>

        <div class="todo-grid">
          <RouterLink
            v-for="item in todoItems"
            :key="item.key"
            :to="item.to"
            class="todo-card"
            :class="{
              'todo-card--warning': item.emphasis === 'warning',
              'todo-card--success': item.emphasis === 'success'
            }"
          >
            <span class="todo-card__title">{{ item.title }}</span>
            <strong>{{ item.value }}</strong>
            <p>{{ item.helper }}</p>
          </RouterLink>
        </div>
      </article>

      <article class="panel panel--side">
        <div class="panel__header">
          <div>
            <p class="eyebrow">快捷操作</p>
            <h3>常用入口</h3>
          </div>
        </div>

        <div class="shortcut-list">
          <RouterLink v-for="item in quickActions" :key="item.key" :to="item.to" class="shortcut-item">
            <strong>{{ item.title }}</strong>
            <span>{{ item.helper }}</span>
          </RouterLink>
        </div>
      </article>

      <article class="panel">
        <div class="panel__header">
          <div>
            <p class="eyebrow">风险提醒</p>
            <h3>需要优先处理的事项</h3>
          </div>
        </div>

        <div class="risk-list">
          <RouterLink
            v-for="item in riskItems"
            :key="item.key"
            :to="item.to"
            class="risk-item"
            :class="{
              'risk-item--warning': item.level === 'warning'
            }"
          >
            <strong>{{ item.title }}</strong>
            <p>{{ item.description }}</p>
          </RouterLink>
        </div>
      </article>

      <article class="panel panel--wide">
        <div class="panel__header">
          <div>
            <p class="eyebrow">最近记录</p>
            <h3>最近更新的现场执行记录</h3>
          </div>
        </div>

        <div v-if="recentTasks.length === 0" class="empty-state">
          当前没有待协同现场记录，订单节点生成新的取车或还车记录后会直接出现在这里。
        </div>

        <div v-for="task in recentTaskDisplays" :key="task.rowKey" class="task-row">
          <div>
            <strong>{{ task.title }}</strong>
            <p>{{ task.subtitle }}</p>
          </div>
          <div class="task-row__side">
            <span>{{ task.storeName }}</span>
            <span>{{ task.assigneeName || '待分配' }}</span>
            <el-tag>{{ task.statusName }}</el-tag>
          </div>
        </div>
      </article>
    </section>
  </div>
</template>

<script setup lang="ts">
import { ElAlert, ElButton, ElTag } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { fetchAdminWorkbench } from '@/api/fulfillment'
import type { FulfillmentTaskRecord } from '@/api/types/fulfillment'
import { useAuthStore } from '@/stores/auth'
import {
  createAdminWorkbenchQuickActions,
  createAdminWorkbenchRiskItems,
  createAdminWorkbenchTaskDisplay,
  createAdminWorkbenchTodoItems,
  createEmptyAdminWorkbenchSummary,
  evaluateAdminWorkbenchLoad,
  normalizeAdminWorkbenchPayload
} from '../workbench-page-logic'

const authStore = useAuthStore()
const loading = ref(false)
const errorMessage = ref('')
const recentTasks = ref<FulfillmentTaskRecord[]>([])
const summary = ref(createEmptyAdminWorkbenchSummary())

const overviewCards = computed(() => [
  {
    title: '当前登录人',
    value: authStore.displayName,
    description: authStore.profile?.phone || '未读取到管理员账号'
  },
  {
    title: '履约总任务',
    value: String(summary.value.total),
    description: `待接单 ${summary.value.pending} / 已完成 ${summary.value.completed}`
  },
  {
    title: '执行中任务',
    value: String(summary.value.accepted + summary.value.inProgress),
    description: `待分配 ${summary.value.unassigned}`
  },
  {
    title: '资金待审核',
    value: String(summary.value.pendingPaymentReviews + summary.value.pendingWalletWithdrawals),
    description: `支付审核 ${summary.value.pendingPaymentReviews} / 提现审核 ${summary.value.pendingWalletWithdrawals}`
  }
])

const quickActions = computed(() => createAdminWorkbenchQuickActions())
const todoItems = computed(() => createAdminWorkbenchTodoItems(summary.value))
const riskItems = computed(() => createAdminWorkbenchRiskItems(summary.value))
const recentTaskDisplays = computed(() => recentTasks.value.map(createAdminWorkbenchTaskDisplay))

async function loadWorkbench() {
  const loadPlan = evaluateAdminWorkbenchLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchAdminWorkbench()
    const normalizedPayload = normalizeAdminWorkbenchPayload(payload)
    summary.value = normalizedPayload.summary
    recentTasks.value = normalizedPayload.recentTasks
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '运营工作台加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadWorkbench()
})
</script>

<style scoped>
.dashboard {
  display: grid;
  gap: 20px;
}

.hero-card,
.panel,
.hero-stat,
.todo-card,
.shortcut-item,
.risk-item {
  border: 1px solid var(--dd-line);
  border-radius: 16px;
  background: var(--dd-card);
}

.hero-card {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(320px, 1fr);
  gap: 20px;
  padding: 24px;
}

.hero-card__main {
  display: grid;
  gap: 12px;
  align-content: start;
}

.hero-card__side {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.hero-stat {
  padding: 18px;
}

.hero-stat__label,
.todo-card__title {
  display: block;
  margin-bottom: 10px;
  color: rgba(22, 33, 47, 0.64);
}

.hero-stat strong,
.todo-card strong {
  display: block;
  font-size: 28px;
  line-height: 1.1;
}

.hero-stat p,
.todo-card p,
.shortcut-item span,
.risk-item p,
.task-row p,
.summary {
  margin: 0;
  line-height: 1.6;
  color: rgba(22, 33, 47, 0.72);
}

.eyebrow {
  margin: 0 0 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.hero-card h2,
.panel h3 {
  margin: 0;
}

.dashboard-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(300px, 0.7fr);
  gap: 20px;
  align-items: start;
}

.panel {
  padding: 24px;
}

.panel--wide {
  grid-column: 1 / -1;
}

.panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.todo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.todo-card,
.shortcut-item,
.risk-item {
  display: grid;
  gap: 8px;
  padding: 16px;
  color: inherit;
  text-decoration: none;
}

.todo-card--warning,
.risk-item--warning {
  border-color: rgba(234, 88, 12, 0.24);
  background: rgba(255, 247, 237, 0.9);
}

.todo-card--success {
  border-color: rgba(22, 163, 74, 0.2);
  background: rgba(240, 253, 244, 0.9);
}

.shortcut-list,
.risk-list {
  display: grid;
  gap: 12px;
}

.task-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-top: 16px;
  margin-top: 16px;
  border-top: 1px solid var(--dd-line);
}

.task-row__side {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.empty-state {
  color: rgba(22, 33, 47, 0.72);
}

@media (max-width: 1200px) {
  .hero-card {
    grid-template-columns: 1fr;
  }

  .dashboard-grid {
    grid-template-columns: 1fr;
  }

  .hero-card__side {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 960px) {
  .todo-grid,
  .hero-card__side {
    grid-template-columns: 1fr;
  }

  .panel__header,
  .task-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .task-row__side {
    justify-content: flex-start;
  }
}
</style>
