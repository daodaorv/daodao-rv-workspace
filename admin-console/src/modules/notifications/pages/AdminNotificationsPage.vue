<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">通知中心</p>
        <h2>模板与发送记录</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="messageFilters.keyword" clearable placeholder="手机号 / 门店 / 标题" @keyup.enter="handleMessageFilter" />
        <el-button type="primary" plain :loading="loading" @click="loadAll">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="metric-grid">
      <div class="metric">
        <span>模板总数</span>
        <strong>{{ templates.length }}</strong>
      </div>
      <div class="metric">
        <span>启用模板</span>
        <strong>{{ activeTemplateCount }}</strong>
      </div>
      <div class="metric">
        <span>发送记录</span>
        <strong>{{ messagePagination.total }}</strong>
      </div>
      <div class="metric">
        <span>当前页未读</span>
        <strong>{{ unreadInPageCount }}</strong>
      </div>
    </section>

    <el-tabs v-model="activeTab">
      <el-tab-pane label="通知模板" name="templates">
        <section class="table-toolbar">
          <el-button type="primary" @click="openTemplateEditor()">新建模板</el-button>
          <el-button type="primary" plain :loading="loading" @click="loadTemplatesWithLoading">刷新模板</el-button>
        </section>

        <el-table v-loading="loading" :data="templates" row-key="id" border empty-text="暂无通知模板">
          <el-table-column label="模板" min-width="240">
            <template #default="{ row }">
                <strong>{{ row.name || row.code }}</strong>
                <small class="muted">{{ row.code }}</small>
                <small class="muted">{{ row.content }}</small>
              </template>
            </el-table-column>
          <el-table-column label="类型" min-width="100" prop="type" />
          <el-table-column label="渠道" min-width="100" prop="channel" />
          <el-table-column label="标题" min-width="180" prop="title" />
          <el-table-column label="排序" min-width="90" prop="sort" />
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="更新时间" min-width="170">
            <template #default="{ row }">{{ formatDate(row.updatedAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="110">
            <template #default="{ row }">
              <el-button link type="primary" @click="openTemplateEditor(row)">编辑</el-button>
              <el-button link type="primary" @click="handleToggleTemplateStatus(row)">
                {{ row.active ? '停用' : '启用' }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="发送记录" name="messages">
        <section class="table-toolbar table-toolbar--filters">
          <el-select v-model="messageFilters.type" placeholder="类型" @change="handleMessageFilter">
            <el-option label="全部类型" value="all" />
            <el-option label="订单" value="order" />
            <el-option label="门店新订单" value="new_order" />
            <el-option label="门店支付成功" value="payment_success" />
            <el-option label="异常协议逾期" value="rental_incident_agreement_overdue" />
            <el-option label="通用" value="general" />
          </el-select>
          <el-select v-model="messageFilters.status" placeholder="状态" @change="handleMessageFilter">
            <el-option label="全部状态" value="all" />
            <el-option label="已发送" value="sent" />
            <el-option label="失败" value="failed" />
            <el-option label="已跳过" value="skipped" />
          </el-select>
          <el-button type="primary" plain @click="handleMessageFilter">查询记录</el-button>
        </section>

        <el-table v-loading="loading" :data="messages" row-key="id" border empty-text="暂无发送记录">
          <el-table-column label="接收方" min-width="200">
            <template #default="{ row }">
              <strong>{{ recipientLabel(row) }}</strong>
              <small class="muted">{{ row.recipientAccountId || row.storeId || '-' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="消息" min-width="260">
            <template #default="{ row }">
              <strong>{{ row.title || '--' }}</strong>
              <small class="muted">{{ row.content || '--' }}</small>
            </template>
          </el-table-column>
          <el-table-column label="类型" min-width="120">
            <template #default="{ row }">{{ messageTypeLabels[row.type] || row.type }}</template>
          </el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="row.status === 'sent' ? 'success' : 'danger'">{{ row.status === 'skipped' ? '已跳过' : (row.status || '--') }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="失败/重试" min-width="180">
            <template #default="{ row }">
              <span>{{ row.failureReason || '--' }}</span>
              <small class="muted">重试 {{ row.retryCount || 0 }} 次</small>
            </template>
          </el-table-column>
          <el-table-column label="发送时间" min-width="170">
            <template #default="{ row }">{{ formatDate(row.sentAt || row.createdAt) }}</template>
          </el-table-column>
          <el-table-column label="操作" min-width="100">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="row.status === 'sent'" @click="handleRetry(row)">重试</el-button>
            </template>
          </el-table-column>
        </el-table>

        <el-pagination
          v-if="messagePagination.total > 0"
          v-model:current-page="messagePagination.current"
          v-model:page-size="messagePagination.pageSize"
          class="pager"
          layout="total, sizes, prev, pager, next"
          :page-sizes="[10, 20, 50]"
          :total="messagePagination.total"
          @current-change="loadMessagesWithLoading"
          @size-change="handleMessagePageSizeChange"
        />
      </el-tab-pane>

      <el-tab-pane label="手动发送" name="send">
        <section class="send-panel">
          <div class="send-panel__form">
            <label class="field">
              <span>模板</span>
              <el-select v-model="sendDraft.templateId" clearable placeholder="选择模板">
                <el-option
                  v-for="template in templates"
                  :key="template.id"
                  :label="`${template.name} (${template.code})`"
                  :value="template.id"
                />
              </el-select>
            </label>
            <div class="grid-two">
              <label class="field">
                <span>用户ID</span>
                <el-input v-model="sendDraft.recipientAccountId" clearable placeholder="account id" />
              </label>
              <label class="field">
                <span>门店ID</span>
                <el-input v-model="sendDraft.storeId" clearable placeholder="store id" />
              </label>
            </div>
            <div class="grid-two">
              <label class="field">
                <span>自定义类型</span>
                <el-input v-model="sendDraft.type" clearable placeholder="general" />
              </label>
              <label class="field">
                <span>渠道</span>
                <el-input v-model="sendDraft.channel" clearable placeholder="站内通知" />
              </label>
            </div>
            <label class="field">
              <span>自定义标题</span>
              <el-input v-model="sendDraft.title" clearable />
            </label>
            <label class="field">
              <span>自定义内容</span>
              <el-input v-model="sendDraft.content" type="textarea" :rows="3" />
            </label>
            <label class="field">
              <span>模板变量 JSON</span>
              <el-input v-model="sendDraft.metadataText" type="textarea" :rows="5" />
            </label>
            <label class="field">
              <span>操作原因</span>
              <el-input v-model="sendDraft.reason" />
            </label>
            <div class="form-actions">
              <el-button type="primary" plain :loading="previewing" @click="handlePreview">变量预览</el-button>
              <el-button type="primary" plain :loading="testSending" @click="handleTestSend">测试发送</el-button>
              <el-button type="primary" :loading="sending" @click="handleSend">发送通知</el-button>
            </div>
            <div v-if="previewResult" class="preview-card">
              <div>
                <span>预览版本</span>
                <strong>v{{ previewResult.version }}</strong>
              </div>
              <div>
                <span>标题</span>
                <p>{{ previewResult.rendered.title || '--' }}</p>
              </div>
              <div>
                <span>内容</span>
                <p>{{ previewResult.rendered.content || '--' }}</p>
              </div>
              <div>
                <span>变量</span>
                <p>{{ previewVariableSummary }}</p>
              </div>
            </div>
          </div>
        </section>
      </el-tab-pane>
    </el-tabs>

    <el-drawer class="direction-b-drawer" v-model="templateDrawerVisible" size="520px" :title="editingTemplateId ? '编辑通知模板' : '新建通知模板'">
      <div class="drawer-form">
        <label class="field">
          <span>模板ID</span>
          <el-input v-model="templateDraft.id" :disabled="Boolean(editingTemplateId)" />
        </label>
        <label class="field">
          <span>模板编码</span>
          <el-input v-model="templateDraft.code" />
        </label>
        <label class="field">
          <span>名称</span>
          <el-input v-model="templateDraft.name" />
        </label>
        <div class="grid-two">
          <label class="field">
            <span>类型</span>
            <el-input v-model="templateDraft.type" />
          </label>
          <label class="field">
            <span>渠道</span>
            <el-input v-model="templateDraft.channel" />
          </label>
        </div>
        <label class="field">
          <span>标题</span>
          <el-input v-model="templateDraft.title" />
        </label>
        <label class="field">
          <span>内容</span>
          <el-input v-model="templateDraft.content" type="textarea" :rows="5" />
        </label>
        <div class="grid-two">
          <label class="field">
            <span>排序</span>
            <el-input-number v-model="templateDraft.sort" :min="0" />
          </label>
          <label class="switch-row">
            <span>启用模板</span>
            <el-switch v-model="templateDraft.active" />
          </label>
        </div>
        <label class="field">
          <span>操作原因</span>
          <el-input v-model="templateDraft.reason" />
        </label>
        <div class="drawer-actions">
          <el-button @click="templateDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="Boolean(activeTemplateId)" @click="handleSaveTemplate">保存模板</el-button>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import {
  ElAlert,
  ElButton,
  ElDrawer,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag
} from 'element-plus'
import { computed, onMounted, reactive, ref } from 'vue'
import {
  createAdminNotificationTemplate,
  fetchAdminNotificationMessages,
  fetchAdminNotificationTemplates,
  previewAdminNotificationTemplate,
  retryAdminNotificationMessage,
  sendAdminNotificationMessage,
  testSendAdminNotificationMessage,
  updateAdminNotificationTemplateStatus,
  updateAdminNotificationTemplate
} from '@/api/notifications'
import type { AdminNotificationMessageRecord, AdminNotificationTemplatePreviewPayload, AdminNotificationTemplateRecord } from '@/api/types/notifications'
import {
  buildAdminNotificationSendPlan,
  buildAdminNotificationTemplateCreatePlan,
  buildAdminNotificationTemplatePreviewPlan,
  buildAdminNotificationTemplateStatusPlan,
  buildAdminNotificationTemplateUpdatePlan,
  buildAdminNotificationTestSendPlan,
  evaluateAdminNotificationsLoad,
  normalizeAdminNotificationFilter,
  normalizeAdminNotificationMessageListPayload,
  normalizeAdminNotificationTemplatePreviewPayload,
  normalizeAdminNotificationTemplateListPayload
} from '../notifications-page-logic'

const messageTypeLabels: Record<string, string> = {
  rental_incident_agreement_overdue: '异常协议逾期',
  rental_return_reminder: '还车提醒',
  rental_return_notice_reminder: '还车通知提醒'
}

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

const activeTab = ref('templates')
const loading = ref(false)
const sending = ref(false)
const testSending = ref(false)
const previewing = ref(false)
const errorMessage = ref('')
const templates = ref<AdminNotificationTemplateRecord[]>([])
const messages = ref<AdminNotificationMessageRecord[]>([])
const previewResult = ref<AdminNotificationTemplatePreviewPayload | null>(null)
const messagePagination = reactive({ ...fallbackPagination })
const messageFilters = reactive({
  type: 'all',
  status: 'all',
  keyword: ''
})
const templateDrawerVisible = ref(false)
const editingTemplateId = ref('')
const activeTemplateId = ref('')
const templateDraft = reactive({
  id: '',
  code: '',
  name: '',
  type: 'order',
  channel: 'in_app',
  title: '',
  content: '',
  active: true,
  sort: 0,
  reason: ''
})
const sendDraft = reactive({
  templateId: '',
  recipientAccountId: '',
  storeId: '',
  type: '',
  channel: 'in_app',
  title: '',
  content: '',
  metadataText: '{\n  "orderNo": ""\n}',
  reason: ''
})

const activeTemplateCount = computed(() => templates.value.filter((template) => template.active).length)
const unreadInPageCount = computed(() => messages.value.filter((message) => !message.readAt).length)
const previewVariableSummary = computed(() =>
  previewResult.value?.variables.length
    ? previewResult.value.variables
        .map((variable) => `${variable.key}${variable.missing ? '（缺失）' : `=${variable.sampleValue}`}`)
        .join('，')
    : '未检测到变量'
)

async function refreshTemplates() {
  const payload = await fetchAdminNotificationTemplates()
  templates.value = normalizeAdminNotificationTemplateListPayload(payload).templates
}

async function refreshMessages() {
  const payload = await fetchAdminNotificationMessages({
    type: normalizeAdminNotificationFilter(messageFilters.type),
    status: normalizeAdminNotificationFilter(messageFilters.status),
    keyword: messageFilters.keyword,
    page: messagePagination.current,
    pageSize: messagePagination.pageSize
  })
  const normalized = normalizeAdminNotificationMessageListPayload(payload, fallbackPagination)
  messages.value = normalized.messages
  Object.assign(messagePagination, normalized.pagination)
}

async function withLoading(task: () => Promise<void>) {
  const loadState = evaluateAdminNotificationsLoad({ loading: loading.value })
  if (loadState.status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    await task()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '通知数据加载失败'
  } finally {
    loading.value = false
  }
}

function loadAll() {
  return withLoading(async () => {
    await Promise.all([refreshTemplates(), refreshMessages()])
  })
}

function loadTemplatesWithLoading() {
  return withLoading(refreshTemplates)
}

function loadMessagesWithLoading() {
  return withLoading(refreshMessages)
}

function handleMessageFilter() {
  messagePagination.current = 1
  return loadMessagesWithLoading()
}

function handleMessagePageSizeChange() {
  messagePagination.current = 1
  return loadMessagesWithLoading()
}

function resetTemplateDraft() {
  Object.assign(templateDraft, {
    id: '',
    code: '',
    name: '',
    type: 'order',
    channel: 'in_app',
    title: '',
    content: '',
    active: true,
    sort: 0,
    reason: ''
  })
}

function openTemplateEditor(template?: AdminNotificationTemplateRecord) {
  editingTemplateId.value = template?.id ?? ''
  Object.assign(templateDraft, {
    id: template?.id ?? '',
    code: template?.code ?? '',
    name: template?.name ?? '',
    type: template?.type ?? 'order',
    channel: template?.channel ?? 'in_app',
    title: template?.title ?? '',
    content: template?.content ?? '',
    active: template?.active ?? true,
    sort: template?.sort ?? 0,
    reason: ''
  })
  templateDrawerVisible.value = true
}

async function handleToggleTemplateStatus(template: AdminNotificationTemplateRecord) {
  const nextActive = !template.active
  const plan = buildAdminNotificationTemplateStatusPlan({
    activeTemplateId: activeTemplateId.value,
    templateId: template.id,
    active: nextActive,
    reason: `${nextActive ? '启用' : '停用'}通知模板`
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeTemplateId.value = template.id
  try {
    await updateAdminNotificationTemplateStatus(plan.templateId, plan.payload)
    await loadTemplatesWithLoading()
    ElMessage.success(nextActive ? '通知模板已启用' : '通知模板已停用')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '通知模板状态更新失败')
  } finally {
    activeTemplateId.value = ''
  }
}

async function handleSaveTemplate() {
  if (editingTemplateId.value) {
    const plan = buildAdminNotificationTemplateUpdatePlan({
      activeTemplateId: activeTemplateId.value,
      templateId: editingTemplateId.value,
      code: templateDraft.code,
      name: templateDraft.name,
      type: templateDraft.type,
      channel: templateDraft.channel,
      title: templateDraft.title,
      content: templateDraft.content,
      active: templateDraft.active,
      sort: templateDraft.sort,
      reason: templateDraft.reason
    })

    if (plan.status !== 'ready') {
      if (plan.status === 'invalid') ElMessage.warning(plan.message)
      return
    }

    activeTemplateId.value = editingTemplateId.value
    try {
      await updateAdminNotificationTemplate(plan.templateId, plan.payload)
      templateDrawerVisible.value = false
      await loadTemplatesWithLoading()
      ElMessage.success('通知模板已更新')
    } catch (error) {
      ElMessage.error(error instanceof Error ? error.message : '通知模板更新失败')
    } finally {
      activeTemplateId.value = ''
    }
    return
  }

  const plan = buildAdminNotificationTemplateCreatePlan({
    activeTemplateId: activeTemplateId.value,
    id: templateDraft.id,
    code: templateDraft.code,
    name: templateDraft.name,
    type: templateDraft.type,
    channel: templateDraft.channel,
    title: templateDraft.title,
    content: templateDraft.content,
    active: templateDraft.active,
    sort: templateDraft.sort,
    reason: templateDraft.reason
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeTemplateId.value = plan.payload.id || plan.payload.code
  try {
    await createAdminNotificationTemplate(plan.payload)
    templateDrawerVisible.value = false
    resetTemplateDraft()
    await loadTemplatesWithLoading()
    ElMessage.success('通知模板已创建')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '通知模板创建失败')
  } finally {
    activeTemplateId.value = ''
  }
}

async function handleSend() {
  const plan = buildAdminNotificationSendPlan({
    sending: sending.value,
    templateId: sendDraft.templateId,
    recipientAccountId: sendDraft.recipientAccountId,
    storeId: sendDraft.storeId,
    type: sendDraft.type,
    channel: sendDraft.channel,
    title: sendDraft.title,
    content: sendDraft.content,
    metadataText: sendDraft.metadataText,
    reason: sendDraft.reason
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  sending.value = true
  try {
    await sendAdminNotificationMessage(plan.payload)
    activeTab.value = 'messages'
    messagePagination.current = 1
    await refreshMessages()
    ElMessage.success('通知已发送')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '通知发送失败')
  } finally {
    sending.value = false
  }
}

async function handlePreview() {
  const plan = buildAdminNotificationTemplatePreviewPlan({
    previewing: previewing.value,
    templateId: sendDraft.templateId,
    variablesText: sendDraft.metadataText
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  previewing.value = true
  try {
    const payload = await previewAdminNotificationTemplate(plan.templateId, plan.payload)
    previewResult.value = normalizeAdminNotificationTemplatePreviewPayload(payload)
    ElMessage.success('变量预览已生成')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '变量预览失败')
  } finally {
    previewing.value = false
  }
}

async function handleTestSend() {
  const plan = buildAdminNotificationTestSendPlan({
    sending: testSending.value,
    templateId: sendDraft.templateId,
    recipientAccountId: sendDraft.recipientAccountId,
    storeId: sendDraft.storeId,
    variablesText: sendDraft.metadataText,
    reason: sendDraft.reason || '通知模板测试发送'
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  testSending.value = true
  try {
    const message = await testSendAdminNotificationMessage(plan.payload)
    activeTab.value = 'messages'
    messagePagination.current = 1
    await refreshMessages()
    ElMessage.success(message.status === 'sent' ? '测试发送成功' : `测试发送已记录失败：${message.failureReason || '未知原因'}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '测试发送失败')
  } finally {
    testSending.value = false
  }
}

async function handleRetry(row: AdminNotificationMessageRecord) {
  if (!row.id || row.status === 'sent') return

  try {
    const message = await retryAdminNotificationMessage(row.id, { reason: '通知发送记录重试' })
    await refreshMessages()
    ElMessage.success(message.status === 'sent' ? '重试成功' : `重试失败：${message.failureReason || '未知原因'}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '通知重试失败')
  }
}

function recipientLabel(row: AdminNotificationMessageRecord) {
  return row.recipient?.phone || row.recipient?.nickname || row.store?.name || row.store?.phone || '系统记录'
}

function formatDate(value?: string | null) {
  if (!value) {
    return '--'
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false })
}

onMounted(() => {
  void loadAll()
})
</script>

<style scoped>
.page {
  min-width: 0;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.page :deep(.el-table) {
  --el-table-bg-color: var(--dd-surface);
  --el-table-tr-bg-color: var(--dd-surface);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
  border-radius: var(--dd-radius);
}

.page :deep(.el-tabs__header),
.page :deep(.el-pagination) {
  --el-color-primary: var(--dd-nav);
}

.direction-b-drawer {
  --el-drawer-bg-color: var(--dd-surface);
  max-width: 100vw;
}

.direction-b-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--dd-line);
  color: var(--dd-ink);
}

.direction-b-drawer :deep(.el-drawer__title) {
  font-size: var(--dd-pc-section);
  font-weight: 600;
}

.page {
  display: grid;
  gap: 18px;
}

.toolbar,
.table-toolbar,
.metric-grid,
.send-panel,
.drawer-form {
  border: 1px solid var(--dd-line);
  border-radius: 16px;
  background: var(--dd-surface);
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 18px;
}

.toolbar h2 {
  margin: 4px 0 0;
  font-size: var(--dd-pc-title);
}

.eyebrow {
  margin: 0;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar__actions {
  display: grid;
  grid-template-columns: minmax(220px, 320px) auto;
  gap: 10px;
}

.metric-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 1px;
  overflow: hidden;
  background: var(--dd-line-soft);
}

.metric {
  display: grid;
  gap: 6px;
  padding: 16px;
  background: var(--dd-surface);
}

.metric span,
.muted {
  color: var(--dd-text-secondary);
}

.metric strong {
  font-size: var(--dd-pc-kpi);
  font-variant-numeric: tabular-nums;
}

.table-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-bottom: 12px;
  padding: 12px;
}

.table-toolbar--filters {
  justify-content: flex-start;
}

.table-toolbar--filters .el-select {
  width: min(170px, 100%);
}

.muted {
  display: block;
  margin-top: 4px;
  font-size: var(--dd-pc-support);
}

.pager {
  margin-top: 14px;
  justify-content: flex-end;
}

.send-panel {
  padding: 18px;
}

.send-panel__form,
.drawer-form {
  display: grid;
  gap: 14px;
}

.preview-card {
  display: grid;
  gap: 10px;
  border: 1px dashed var(--dd-line);
  border-radius: 12px;
  padding: 12px;
  background: var(--dd-teal-50);
}

.preview-card span {
  color: var(--dd-text-secondary);
  font-size: var(--dd-pc-support);
}

.preview-card p {
  margin: 4px 0 0;
}

.drawer-form {
  padding: 2px;
  border: 0;
}

.field {
  display: grid;
  gap: 8px;
}

.field span,
.switch-row span {
  color: var(--dd-text-secondary);
  font-size: 13px;
}

.grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 40px;
}

.form-actions,
.drawer-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 10px;
}

.toolbar__actions :deep(.el-button + .el-button),
.table-toolbar :deep(.el-button + .el-button),
.form-actions :deep(.el-button + .el-button),
.drawer-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

@media (max-width: 900px) {
  .toolbar,
  .toolbar__actions {
    grid-template-columns: 1fr;
  }

  .toolbar {
    display: grid;
  }

  .metric-grid,
  .grid-two {
    grid-template-columns: 1fr;
  }
}
</style>
