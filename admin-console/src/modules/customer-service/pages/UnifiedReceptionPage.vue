<template>
  <div class="reception-page">
    <header class="page-header">
      <div><h2>统一接待</h2><router-link v-if="auth.hasPermission('content.reception_channels.view')" to="/customer-service/channels">渠道设置</router-link></div>
      <div class="header-actions"><el-select v-model="status" aria-label="会话状态" @change="loadConversations"><el-option label="开放会话" value="open" /><el-option label="已关闭" value="closed" /></el-select><el-select v-model="channel" clearable placeholder="全部渠道" @change="loadConversations"><el-option v-for="(name,key) in channelNames" :key="key" :label="name" :value="key" /></el-select><el-select v-if="applications.length" v-model="applicationId" clearable placeholder="全部应用" @change="loadConversations"><el-option v-for="app in applications" :key="app.id" :value="app.id" :label="app.displayName" /></el-select><el-input v-model="keyword" clearable placeholder="搜索客户、订单或消息" @keyup.enter="loadConversations" /><el-button :loading="listLoading" @click="loadConversations">刷新</el-button></div>
    </header>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert v-if="syncError" type="warning" :closable="false" title="自动更新暂时中断，正在重试；请确认网络和登录状态。" />

    <main class="inbox-shell">
      <aside class="conversation-panel">
        <div class="panel-title"><strong>{{ status === 'open' ? '开放会话' : '已关闭会话' }}</strong><el-tag type="success">{{ pagination.total }}</el-tag></div>
        <div v-loading="listLoading" class="conversation-list">
          <button v-for="item in conversations" :key="item.id" class="conversation-item" :class="{ active: item.id === selectedId }" @click="selectConversation(item.id)">
            <span class="identity-row"><strong>{{ item.customerIdentity.displayName || item.customerIdentity.account?.nickname || '访客' }}</strong><el-tag size="small" effect="plain">{{ channelLabel(item.source || item.customerIdentity.channel) }}</el-tag></span>
            <span>{{ item.subject || '未命名会话' }}</span>
            <small>{{ item.inquiry?.summary || item.customerIdentity.phone || '待收集需求' }}</small>
            <time>{{ formatDate(item.lastMessageAt || item.createdAt) }}</time>
          </button>
          <el-empty v-if="!listLoading && conversations.length === 0" description="没有符合条件的会话" />
        </div>
      </aside>

      <section class="message-panel">
        <template v-if="selectedConversation">
          <div class="panel-title message-title"><div><strong>{{ selectedConversation.subject || '会话详情' }}</strong><small>{{ selectedConversation.customerIdentity.displayName || selectedConversation.customerIdentity.phone }}</small></div><el-button type="danger" plain :disabled="selectedConversation.status === 'closed'" @click="closeConversation">关闭会话</el-button></div>
          <div ref="messageStream" v-loading="detailLoading" class="message-stream">
            <article v-for="message in selectedConversation.messages || []" :key="message.id" class="message" :class="message.direction">
              <small>{{ message.direction === 'outbound' ? (message.authorAccount?.nickname || '后台客服') : '客户' }} · {{ formatDate(message.createdAt) }}<template v-if="message.sendStatus"> · {{ message.sendStatus === 'sent' ? '微信已受理' : message.sendStatus === 'failed' ? '发送失败' : '发送结果待确认' }}</template></small>
              <p>{{ message.content }}</p><small v-if="message.direction === 'outbound'">消息编号 {{ message.id }}</small>
            </article>
          </div>
          <div class="reply-box">
            <el-alert type="info" :closable="false" :title="replyHint" />
            <el-input v-model="replyText" type="textarea" :rows="3" maxlength="5000" show-word-limit :disabled="!canReply(selectedConversation)" placeholder="输入人工回复内容" />
            <el-button type="primary" :loading="replying" :disabled="!canReply(selectedConversation) || !replyText.trim()" @click="sendReply">{{ replyAction }}</el-button>
          </div>
        </template>
        <el-empty v-else description="请从左侧选择会话" />
      </section>

      <aside class="context-panel">
        <template v-if="selectedConversation">
          <section class="context-card"><p class="eyebrow">客户来源</p><h3>{{ selectedConversation.customerIdentity.displayName || '访客' }}</h3><dl><dt>来源</dt><dd>{{ channelLabel(selectedConversation.source || selectedConversation.customerIdentity.channel) }}</dd><template v-if="selectedConversation.channelAccountId"><dt>渠道应用</dt><dd>{{ applications.find(a => a.id === selectedConversation?.channelAccountId)?.displayName || selectedConversation.channelAccountId }}</dd></template><template v-if="selectedConversation.businessContext?.vehicleId"><dt>咨询车辆</dt><dd>{{ selectedConversation.businessContext.vehicleId }}</dd></template><template v-if="selectedConversation.businessContext?.listingId"><dt>商城车源</dt><dd>{{ selectedConversation.businessContext.listingId }}</dd></template><dt>手机号</dt><dd>{{ selectedConversation.customerIdentity.phone || selectedConversation.customerIdentity.account?.phone || '--' }}</dd><dt>身份标识</dt><dd class="breakable">{{ selectedConversation.customerIdentity.externalId }}</dd></dl></section>

          <section class="context-card inquiry-card"><div class="card-heading"><div><p class="eyebrow">咨询需求</p><h3>咨询需求</h3></div><el-tag>{{ inquiryDraft.status === 'confirmed' ? '已确认' : inquiryDraft.status === 'cancelled' ? '已取消' : '收集中' }}</el-tag></div>
            <el-form label-position="top">
              <el-form-item label="类型"><el-select v-model="inquiryDraft.type"><el-option label="租车咨询" value="rental" /><el-option label="营地咨询" value="campsite" /><el-option label="旅游咨询" value="tour" /><el-option label="购车咨询" value="vehicle_sale" /><el-option label="其他" value="general" /></el-select></el-form-item>
              <el-form-item label="摘要"><el-input v-model="inquiryDraft.summary" type="textarea" :rows="2" /></el-form-item>
              <div class="field-grid"><el-form-item label="城市"><el-input v-model="inquiryDraft.city" /></el-form-item><el-form-item label="人数"><el-input v-model="inquiryDraft.travelers" /></el-form-item></div>
              <div class="field-grid"><el-form-item label="开始日期"><el-date-picker v-model="inquiryDraft.startDate" type="date" value-format="YYYY-MM-DD" /></el-form-item><el-form-item label="结束日期"><el-date-picker v-model="inquiryDraft.endDate" type="date" value-format="YYYY-MM-DD" /></el-form-item></div>
              <el-form-item label="车型偏好"><el-input v-model="inquiryDraft.vehiclePreference" /></el-form-item>
              <div class="form-actions"><el-button :loading="savingInquiry" @click="saveInquiry(false)">保存</el-button><el-button type="primary" :loading="savingInquiry" @click="saveInquiry(true)">确认需求</el-button></div>
            </el-form>
          </section>

          <section class="context-card"><p class="eyebrow">关联订单</p><template v-if="selectedConversation.linkedOrder"><h3>{{ selectedConversation.linkedOrder.orderNo }}</h3><dl><dt>状态</dt><dd>{{ orderStatusLabel(selectedConversation.linkedOrder.status) }}</dd><dt>联系人</dt><dd>{{ selectedConversation.linkedOrder.contactName }}</dd><dt>电话</dt><dd>{{ selectedConversation.linkedOrder.contactPhone }}</dd></dl><router-link :to="`/orders/${selectedConversation.linkedOrder.orderNo}`"><el-button type="primary" link>查看订单详情</el-button></router-link></template><el-empty v-else :image-size="56" description="暂未关联订单" /></section>
        </template>
      </aside>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { closeAdminConversation, fetchAdminConversationDetail, fetchAdminConversations, replyAdminConversation, updateAdminConversationInquiry } from '@/api/conversations'
import type { AdminConversationRecord } from '@/api/types/reception'
import { buildInquiryPayload, canReply, channelLabel, createInquiryDraft, type InquiryDraft } from '../unified-reception-page-logic'
import { startReceptionPolling } from '../reception-polling'

import { useAuthStore } from '@/stores/auth'
import { channelNames, listChannels, type ChannelAccount } from '@/api/reception-channels'
const auth = useAuthStore()
const applicationId = ref('')
const applications = ref<ChannelAccount[]>([])
const status = ref('open'), channel = ref('')
const route = useRoute()
const router = useRouter()
const syncError = ref(false)
let disposed = false
let listRevision = 0
let detailRevision = 0
let stopPolling: (() => void) | undefined
const requestedId = () => typeof route.query.conversation === 'string' ? route.query.conversation : ''
const orderStatusLabel = (status: string) => ({ pending: '待处理', pending_payment: '待支付', paid: '已支付', confirmed: '已确认', in_progress: '进行中', completed: '已完成', cancelled: '已取消', refunded: '已退款' } as Record<string, string>)[status] || (status ? `未知状态（${status}）` : '未设置')

const conversations = ref<AdminConversationRecord[]>([])
const selectedConversation = ref<AdminConversationRecord | null>(null)
const isWechat = computed(() => selectedConversation.value?.replyMode === 'native')
const replyMode = computed(() => selectedConversation.value?.replyMode || 'none')
const simulated = computed(() => ['manual','mock','demo','wechat_demo','alipay_demo'].includes(selectedConversation.value?.source || ''))
const replyAction = computed(() => isWechat.value ? '发送微信回复' : replyMode.value === 'inbox' ? '发送站内回复' : selectedConversation.value?.source === 'mall' ? '记录销售跟进' : simulated.value ? '发送模拟回复' : '记录本地回复')
const replyHint = computed(() => isWechat.value ? '微信接口受理后可在客户端核对送达。' : replyMode.value === 'inbox' ? '客户可在小程序的我的咨询中查看回复。' : simulated.value ? '模拟来源的回复仍只写入本地会话。' : '内容保存到当前会话。')
let pendingReply: { id: string; content: string; key: string } | undefined
const selectedId = ref('')
const keyword = ref('')
const replyText = ref('')
const listLoading = ref(false)
const detailLoading = ref(false)
const replying = ref(false)
const savingInquiry = ref(false)
const errorMessage = ref('')
const messageStream = ref<HTMLElement | null>(null)
const pagination = reactive({ current: 1, pageSize: 50, total: 0, pages: 0 })
const inquiryDraft = reactive<InquiryDraft>(createInquiryDraft())

function formatDate(value?: string | null) { if (!value) return '--'; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN', { hour12: false }) }
function syncInquiry() { Object.assign(inquiryDraft, createInquiryDraft(selectedConversation.value?.inquiry)) }
async function scrollMessages() { await nextTick(); if (messageStream.value) messageStream.value.scrollTop = messageStream.value.scrollHeight }

async function loadConversations() {
  const revision = ++listRevision
  listLoading.value = true; errorMessage.value = ''
  try {
    const data = await fetchAdminConversations({ status: status.value, channel: channel.value, channelAccountId: applicationId.value, keyword: keyword.value, page: 1, pageSize: pagination.pageSize })
    if (disposed || revision !== listRevision) return
    conversations.value = data.conversations; Object.assign(pagination, data.pagination)
    if (requestedId() && requestedId() !== selectedId.value) await selectConversation(requestedId())
    else if (!selectedId.value && conversations.value[0]) await selectConversation(conversations.value[0].id)
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : '开放会话加载失败' } finally { listLoading.value = false }
}

async function selectConversation(id: string) {
  const revision = ++detailRevision
  const changed = selectedId.value !== id
  selectedId.value = id; detailLoading.value = true
  if (changed) { selectedConversation.value = null; replyText.value = ''; syncInquiry() }
  try {
    const data = await fetchAdminConversationDetail(id)
    if (disposed || revision !== detailRevision) return
    selectedConversation.value = data; syncInquiry(); await scrollMessages()
    if (requestedId() !== id) void router.replace({ query: { ...route.query, conversation: id } })
  }
  catch (error) { if (!disposed && revision === detailRevision) ElMessage.error(error instanceof Error ? error.message : '会话详情加载失败') }
  finally { if (revision === detailRevision) detailLoading.value = false }
}

async function pollReception(signal: AbortSignal) {
  if (listLoading.value || detailLoading.value || replying.value || savingInquiry.value || closing.value) return
  const listVersion = listRevision, detailVersion = detailRevision
  const id = selectedId.value, search = keyword.value
  const [list, detail] = await Promise.all([
    fetchAdminConversations({ status: status.value, channel: channel.value, channelAccountId: applicationId.value, keyword: search, page: 1, pageSize: pagination.pageSize }, signal),
    id ? fetchAdminConversationDetail(id, signal) : Promise.resolve(null)
  ])
  if (disposed || signal.aborted) return
  syncError.value = false
  if (listVersion === listRevision && search === keyword.value) {
    conversations.value = list.conversations; Object.assign(pagination, list.pagination)
  }
  if (detail && id === selectedId.value && detailVersion === detailRevision && !replying.value && !savingInquiry.value && !closing.value) {
    const stream = messageStream.value
    const atBottom = !stream || stream.scrollHeight - stream.scrollTop - stream.clientHeight < 60
    const previousLast = selectedConversation.value?.messages?.at(-1)?.id
    selectedConversation.value = detail
    // Do not call syncInquiry(): local unsaved fields and reply text belong to the operator.
    if (atBottom && previousLast !== detail.messages?.at(-1)?.id) await scrollMessages()
  } else if (!id && !selectedId.value && !requestedId() && list.conversations[0]) {
    await selectConversation(list.conversations[0].id)
  }
}

async function sendReply() {
  if (!selectedConversation.value || !replyText.value.trim()) return
  const id = selectedConversation.value.id
  const content = replyText.value
  if (replying.value) return
  if (!pendingReply || pendingReply.id !== id || pendingReply.content !== content) pendingReply = {id,content,key:crypto.randomUUID()}
  const action = replyAction.value
  ++detailRevision
  replying.value = true
  try { await replyAdminConversation(id, content, pendingReply.key); pendingReply = undefined; if (selectedId.value === id) { if (replyText.value === content) replyText.value = ''; await refreshMessagesAfterReply(id) }; ElMessage.success(action + '已处理，请查看消息状态') }
  catch (error) { if (selectedId.value === id) await refreshMessagesAfterReply(id); ElMessage.error(error instanceof Error ? error.message : '回复失败') } finally { replying.value = false }
}

async function refreshMessagesAfterReply(id: string) {
  const revision = ++detailRevision
  try { const detail = await fetchAdminConversationDetail(id); if (!disposed && revision === detailRevision && selectedId.value === id) { selectedConversation.value = detail; await scrollMessages() } }
  catch { syncError.value = true }
}

async function saveInquiry(confirm: boolean) {
  if (!selectedConversation.value) return
  const id = selectedConversation.value.id
  ++detailRevision
  savingInquiry.value = true
  try { await updateAdminConversationInquiry(id, buildInquiryPayload(inquiryDraft, confirm)); if (selectedId.value === id) await selectConversation(id); ElMessage.success(confirm ? '咨询需求已确认' : '咨询需求已保存') }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : '咨询需求保存失败') } finally { savingInquiry.value = false }
}

const closing = ref(false)
async function closeConversation() {
  if (!selectedConversation.value) return
  const id = selectedConversation.value.id
  closing.value = true; ++detailRevision
  try { await ElMessageBox.confirm('关闭后将不能继续回复，是否确认关闭？', '关闭会话', { type: 'warning', confirmButtonText: '确认关闭', cancelButtonText: '取消' }); await closeAdminConversation(id, 'PC 统一接待人工关闭'); if (selectedId.value === id) { selectedConversation.value = null; selectedId.value = ''; await router.replace({ query: { ...route.query, conversation: undefined } }) }; await loadConversations(); ElMessage.success('会话已关闭') }
  catch (error) { if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '关闭会话失败') }
  finally { closing.value = false }
}

watch(() => route.query.conversation, () => { if (requestedId() && requestedId() !== selectedId.value) void selectConversation(requestedId()) })
onMounted(async () => {
  if (auth.hasPermission('content.reception_channels.view')) void listChannels().then(result => { applications.value = result.items }).catch(() => { errorMessage.value = '渠道应用列表加载失败' })
  // Load the requested conversation independently of the open-list's search/page/status.
  if (requestedId()) await selectConversation(requestedId())
  if (disposed) return
  await loadConversations()
  if (!disposed) stopPolling = startReceptionPolling(pollReception, () => { syncError.value = true })
})
onBeforeUnmount(() => { disposed = true; ++listRevision; ++detailRevision; stopPolling?.() })
</script>

<style scoped>
.reception-page { display: grid; gap: 16px; height: calc(100vh - 132px); min-height: 650px; }
.page-header { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 18px 20px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); background: var(--dd-surface); }
.page-header h2 { font-size: var(--dd-pc-title); }
.page-header h2, .page-header p, .eyebrow, .context-card h3 { margin: 0; }
.page-header p, .eyebrow { color: var(--dd-text-secondary); }
.eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.header-actions { display: flex; flex: 1; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.header-actions > .el-select { width: 132px; }
.header-actions > .el-input { width: min(220px, 100%); }
.message-title .el-button--danger.is-plain:not(.is-disabled) {
  --el-button-border-color: var(--dd-danger);
  --el-button-bg-color: var(--dd-surface);
  --el-button-hover-text-color: var(--dd-danger);
  --el-button-hover-bg-color: var(--dd-danger-soft);
  --el-button-hover-border-color: var(--dd-danger);
}
.form-actions .el-button + .el-button { margin-left: 0; }
.inbox-shell { min-height: 0; display: grid; grid-template-columns: minmax(250px, 300px) minmax(420px, 1fr) minmax(300px, 360px); border: 1px solid var(--dd-line); border-radius: var(--dd-radius); overflow: hidden; background: var(--dd-surface); }
.conversation-panel, .message-panel, .context-panel { min-width: 0; min-height: 0; display: flex; flex-direction: column; }
.conversation-panel, .message-panel { border-right: 1px solid var(--dd-line); }
.panel-title { color: var(--dd-nav); min-height: 66px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--dd-line); }
.message-title div { display: grid; gap: 4px; }.message-title small { color: var(--dd-text-secondary); }
.conversation-list, .message-stream, .context-panel { overflow: auto; }
.conversation-item { width: 100%; display: grid; gap: 7px; padding: 14px 16px; border: 0; border-bottom: 1px solid var(--dd-line-soft); background: var(--dd-surface); text-align: left; cursor: pointer; color: var(--dd-ink); }
.conversation-item:hover, .conversation-item.active { background: var(--dd-teal-50); }.conversation-item.active { box-shadow: inset 3px 0 var(--dd-nav); }
.identity-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }.conversation-item small, .conversation-item time { color: var(--dd-text-secondary); font-size: 12px; }.conversation-item time { justify-self: end; }
.message-stream { flex: 1; display: flex; flex-direction: column; gap: 14px; padding: 20px; background: var(--dd-bg); }
.message { align-self: flex-start; max-width: 78%; }.message.outbound { align-self: flex-end; text-align: right; }.message small { color: var(--dd-text-secondary); }.message p { margin: 5px 0 0; padding: 11px 14px; border-radius: 14px 14px 14px 4px; background: var(--dd-surface); box-shadow: var(--dd-shadow-card); white-space: pre-wrap; text-align: left; overflow-wrap: anywhere; }.message.outbound p { color: var(--dd-surface); background: var(--dd-nav); border-radius: 14px 14px 4px 14px; }
.reply-box { display: grid; gap: 10px; padding: 14px 16px; border-top: 1px solid var(--dd-line); }.reply-box .el-button { justify-self: end; }
.context-panel { gap: 12px; padding: 14px; background: var(--dd-bg); }.context-card { padding: 14px; border: 1px solid var(--dd-line); border-radius: var(--dd-radius); background: var(--dd-surface); }.context-card h3 { margin-top: 4px; }.card-heading { display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px; }
dl { display: grid; grid-template-columns: 72px minmax(0, 1fr); gap: 8px; margin: 14px 0; font-size: 13px; }dt { color: var(--dd-text-secondary); }dd { margin: 0; }.breakable { word-break: break-all; }
.field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }.field-grid :deep(.el-date-editor) { width: 100%; }.form-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
@media (max-width: 1180px) { .inbox-shell { grid-template-columns: minmax(200px, 260px) minmax(0, 1fr); }.context-panel { grid-column: 1 / -1; max-height: 420px; border-top: 1px solid var(--dd-line); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }.reception-page { height: auto; }.message-panel { min-height: 680px; } }
@media (max-width: 760px) { .page-header { align-items: stretch; flex-direction: column; padding: 14px; }.header-actions { width: 100%; justify-content: flex-start; }.inbox-shell { display: flex; flex-direction: column; }.conversation-panel { max-height: 300px; border-right: 0; border-bottom: 1px solid var(--dd-line); }.message-panel { min-height: 520px; border-right: 0; }.context-panel { display: flex; max-height: none; border-top: 1px solid var(--dd-line); }.context-card { min-width: 0; }.field-grid { grid-template-columns: 1fr; } }
</style>
