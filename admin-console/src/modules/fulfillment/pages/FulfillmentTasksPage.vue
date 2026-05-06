<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">任务调度</p>
        <h2>履约任务协同页</h2>
        <p class="hero-copy">围绕真实订单创建取车/还车任务，并把任务派给移动执行人员。</p>
      </div>

      <div class="page__filters">
        <el-select v-model="selectedStatus" clearable placeholder="任务状态" @change="loadTasks">
          <el-option label="全部状态" value="" />
          <el-option
            v-for="status in taskStatuses"
            :key="status.value"
            :label="status.label"
            :value="status.value"
          />
        </el-select>
        <el-select v-model="selectedTaskType" clearable placeholder="任务类型" @change="loadTasks">
          <el-option label="全部类型" value="" />
          <el-option label="取车任务" value="pickup" />
          <el-option label="还车任务" value="return" />
          <el-option label="自有车现场核验" value="hosting_verify" />
        </el-select>
        <el-button :loading="loading" @click="loadPage">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert v-if="focusMessage" :type="focusMessageType" :closable="false" :title="focusMessage" />

    <section class="dispatch-card">
      <div class="dispatch-card__header">
        <div>
          <p class="eyebrow">{{ editingTaskId ? '指派任务' : '创建任务' }}</p>
          <h3>{{ editingTaskId ? '指派履约任务' : '新建履约任务' }}</h3>
        </div>
      </div>

      <el-form :model="draftTask" label-position="top" class="dispatch-form">
        <el-form-item label="订单号">
          <el-input
            v-model="draftTask.orderNo"
            :disabled="Boolean(editingTaskId)"
            placeholder="请输入订单号"
          />
        </el-form-item>
        <el-form-item label="任务类型">
          <el-select v-model="draftTask.taskType" :disabled="Boolean(editingTaskId)" placeholder="选择任务类型">
            <el-option label="取车任务" value="pickup" />
            <el-option label="还车任务" value="return" />
          </el-select>
        </el-form-item>
        <el-form-item label="执行人">
          <el-select v-model="draftTask.assigneeId" clearable placeholder="选择移动管理员">
            <el-option
              v-for="assignee in assignees"
              :key="assignee.id"
              :label="`${assignee.nickname} / ${assignee.phone}`"
              :value="assignee.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="截止时间">
          <el-date-picker
            v-model="draftTask.dueAt"
            type="datetime"
            placeholder="选填"
            value-format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>
      </el-form>

      <div class="dispatch-card__actions">
        <el-button type="primary" :loading="creating" @click="handleSubmitTask">
          {{ editingTaskId ? '保存指派' : '创建并派发' }}
        </el-button>
        <el-button v-if="editingTaskId" @click="resetDraftTask">取消</el-button>
      </div>
    </section>

    <el-table v-loading="loading" :data="taskRows" row-key="display.rowKey" border empty-text="暂无履约任务数据">
      <el-table-column label="任务号" min-width="180">
        <template #default="{ row }">
          {{ row.task.taskNo || '--' }}
        </template>
      </el-table-column>
      <el-table-column label="任务信息" min-width="240">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.display.title }}</strong>
            <span>{{ row.display.orderReference }}</span>
            <span>{{ row.display.vehicleStoreSummary }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="执行人" min-width="180">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.display.assigneeName }}</strong>
            <span>{{ row.display.assigneePhone }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="任务状态" min-width="120">
        <template #default="{ row }">
          <el-tag>{{ row.display.statusName }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="订单状态" min-width="120">
        <template #default="{ row }">
          <el-tag type="info">{{ row.display.orderStatusName }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="时间" min-width="220">
        <template #default="{ row }">
          <div class="cell-stack">
            <span>截止：{{ formatDateTime(row.task.dueAt) }}</span>
            <span>更新：{{ formatDateTime(row.task.updatedAt || row.task.createdAt) }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="120">
        <template #default="{ row }">
          <el-button
            v-if="row.display.canAssign"
            link
            type="primary"
            @click="startAssignTask(row.task)"
          >
            {{ row.task.assigneeId ? '改派' : '指派' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<script setup lang="ts">
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElOption,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  assignFulfillmentTask,
  createFulfillmentTask,
  fetchFulfillmentAssignees,
  fetchFulfillmentTasks
} from '@/api/fulfillment'
import type { FulfillmentAssignee, FulfillmentTaskRecord } from '@/api/types'
import { buildTaskFocusNotice, parseTaskFocusQuery } from '../task-focus'
import {
  buildFulfillmentTaskSubmitPlan,
  createFulfillmentTaskCardDisplay,
  evaluateFulfillmentTaskLoad,
  normalizeFulfillmentTaskListPayload,
  type FulfillmentTaskDraft
} from '../task-page-logic'

const route = useRoute()
const loading = ref(false)
const creating = ref(false)
const errorMessage = ref('')
const focusMessage = ref('')
const focusMessageType = ref<'success' | 'warning'>('success')
const focusedTaskId = ref('')
const tasks = ref<FulfillmentTaskRecord[]>([])
const assignees = ref<FulfillmentAssignee[]>([])
const editingTaskId = ref('')
const selectedStatus = ref('')
const selectedTaskType = ref('')
const taskStatuses = [
  { value: 'pending', label: '待接单' },
  { value: 'accepted', label: '已接单' },
  { value: 'in_progress', label: '处理中' },
  { value: 'completed', label: '已完成' },
  { value: 'cancelled', label: '已取消' }
]

const draftTask = ref<FulfillmentTaskDraft>({
  orderNo: '',
  taskType: 'pickup',
  assigneeId: '',
  dueAt: ''
})
const activeTaskFocus = computed(() => parseTaskFocusQuery(route.query))
const taskRows = computed(() =>
  tasks.value.map((task) => ({
    task,
    display: createFulfillmentTaskCardDisplay(task)
  }))
)

function formatDateTime(value?: string | null) {
  if (!value) {
    return '--'
  }

  return value.replace('T', ' ').replace('Z', '').slice(0, 16)
}

function resetDraftTask() {
  editingTaskId.value = ''
  draftTask.value = {
    orderNo: '',
    taskType: 'pickup',
    assigneeId: '',
    dueAt: ''
  }
}

function startAssignTask(task: FulfillmentTaskRecord) {
  focusedTaskId.value = task.id
  editingTaskId.value = task.id
  draftTask.value = {
    orderNo: task.orderNo ?? '',
    taskType: task.taskType,
    assigneeId: task.assigneeId ?? '',
    dueAt: task.dueAt ? task.dueAt.replace('T', ' ').replace('Z', '').slice(0, 19) : ''
  }
}

function applyTaskFocus() {
  const focus = activeTaskFocus.value

  if (!focus) {
    focusMessage.value = ''
    focusMessageType.value = 'success'
    focusedTaskId.value = ''
    return
  }

  focusedTaskId.value = focus.taskId
  const matchedTask = tasks.value.find((task) => task.id === focus.taskId) ?? null
  const notice = buildTaskFocusNotice(focus, matchedTask)

  if (!notice) {
    focusMessage.value = ''
    return
  }

  focusMessage.value = notice.message
  focusMessageType.value = notice.type

  if (matchedTask && notice.shouldStartAssign) {
    startAssignTask(matchedTask)
  }
}

async function loadTasks() {
  const loadPlan = evaluateFulfillmentTaskLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchFulfillmentTasks({
      status: selectedStatus.value || undefined,
      taskType: selectedTaskType.value || undefined,
      page: 1,
      pageSize: 50
    })

    tasks.value = normalizeFulfillmentTaskListPayload(payload).tasks
    applyTaskFocus()
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '履约任务加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

async function loadPage() {
  const loadPlan = evaluateFulfillmentTaskLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const [taskPayload, assigneePayload] = await Promise.all([
      fetchFulfillmentTasks({
        status: selectedStatus.value || undefined,
        taskType: selectedTaskType.value || undefined,
        page: 1,
        pageSize: 50
      }),
      fetchFulfillmentAssignees()
    ])

    tasks.value = normalizeFulfillmentTaskListPayload(taskPayload).tasks
    assignees.value = Array.isArray(assigneePayload) ? assigneePayload : []
    applyTaskFocus()
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '履约任务加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

async function handleSubmitTask() {
  const submitPlan = buildFulfillmentTaskSubmitPlan({
    creating: creating.value,
    editingTaskId: editingTaskId.value,
    draftTask: draftTask.value
  })

  if (submitPlan.status === 'busy') {
    return 'busy'
  }

  if (submitPlan.status === 'invalid') {
    errorMessage.value = submitPlan.message
    return submitPlan.reason
  }

  creating.value = true
  errorMessage.value = ''

  try {
    if (submitPlan.status === 'assign') {
      await assignFulfillmentTask(submitPlan.taskId, submitPlan.payload)
      ElMessage.success('履约任务已完成指派')
    } else {
      await createFulfillmentTask(submitPlan.payload)

      ElMessage.success('履约任务已创建')
    }

    resetDraftTask()
    await loadTasks()
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '履约任务保存失败'
    return 'error'
  } finally {
    creating.value = false
  }
}

onMounted(() => {
  void loadPage()
})
</script>

<style scoped>
.page {
  display: grid;
  gap: 20px;
}

.page__hero,
.dispatch-card {
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.page__hero {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
}

.eyebrow {
  margin: 0 0 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.page__hero h2,
.hero-copy,
.dispatch-card__header h3 {
  margin: 0;
}

.hero-copy {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.page__filters,
.dispatch-card__actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.dispatch-form {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-top: 16px;
}

.cell-stack {
  display: grid;
  gap: 4px;
}

.cell-stack span {
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
}

@media (max-width: 1200px) {
  .dispatch-form {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 960px) {
  .page__hero {
    flex-direction: column;
    align-items: flex-start;
  }

  .dispatch-form {
    grid-template-columns: 1fr;
  }
}
</style>
