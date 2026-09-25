<template>
  <div class="reception-page">
    <header class="page-header">
      <div><p class="eyebrow">统一接待 V0.3</p><h2>统一接待</h2><p>微信真实消息探针；模拟来源的回复仍只写入本地会话。</p></div>
      <div class="header-actions"><el-input v-model="keyword" clearable placeholder="搜索客户、订单或消息" @keyup.enter="loadConversations" /><el-button :loading="listLoading" @click="loadConversations">刷新</el-button></div>
    </header>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <main class="inbox-shell">
      <aside class="conversation-panel">
        <div class="panel-title"><strong>开放会话</strong><el-tag type="success">{{ pagination.total }}</el-tag></div>
        <div v-loading="listLoading" class="conversation-list">
          <button v-for="item in conversations" :key="item.id" class="conversation-item" :class="{ active: item.id === selectedId }" @click="selectConversation(item.id)">
            <span class="identity-row"><strong>{{ item.customerIdentity.displayName || item.customerIdentity.account?.nickname || '访客' }}</strong><el-tag size="small" effect="plain">{{ channelLabel(item.customerIdentity.channel) }}</el-tag></span>
            <span>{{ item.subject || '未命名会话' }}</span>
            <small>{{ item.inquiry?.summary || item.customerIdentity.phone || '待收集需求' }}</small>
            <time>{{ formatDate(item.lastMessageAt || item.createdAt) }}</time>
          </button>
          <el-empty v-if="!listLoading && conversations.length === 0" description="暂无开放会话" />
        </div>
      </aside>

      <section class="message-panel">
        <template v-if="selectedConversation">
          <div class="panel-title message-title"><div><strong>{{ selectedConversation.subject || '会话详情' }}</strong><small>{{ selectedConversation.customerIdentity.displayName || selectedConversation.customerIdentity.phone }}</small></div><el-button type="danger" plain :disabled="selectedConversation.status === 'closed'" @click="closeConversation">关闭会话</el-button></div>
          <div ref="messageStream" v-loading="detailLoading" class="message-stream">
            <article v-for="message in selectedConversation.messages || []" :key="message.id" class="message" :class="message.direction">
              <small>{{ message.direction === 'outbound' ? (message.authorAccount?.nickname || '后台客服') : '客户' }} · {{ formatDate(message.createdAt) }}<template v-if="message.sendStatus"> · {{ message.sendStatus === 'sent' ? '微信已受理' : message.sendStatus === 'failed' ? '发送失败' : '发送结果待确认' }}</template></small>
              <p>{{ message.content }}</p>
            </article>
          </div>
          <div class="reply-box">
            <el-alert type="info" :closable="false" :title="isWechat ? '微信回复将调用客服消息接口；已受理不等于真机已收到。' : '模拟人工回复：仅写入本地会话消息，不代表渠道发送成功。'" />
            <el-input v-model="replyText" type="textarea" :rows="3" maxlength="5000" show-word-limit :disabled="!canReply(selectedConversation)" placeholder="输入人工回复内容" />
            <el-button type="primary" :loading="replying" :disabled="!canReply(selectedConversation) || !replyText.trim()" @click="sendReply">{{ isWechat ? '发送微信回复' : '发送模拟回复' }}</el-button>
          </div>
        </template>
        <el-empty v-else description="请从左侧选择一个开放会话" />
      </section>

      <aside class="context-panel">
        <template v-if="selectedConversation">
          <section class="context-card"><p class="eyebrow">客户来源</p><h3>{{ selectedConversation.customerIdentity.displayName || '访客' }}</h3><dl><dt>来源</dt><dd>{{ channelLabel(selectedConversation.customerIdentity.channel) }}</dd><dt>手机号</dt><dd>{{ selectedConversation.customerIdentity.phone || selectedConversation.customerIdentity.account?.phone || '--' }}</dd><dt>身份标识</dt><dd class="breakable">{{ selectedConversation.customerIdentity.externalId }}</dd></dl></section>

          <section class="context-card inquiry-card"><div class="card-heading"><div><p class="eyebrow">Inquiry</p><h3>咨询需求</h3></div><el-tag>{{ inquiryDraft.status === 'confirmed' ? '已确认' : inquiryDraft.status === 'cancelled' ? '已取消' : '收集中' }}</el-tag></div>
            <el-form label-position="top">
              <el-form-item label="类型"><el-select v-model="inquiryDraft.type"><el-option label="租车咨询" value="rental" /><el-option label="营地咨询" value="campsite" /><el-option label="旅游咨询" value="tour" /><el-option label="其他" value="general" /></el-select></el-form-item>
              <el-form-item label="摘要"><el-input v-model="inquiryDraft.summary" type="textarea" :rows="2" /></el-form-item>
              <div class="field-grid"><el-form-item label="城市"><el-input v-model="inquiryDraft.city" /></el-form-item><el-form-item label="人数"><el-input v-model="inquiryDraft.travelers" /></el-form-item></div>
              <div class="field-grid"><el-form-item label="开始日期"><el-date-picker v-model="inquiryDraft.startDate" type="date" value-format="YYYY-MM-DD" /></el-form-item><el-form-item label="结束日期"><el-date-picker v-model="inquiryDraft.endDate" type="date" value-format="YYYY-MM-DD" /></el-form-item></div>
              <el-form-item label="车型偏好"><el-input v-model="inquiryDraft.vehiclePreference" /></el-form-item>
              <div class="form-actions"><el-button :loading="savingInquiry" @click="saveInquiry(false)">保存</el-button><el-button type="primary" :loading="savingInquiry" @click="saveInquiry(true)">确认需求</el-button></div>
            </el-form>
          </section>

          <section class="context-card"><p class="eyebrow">关联订单</p><template v-if="selectedConversation.linkedOrder"><h3>{{ selectedConversation.linkedOrder.orderNo }}</h3><dl><dt>状态</dt><dd>{{ selectedConversation.linkedOrder.status }}</dd><dt>联系人</dt><dd>{{ selectedConversation.linkedOrder.contactName }}</dd><dt>电话</dt><dd>{{ selectedConversation.linkedOrder.contactPhone }}</dd></dl><router-link :to="`/orders/${selectedConversation.linkedOrder.orderNo}`"><el-button type="primary" link>查看订单详情</el-button></router-link></template><el-empty v-else :image-size="56" description="暂未关联订单" /></section>
        </template>
      </aside>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { closeAdminConversation, fetchAdminConversationDetail, fetchAdminConversations, replyAdminConversation, updateAdminConversationInquiry } from '@/api/conversations'
import type { AdminConversationRecord } from '@/api/types'
import { buildInquiryPayload, canReply, channelLabel, createInquiryDraft, type InquiryDraft } from '../unified-reception-page-logic'

const conversations = ref<AdminConversationRecord[]>([])
const selectedConversation = ref<AdminConversationRecord | null>(null)
const isWechat = computed(() => selectedConversation.value?.customerIdentity.channel === 'wechat')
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
  listLoading.value = true; errorMessage.value = ''
  try {
    const data = await fetchAdminConversations({ status: 'open', keyword: keyword.value, page: 1, pageSize: pagination.pageSize })
    conversations.value = data.conversations; Object.assign(pagination, data.pagination)
    if (!selectedId.value && conversations.value[0]) await selectConversation(conversations.value[0].id)
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : '开放会话加载失败' } finally { listLoading.value = false }
}

async function selectConversation(id: string) {
  selectedId.value = id; detailLoading.value = true
  try { selectedConversation.value = await fetchAdminConversationDetail(id); syncInquiry(); await scrollMessages() }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : '会话详情加载失败') }
  finally { detailLoading.value = false }
}

async function sendReply() {
  if (!selectedConversation.value || !replyText.value.trim()) return
  replying.value = true
  try { await replyAdminConversation(selectedConversation.value.id, replyText.value); replyText.value = ''; await selectConversation(selectedConversation.value.id); ElMessage.success(isWechat.value ? '微信接口已受理，请在真机确认送达' : '模拟回复已写入会话') }
  catch (error) { await selectConversation(selectedConversation.value.id); ElMessage.error(error instanceof Error ? error.message : '回复失败') } finally { replying.value = false }
}

async function saveInquiry(confirm: boolean) {
  if (!selectedConversation.value) return
  savingInquiry.value = true
  try { await updateAdminConversationInquiry(selectedConversation.value.id, buildInquiryPayload(inquiryDraft, confirm)); await selectConversation(selectedConversation.value.id); ElMessage.success(confirm ? '咨询需求已确认' : '咨询需求已保存') }
  catch (error) { ElMessage.error(error instanceof Error ? error.message : '咨询需求保存失败') } finally { savingInquiry.value = false }
}

async function closeConversation() {
  if (!selectedConversation.value) return
  try { await ElMessageBox.confirm('关闭后将不能继续回复，是否确认关闭？', '关闭会话', { type: 'warning', confirmButtonText: '确认关闭', cancelButtonText: '取消' }); await closeAdminConversation(selectedConversation.value.id, 'PC 统一接待人工关闭'); selectedConversation.value = null; selectedId.value = ''; await loadConversations(); ElMessage.success('会话已关闭') }
  catch (error) { if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '关闭会话失败') }
}

onMounted(loadConversations)
</script>

<style scoped>
.reception-page { display: grid; gap: 16px; height: calc(100vh - 132px); min-height: 650px; }
.page-header { display: flex; align-items: end; justify-content: space-between; gap: 20px; padding: 18px 20px; border: 1px solid var(--dd-line); border-radius: 16px; background: #fff; }
.page-header h2, .page-header p, .eyebrow, .context-card h3 { margin: 0; }
.page-header p, .eyebrow { color: rgba(22, 33, 47, .58); }
.eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; }
.header-actions { display: flex; width: min(460px, 45vw); gap: 10px; }
.inbox-shell { min-height: 0; display: grid; grid-template-columns: minmax(250px, 300px) minmax(420px, 1fr) minmax(300px, 360px); border: 1px solid var(--dd-line); border-radius: 18px; overflow: hidden; background: #fff; }
.conversation-panel, .message-panel, .context-panel { min-height: 0; display: flex; flex-direction: column; }
.conversation-panel, .message-panel { border-right: 1px solid var(--dd-line); }
.panel-title { min-height: 66px; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 14px 16px; border-bottom: 1px solid var(--dd-line); }
.message-title div { display: grid; gap: 4px; }.message-title small { color: #7a8695; }
.conversation-list, .message-stream, .context-panel { overflow: auto; }
.conversation-item { width: 100%; display: grid; gap: 7px; padding: 14px 16px; border: 0; border-bottom: 1px solid #edf0f3; background: #fff; text-align: left; cursor: pointer; color: #1c2733; }
.conversation-item:hover, .conversation-item.active { background: #f0f7ff; }.conversation-item.active { box-shadow: inset 3px 0 #2878ff; }
.identity-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }.conversation-item small, .conversation-item time { color: #7a8695; font-size: 12px; }.conversation-item time { justify-self: end; }
.message-stream { flex: 1; display: flex; flex-direction: column; gap: 14px; padding: 20px; background: #f6f8fb; }
.message { align-self: flex-start; max-width: 78%; }.message.outbound { align-self: flex-end; text-align: right; }.message small { color: #7a8695; }.message p { margin: 5px 0 0; padding: 11px 14px; border-radius: 14px 14px 14px 4px; background: #fff; box-shadow: 0 3px 12px rgba(22,33,47,.06); white-space: pre-wrap; text-align: left; }.message.outbound p { color: #fff; background: #2878ff; border-radius: 14px 14px 4px 14px; }
.reply-box { display: grid; gap: 10px; padding: 14px 16px; border-top: 1px solid var(--dd-line); }.reply-box .el-button { justify-self: end; }
.context-panel { gap: 12px; padding: 14px; background: #f8fafc; }.context-card { padding: 14px; border: 1px solid var(--dd-line); border-radius: 14px; background: #fff; }.context-card h3 { margin-top: 4px; }.card-heading { display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px; }
dl { display: grid; grid-template-columns: 72px 1fr; gap: 8px; margin: 14px 0; font-size: 13px; }dt { color: #7a8695; }dd { margin: 0; }.breakable { word-break: break-all; }
.field-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }.field-grid :deep(.el-date-editor) { width: 100%; }.form-actions { display: flex; justify-content: flex-end; gap: 8px; }
@media (max-width: 1180px) { .inbox-shell { grid-template-columns: 260px minmax(420px, 1fr); }.context-panel { grid-column: 1 / -1; max-height: 420px; border-top: 1px solid var(--dd-line); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }.reception-page { height: auto; }.message-panel { min-height: 680px; } }
</style>
