<template>
  <view class="page">
    <view v-if="error" class="error">{{ error }} <text @tap="refresh">重试</text></view>
    <template v-if="!composing && !active">
      <button type="primary" :disabled="!canCompose" @tap="compose">发起咨询</button>
      <view v-for="row in items" :key="row.id" class="row" @tap="select(row.id)">
        <text>{{ row.subject || '在线咨询' }}</text><text>{{ row.unreadCount ? '有新回复 · ' : '' }}{{ row.status === 'closed' ? '已关闭' : '接待中' }}</text>
      </view>
      <text v-if="!items.length && !loading && !error">暂无咨询记录</text>
    </template>
    <template v-else>
      <view class="row"><text>{{ active?.subject || '新咨询' }}</text><text @tap="back">我的咨询</text></view>
      <view v-for="msg in active?.messages || []" :key="msg.id" class="message"><text class="author">{{ msg.direction === 'outbound' ? '客服' : '我' }}</text><text selectable>{{ msg.content }}</text></view>
      <view v-if="active?.status === 'closed'">本次咨询已关闭 <text @tap="compose">重新发起</text></view>
      <template v-else><textarea v-model="body" :disabled="sending" maxlength="5000" placeholder="输入咨询内容"/><button type="primary" :disabled="sending || !body.trim()" @tap="send">发送</button></template>
    </template>
  </view>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { requireLogin } from '@/utils/auth'
import { receptionEntry, myConsultations, readConsultation, sendConsultation, startConsultation, type Consultation } from '@/api/reception'
const items = ref<Consultation[]>([]), active = ref<Consultation>()
const canCompose = ref(false)
const composing = ref(false), sending = ref(false), loading = ref(false), body = ref(''), error = ref('')
let account = '', vehicleId = '', orderId = '', selected = '', revision = 0
let pending: { text: string; target: string; requestId: string } | undefined
let timer: ReturnType<typeof setInterval> | undefined
function stop() { if (timer) clearInterval(timer); timer = undefined; revision++ }
async function refresh() {
  if (composing.value || sending.value) return
  const seq = ++revision
  loading.value = true
  try {
    if (!account) {
      const config = await receptionEntry()
      if (seq !== revision) return
      if (!config.channelAccountId) throw new Error('当前应用尚未配置站内咨询')
      account = config.channelAccountId
      canCompose.value = !!config.available && config.mode === 'inbox'
    }
    if (selected) { const row = await readConsultation(selected); if (seq === revision) active.value = row }
    else { const rows = await myConsultations(account); if (seq === revision) items.value = rows }
    if (seq === revision) error.value = ''
  } catch(e) { if (seq === revision) error.value = e instanceof Error ? e.message : '咨询记录加载失败' }
  finally { if (seq === revision) loading.value = false }
}
function compose() { if (sending.value) return; revision++; selected = ''; active.value = undefined; composing.value = true; body.value = ''; error.value = ''; pending = undefined }
function back() { if (sending.value) return; selected = ''; active.value = undefined; composing.value = false; body.value = ''; pending = undefined; void refresh() }
function select(id: string) { selected = id; void refresh() }
async function send() {
  const content = body.value.trim()
  if (!content || sending.value || !account) return
  if (!pending || pending.text !== content || pending.target !== selected) pending = {text:content,target:selected,requestId:Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}
  sending.value = true; error.value = ''
  try {
    if (selected) await sendConsultation(selected, content, pending.requestId)
    else { const row = await startConsultation({channelAccountId:account,content,requestId:pending.requestId,vehicleId:vehicleId || undefined,orderId:orderId || undefined}); selected = row.id; active.value = row }
    pending = undefined; body.value = ''; composing.value = false
  } catch(e) { error.value = e instanceof Error ? e.message : '发送失败，请重试'; return }
  finally { sending.value = false }
  await refresh()
}
onLoad((q) => { account = String(q?.channelAccountId || ''); vehicleId = String(q?.vehicleId || ''); orderId = String(q?.orderId || ''); canCompose.value = !!account; if (account && (vehicleId || orderId)) compose() })
onShow(() => { stop(); if (!requireLogin('/pages/business/help/consultations')) return; void refresh(); timer = setInterval(() => { if (!loading.value) void refresh() },5000) })
onHide(stop)
onUnload(stop)
</script>
<style scoped>
.page{padding:32rpx;display:grid;gap:24rpx}.row{display:flex;justify-content:space-between;gap:16rpx;padding:24rpx;background:#fff}.message{padding:16rpx;display:grid;gap:8rpx;background:#f6f7f9;white-space:pre-wrap}.author{font-size:24rpx;color:#59677a}.error{color:#a13526}textarea{width:100%;padding:16rpx;box-sizing:border-box;background:#f6f7f9}
</style>
