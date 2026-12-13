<template>
  <view class="page screen direction-b-screen service-order-screen">
    <view class="card service-order-toolbar">
      <input
        class="service-order-field"
        v-model="keyword"
        maxlength="120"
        placeholder="工单号或关联单号"
        confirm-type="search"
        @confirm="search"
      />
      <picker :range="statuses" range-key="label" :value="statusIndex" @change="changeStatus"
        ><view class="service-order-field service-order-picker">状态：{{ statuses[statusIndex].label }}</view></picker
      >
      <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="search">查询工单</button>
      <button class="action" :class="creating || showPackages ? 'service-order-secondary' : 'action-primary'" size="mini" :disabled="busy" @tap="toggleCreate">
        {{ creating ? '收起发布表单' : '发布工单' }}
      </button>
      <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="togglePackages">
        {{ showPackages ? '收起套餐' : '固定整备套餐' }}
      </button>
      <ServiceCleaningPackages
        class="service-order-toolbar-panel"
        v-if="showPackages"
        :can-manage="identity?.isPlatform && identity.permissions.includes('fulfillment.dispatch')"
      />
      <ServiceDispatchCreate class="service-order-toolbar-panel" v-if="creating" @saved="created" />
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="!busy && !error && !rows.length">暂无符合条件的工单</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="service-order-title">{{ row.workOrderNo }} · {{ typeNames[row.serviceCode || row.serviceType] || '服务工单' }}</view>
      <view>{{ statusName(row.status) }} · 发布金额 ¥{{ yuan(row.publishedAmountCents) }}</view>
      <view v-if="row.sourceNo">关联单号：{{ row.sourceNo }}</view>
      <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="open(row)">
        {{ detail?.id === row.id ? '收起详情' : '查看与办理' }}
      </button>
      <view v-if="detail?.id === row.id" class="service-order-detail">
        <view
          >执行费 ¥{{ yuan(detail.executorAmountCents) }} · 平台服务费 ¥{{ yuan(detail.platformFeeCents) }} ·
          材料费 ¥{{ yuan(detail.materialAmountCents) }}</view
        >
        <view v-if="detail.requirementSnapshot?.copy">工作要求：{{ detail.requirementSnapshot.copy }}</view>
        <view v-if="detail.requirementSnapshot?.lastReworkNote" class="service-order-warning"
          >整改要求：{{ detail.requirementSnapshot.lastReworkNote }}</view
        >
        <view v-if="detail.requirementSnapshot?.cancelNote"
          >取消原因：{{ detail.requirementSnapshot.cancelNote }}</view
        >
        <view v-if="detail.executorSnapshot?.name">执行主体：{{ detail.executorSnapshot.name }}</view>
        <view v-for="operation in records" :key="operation.id" class="service-order-detail">
          <view>{{ operationLabels[operation.action] }} · {{ stamp(operation.createdAt) }}</view>
          <view>经办账号：{{ operation.actorId }}</view>
          <template v-if="operation.recording">
            <view>实际服务人员：{{ operation.recording.actualWorker }}</view>
            <view>完工结果：{{ operation.recording.result }}</view>
            <view v-if="operation.recording.serviceDocumentNo">服务单号：{{ operation.recording.serviceDocumentNo }}</view>
          </template>
          <view v-if="operation.reason">办理意见：{{ operation.reason }}</view>
        </view>
        <ServiceCompletionRecord v-if="canRecord(detail)" :key="detail.id" :order-id="detail.id" :partner="detail.executorSnapshot.subjectType === 'partner'" @saved="search" />
        <view v-for="task in detail.fulfillmentTasks" :key="task.id">履约任务：{{ task.taskNo }}</view>
        <view v-if="detail.incidentReport">异常单：{{ detail.incidentReport.reportNo }}</view>
        <view v-for="entry in detail.cooperationServiceOrders" :key="entry.id"
          >合作预约：{{ entry.serviceNo }}</view
        >
        <view v-for="entry in events" :key="entry.id"
          >{{ stamp(entry.createdAt) }} ·
          {{ entry.note || entry.completionSummary || '任务状态已更新' }}</view
        >
        <button
          v-for="(id, index) in detail.evidence || []"
          :key="id"
          class="action service-order-secondary"
          size="mini"
          :disabled="busy"
          @tap="preview(id)"
        >
          查看凭证 {{ index + 1 }}
        </button>
        <template v-if="['draft', 'published', 'returned_for_rework'].includes(detail.status)">
          <button class="action service-order-secondary" size="mini" :disabled="busy" @tap="chooseExecutor">选择执行主体</button>
          <ServiceDispatchChoice
            v-if="assigning"
            kind="executor"
            label="执行主体"
            prompt="请选择执行主体"
            :service-code="detail.serviceCode || detail.serviceType"
            :store-id="detail.storeId"
            @select="assign"
          />
        </template>
        <template v-if="!['completed', 'cancelled'].includes(detail.status)">
          <textarea class="service-order-field" v-model="note" maxlength="500" placeholder="填写验收意见、整改要求或取消原因" />
          <template v-if="detail.status === 'pending_acceptance'">
            <button class="action action-primary" size="mini" :disabled="busy" @tap="decide('approve')">验收通过</button>
            <button class="action service-order-secondary" size="mini" :disabled="busy || note.trim().length < 2" @tap="decide('return')">
              退回整改
            </button>
          </template>
          <button class="action service-order-danger" size="mini" :disabled="busy || note.trim().length < 2" @tap="decide('cancel')">
            取消工单
          </button>
        </template>
      </view>
    </view>
    <button v-if="rows.length < total" class="action service-order-secondary" :disabled="busy" @tap="loadNext">加载更多</button>
  </view>
</template>

<script setup>
import { ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import { downloadPhoto, getSessionAccountId, request, requireSession } from '../../utils/api.js'
import ServiceDispatchCreate from '../../components/ServiceDispatchCreate.vue'
import ServiceCompletionRecord from '../../components/ServiceCompletionRecord.vue'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import ServiceCleaningPackages from '../../components/ServiceCleaningPackages.vue'
import ServiceDispatchChoice from '../../components/ServiceDispatchChoice.vue'
const { identity } = useStaffIdentity()
function canRecord(order) {
  if (!identity.value?.hasStore || !['published', 'returned_for_rework'].includes(order.status) || order.assigneeId) return false
  const executor = order.executorSnapshot
  if (executor?.subjectType === 'partner') return identity.value.permissions.includes('fulfillment.partner.record')
  return executor?.subjectType === 'technician' && !executor.accountId && order.serviceType === 'repair' && identity.value.permissions.includes('fulfillment.repair.record')
}
const showPackages = ref(false)
const records = ref([])
const operationLabels = { 'service_work_order.proxy_complete': '门店代录完工', 'service_work_order.complete': '执行人提交完工', 'service_work_order.return': '退回整改', 'service_work_order.approve': '验收通过' }
const base = '/ops/v1/service-work-orders'
const typeNames = {
  cleaning: '整备清洁',
  repair: '维修',
  maintenance: '维保',
  inspection: '验车',
  parking: '停车服务',
  handover: '取还车服务'
}
const statusNames = {
  draft: '草稿',
  published: '待接单',
  accepted: '执行中',
  pending_acceptance: '待验收',
  completed: '已完成',
  returned_for_rework: '待整改',
  cancelled: '已取消'
}
const statuses = [
  { code: '', label: '全部' },
  ...Object.entries(statusNames).map(([code, label]) => ({ code, label }))
]
const statusName = (code) => statusNames[code] || '状态待核查'
const yuan = (cents) => (Number(cents) / 100).toFixed(2)
const stamp = (date) => (date ? new Date(date).toLocaleString('zh-CN') : '')
const rows = ref([]),
  total = ref(0),
  page = ref(1),
  keyword = ref(''),
  statusIndex = ref(0)
const filters = ref({}),
  detail = ref(null),
  events = ref([]),
  note = ref('')
const busy = ref(false),
  error = ref(''),
  creating = ref(false),
  assigning = ref(false)
function toggleCreate() {
  creating.value = !creating.value
  showPackages.value = false
}
function togglePackages() {
  showPackages.value = !showPackages.value
  creating.value = false
}
function closeDetail() {
  detail.value = null
  records.value = []
  events.value = []
  assigning.value = false
  note.value = ''
}
let revision = 0, owner = ''
function reset() {
  revision++; busy.value = false; closeDetail()
  creating.value = false; showPackages.value = false
  rows.value = []; total.value = 0; page.value = 1
}
async function run(fn) {
  if (busy.value || !requireSession() || !owner || owner !== getSessionAccountId()) return
  const version = revision
  const active = () => version === revision && owner === getSessionAccountId()
  busy.value = true
  error.value = ''
  try {
    await fn(active)
  } catch (cause) {
    if (!active()) return
    if ([401, 403].includes(cause.statusCode)) reset()
    error.value = cause.message || '工单办理失败，请重试'
  } finally {
    if (active()) busy.value = false
  }
}
async function fetchPage(next, active) {
  const data = await request(base, { data: { ...filters.value, page: next, pageSize: 20 } })
  if (!active()) return
  rows.value = next === 1 ? data.items : [...rows.value, ...data.items]
  total.value = data.total
  page.value = data.page
}
function search() {
  return run(async active => {
    closeDetail()
    rows.value = []
    total.value = 0
    const sourceNo = keyword.value.trim()
    filters.value = { status: statuses[statusIndex.value].code, ...(sourceNo ? { sourceNo } : {}) }
    await fetchPage(1, active)
  })
}
function changeStatus(e) {
  if (!busy.value) {
    statusIndex.value = Number(e.detail.value)
    search()
  }
}
function loadNext() {
  return run(active => fetchPage(page.value + 1, active))
}
function created() {
  creating.value = false
  search()
}
function open(row) {
  return run(async active => {
    const collapse = detail.value?.id === row.id
    closeDetail()
    if (collapse) return
    const data = await request(`${base}/${encodeURIComponent(row.id)}/timeline`)
    if (!active()) return
    detail.value = data.workOrder
    records.value = (data.operations || []).filter(operation => operationLabels[operation.action])
    events.value = data.events
  })
}
function chooseExecutor() {
  assigning.value = !assigning.value
}
async function confirm(title, content) {
  return new Promise((resolve) =>
    uni.showModal({ title, content, success: (res) => resolve(res.confirm), fail: () => resolve(false) })
  )
}
function assign(executor) {
  return run(async active => {
    if (!(await confirm('确认指派', `将工单 ${detail.value.workOrderNo} 指派给${executor.name}？`))) return
    if (active()) await submit('assign', { executorDirectoryId: executor.id }, active)
  })
}
async function submit(action, data, active) {
  await request(`${base}/${encodeURIComponent(detail.value.id)}/${action}`, { method: 'POST', data })
  if (!active()) return
  closeDetail()
  await fetchPage(1, active)
  if (active()) uni.showToast({ title: '办理成功', icon: 'success' })
}
function decide(action) {
  return run(async active => {
    const titles = { approve: '验收通过', return: '退回整改', cancel: '取消工单' }
    const reason = note.value.trim() || (action === 'approve' ? '服务工单验收通过' : '')
    if (reason.length < 2) throw new Error('请至少填写两个字的办理意见')
    const impact = action === 'approve' ? '通过后将生成执行主体应付款。' : ''
    if (await confirm(titles[action], `${detail.value.workOrderNo}：${reason}。${impact}`))
      if (active()) await submit(action, { note: reason }, active)
  })
}
function preview(id) {
  return run(async active => {
    const url = await downloadPhoto(
      `${base}/${encodeURIComponent(detail.value.id)}/evidence/${encodeURIComponent(id)}/content`,
      '工单凭证读取失败'
    )
    if (!active()) return
    const isImage = await new Promise((resolve) =>
      uni.getImageInfo({ src: url, success: () => resolve(true), fail: () => resolve(false) })
    )
    if (!active()) return
    if (isImage) uni.previewImage({ urls: [url] })
    else wx.previewMedia({ sources: [{ url, type: 'video' }] })
  })
}
onShow(() => {
  const account = getSessionAccountId()
  if (account !== owner) { keyword.value = ''; statusIndex.value = 0 }
  reset(); owner = account
  return search()
})
onUnload(reset)
</script>

<style scoped src="../../styles/service-work-orders-direction-b.css"></style>
