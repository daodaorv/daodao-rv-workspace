<template>
  <div class="page">
    <section class="hero-card">
      <div>
        <p class="eyebrow">订单详情</p>
        <h2>{{ detail?.orderNo || orderIdOrOrderNo }}</h2>
        <p class="hero-copy">订单、支付摘要和转账凭证都来自同一个真实后端详情接口。</p>
      </div>

      <div class="hero-actions">
        <el-button @click="goBack">返回列表</el-button>
        <el-button
          v-if="detail && canReviewOrderDecision(detail)"
          type="primary"
          :loading="busy"
          @click="handleOrderDecision('approve')"
        >
          确认订单
        </el-button>
        <el-button
          v-if="detail && canReviewOrderDecision(detail)"
          type="danger"
          plain
          :loading="busy"
          @click="handleOrderDecision('reject')"
        >
          拒绝订单
        </el-button>
        <el-button v-if="detail && canCancelOrder(detail)" type="warning" :loading="busy" @click="handleCancel">
          取消订单
        </el-button>
        <el-button v-if="detail && canDeleteOrder(detail)" type="danger" :loading="busy" @click="handleDelete">
          删除订单
        </el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-card v-loading="loading">
      <template v-if="detail">
        <div class="summary-row">
          <el-tag :type="getOrderStatusTagType(detail)">
            {{ getOrderStatusName(detail) }}
          </el-tag>
          <el-tag v-if="detail.hostingSelfUseRequest" type="warning">托管自用</el-tag>
          <strong>{{ detail.vehicleName || detail.vehicle?.name || '--' }}</strong>
          <span>{{ formatAmount(detail.actualAmount) }}</span>
        </div>

        <el-descriptions :column="2" border>
          <el-descriptions-item label="订单号">{{ detail.orderNo }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatDateTime(detail.createdAt) }}</el-descriptions-item>
          <el-descriptions-item label="取车门店">
            {{ detail.pickupStoreName || detail.pickupStore?.name || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="还车门店">
            {{ detail.returnStoreName || detail.returnStore?.name || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="取车时间">{{ formatDateTime(detail.pickupTime) }}</el-descriptions-item>
          <el-descriptions-item label="还车时间">{{ formatDateTime(detail.returnTime) }}</el-descriptions-item>
          <el-descriptions-item label="联系人">{{ detail.contactName || '--' }}</el-descriptions-item>
          <el-descriptions-item label="联系电话">{{ detail.contactPhone || '--' }}</el-descriptions-item>
          <el-descriptions-item label="租金">{{ formatAmount(detail.rentalFee) }}</el-descriptions-item>
          <el-descriptions-item label="保险">{{ formatAmount(detail.insuranceFee) }}</el-descriptions-item>
          <el-descriptions-item label="服务费">{{ formatAmount(detail.serviceFee) }}</el-descriptions-item>
          <el-descriptions-item label="押金">{{ formatAmount(detail.depositAmount) }}</el-descriptions-item>
          <el-descriptions-item label="保险方案">
            {{ formatOrderBookingExtras(detail).insuranceLabel }}
          </el-descriptions-item>
          <el-descriptions-item label="附加服务">
            {{ formatOrderBookingExtras(detail).servicesLabel }}
          </el-descriptions-item>
          <el-descriptions-item label="订单总额">{{ formatAmount(detail.totalAmount) }}</el-descriptions-item>
          <el-descriptions-item label="实付金额">{{ formatAmount(detail.actualAmount) }}</el-descriptions-item>
          <el-descriptions-item label="车辆品牌">
            {{ detail.vehicle?.brand || detail.vehicleBrand || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="车辆型号">
            {{ detail.vehicle?.model || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="车辆规格" :span="2">
            {{ detail.vehicle?.specifications?.seats || '--' }} 座 /
            {{ detail.vehicle?.specifications?.fuelType || '--' }} /
            {{ detail.vehicle?.specifications?.transmission || '--' }}
          </el-descriptions-item>
          <el-descriptions-item label="备注" :span="2">
            {{ detail.remarks || '无' }}
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.hostingSelfUseRequest" label="托管自用申请" :span="2">
            {{ detail.hostingSelfUseRequest.applicationNo }}
          </el-descriptions-item>
        </el-descriptions>

        <section v-if="detail.aftersaleSummary" class="detail-section">
          <div class="section-header">
            <h3>售后摘要</h3>
            <span class="section-copy">续租、异常、理赔、费用与保证金都在这里汇总。</span>
          </div>

          <el-descriptions :column="3" border>
            <el-descriptions-item label="是否有售后">{{ detail.aftersaleSummary.hasAftersale ? '是' : '否' }}</el-descriptions-item>
            <el-descriptions-item label="续租">{{ detail.aftersaleSummary.renewals.total }}</el-descriptions-item>
            <el-descriptions-item label="异常">{{ detail.aftersaleSummary.incidents.total }}</el-descriptions-item>
            <el-descriptions-item label="理赔">{{ detail.aftersaleSummary.resolutions.total }}</el-descriptions-item>
            <el-descriptions-item label="费用审核">{{ detail.aftersaleSummary.expenses.total }}</el-descriptions-item>
            <el-descriptions-item label="保证金">{{ detail.aftersaleSummary.guarantees.total }}</el-descriptions-item>
            <el-descriptions-item label="供应商结算">{{ detail.aftersaleSummary.vendorSettlements.total }}</el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <div>
              <h3>订单流转</h3>
              <p class="section-copy">
                普通租赁订单由支付确认、订单确认、取车交付、还车回收等业务节点自动推进；现场记录用于执行回看、人员补录和异常兜底。
              </p>
              <p v-if="detail && canReviewOrderDecision(detail)" class="section-copy section-copy--warning">
                当前订单已付款，需先完成订单确认或拒单；确认后系统会自动生成或衔接取车交付记录。
              </p>
              <p v-else-if="detail && needsPaymentConfirmationBeforeDecision(detail)" class="section-copy section-copy--warning">
                {{ ORDER_PAYMENT_UNCONFIRMED_MESSAGE }}
              </p>
            </div>
            <div v-if="fulfillmentQueryPlan.status === 'ready'" class="section-actions">
              <el-button size="small" :loading="fulfillmentLoading" @click="loadFulfillmentPanel">刷新流转记录</el-button>
            </div>
          </div>

          <el-alert
            v-if="fulfillmentMessage"
            :type="fulfillmentMessageType"
            :closable="false"
            :title="fulfillmentMessage"
          />

          <template v-if="fulfillmentQueryPlan.status === 'hosting'">
            <div class="hosting-handoff-card">
              <div>
                <strong>当前订单属于托管自用链路</strong>
                <p>车辆调度、审核和执行都继续留在托管中心完成，不再和普通租赁履约混在一起。</p>
              </div>
              <el-button type="primary" @click="openHostingCenter">前往托管中心</el-button>
            </div>
          </template>
          <template v-else-if="fulfillmentQueryPlan.status === 'ready'">
            <div class="fulfillment-panel">
              <article class="fulfillment-form-card">
                <div class="fulfillment-form-card__header">
                  <div>
                    <p class="eyebrow">{{ fulfillmentEditingTaskId ? '调整现场人员' : '异常补录' }}</p>
                    <h4>{{ fulfillmentEditingTaskId ? '补录或改派执行人' : '补录现场执行记录' }}</h4>
                  </div>
                </div>

                <el-form :model="fulfillmentDraftTask" label-position="top" class="fulfillment-form-grid">
                  <el-form-item label="订单号">
                    <el-input
                      v-model="fulfillmentDraftTask.orderNo"
                      :disabled="Boolean(fulfillmentEditingTaskId)"
                      placeholder="订单号"
                    />
                  </el-form-item>
                  <el-form-item label="记录类型">
                    <el-select
                      v-model="fulfillmentDraftTask.taskType"
                      :disabled="Boolean(fulfillmentEditingTaskId)"
                      placeholder="选择记录类型"
                    >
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
                    <el-select v-model="fulfillmentDraftTask.assigneeId" clearable filterable placeholder="选择执行人">
                      <el-option
                        v-for="assignee in fulfillmentAssignees"
                        :key="assignee.id"
                        :label="`${assignee.nickname} / ${assignee.phone}`"
                        :value="assignee.id"
                      />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="截止时间">
                    <el-date-picker
                      v-model="fulfillmentDraftTask.dueAt"
                      type="datetime"
                      value-format="YYYY-MM-DD HH:mm:ss"
                      placeholder="选填"
                    />
                  </el-form-item>
                </el-form>

                <div class="fulfillment-form-actions">
                  <el-button type="primary" :loading="fulfillmentSaving" @click="handleSubmitFulfillmentTask">
                    {{ fulfillmentEditingTaskId ? '保存调整' : '补录记录' }}
                  </el-button>
                  <el-button v-if="fulfillmentEditingTaskId" @click="resetFulfillmentDraft">取消</el-button>
                </div>
              </article>

              <article class="fulfillment-task-card">
                <div v-if="fulfillmentTasks.length" class="fulfillment-task-list">
                  <section
                    v-for="row in fulfillmentTaskRows"
                    :key="row.display.rowKey"
                    class="fulfillment-task-item"
                  >
                    <div class="fulfillment-task-item__head">
                      <div class="fulfillment-task-title">
                        <strong>{{ row.display.title }}</strong>
                        <span>{{ row.task.taskNo || '--' }}</span>
                      </div>
                      <div class="fulfillment-task-tags">
                        <el-tag>{{ row.display.statusName }}</el-tag>
                        <el-tag type="info">{{ row.display.orderStatusName }}</el-tag>
                      </div>
                    </div>

                    <div class="fulfillment-task-meta">
                      <span>执行人：{{ row.display.assigneeName }} / {{ row.display.assigneePhone }}</span>
                      <span>车辆 / 门店：{{ row.display.vehicleStoreSummary }}</span>
                      <span>截止：{{ formatFulfillmentDateTime(row.task.dueAt) }}</span>
                      <span>更新：{{ formatDateTime(row.task.updatedAt || row.task.createdAt) }}</span>
                    </div>

                    <div class="fulfillment-task-actions">
                      <el-button
                        v-if="row.display.canAssign"
                        link
                        type="primary"
                        @click="startFulfillmentAssignTask(row.task)"
                      >
                        {{ row.task.assigneeId ? '调整人员' : '补录人员' }}
                      </el-button>
                      <el-button
                        v-if="row.display.canAdvance && row.display.nextStatus"
                        link
                        type="warning"
                        :loading="fulfillmentActingTaskId === row.task.id && fulfillmentActionKind === 'advance'"
                        @click="handleAdvanceFulfillmentTask(row.task, row.display.nextStatus)"
                      >
                        {{ row.display.nextActionLabel }}
                      </el-button>
                      <el-button
                        v-if="row.display.canComplete"
                        link
                        type="success"
                        :loading="fulfillmentActingTaskId === row.task.id && fulfillmentActionKind === 'complete'"
                        @click="toggleFulfillmentActionEditor(row.task)"
                      >
                        {{ isEditingFulfillmentAction(row.task.id) ? '收起处理面板' : '完成任务' }}
                      </el-button>
                    </div>

                    <div v-if="isEditingFulfillmentAction(row.task.id)" class="fulfillment-action-editor">
                      <el-input
                        v-model="fulfillmentActionDrafts[row.task.id].note"
                        placeholder="处理备注，可用于同步现场说明"
                      />
                      <el-input
                        v-if="row.display.requiresCompletionSummary"
                        v-model="fulfillmentActionDrafts[row.task.id].summary"
                        type="textarea"
                        :rows="3"
                        placeholder="请输入处理摘要，例如完成交车、确认还车、异常处理结果"
                      />
                      <div class="fulfillment-action-editor__footer">
                        <el-button
                          type="success"
                          :loading="fulfillmentActingTaskId === row.task.id && fulfillmentActionKind === 'complete'"
                          @click="confirmCompleteFulfillmentTask(row.task)"
                        >
                          提交完成
                        </el-button>
                        <el-button @click="clearFulfillmentActionEditor(row.task.id)">取消</el-button>
                      </div>
                    </div>
                  </section>
                </div>
                <el-empty v-else description="当前订单还没有现场执行记录；订单确认后系统应自动生成取车交付记录，未出现时请检查门店默认执行配置或使用异常补录。" />
              </article>
            </div>
          </template>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <h3>支付摘要</h3>
            <el-tag :type="getPaymentStatusTagType(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted)">
              {{ getPaymentStatusName(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted) }}
            </el-tag>
          </div>

          <el-descriptions :column="2" border>
            <el-descriptions-item label="支付方式">
              {{ getPaymentMethodName(detail.paymentSummary?.paymentMethod, detail.transferProofSubmitted) }}
            </el-descriptions-item>
            <el-descriptions-item label="支付单号">
              {{ detail.paymentSummary?.paymentNo || '--' }}
            </el-descriptions-item>
            <el-descriptions-item label="支付状态">
              {{ getPaymentStatusName(detail.paymentSummary?.paymentStatus, detail.transferProofSubmitted) }}
            </el-descriptions-item>
            <el-descriptions-item label="支付金额">
              {{ detail.paymentSummary ? formatAmount(detail.paymentSummary.amount) : formatAmount(detail.actualAmount) }}
            </el-descriptions-item>
          <el-descriptions-item label="支付时间">
              {{ formatDateTime(detail.paymentSummary?.paidAt || detail.latestTransferProofSubmittedAt || undefined) }}
            </el-descriptions-item>
            <el-descriptions-item label="凭证数量">
              {{ detail.transferProofCount || detail.paymentSummary?.proofCount || 0 }}
            </el-descriptions-item>
            <el-descriptions-item label="审核结果">
              {{ getProofReviewStatusName(detail) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核时间">
              {{ formatDateTime(detail.paymentSummary?.reviewedAt || detail.latestTransferProofReviewedAt || undefined) }}
            </el-descriptions-item>
            <el-descriptions-item label="审核备注" :span="2">
              {{ detail.paymentSummary?.reviewRemark || detail.latestTransferProofReviewRemark || '无' }}
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="detail-section">
          <div class="section-header">
            <h3>转账凭证</h3>
            <span class="section-copy">仅当用户走线下转账时才会出现凭证。</span>
          </div>

          <div v-if="detail.transferProofs?.length" class="proof-grid">
            <article v-for="proof in detail.transferProofs" :key="proof.id" class="proof-card">
              <div class="proof-meta">
                <span>{{ formatDateTime(proof.createdAt) }}</span>
                <span>{{ proof.remark || '无备注' }}</span>
                <span>{{ getSingleProofReviewStatusName(proof.reviewStatus) }}</span>
              </div>
              <div class="proof-images">
                <a
                  v-for="image in proof.imageUrls"
                  :key="image"
                  class="proof-image"
                  :href="image"
                  target="_blank"
                  rel="noreferrer"
                >
                  <img :src="image" alt="transfer proof" />
                </a>
              </div>
            </article>
          </div>
          <el-empty v-else description="当前订单暂无转账凭证" />
        </section>

        <section v-if="detail.aftersaleTimeline?.length" class="detail-section">
          <div class="section-header">
            <h3>售后时间线</h3>
            <span class="section-copy">订单、任务、理赔与结算按时间倒序展示。</span>
          </div>

          <el-timeline>
            <el-timeline-item
              v-for="item in detail.aftersaleTimeline"
              :key="item.id"
              :timestamp="formatDateTime(item.occurredAt)"
              :type="getTimelineType(item.category)"
            >
              <div class="timeline-item">
                <strong>{{ item.title }}</strong>
                <span>{{ item.description }}</span>
                <small v-if="formatTimelineAmount(item.amount)">{{ formatTimelineAmount(item.amount) }}</small>
              </div>
            </el-timeline-item>
          </el-timeline>
        </section>
      </template>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElCard,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElEmpty,
  ElForm,
  ElFormItem,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTimeline,
  ElTimelineItem,
  ElTag
} from 'element-plus'
import {
  assignFulfillmentTask,
  createFulfillmentTask,
  fetchFulfillmentAssignees,
  fetchFulfillmentTasks,
  updateFulfillmentTaskStatus
} from '@/api/fulfillment'
import { cancelOrder, deleteOrder, fetchOrderDetail, reviewAdminOrderDecision } from '@/api/order'
import type {
  FulfillmentAssignee,
  FulfillmentTaskRecord,
  FulfillmentTaskStatus,
  ReviewAdminOrderDecisionResult,
  OrderRecord
} from '@/api/types'
import {
  buildFulfillmentTaskActionPlan,
  buildFulfillmentTaskSubmitPlan,
  createFulfillmentTaskCardDisplay,
  normalizeFulfillmentTaskListPayload,
  type FulfillmentTaskActionDraft,
  type FulfillmentTaskDraft
} from '@/modules/fulfillment/task-page-logic'
import { buildTaskFocusNotice, parseTaskFocusQuery } from '@/modules/fulfillment/task-focus'
import {
  buildOrderDetailActionPlan,
  buildOrderDecisionPlan,
  buildOrderDetailFulfillmentQuery,
  buildOrderDetailRouteChangePlan,
  canReviewOrderDecision,
  evaluateOrderDetailLoad,
  needsPaymentConfirmationBeforeDecision,
  normalizeOrderDetailPayload,
  normalizeOrderDetailTarget,
  ORDER_PAYMENT_UNCONFIRMED_MESSAGE
} from '../order-detail-page-logic'
import { formatOrderBookingExtras } from '../order-list-page-logic'
import {
  canCancelOrder,
  canDeleteOrder,
  formatAmount,
  formatDateTime,
  getOrderStatusName,
  getOrderStatusTagType
} from '../order-utils'

const route = useRoute()
const router = useRouter()

const detail = ref<OrderRecord | null>(null)
const loading = ref(false)
const busy = ref(false)
const errorMessage = ref('')
const fulfillmentLoading = ref(false)
const fulfillmentSaving = ref(false)
const fulfillmentActingTaskId = ref('')
const fulfillmentActionKind = ref<'advance' | 'complete' | ''>('')
const fulfillmentMessage = ref('')
const fulfillmentMessageType = ref<'success' | 'warning'>('success')
const fulfillmentTasks = ref<FulfillmentTaskRecord[]>([])
const fulfillmentAssignees = ref<FulfillmentAssignee[]>([])
const fulfillmentEditingTaskId = ref('')
const fulfillmentFocusedTaskId = ref('')
const fulfillmentEditingActionTaskId = ref('')
const fulfillmentActionDrafts = ref<Record<string, FulfillmentTaskActionDraft>>({})
const fulfillmentDraftTask = ref<FulfillmentTaskDraft>({
  orderNo: '',
  taskType: 'pickup',
  assigneeId: '',
  dueAt: ''
})

const orderDetailTarget = computed(() =>
  normalizeOrderDetailTarget(route.params.orderIdOrOrderNo as string | string[] | undefined)
)
const orderIdOrOrderNo = computed(() =>
  orderDetailTarget.value.status === 'ready' ? orderDetailTarget.value.target : ''
)
const fulfillmentQueryPlan = computed(() => buildOrderDetailFulfillmentQuery(detail.value))
const activeFulfillmentTaskFocus = computed(() => parseTaskFocusQuery(route.query))
const fulfillmentTaskRows = computed(() =>
  fulfillmentTasks.value.map((task) => ({
    task,
    display: createFulfillmentTaskCardDisplay(task)
  }))
)
let detailLoadSequence = 0

function getPaymentMethodName(paymentMethod?: string, transferProofSubmitted?: boolean) {
  if (!paymentMethod && transferProofSubmitted) {
    return '线下转账'
  }

  return (
    {
      bank_transfer: '线下转账',
      balance: '余额支付',
      wechat: '微信支付',
      alipay: '支付宝支付'
    }[paymentMethod || ''] || '--'
  )
}

function getPaymentStatusName(paymentStatus?: string, transferProofSubmitted?: boolean) {
  if (paymentMethodIsBankTransfer(paymentStatus, transferProofSubmitted, detail.value?.paymentSummary?.paymentMethod)) {
    return (
      {
        pending: '待审核',
        success: '审核通过',
        failed: '审核驳回',
        cancelled: '已取消'
      }[paymentStatus || ''] || '待审核'
    )
  }

  if (!paymentStatus && transferProofSubmitted) {
    return '已提交凭证'
  }

  return (
    {
      pending: '待支付 / 待回查',
      success: '支付成功',
      failed: '支付失败',
      cancelled: '支付取消'
    }[paymentStatus || ''] || '暂无支付记录'
  )
}

function getPaymentStatusTagType(paymentStatus?: string, transferProofSubmitted?: boolean) {
  if (paymentMethodIsBankTransfer(paymentStatus, transferProofSubmitted, detail.value?.paymentSummary?.paymentMethod)) {
    return (
      {
        pending: 'warning',
        success: 'success',
        failed: 'danger',
        cancelled: 'info'
      }[paymentStatus || ''] || 'warning'
    ) as 'success' | 'warning' | 'danger' | 'info'
  }

  if (!paymentStatus && transferProofSubmitted) {
    return 'warning'
  }

  return (
    {
      pending: 'warning',
      success: 'success',
      failed: 'danger',
      cancelled: 'info'
    }[paymentStatus || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

function paymentMethodIsBankTransfer(
  paymentStatus?: string,
  transferProofSubmitted?: boolean,
  paymentMethod?: string
) {
  return paymentMethod === 'bank_transfer' || (!paymentStatus && transferProofSubmitted)
}

function getProofReviewStatusName(order: OrderRecord) {
  const reviewStatus = order.latestTransferProofReviewStatus || order.paymentSummary?.reviewStatus
  return getSingleProofReviewStatusName(reviewStatus)
}

function getSingleProofReviewStatusName(reviewStatus?: string | null) {
  return (
    {
      pending: '待审核',
      approved: '已通过',
      rejected: '已驳回'
    }[reviewStatus || ''] || '--'
  )
}

function getTimelineType(category: string) {
  if (['payment', 'renewal'].includes(category)) {
    return 'warning'
  }

  if (['incident', 'resolution', 'expense', 'guarantee', 'vendor_settlement'].includes(category)) {
    return 'success'
  }

  if (category === 'fulfillment') {
    return 'primary'
  }

  return 'info'
}

function formatTimelineAmount(amount?: number) {
  return typeof amount === 'number' && Number.isFinite(amount) && amount > 0 ? formatAmount(amount) : ''
}

function formatFulfillmentDateTime(value?: string | null) {
  return formatDateTime(value || undefined)
}

function ensureFulfillmentActionDraft(taskId: string) {
  const currentDrafts = fulfillmentActionDrafts.value
  if (!currentDrafts[taskId]) {
    fulfillmentActionDrafts.value = {
      ...currentDrafts,
      [taskId]: {
        note: '',
        summary: ''
      }
    }
  }

  return fulfillmentActionDrafts.value[taskId]
}

function clearFulfillmentActionEditor(taskId: string) {
  if (!taskId) {
    return
  }

  const nextDrafts = { ...fulfillmentActionDrafts.value }
  delete nextDrafts[taskId]
  fulfillmentActionDrafts.value = nextDrafts
  fulfillmentEditingActionTaskId.value = ''
}

function isEditingFulfillmentAction(taskId?: string | null) {
  return Boolean(taskId && fulfillmentEditingActionTaskId.value === taskId)
}

function toggleFulfillmentActionEditor(task: FulfillmentTaskRecord) {
  const taskId = typeof task.id === 'string' ? task.id.trim() : ''
  if (!taskId) {
    return
  }

  if (fulfillmentEditingActionTaskId.value === taskId) {
    clearFulfillmentActionEditor(taskId)
    return
  }

  ensureFulfillmentActionDraft(taskId)
  fulfillmentEditingActionTaskId.value = taskId
}

function resetFulfillmentDraft() {
  fulfillmentEditingTaskId.value = ''
  fulfillmentDraftTask.value = {
    orderNo: detail.value?.orderNo || '',
    taskType: 'pickup',
    assigneeId: '',
    dueAt: ''
  }
}

function startFulfillmentAssignTask(task: FulfillmentTaskRecord) {
  fulfillmentFocusedTaskId.value = task.id || ''
  fulfillmentEditingTaskId.value = task.id || ''
  fulfillmentDraftTask.value = {
    orderNo: task.orderNo || detail.value?.orderNo || '',
    taskType: task.taskType,
    assigneeId: task.assigneeId || '',
    dueAt: task.dueAt ? task.dueAt.replace('T', ' ').replace('Z', '').slice(0, 19) : ''
  }
}

function applyFulfillmentTaskFocus() {
  const focus = activeFulfillmentTaskFocus.value

  if (!focus) {
    fulfillmentFocusedTaskId.value = ''
    if (String(route.query.tab || '') === 'fulfillment') {
      fulfillmentMessage.value = '已切换到订单流转记录，可回看现场节点或补录异常处理。'
      fulfillmentMessageType.value = 'success'
    } else {
      fulfillmentMessage.value = ''
    }
    return
  }

  fulfillmentFocusedTaskId.value = focus.taskId
  const matchedTask = fulfillmentTasks.value.find((task) => task.id === focus.taskId) ?? null
  const notice = buildTaskFocusNotice(focus, matchedTask)

  if (!notice) {
    fulfillmentMessage.value = ''
    return
  }

  fulfillmentMessage.value = notice.message
  fulfillmentMessageType.value = notice.type

  if (matchedTask && notice.shouldStartAssign) {
    startFulfillmentAssignTask(matchedTask)
  }
}

async function loadFulfillmentPanel() {
  const queryPlan = fulfillmentQueryPlan.value

  if (queryPlan.status === 'invalid') {
    fulfillmentTasks.value = []
    fulfillmentAssignees.value = []
    fulfillmentFocusedTaskId.value = ''
    fulfillmentMessage.value = queryPlan.message
    fulfillmentMessageType.value = 'warning'
    return 'invalid'
  }

  if (queryPlan.status === 'hosting') {
    fulfillmentTasks.value = []
    fulfillmentAssignees.value = []
    fulfillmentFocusedTaskId.value = ''
    fulfillmentMessage.value = queryPlan.message
    fulfillmentMessageType.value = 'warning'
    resetFulfillmentDraft()
    return 'hosting'
  }

  fulfillmentLoading.value = true
  fulfillmentMessage.value = ''

  try {
    const [taskPayload, assigneePayload] = await Promise.all([
      fetchFulfillmentTasks(queryPlan.query),
      fetchFulfillmentAssignees()
    ])
    fulfillmentTasks.value = normalizeFulfillmentTaskListPayload(taskPayload).tasks
    fulfillmentAssignees.value = Array.isArray(assigneePayload) ? assigneePayload : []
    resetFulfillmentDraft()
    applyFulfillmentTaskFocus()
    return 'loaded'
  } catch (error) {
    fulfillmentTasks.value = []
    fulfillmentFocusedTaskId.value = ''
    fulfillmentMessage.value = error instanceof Error ? error.message : '订单流转记录加载失败'
    fulfillmentMessageType.value = 'warning'
    return 'error'
  } finally {
    fulfillmentLoading.value = false
  }
}

async function handleSubmitFulfillmentTask() {
  const submitPlan = buildFulfillmentTaskSubmitPlan({
    creating: fulfillmentSaving.value,
    editingTaskId: fulfillmentEditingTaskId.value,
    draftTask: fulfillmentDraftTask.value
  })

  if (submitPlan.status === 'busy') {
    return 'busy'
  }

  if (submitPlan.status === 'invalid') {
    fulfillmentMessage.value = submitPlan.message
    fulfillmentMessageType.value = 'warning'
    return submitPlan.reason
  }

  fulfillmentSaving.value = true
  fulfillmentMessage.value = ''

  try {
    if (submitPlan.status === 'assign') {
      await assignFulfillmentTask(submitPlan.taskId, submitPlan.payload)
      ElMessage.success('现场执行记录已完成调整')
    } else {
      await createFulfillmentTask(submitPlan.payload)
      ElMessage.success('现场执行记录已补录')
    }

    await loadFulfillmentPanel()
    resetFulfillmentDraft()
    return 'saved'
  } catch (error) {
    fulfillmentMessage.value = error instanceof Error ? error.message : '现场执行记录保存失败'
    fulfillmentMessageType.value = 'warning'
    return 'error'
  } finally {
    fulfillmentSaving.value = false
  }
}

async function runFulfillmentTaskAction(
  task: FulfillmentTaskRecord,
  nextStatus: Exclude<FulfillmentTaskStatus, 'pending'>,
  kind: 'advance' | 'complete'
) {
  const taskId = typeof task.id === 'string' ? task.id.trim() : ''
  const draft = taskId ? ensureFulfillmentActionDraft(taskId) : undefined
  const actionPlan = buildFulfillmentTaskActionPlan({
    task,
    nextStatus,
    draft,
    acting: Boolean(fulfillmentActingTaskId.value)
  })

  if (actionPlan.status === 'busy') {
    return 'busy'
  }

  if (actionPlan.status === 'invalid') {
    fulfillmentMessage.value = actionPlan.message
    fulfillmentMessageType.value = 'warning'
    return actionPlan.reason
  }

  fulfillmentActingTaskId.value = actionPlan.taskId
  fulfillmentActionKind.value = kind
  fulfillmentMessage.value = ''

  try {
    await updateFulfillmentTaskStatus(actionPlan.taskId, actionPlan.payload)
    ElMessage.success(actionPlan.successMessage)
    if (kind === 'complete') {
      clearFulfillmentActionEditor(actionPlan.taskId)
    }
    await loadFulfillmentPanel()
    return 'saved'
  } catch (error) {
    fulfillmentMessage.value = error instanceof Error ? error.message : '现场执行记录状态更新失败'
    fulfillmentMessageType.value = 'warning'
    return 'error'
  } finally {
    fulfillmentActingTaskId.value = ''
    fulfillmentActionKind.value = ''
  }
}

function handleAdvanceFulfillmentTask(
  task: FulfillmentTaskRecord,
  nextStatus: Exclude<FulfillmentTaskStatus, 'pending' | 'completed' | 'cancelled'>
) {
  return runFulfillmentTaskAction(task, nextStatus, 'advance')
}

function confirmCompleteFulfillmentTask(task: FulfillmentTaskRecord) {
  return runFulfillmentTaskAction(task, 'completed', 'complete')
}

function openHostingCenter() {
  const applicationNo = detail.value?.hostingSelfUseRequest?.applicationNo || undefined
  const orderNo = detail.value?.orderNo || undefined

  router.push({
    name: 'hosting-self-use-requests',
    query: {
      source: 'order-detail',
      applicationNo,
      orderNo
    }
  })
}

function buildOrderDecisionFollowUp(result: ReviewAdminOrderDecisionResult) {
  if (result.action !== 'approve') {
    return null
  }

  if (!result.fulfillmentTaskId) {
    return {
      message: '订单已确认，等待系统生成取车交付记录。',
      route: null
    } as const
  }

  return {
    message: result.fulfillmentTaskCreated
      ? '订单已确认，系统已生成取车交付记录。'
      : '订单已确认，系统已衔接现有取车交付记录。',
    route: {
      name: 'order-detail',
      params: {
        orderIdOrOrderNo: result.orderNo
      },
      query: {
        taskId: result.fulfillmentTaskId,
        taskNo: result.fulfillmentTaskNo || undefined,
        taskType: 'pickup',
        orderNo: result.orderNo,
        tab: 'fulfillment',
        autoAssign: '1'
      }
    }
  } as const
}

async function loadDetail(options: { force?: boolean } = {}) {
  const loadPlan = evaluateOrderDetailLoad({ loading: loading.value })
  if (loadPlan.status === 'busy' && !options.force) {
    return
  }

  const loadSequence = ++detailLoadSequence
  const targetPlan = orderDetailTarget.value
  if (targetPlan.status !== 'ready') {
    detail.value = null
    errorMessage.value = targetPlan.message
    loading.value = false
    return
  }

  if (!orderIdOrOrderNo.value) {
    detail.value = null
    loading.value = false
    errorMessage.value = '缺少订单标识'
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchOrderDetail(targetPlan.target)
    const nextDetail = normalizeOrderDetailPayload(payload)
    if (loadSequence !== detailLoadSequence) {
      return
    }

    if (!nextDetail) {
      detail.value = null
      errorMessage.value = '订单详情数据异常'
      return
    }

    detail.value = nextDetail
    await loadFulfillmentPanel()
  } catch (error) {
    if (loadSequence !== detailLoadSequence) {
      return
    }

    detail.value = null
    fulfillmentTasks.value = []
    fulfillmentAssignees.value = []
    errorMessage.value = error instanceof Error ? error.message : '订单详情加载失败'
  } finally {
    if (loadSequence === detailLoadSequence) {
      loading.value = false
    }
  }
}

function goBack() {
  router.push({ name: 'orders' })
}

async function handleCancel() {
  const actionPlan = buildOrderDetailActionPlan({
    busy: busy.value,
    detail: detail.value,
    action: 'cancel'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const confirmed = await ElMessageBox.confirm(
    `确认取消订单 ${actionPlan.orderNo || actionPlan.orderId} 吗？`,
    '取消订单',
    { type: 'warning' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busy.value = true
  try {
    await cancelOrder(actionPlan.orderId, 'admin-console detail cancel')
    ElMessage.success('订单已取消')
    await loadDetail()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '取消订单失败'
  } finally {
    busy.value = false
  }
}

async function handleDelete() {
  const actionPlan = buildOrderDetailActionPlan({
    busy: busy.value,
    detail: detail.value,
    action: 'delete'
  })

  if (actionPlan.status === 'busy') {
    return
  }

  if (actionPlan.status !== 'ready') {
    ElMessage.warning(actionPlan.message)
    return
  }

  const confirmed = await ElMessageBox.confirm(
    `确认删除订单 ${actionPlan.orderNo || actionPlan.orderId} 吗？`,
    '删除订单',
    { type: 'warning' }
  ).catch(() => false)

  if (!confirmed) {
    return
  }

  busy.value = true
  try {
    await deleteOrder(actionPlan.orderId)
    ElMessage.success('订单已删除')
    goBack()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '删除订单失败'
  } finally {
    busy.value = false
  }
}

async function handleOrderDecision(action: 'approve' | 'reject') {
  const reason =
    action === 'reject'
      ? await ElMessageBox.prompt(
          `请填写订单 ${detail.value?.orderNo || ''} 的拒单原因`,
          '拒绝订单',
          {
            inputPlaceholder: '例如：车辆库存不足、证件不符合要求',
            inputPattern: /\S+/,
            inputErrorMessage: '请填写拒单原因'
          }
        )
          .then((result) => result.value.trim())
          .catch(() => '')
      : ''

  if (action === 'reject' && !reason) {
    return 'cancelled'
  }

  const decisionPlan = buildOrderDecisionPlan({
    busy: busy.value,
    detail: detail.value,
    action,
    reason
  })

  if (decisionPlan.status === 'busy') {
    return 'busy'
  }

  if (decisionPlan.status !== 'ready') {
    ElMessage.warning(decisionPlan.message)
    return decisionPlan.status
  }

  if (action === 'approve') {
    const confirmed = await ElMessageBox.confirm(
      `确认订单 ${decisionPlan.orderNo} 并进入执行安排吗？`,
      '确认订单',
      { type: 'warning' }
    ).catch(() => false)

    if (!confirmed) {
      return 'cancelled'
    }
  }

  busy.value = true
  try {
    const result = await reviewAdminOrderDecision({
      orderIdOrOrderNo: decisionPlan.orderIdOrOrderNo,
      action: decisionPlan.action,
      reason: decisionPlan.reason
    })

    if (action === 'reject') {
      ElMessage.success('订单已拒绝')
      await loadDetail({ force: true })
      return 'rejected'
    }

    const followUp = buildOrderDecisionFollowUp(result)
    if (followUp?.route) {
      ElMessage.success(followUp.message)
      await router.push(followUp.route)
      await loadDetail({ force: true })
      return 'approved'
    }

    ElMessage.success(followUp?.message || '订单已确认')
    await loadDetail({ force: true })
    return 'approved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '订单确认操作失败'
    return 'error'
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  void loadDetail()
})

watch(
  () => route.params.orderIdOrOrderNo as string | string[] | undefined,
  (nextTarget, previousTarget) => {
    const routeChangePlan = buildOrderDetailRouteChangePlan({
      previousTarget,
      nextTarget
    })

    if (routeChangePlan.status === 'unchanged') {
      return
    }

    void loadDetail({ force: true })
  }
)

watch(
  () => route.query,
  () => {
    if (fulfillmentQueryPlan.value.status === 'ready') {
      applyFulfillmentTaskFocus()
    }
  }
)
</script>

<style scoped>
.page {
  display: grid;
  gap: 20px;
}

.hero-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.eyebrow {
  margin: 0 0 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.hero-card h2,
.hero-copy {
  margin: 0;
}

.hero-copy {
  margin-top: 10px;
  color: rgba(22, 33, 47, 0.72);
  line-height: 1.6;
}

.hero-actions {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.summary-row {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.summary-row strong {
  font-size: 20px;
}

.summary-row span {
  color: rgba(22, 33, 47, 0.72);
}

.detail-section {
  margin-top: 28px;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.section-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.section-header h3,
.section-copy {
  margin: 0;
}

.section-copy {
  color: rgba(22, 33, 47, 0.64);
  font-size: 13px;
}

.section-copy--warning {
  margin-top: 6px;
  color: #b45309;
}

.fulfillment-panel {
  display: grid;
  grid-template-columns: minmax(320px, 360px) minmax(0, 1fr);
  gap: 16px;
  margin-top: 16px;
}

.fulfillment-form-card,
.fulfillment-task-card,
.hosting-handoff-card {
  padding: 18px;
  border: 1px solid var(--dd-line);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.82);
}

.hosting-handoff-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.hosting-handoff-card p {
  margin: 8px 0 0;
  color: rgba(22, 33, 47, 0.68);
  line-height: 1.6;
}

.fulfillment-form-card__header h4 {
  margin: 0;
}

.fulfillment-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-top: 16px;
}

.fulfillment-form-actions,
.fulfillment-task-actions,
.fulfillment-action-editor__footer {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}

.fulfillment-form-actions {
  margin-top: 8px;
}

.fulfillment-task-list,
.fulfillment-task-item,
.fulfillment-action-editor {
  display: grid;
  gap: 12px;
}

.fulfillment-task-item + .fulfillment-task-item {
  padding-top: 16px;
  border-top: 1px solid var(--dd-line);
}

.fulfillment-task-item__head {
  display: flex;
  align-items: start;
  justify-content: space-between;
  gap: 16px;
}

.fulfillment-task-title,
.fulfillment-task-meta {
  display: grid;
  gap: 6px;
}

.fulfillment-task-title span,
.fulfillment-task-meta span {
  color: rgba(22, 33, 47, 0.68);
  font-size: 13px;
}

.fulfillment-task-tags {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.fulfillment-action-editor {
  padding: 12px;
  border: 1px solid var(--dd-line);
  border-radius: 14px;
  background: rgba(248, 250, 252, 0.95);
}

.proof-grid {
  display: grid;
  gap: 16px;
}

.proof-card {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.72);
}

.proof-meta {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
  margin-bottom: 12px;
  color: rgba(22, 33, 47, 0.68);
  font-size: 13px;
}

.proof-images {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.proof-image {
  width: 148px;
  height: 108px;
  overflow: hidden;
  border-radius: 14px;
  border: 1px solid var(--dd-line);
  background: #f4f6fb;
}

.proof-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.timeline-item {
  display: grid;
  gap: 4px;
}

.timeline-item span,
.timeline-item small {
  color: rgba(22, 33, 47, 0.68);
}

@media (max-width: 1100px) {
  .fulfillment-panel {
    grid-template-columns: 1fr;
  }

  .fulfillment-form-grid {
    grid-template-columns: 1fr;
  }

  .hosting-handoff-card {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
