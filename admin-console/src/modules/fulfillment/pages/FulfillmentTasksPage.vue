<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">租赁运营</p>
        <h2>订单履约记录汇总</h2>
        <p class="hero-copy">这里不是独立订单管理；它汇总订单详情中自动生成的取车、还车与售后整备记录，便于跨订单筛选、补录人员和异常兜底。具体交付资料优先回订单详情处理。</p>
      </div>

      <div class="page__filters">
        <el-select v-model="selectedStatus" clearable placeholder="记录状态" @change="loadTasks">
          <el-option label="全部状态" value="" />
          <el-option
            v-for="status in taskStatuses"
            :key="status.value"
            :label="status.label"
            :value="status.value"
          />
        </el-select>
        <el-select v-model="selectedTaskType" clearable placeholder="记录类型" @change="loadTasks">
          <el-option label="全部类型" value="" />
          <el-option label="取车交付记录" value="pickup" />
          <el-option label="还车回收记录" value="return" />
          <el-option label="异常跟进记录" value="incident_followup" />
          <el-option label="维修处理记录" value="repair" />
          <el-option label="整备清洁" value="cleaning" />
          <el-option label="维修保养" value="maintenance" />
          <el-option label="巡检记录" value="inspection" />
        </el-select>
        <el-button :loading="loading" @click="loadPage">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert v-if="focusMessage" :type="focusMessageType" :closable="false" :title="focusMessage" />
    <el-alert
      v-if="hostingRerouteMessage"
      type="warning"
      :closable="false"
      :title="hostingRerouteMessage"
    />

    <section class="layout-grid">
      <article class="dispatch-card">
        <div class="dispatch-card__header">
          <div>
            <p class="eyebrow">{{ editingTaskId ? '调整现场人员' : '异常补录' }}</p>
            <h3>{{ editingTaskId ? '补录或改派执行人' : '补录现场执行记录' }}</h3>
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
          <el-form-item label="记录类型">
            <el-select v-model="draftTask.taskType" :disabled="Boolean(editingTaskId)" placeholder="选择记录类型">
              <el-option label="取车交付记录" value="pickup" />
              <el-option label="还车回收记录" value="return" />
              <el-option label="异常跟进记录" value="incident_followup" />
              <el-option label="维修处理记录" value="repair" />
              <el-option label="整备清洁" value="cleaning" />
              <el-option label="维修保养" value="maintenance" />
              <el-option label="巡检记录" value="inspection" />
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
            {{ editingTaskId ? '保存调整' : '补录记录' }}
          </el-button>
          <el-button v-if="editingTaskId" @click="resetDraftTask">取消</el-button>
        </div>
      </article>

      <article class="guide-card">
        <p class="eyebrow">处理原则</p>
        <h3>与订单管理的关系</h3>
        <ul class="guide-list">
          <li>订单详情是主处理入口，取车验车、还车回收、照片和验车单都回订单内闭环。</li>
          <li>本页只做跨订单汇总、执行人补录、改派和关键异常兜底，避免遗漏现场节点。</li>
          <li>托管核验任务按托管运营规则处理；普通租赁取还车任务在此闭环。</li>
        </ul>
      </article>
    </section>

    <el-table v-loading="loading" :data="taskRows" row-key="display.rowKey" border empty-text="暂无现场执行记录数据">
      <el-table-column label="记录号" min-width="180">
        <template #default="{ row }">
          {{ row.task.taskNo || '--' }}
        </template>
      </el-table-column>
      <el-table-column label="记录信息" min-width="250">
        <template #default="{ row }">
          <div class="cell-stack">
            <strong>{{ row.display.title }}</strong>
            <span>{{ row.display.orderReference }}</span>
            <span v-if="row.display.incidentReference">异常单：{{ row.display.incidentReference }}</span>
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
      <el-table-column label="记录状态" min-width="120">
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
      <el-table-column label="节点处理" min-width="330">
        <template #default="{ row }">
          <div class="action-stack">
            <div class="action-stack__buttons">
              <el-button
                v-if="row.task.orderNo"
                link
                type="primary"
                @click="openOrderDetailFromTask(row.task)"
              >
                订单详情
              </el-button>
              <el-button
                v-if="row.display.canAssign"
                link
                type="primary"
                @click="startAssignTask(row.task)"
              >
                {{ row.task.assigneeId ? '调整人员' : '补录人员' }}
              </el-button>
              <el-button
                v-if="row.display.canOpenIncidentHandling && row.display.incidentHandlingRoute"
                link
                type="primary"
                @click="openIncidentHandling(row.display.incidentHandlingRoute)"
              >
                异常处理
              </el-button>
              <el-button
                v-if="row.display.canAdvance && row.display.nextStatus"
                link
                type="warning"
                :loading="actingTaskId === row.task.id && actionKind === 'advance'"
                @click="handleAdvance(row.task, row.display.nextStatus)"
              >
                {{ row.display.nextActionLabel }}
              </el-button>
              <el-button
                v-if="row.display.canComplete"
                link
                type="success"
                :loading="actingTaskId === row.task.id && actionKind === 'complete'"
                @click="toggleActionEditor(row.task)"
              >
                {{ isEditingAction(row.task.id) ? '收起处理面板' : '完成任务' }}
              </el-button>
            </div>

            <div v-if="isEditingAction(row.task.id)" class="action-editor">
              <el-input
                v-model="actionDrafts[row.task.id].note"
                placeholder="处理备注，可用于同步现场说明"
              />
              <el-input
                v-if="row.display.requiresCompletionSummary"
                v-model="actionDrafts[row.task.id].summary"
                type="textarea"
                :rows="3"
                placeholder="请输入处理摘要，例如完成交车、确认还车、异常处理结果"
              />
              <div v-if="isStructuredFulfillmentCompletionTask(row.task)" class="structured-action-form">
                <label class="structured-action-form__item">
                  <span>{{ row.task.taskType === 'return' ? '还车里程' : '交付里程' }}</span>
                  <el-input v-model="actionDrafts[row.task.id].mileage" placeholder="公里数" />
                </label>
                <label class="structured-action-form__item">
                  <span>油量</span>
                  <el-input v-model="actionDrafts[row.task.id].fuelLevel" placeholder="例如 80%" />
                </label>
                <label class="structured-action-form__item">
                  <span>电量</span>
                  <el-input v-model="actionDrafts[row.task.id].batteryLevel" placeholder="例如 90%" />
                </label>
                <label class="structured-action-form__item">
                  <span>水量</span>
                  <el-input v-model="actionDrafts[row.task.id].waterLevel" placeholder="例如 满水" />
                </label>
                <label class="structured-action-form__item structured-action-form__item--wide">
                  <span>随车设备</span>
                  <el-input v-model="actionDrafts[row.task.id].equipmentStatus" placeholder="设备核对结果" />
                </label>
                <label
                  v-if="row.task.taskType === 'return'"
                  class="structured-action-form__item structured-action-form__item--wide"
                >
                  <span>损伤摘要</span>
                  <el-input v-model="actionDrafts[row.task.id].damageSummary" placeholder="无损伤或填写损伤情况" />
                </label>
                <label v-if="row.task.taskType === 'return'" class="structured-action-form__item">
                  <span>超时分钟</span>
                  <el-input v-model="actionDrafts[row.task.id].overtimeMinutes" placeholder="选填" />
                </label>
                <label v-if="row.task.taskType === 'return'" class="structured-action-form__item">
                  <span>清洁状态</span>
                  <el-input v-model="actionDrafts[row.task.id].cleaningStatus" placeholder="例如 已清洁" />
                </label>
                <label class="structured-action-form__item">
                  <span>费用金额</span>
                  <el-input v-model="actionDrafts[row.task.id].costYuan" placeholder="元，选填" />
                </label>
                <label class="structured-action-form__item structured-action-form__item--wide">
                  <span>签收凭证 URL</span>
                  <el-input v-model="actionDrafts[row.task.id].signatureUrl" placeholder="签名或签收图片 URL" />
                </label>
                <label class="structured-action-form__item structured-action-form__item--wide">
                  <span>照片 / 附件 URL</span>
                  <el-input
                    v-model="actionDrafts[row.task.id].photoUrls"
                    type="textarea"
                    :rows="2"
                    placeholder="每行一个 URL"
                  />
                </label>
                <label class="structured-action-form__item structured-action-form__item--wide">
                  <span>异常说明</span>
                  <el-input
                    v-model="actionDrafts[row.task.id].issueSummary"
                    type="textarea"
                    :rows="2"
                    placeholder="无异常可留空"
                  />
                </label>
              </div>
              <div class="action-editor__footer">
                <el-button
                  type="success"
                  :loading="actingTaskId === row.task.id && actionKind === 'complete'"
                  @click="confirmComplete(row.task)"
                >
                  提交完成
                </el-button>
                <el-button @click="clearActionEditor(row.task.id)">取消</el-button>
              </div>
            </div>
          </div>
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
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  assignFulfillmentTask,
  createFulfillmentTask,
  fetchFulfillmentAssignees,
  fetchFulfillmentTasks,
  updateFulfillmentTaskStatus
} from '@/api/fulfillment'
import type { FulfillmentAssignee, FulfillmentTaskRecord, FulfillmentTaskStatus } from '@/api/types/fulfillment'
import { buildTaskFocusNotice, parseTaskFocusQuery } from '../task-focus'
import {
  buildFulfillmentTaskActionPlan,
  buildFulfillmentTaskSubmitPlan,
  createFulfillmentTaskCardDisplay,
  evaluateFulfillmentTaskLoad,
  isStructuredFulfillmentCompletionTask,
  normalizeFulfillmentTaskListPayload,
  type FulfillmentTaskIncidentRoute,
  type FulfillmentTaskActionDraft,
  type FulfillmentTaskDraft
} from '../task-page-logic'

const route = useRoute()
const router = useRouter()
const loading = ref(false)
const creating = ref(false)
const actingTaskId = ref('')
const actionKind = ref<'advance' | 'complete' | ''>('')
const errorMessage = ref('')
const focusMessage = ref('')
const focusMessageType = ref<'success' | 'warning'>('success')
const focusedTaskId = ref('')
const tasks = ref<FulfillmentTaskRecord[]>([])
const assignees = ref<FulfillmentAssignee[]>([])
const editingTaskId = ref('')
const editingActionTaskId = ref('')
const selectedStatus = ref('')
const selectedTaskType = ref('')
const hostingRerouteMessage = ref('')
const actionDrafts = reactive<Record<string, FulfillmentTaskActionDraft>>({})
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

function createActionDraft(): FulfillmentTaskActionDraft {
  return {
    note: '',
    summary: '',
    mileage: '',
    fuelLevel: '',
    batteryLevel: '',
    waterLevel: '',
    equipmentStatus: '',
    photoUrls: '',
    signatureUrl: '',
    costYuan: '',
    issueSummary: '',
    damageSummary: '',
    overtimeMinutes: '',
    cleaningStatus: ''
  }
}

function formatDateTime(value?: string | null) {
  if (!value) {
    return '--'
  }

  return value.replace('T', ' ').replace('Z', '').slice(0, 16)
}

function ensureActionDraft(taskId: string) {
  if (!actionDrafts[taskId]) {
    actionDrafts[taskId] = createActionDraft()
  }

  return actionDrafts[taskId]
}

function clearActionEditor(taskId: string) {
  editingActionTaskId.value = ''
  delete actionDrafts[taskId]
}

function isEditingAction(taskId: string) {
  return editingActionTaskId.value === taskId
}

function toggleActionEditor(task: FulfillmentTaskRecord) {
  if (!task.id) {
    return
  }

  if (editingActionTaskId.value === task.id) {
    clearActionEditor(task.id)
    return
  }

  ensureActionDraft(task.id)
  editingActionTaskId.value = task.id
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

function openIncidentHandling(targetRoute: FulfillmentTaskIncidentRoute) {
  return router.push(targetRoute)
}

function openOrderDetailFromTask(task: FulfillmentTaskRecord) {
  const orderNo = typeof task.orderNo === 'string' ? task.orderNo.trim() : ''

  if (!orderNo) {
    ElMessage.warning('缺少订单号，无法进入订单详情')
    return
  }

  return router.push({
    name: 'order-detail',
    params: {
      orderIdOrOrderNo: orderNo
    },
    query: {
      tab: 'fulfillment',
      taskId: task.id,
      taskNo: task.taskNo || undefined
    }
  })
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
  hostingRerouteMessage.value = ''

  try {
    const payload = await fetchFulfillmentTasks({
      domain: 'rental',
      status: selectedStatus.value || undefined,
      taskType: selectedTaskType.value || undefined,
      page: 1,
      pageSize: 50
    })

    tasks.value = normalizeFulfillmentTaskListPayload(payload).tasks
    applyTaskFocus()
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '现场执行记录加载失败'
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
  hostingRerouteMessage.value = ''

  try {
    const [taskPayload, assigneePayload] = await Promise.all([
      fetchFulfillmentTasks({
        domain: 'rental',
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
    if (String(route.query.domain || '') === 'hosting') {
      hostingRerouteMessage.value = '托管核验任务请按托管运营规则处理，普通租赁任务可继续在此闭环。'
    }
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '现场执行记录加载失败'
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
      ElMessage.success('现场执行记录已完成调整')
    } else {
      await createFulfillmentTask(submitPlan.payload)
      ElMessage.success('现场执行记录已补录')
    }

    resetDraftTask()
    await loadTasks()
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '现场执行记录保存失败'
    return 'error'
  } finally {
    creating.value = false
  }
}

async function runTaskAction(task: FulfillmentTaskRecord, nextStatus: Exclude<FulfillmentTaskStatus, 'pending'>, kind: 'advance' | 'complete') {
  const taskId = typeof task.id === 'string' ? task.id.trim() : ''
  const draft = taskId ? ensureActionDraft(taskId) : undefined
  const actionPlan = buildFulfillmentTaskActionPlan({
    task,
    nextStatus,
    draft,
    acting: Boolean(actingTaskId.value)
  })

  if (actionPlan.status === 'busy') {
    return 'busy'
  }

  if (actionPlan.status === 'invalid') {
    errorMessage.value = actionPlan.message
    return actionPlan.reason
  }

  actingTaskId.value = actionPlan.taskId
  actionKind.value = kind
  errorMessage.value = ''

  try {
    await updateFulfillmentTaskStatus(actionPlan.taskId, actionPlan.payload)
    ElMessage.success(actionPlan.successMessage)
    if (kind === 'complete') {
      clearActionEditor(actionPlan.taskId)
    }
    await loadTasks()
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '现场执行记录状态更新失败'
    return 'error'
  } finally {
    actingTaskId.value = ''
    actionKind.value = ''
  }
}

function handleAdvance(task: FulfillmentTaskRecord, nextStatus: Exclude<FulfillmentTaskStatus, 'pending' | 'completed' | 'cancelled'>) {
  return runTaskAction(task, nextStatus, 'advance')
}

function confirmComplete(task: FulfillmentTaskRecord) {
  return runTaskAction(task, 'completed', 'complete')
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
.dispatch-card,
.guide-card {
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: 16px;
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
.dispatch-card__header h3,
.guide-card h3 {
  margin: 0;
}

.hero-copy {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
  max-width: 760px;
}

.page__filters,
.dispatch-card__actions,
.action-stack__buttons,
.action-editor__footer {
  display: flex;
  align-items: center;
  gap: 12px;
}

.layout-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.3fr) minmax(280px, 0.7fr);
  gap: 20px;
}

.dispatch-form {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-top: 16px;
}

.guide-list {
  margin: 0;
  padding-left: 18px;
  color: rgba(22, 33, 47, 0.76);
  line-height: 1.7;
}

.cell-stack,
.action-stack,
.action-editor {
  display: grid;
  gap: 8px;
}

.structured-action-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.structured-action-form__item {
  display: grid;
  gap: 6px;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.66);
}

.structured-action-form__item--wide {
  grid-column: 1 / -1;
}

.cell-stack span {
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
}

.action-stack__buttons {
  flex-wrap: wrap;
}

.action-editor {
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: rgba(248, 250, 252, 0.95);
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

  .layout-grid {
    grid-template-columns: 1fr;
  }

  .dispatch-form {
    grid-template-columns: 1fr;
  }
}
</style>
