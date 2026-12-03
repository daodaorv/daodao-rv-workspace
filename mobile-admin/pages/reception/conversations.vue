<template>
  <view class="screen direction-b-screen">
    <view v-if="error" class="error">{{ error }}</view>
    <template v-if="!conversation">
      <view class="card reception-fields">
        <input v-model.trim="keyword" placeholder="搜索客户、订单或消息" />
        <view class="filter-pickers">
          <picker :range="statuses" range-key="label" @change="status = Number($event.detail.value)">
            <view>{{ statuses[status].label }}</view>
          </picker>
          <picker :range="channels" range-key="label" @change="channel = Number($event.detail.value)">
            <view>{{ channels[channel].label }}</view>
          </picker>
        </view>
        <input v-model.trim="application" placeholder="渠道应用编号（可选）" />
        <button class="action action-primary" :disabled="busy" @tap="load(1)">查询会话</button>
      </view>
      <view v-if="!busy && !items.length && !error" class="support">暂无会话</view>
      <view v-for="row in items" :key="row.id" class="card">
        <view class="section-title">{{ row.subject || '客户咨询' }}</view>
        <view class="support">{{ row.customerIdentity.displayName || '访客' }} · {{ channelName(row.source) }}</view>
        <view class="reception-actions">
          <button size="mini" class="action action-mini" :disabled="busy" @tap="open(row.id)">查看会话</button>
        </view>
      </view>
      <button v-if="page < pages" class="action" :disabled="busy" @tap="load(page + 1)">加载更多</button>
    </template>

    <template v-else>
      <view class="reception-toolbar">
        <button size="mini" class="action action-mini" :disabled="busy" @tap="back">返回会话列表</button>
        <button size="mini" class="action action-mini" :disabled="busy" @tap="refresh">刷新消息</button>
      </view>
      <view class="card reception-fields">
        <view class="conversation-heading">
          <view class="section-title">{{ conversation.subject || '客户咨询' }}</view>
          <text class="status-pill" :class="{ 'status-neutral': conversation.status === 'closed' }">
            {{ conversation.status === 'closed' ? '已关闭' : '接待中' }}
          </text>
        </view>
        <view class="support">{{ conversation.customerIdentity.displayName || '访客' }} · {{ channelName(conversation.source) }}</view>
        <view>
          联系电话：{{ conversation.customerIdentity.phone || conversation.customerIdentity.account?.phone || '未提供' }}
        </view>
        <view v-if="conversation.linkedOrder" class="reception-actions">
          <text>关联订单：{{ conversation.linkedOrder.orderNo }}</text>
          <button size="mini" class="action action-mini" @tap="openOrder">查看订单</button>
        </view>
        <view v-if="conversation.businessContext?.vehicleId">咨询车辆：{{ conversation.businessContext.vehicleId }}</view>
        <view v-if="conversation.businessContext?.listingId">商城车源：{{ conversation.businessContext.listingId }}</view>
      </view>
      <view
        v-for="message in conversation.messages"
        :key="message.id"
        class="card reception-message"
        :class="{ 'message-outbound': message.direction === 'outbound' }"
      >
        <view class="support">
          {{ message.direction === 'outbound' ? message.authorAccount?.nickname || '客服' : '客户' }} · {{ message.createdAt }}
        </view>
        <text class="message-content" selectable>{{ message.content }}</text>
        <view v-if="message.sendStatus" class="support">{{ sendStates[message.sendStatus] || '发送结果待确认' }}</view>
      </view>
      <view v-if="conversation.status !== 'closed'" class="card reception-fields">
        <textarea v-model="text" maxlength="5000" placeholder="填写回复内容" />
        <button class="action action-primary" :disabled="busy || !text.trim() || conversation.source === 'unknown'" @tap="send">
          {{ replyLabel }}
        </button>
        <view class="close-actions">
          <input v-model.trim="closeReason" maxlength="500" placeholder="关闭会话原因（可选）" />
          <button class="action" :disabled="busy" @tap="close">关闭会话</button>
        </view>
      </view>
      <view v-if="draft" class="card reception-fields">
        <view class="section-title">咨询需求</view>
        <picker :range="types" range-key="label" @change="draft.type = types[$event.detail.value].value">
          <view>类型：{{ label(types, draft.type) }}</view>
        </picker>
        <picker :range="inquiryStates" range-key="label" @change="draft.status = inquiryStates[$event.detail.value].value">
          <view>状态：{{ label(inquiryStates, draft.status) }}</view>
        </picker>
        <label v-for="field in fields" :key="field.value">
          {{ field.label }}<input v-model="draft.details[field.value]" />
        </label>
        <label>需求摘要<textarea v-model="draft.summary" maxlength="1000" /></label>
        <button class="action action-primary" :disabled="busy" @tap="save">保存咨询需求</button>
      </view>
    </template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
const base = '/ops/v1/conversations',
  options = (o) => Object.entries(o).map(([value, label]) => ({ value, label })),
  label = (opts, value) => opts.find((o) => o.value === value)?.label || '其他'
const channels = options({
    '': '全部渠道',
    wechat: '微信小程序',
    alipay: '支付宝小程序',
    douyin: '抖音小程序',
    mall: '房车商城'
  }),
  channelName = (v) => label(channels, v),
  statuses = options({ open: '开放会话', closed: '已关闭' }),
  types = options({
    rental: '租车咨询',
    campsite: '营地咨询',
    tour: '旅游咨询',
    vehicle_sale: '购车咨询',
    general: '其他'
  }),
  inquiryStates = options({ collecting: '收集中', confirmed: '已确认', cancelled: '已取消' }),
  fields = options({
    city: '城市',
    startDate: '开始日期',
    endDate: '结束日期',
    travelers: '人数',
    vehiclePreference: '车型偏好',
    days: '天数'
  }),
  sendStates = { sent: '微信已受理', failed: '发送失败', pending: '发送结果待确认' }
const keyword = ref(''),
  application = ref(''),
  status = ref(0),
  channel = ref(0),
  items = ref([]),
  page = ref(0),
  pages = ref(0),
  busy = ref(false),
  error = ref(''),
  conversation = ref(null),
  draft = ref(null),
  text = ref(''),
  closeReason = ref('')
let applied = {},
  pending = null,
  actor = '',
  active = false
const replyLabel = computed(() =>
  conversation.value?.replyMode === 'native'
    ? '发送微信回复'
    : conversation.value?.replyMode === 'inbox'
      ? '发送站内回复'
      : '记录跟进'
)
function reset() {
  conversation.value = null
  draft.value = null
  text.value = ''
  closeReason.value = ''
  pending = null
  items.value = []
  page.value = 0
  pages.value = 0
}
async function run(fn) {
  if (busy.value || !requireSession()) return
  busy.value = true
  error.value = ''
  try {
    await fn()
  } catch (e) {
    error.value = e.message || '操作失败'
    if (e.statusCode === 403) reset()
  } finally {
    busy.value = false
  }
}
async function list(n) {
  if (n === 1)
    applied = {
      keyword: keyword.value || undefined,
      channelAccountId: application.value || undefined,
      channel: channels[channel.value].value || undefined,
      status: statuses[status.value].value
    }
  const r = await request(base, { data: { ...applied, page: n, pageSize: 20 } })
  if (!active || actor !== getSessionAccountId()) return
  items.value = n === 1 ? r.conversations : [...items.value, ...r.conversations]
  page.value = n
  pages.value = r.pagination.pages
}
function load(n) {
  return run(() => list(n))
}
async function read(id, edit) {
  const r = await request(base + '/' + encodeURIComponent(id))
  if (!active || actor !== getSessionAccountId()) return
  conversation.value = r
  if (edit) {
    const inquiry = r.inquiry
    draft.value = {
      type: inquiry?.type || 'general',
      status: inquiry?.status || 'collecting',
      summary: inquiry?.summary || '',
      details: Object.fromEntries(fields.map((f) => [f.value, inquiry?.details?.[f.value] ?? '']))
    }
  }
}
function open(id) {
  return run(async () => {
    await read(id, true)
    text.value = ''
    closeReason.value = ''
    pending = null
  })
}
function refresh() {
  return run(() => read(conversation.value.id, false))
}
function back() {
  reset()
  load(1)
}
const confirm = (title, content) =>
  new Promise((resolve) =>
    uni.showModal({ title, content, success: (r) => resolve(r.confirm), fail: () => resolve(false) })
  )
function send() {
  return run(async () => {
    const id = conversation.value.id,
      content = text.value.trim()
    if (!content || !(await confirm(replyLabel.value, content))) return
    if (!pending || pending.content !== content || pending.id !== id)
      pending = { id, content, key: 'wx-reply-' + Date.now() + '-' + Math.random().toString(36).slice(2) }
    await request(base + '/' + encodeURIComponent(id) + '/replies', {
      method: 'POST',
      data: { content, requestId: pending.key }
    })
    text.value = ''
    pending = null
    await read(id, false)
  })
}
function close() {
  return run(async () => {
    if (!(await confirm('关闭会话', '确认结束本次接待？'))) return
    const id = conversation.value.id
    await request(base + '/' + encodeURIComponent(id) + '/close', {
      method: 'POST',
      data: { reason: closeReason.value }
    })
    await read(id, false)
  })
}
function save() {
  return run(async () => {
    const id = conversation.value.id
    await request(base + '/' + encodeURIComponent(id) + '/inquiry', { method: 'PATCH', data: draft.value })
    await read(id, true)
    uni.showToast({ title: '需求已保存' })
  })
}
function openOrder() {
  uni.navigateTo({ url: '/pages/orders/detail?id=' + encodeURIComponent(conversation.value.linkedOrder.id) })
}
let pollTimer
let refreshing = false
function stopPolling() {
  clearInterval(pollTimer)
  active = false
}
async function poll() {
  if (!active || busy.value || refreshing || !conversation.value) return
  const id = conversation.value.id, version = conversation.value, owner = getSessionAccountId()
  refreshing = true
  try {
    const result = await request(base + '/' + encodeURIComponent(id))
    if (active && !busy.value && conversation.value === version && owner === getSessionAccountId()) conversation.value = result
  } catch (cause) {
    if (active && owner === getSessionAccountId() && cause.statusCode === 403) { reset(); error.value = cause.message }
  } finally { refreshing = false }
}
onShow(() => {
  clearInterval(pollTimer)
  active = true
  pollTimer = setInterval(poll, 8000)
  const next = getSessionAccountId()
  if (next !== actor) {
    reset()
    actor = next
  }
  if (conversation.value) refresh()
  else load(1)
})
onHide(stopPolling)
onUnload(stopPolling)
</script>

<style scoped>
.reception-fields,
.close-actions,
.reception-message {
  display: grid;
  gap: 12rpx;
  overflow-wrap: anywhere;
}

.reception-toolbar,
.reception-actions,
.conversation-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12rpx;
}

.filter-pickers { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12rpx; }

.reception-toolbar { margin-bottom: 24rpx; }
.reception-toolbar .action { flex: 1 1 200rpx; }
.reception-actions { margin-top: 12rpx; }
.conversation-heading { justify-content: space-between; }
.conversation-heading .section-title { margin-bottom: 0; }

.direction-b-screen .action-mini {
  min-height: 64rpx;
  font-size: var(--dd-mobile-support);
}

.direction-b-screen .reception-message {
  max-width: 90%;
}

.direction-b-screen .message-outbound {
  margin-left: auto;
  background: var(--dd-teal-50);
  border-color: var(--dd-teal-100);
}

.message-content { white-space: pre-wrap; }

.close-actions {
  margin-top: 8rpx;
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line);
}

.reception-fields label { display: block; }
.reception-fields label input,
.reception-fields label textarea { margin-top: 8rpx; }

input,
textarea,
picker > view {
  box-sizing: border-box;
  width: 100%;
  min-height: 96rpx;
  padding: 16rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

picker > view {
  display: flex;
  align-items: center;
  color: var(--dd-nav);
}

textarea { min-height: 160rpx; }
</style>
