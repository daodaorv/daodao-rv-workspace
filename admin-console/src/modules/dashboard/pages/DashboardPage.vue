<template>
  <div class="dashboard">
    <section class="hero-card">
      <div>
        <p class="eyebrow">履约总览</p>
        <h2>先把真实履约任务跑通，再扩展更复杂的运营能力</h2>
      </div>
      <p class="summary">
        当前工作台直接读取 `/api/admin/v1/workbench`，让 PC 管理端可以看到真实待协同任务，不再停留在静态概览。
      </p>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="stats">
      <article v-for="item in cards" :key="item.title" class="stat-card">
        <span class="stat-card__label">{{ item.title }}</span>
        <strong>{{ item.value }}</strong>
        <p>{{ item.description }}</p>
      </article>
    </section>

    <section class="recent-card">
      <div class="recent-card__header">
        <div>
          <p class="eyebrow">最近任务</p>
          <h3>最近履约任务</h3>
        </div>
        <el-button :loading="loading" @click="loadWorkbench">刷新</el-button>
      </div>

      <div v-if="recentTasks.length === 0" class="empty-state">
        当前没有待协同任务，创建新的取车或还车任务后会直接出现在这里。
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
    </section>
  </div>
</template>

<script setup lang="ts">
import { ElAlert, ElButton, ElTag } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { fetchAdminWorkbench } from '@/api/fulfillment'
import type { FulfillmentTaskRecord } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import {
  createAdminWorkbenchTaskDisplay,
  createEmptyAdminWorkbenchSummary,
  evaluateAdminWorkbenchLoad,
  normalizeAdminWorkbenchPayload
} from '../workbench-page-logic'

const authStore = useAuthStore()
const loading = ref(false)
const errorMessage = ref('')
const recentTasks = ref<FulfillmentTaskRecord[]>([])
const summary = ref(createEmptyAdminWorkbenchSummary())

const cards = computed(() => [
  {
    title: '当前登录人',
    value: authStore.displayName,
    description: authStore.profile?.phone || '未读取到管理员账号'
  },
  {
    title: '待协同任务',
    value: String(summary.value.pending),
    description: `总任务 ${summary.value.total} / 待分配 ${summary.value.unassigned}`
  },
  {
    title: '执行中任务',
    value: String(summary.value.accepted + summary.value.inProgress),
    description: `已完成 ${summary.value.completed}`
  }
])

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
    errorMessage.value = error instanceof Error ? error.message : '履约工作台加载失败'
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
.stat-card,
.recent-card {
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.hero-card {
  display: grid;
  gap: 12px;
  padding: 24px;
}

.eyebrow {
  margin: 0 0 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.hero-card h2,
.recent-card h3 {
  margin: 0;
}

.summary {
  margin: 0;
  line-height: 1.7;
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.stat-card {
  padding: 20px;
}

.stat-card__label {
  display: block;
  margin-bottom: 10px;
  color: rgba(22, 33, 47, 0.64);
}

.stat-card strong {
  display: block;
  font-size: 36px;
  margin-bottom: 10px;
}

.stat-card p,
.task-row p {
  margin: 0;
  line-height: 1.6;
  color: rgba(22, 33, 47, 0.72);
}

.recent-card {
  padding: 24px;
}

.recent-card__header,
.task-row,
.task-row__side {
  display: flex;
}

.recent-card__header,
.task-row {
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.task-row {
  padding-top: 16px;
  margin-top: 16px;
  border-top: 1px solid var(--dd-line);
}

.task-row__side {
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.empty-state {
  color: rgba(22, 33, 47, 0.72);
}

@media (max-width: 960px) {
  .stats {
    grid-template-columns: 1fr;
  }

  .recent-card__header,
  .task-row {
    flex-direction: column;
    align-items: flex-start;
  }

  .task-row__side {
    justify-content: flex-start;
  }
}
</style>
