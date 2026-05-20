<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">帮助与反馈</p>
        <h2>协议版本与反馈工单</h2>
        <p>接入真实 `/api/admin/v1/help/agreements` 与 `/api/admin/v1/help/feedback`。</p>
      </div>
      <el-button type="primary" :loading="loading" @click="loadAll">刷新</el-button>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-tabs v-model="activeTab">
      <el-tab-pane label="协议版本" name="agreements">
        <section class="table-toolbar table-toolbar--agreements">
          <el-select v-model="agreementFilters.status" placeholder="状态" @change="handleAgreementFilter">
            <el-option label="全部状态" value="all" />
            <el-option label="草稿" value="draft" />
            <el-option label="已发布" value="published" />
            <el-option label="已归档" value="archived" />
          </el-select>
          <el-input v-model="agreementFilters.type" clearable placeholder="协议类型" @keyup.enter="handleAgreementFilter" />
          <el-input v-model="agreementFilters.keyword" clearable placeholder="标题/版本/正文" @keyup.enter="handleAgreementFilter" />
          <el-button :loading="agreementsLoading" @click="handleAgreementFilter">查询</el-button>
          <el-button type="primary" @click="openAgreementEditor()">新建协议</el-button>
        </section>

        <el-table v-loading="agreementsLoading" :data="agreements" row-key="id" border empty-text="暂无协议版本">
          <el-table-column label="协议" min-width="260">
            <template #default="{ row }">
              <strong>{{ row.title || '--' }}</strong>
              <small class="muted">{{ row.type }} · {{ row.version }}</small>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }"><el-tag>{{ formatAgreementStatus(row.status) }}</el-tag></template>
          </el-table-column>
          <el-table-column label="生效时间" min-width="170">
            <template #default="{ row }">{{ formatDate(row.effectiveAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="100">
            <template #default="{ row }">
              <el-button link type="primary" :loading="activeAgreementId === row.id" @click="openAgreementEditor(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>

        <el-pagination v-if="agreementPagination.total > 0" v-model:current-page="agreementPagination.current" v-model:page-size="agreementPagination.pageSize" class="pager" layout="total, sizes, prev, pager, next" :page-sizes="[10, 20, 50]" :total="agreementPagination.total" @current-change="loadAgreements" @size-change="handleAgreementPageSizeChange" />
      </el-tab-pane>

      <el-tab-pane label="反馈工单" name="feedback">
        <section class="table-toolbar table-toolbar--feedback">
          <el-select v-model="feedbackFilters.status" placeholder="状态" @change="handleFeedbackFilter">
            <el-option label="全部状态" value="all" />
            <el-option label="待处理" value="pending" />
            <el-option label="处理中" value="processing" />
            <el-option label="待用户回复" value="waiting_user" />
            <el-option label="已解决" value="resolved" />
            <el-option label="已关闭" value="closed" />
          </el-select>
          <el-select v-model="feedbackFilters.priority" placeholder="优先级" @change="handleFeedbackFilter">
            <el-option label="全部优先级" value="all" />
            <el-option label="低" value="low" />
            <el-option label="普通" value="normal" />
            <el-option label="高" value="high" />
            <el-option label="紧急" value="urgent" />
          </el-select>
          <el-input v-model="feedbackFilters.category" clearable placeholder="分类" @keyup.enter="handleFeedbackFilter" />
          <el-input v-model="feedbackFilters.keyword" clearable placeholder="标题/内容/手机号" @keyup.enter="handleFeedbackFilter" />
          <el-button :loading="feedbackLoading" @click="handleFeedbackFilter">查询</el-button>
        </section>

        <el-table v-loading="feedbackLoading" :data="tickets" row-key="id" border empty-text="暂无用户反馈工单">
          <el-table-column label="反馈" min-width="280">
            <template #default="{ row }">
              <strong>{{ row.title || '--' }}</strong>
              <small class="muted">{{ row.category }} · {{ row.content || '--' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="用户" min-width="160">
            <template #default="{ row }">{{ row.account?.phone || row.contactPhone || '--' }}</template>
          </el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }"><el-tag>{{ row.statusText || formatFeedbackStatus(row.status) }}</el-tag><small v-if="row.sla?.overdue" class="muted muted--danger">SLA 已超时</small></template>
          </el-table-column>
          <el-table-column label="优先级" min-width="100">
            <template #default="{ row }"><el-tag :type="row.priority === 'urgent' ? 'danger' : row.priority === 'high' ? 'warning' : 'info'">{{ formatPriority(row.priority) }}</el-tag></template>
          </el-table-column>
          <el-table-column label="标签/关联" min-width="180">
            <template #default="{ row }">
              <el-tag v-for="tag in row.tags" :key="tag" size="small" class="tag-gap">{{ tag }}</el-tag>
              <small class="muted">{{ row.linkedOrderId || row.linkedVehicleId || row.linkedAftersaleId || '未关联' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="处理说明" min-width="180" prop="handleRemark" />
          <el-table-column label="操作" min-width="100">
            <template #default="{ row }">
              <el-button link type="primary" :loading="activeTicketId === row.id" @click="openTicketEditor(row)">处理</el-button>
            </template>
          </el-table-column>
        </el-table>

        <el-pagination v-if="feedbackPagination.total > 0" v-model:current-page="feedbackPagination.current" v-model:page-size="feedbackPagination.pageSize" class="pager" layout="total, sizes, prev, pager, next" :page-sizes="[10, 20, 50]" :total="feedbackPagination.total" @current-change="loadTickets" @size-change="handleFeedbackPageSizeChange" />
      </el-tab-pane>
    </el-tabs>

    <el-drawer v-model="agreementDrawerVisible" :title="editingAgreementId ? '编辑协议版本' : '新建协议版本'" size="560px">
      <div class="drawer-form">
        <div class="grid-two">
          <label class="field"><span>协议类型</span><el-input v-model="agreementDraft.type" :disabled="Boolean(editingAgreementId)" placeholder="user_terms" /></label>
          <label class="field"><span>版本</span><el-input v-model="agreementDraft.version" :disabled="Boolean(editingAgreementId)" placeholder="v2026.05" /></label>
        </div>
        <label class="field"><span>标题</span><el-input v-model="agreementDraft.title" /></label>
        <label class="field"><span>摘要</span><el-input v-model="agreementDraft.summary" /></label>
        <label class="field"><span>正文</span><el-input v-model="agreementDraft.content" type="textarea" :rows="8" /></label>
        <div class="grid-two">
          <label class="field"><span>状态</span><el-select v-model="agreementDraft.status"><el-option label="草稿" value="draft" /><el-option label="发布" value="published" /><el-option label="归档" value="archived" /></el-select></label>
          <label class="field"><span>生效时间 ISO</span><el-input v-model="agreementDraft.effectiveAt" placeholder="2026-05-10T00:00:00.000Z" /></label>
        </div>
        <div class="drawer-actions"><el-button @click="agreementDrawerVisible = false">取消</el-button><el-button type="primary" :loading="Boolean(activeAgreementId)" @click="handleSaveAgreement">保存</el-button></div>
      </div>
    </el-drawer>

    <el-drawer v-model="ticketDrawerVisible" title="处理反馈工单" size="620px">
      <div class="drawer-form">
        <el-alert v-if="selectedTicket?.sla?.overdue" type="warning" :closable="false" title="该会话已超过首次响应 SLA，请优先处理。" />
        <div v-if="selectedTicket" class="summary-card">
          <strong>{{ selectedTicket.title }}</strong>
          <small class="muted">{{ selectedTicket.account?.phone || selectedTicket.contactPhone || '--' }} · {{ selectedTicket.content }}</small>
          <small class="muted">关联：订单 {{ selectedTicket.linkedOrder?.orderNo || selectedTicket.linkedOrderId || '--' }} / 车辆 {{ selectedTicket.linkedVehicle?.name || selectedTicket.linkedVehicleId || '--' }} / 售后 {{ selectedTicket.linkedAftersale?.reportNo || selectedTicket.linkedAftersale?.incidentNo || selectedTicket.linkedAftersaleId || '--' }}</small>
        </div>
        <div class="grid-two">
          <label class="field"><span>状态</span><el-select v-model="ticketDraft.status"><el-option label="待处理" value="pending" /><el-option label="处理中" value="processing" /><el-option label="待用户回复" value="waiting_user" /><el-option label="已解决" value="resolved" /><el-option label="已关闭" value="closed" /></el-select></label>
          <label class="field"><span>优先级</span><el-select v-model="ticketDraft.priority"><el-option label="低" value="low" /><el-option label="普通" value="normal" /><el-option label="高" value="high" /><el-option label="紧急" value="urgent" /></el-select></label>
        </div>
        <div class="grid-two">
          <label class="field"><span>负责人账号 ID</span><el-input v-model="ticketDraft.assigneeId" placeholder="客服账号 ID" /></label>
          <label class="field"><span>快捷回复</span><el-select v-model="ticketDraft.quickReplyId" clearable placeholder="选择快捷回复"><el-option v-for="reply in selectedTicket?.quickReplies || []" :key="reply.id" :label="reply.title" :value="reply.id" /></el-select></label>
        </div>
        <label class="field"><span>标签</span><el-select v-model="ticketDraft.tags" multiple filterable allow-create default-first-option placeholder="输入标签"><el-option v-for="tag in ticketDraft.tags" :key="tag" :label="tag" :value="tag" /></el-select></label>
        <div class="grid-two">
          <label class="field"><span>关联订单 ID</span><el-input v-model="ticketDraft.linkedOrderId" placeholder="order id" /></label>
          <label class="field"><span>关联车辆 ID</span><el-input v-model="ticketDraft.linkedVehicleId" placeholder="vehicle id" /></label>
        </div>
        <label class="field"><span>关联售后记录 ID</span><el-input v-model="ticketDraft.linkedAftersaleId" placeholder="aftersale id" /></label>
        <label class="field"><span>处理说明</span><el-input v-model="ticketDraft.handleRemark" type="textarea" :rows="4" /></label>
        <section v-if="selectedTicket?.records?.length" class="records">
          <p class="eyebrow">处理记录</p>
          <div v-for="record in selectedTicket.records" :key="record.id" class="record-item">
            <strong>{{ formatFeedbackAction(record.action) }}</strong>
            <small class="muted">{{ record.remark || '--' }} · {{ formatDate(record.createdAt) }}</small>
          </div>
        </section>
        <div class="drawer-actions"><el-button @click="ticketDrawerVisible = false">取消</el-button><el-button type="primary" :loading="Boolean(activeTicketId)" @click="handleTicket">保存处理</el-button></div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { createAdminAgreementVersion, fetchAdminAgreementVersions, fetchAdminFeedbackTicketDetail, fetchAdminFeedbackTickets, updateAdminAgreementVersion, updateAdminFeedbackTicket } from '@/api/help'
import type { AdminAgreementVersionRecord, AdminFeedbackTicketRecord } from '@/api/types'
import { buildAgreementVersionSavePlan, buildFeedbackTicketHandlePlan, createEditableAgreementVersionDraft, createEditableFeedbackTicketDraft, evaluateHelpOperationsLoad, normalizeAgreementVersionListPayload, normalizeFeedbackTicketListPayload, normalizeHelpOperationsFilter, type EditableAgreementVersionDraft, type EditableFeedbackTicketDraft } from '../help-operations-page-logic'

const activeTab = ref('agreements')
const agreements = ref<AdminAgreementVersionRecord[]>([])
const tickets = ref<AdminFeedbackTicketRecord[]>([])
const selectedTicket = ref<AdminFeedbackTicketRecord | null>(null)
const agreementsLoading = ref(false)
const feedbackLoading = ref(false)
const errorMessage = ref('')
const activeAgreementId = ref('')
const activeTicketId = ref('')
const editingAgreementId = ref('')
const editingTicketId = ref('')
const agreementDrawerVisible = ref(false)
const ticketDrawerVisible = ref(false)
const agreementDraft = reactive<EditableAgreementVersionDraft>(createEditableAgreementVersionDraft(null))
const ticketDraft = reactive<EditableFeedbackTicketDraft>(createEditableFeedbackTicketDraft(null))
const agreementFilters = reactive({ status: 'all', type: '', keyword: '' })
const feedbackFilters = reactive({ status: 'all', priority: 'all', category: '', keyword: '' })
const agreementPagination = reactive({ current: 1, pageSize: 20, total: 0, pages: 0 })
const feedbackPagination = reactive({ current: 1, pageSize: 20, total: 0, pages: 0 })
const loading = computed(() => agreementsLoading.value || feedbackLoading.value)

async function loadAgreements() {
  if (evaluateHelpOperationsLoad({ loading: agreementsLoading.value }).status === 'busy') return
  agreementsLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminAgreementVersions({ status: normalizeHelpOperationsFilter(agreementFilters.status), type: normalizeHelpOperationsFilter(agreementFilters.type), keyword: agreementFilters.keyword, page: agreementPagination.current, pageSize: agreementPagination.pageSize })
    const normalized = normalizeAgreementVersionListPayload(payload, agreementPagination)
    agreements.value = normalized.agreements
    Object.assign(agreementPagination, normalized.pagination)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '协议版本加载失败'
  } finally {
    agreementsLoading.value = false
  }
}

async function loadTickets() {
  if (evaluateHelpOperationsLoad({ loading: feedbackLoading.value }).status === 'busy') return
  feedbackLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminFeedbackTickets({ status: normalizeHelpOperationsFilter(feedbackFilters.status), priority: normalizeHelpOperationsFilter(feedbackFilters.priority), category: normalizeHelpOperationsFilter(feedbackFilters.category), keyword: feedbackFilters.keyword, page: feedbackPagination.current, pageSize: feedbackPagination.pageSize })
    const normalized = normalizeFeedbackTicketListPayload(payload, feedbackPagination)
    tickets.value = normalized.tickets
    Object.assign(feedbackPagination, normalized.pagination)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '反馈工单加载失败'
  } finally {
    feedbackLoading.value = false
  }
}

async function loadAll() { await Promise.all([loadAgreements(), loadTickets()]) }
function openAgreementEditor(agreement?: AdminAgreementVersionRecord) { editingAgreementId.value = agreement?.id ?? ''; Object.assign(agreementDraft, createEditableAgreementVersionDraft(agreement ?? null)); agreementDrawerVisible.value = true }
async function openTicketEditor(ticket: AdminFeedbackTicketRecord) {
  editingTicketId.value = ticket.id
  selectedTicket.value = ticket
  Object.assign(ticketDraft, createEditableFeedbackTicketDraft(ticket))
  ticketDrawerVisible.value = true
  activeTicketId.value = ticket.id
  try {
    const detail = await fetchAdminFeedbackTicketDetail(ticket.id)
    selectedTicket.value = detail
    Object.assign(ticketDraft, createEditableFeedbackTicketDraft(detail))
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '反馈工单详情加载失败')
  } finally {
    activeTicketId.value = ''
  }
}

async function handleSaveAgreement() {
  const plan = buildAgreementVersionSavePlan({ activeAgreementId: activeAgreementId.value, agreementId: editingAgreementId.value, draft: agreementDraft })
  if (plan.status !== 'ready') { if (plan.status === 'invalid') ElMessage.warning(plan.message); return }
  activeAgreementId.value = plan.mode === 'update' ? plan.agreementId : plan.payload.version
  try {
    if (plan.mode === 'update') await updateAdminAgreementVersion(plan.agreementId, plan.payload)
    else await createAdminAgreementVersion(plan.payload)
    agreementDrawerVisible.value = false
    await loadAgreements()
    ElMessage.success('协议版本已保存')
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '协议版本保存失败') } finally { activeAgreementId.value = '' }
}

async function handleTicket() {
  const plan = buildFeedbackTicketHandlePlan({ activeTicketId: activeTicketId.value, ticketId: editingTicketId.value, draft: ticketDraft })
  if (plan.status !== 'ready') { if (plan.status === 'invalid') ElMessage.warning(plan.message); return }
  activeTicketId.value = plan.ticketId
  try {
    await updateAdminFeedbackTicket(plan.ticketId, plan.payload)
    ticketDrawerVisible.value = false
    await loadTickets()
    ElMessage.success('反馈工单已处理')
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '反馈工单处理失败') } finally { activeTicketId.value = '' }
}

function handleAgreementFilter() { agreementPagination.current = 1; void loadAgreements() }
function handleFeedbackFilter() { feedbackPagination.current = 1; void loadTickets() }
function handleAgreementPageSizeChange() { agreementPagination.current = 1; void loadAgreements() }
function handleFeedbackPageSizeChange() { feedbackPagination.current = 1; void loadTickets() }
function formatDate(value?: string | null) { if (!value) return '--'; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false }) }
function formatAgreementStatus(value: string) { return ({ draft: '草稿', published: '已发布', archived: '已归档' }[value] ?? value) }
function formatFeedbackStatus(value: string) { return ({ pending: '待处理', processing: '处理中', waiting_user: '待用户回复', resolved: '已解决', closed: '已关闭' }[value] ?? value) }
function formatFeedbackAction(value: string) { return ({ 'content.customer_service.assign': '分派客服', 'content.customer_service.status_change': '状态流转', 'content.customer_service.close': '关闭工单', 'content.customer_service.update': '更新工单' }[value] ?? value) }
function formatPriority(value: string) { return ({ low: '低', normal: '普通', high: '高', urgent: '紧急' }[value] ?? value) }
onMounted(() => { void loadAll() })
</script>

<style scoped>
.page { display: grid; gap: 18px; }
.toolbar, .table-toolbar, .drawer-form { border: 1px solid var(--dd-line); border-radius: 16px; background: #fff; }
.toolbar { display: flex; align-items: end; justify-content: space-between; gap: 16px; padding: 18px; }
.toolbar h2, .toolbar p, .eyebrow { margin: 0; }
.eyebrow, .muted, .field span { color: rgba(22, 33, 47, 0.58); }
.muted--danger { color: #d93025; }
.tag-gap { margin-right: 4px; margin-bottom: 4px; }
.summary-card, .records { display: grid; gap: 6px; padding: 12px; border: 1px solid var(--dd-line); border-radius: 12px; background: #f8fafc; }
.record-item { display: grid; gap: 2px; padding: 8px 0; border-top: 1px solid var(--dd-line); }
.record-item:first-of-type { border-top: 0; }
.table-toolbar { display: grid; gap: 10px; margin-bottom: 12px; padding: 12px; }
.table-toolbar--agreements { grid-template-columns: 150px 180px minmax(220px, 1fr) auto auto; }
.table-toolbar--feedback { grid-template-columns: 150px 150px 160px minmax(220px, 1fr) auto; }
.muted { display: block; margin-top: 4px; font-size: 12px; }
.pager { margin-top: 14px; justify-content: flex-end; }
.drawer-form, .field { display: grid; gap: 12px; }
.grid-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.drawer-actions { display: flex; justify-content: flex-end; gap: 10px; }
@media (max-width: 960px) { .toolbar, .table-toolbar--agreements, .table-toolbar--feedback, .grid-two { display: grid; grid-template-columns: 1fr; } }
</style>
