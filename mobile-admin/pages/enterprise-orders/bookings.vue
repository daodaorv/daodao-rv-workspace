<template>
  <view class="screen direction-b-screen">
    <view v-if="error" class="error" role="alert">
      {{ error }}
      <button v-if="refreshRequired" class="action" :disabled="busy" @tap="reloadCurrent">刷新需求</button>
    </view>
    <template v-if="!draft">
      <view class="card">
        <input v-model="keyword" maxlength="80" placeholder="需求编号、企业或联系人" @confirm="refresh(1)" />
        <picker :range="statusOptions" range-key="label" @change="filter = statusOptions[Number($event.detail.value)].code; refresh(1)"><view>状态：{{ label(statusOptions, filter) }}</view></picker>
        <view class="toolbar">
          <button class="action" :disabled="busy" @tap="createDraft">录入企业需求</button>
          <button class="action action-primary" :disabled="busy" @tap="refresh(1)">查询</button>
        </view>
      </view>
      <view v-if="loaded && !rows.length">暂无匹配的企业需求</view>
      <view v-for="row in rows" :key="row.id" class="card">
        <view class="section-title">{{ row.companyName }} · {{ row.statusText }}</view>
        <view>{{ row.requestNo }} · {{ label(scenarios, row.businessScenario) }}</view>
        <view>{{ row.vehicleCount }} 辆 · {{ row.attendeeCount }} 人 · {{ time(row.startTime) }} 至 {{ time(row.endTime) }}</view>
        <view>取车：{{ row.pickupStoreName || '待安排' }} · 还车：{{ row.returnStoreName || '待安排' }}</view>
        <view>{{ row.contactName }} · {{ row.contactPhone }}</view>
        <view v-for="item in row.readinessSummary?.items || []" :key="item.code">{{ item.label || readinessLabels[item.code] }}：{{ item.statusText }}</view>
        <view v-if="row.reviewRemark">审核备注：{{ row.reviewRemark }}</view>
        <view v-if="conversionBlocker(row)" class="blocker">{{ conversionBlocker(row) }}</view>
        <view class="toolbar">
          <button class="action" v-if="canReview(row)" :disabled="busy" @tap="editDraft(row)">审核与准备状态</button>
          <button v-if="row.status === 'approved'" class="action action-primary" :disabled="busy || !!conversionBlocker(row)" @tap="convert(row)">生成企业订单</button>
          <button v-if="row.status === 'converted'" class="action" :disabled="busy" @tap="openMasterOrders">查看企业主订单</button>
        </view>
      </view>
      <view v-if="pages > 1" class="toolbar">
        <button class="action" :disabled="busy || page <= 1" @tap="refresh(page - 1)">上一页</button>
        <text>第 {{ page }} / {{ pages }} 页</text>
        <button class="action" :disabled="busy || page >= pages" @tap="refresh(page + 1)">下一页</button>
      </view>
    </template>
    <view v-else class="card">
      <button class="action return-action" :disabled="busy" @tap="draft = null; error = ''">返回需求列表</button>
      <template v-if="draft.mode === 'create'">
        <input v-model="draft.companyName" maxlength="120" placeholder="企业名称" />
        <input v-model="draft.contactName" maxlength="60" placeholder="联系人姓名" />
        <input v-model="draft.contactPhone" type="number" maxlength="11" placeholder="联系人手机号（须已注册）" />
        <input v-model="draft.contactEmail" maxlength="120" placeholder="联系邮箱（选填）" />
        <picker :range="scenarios" range-key="label" @change="draft.businessScenario = scenarios[Number($event.detail.value)].code"><view>业务场景：{{ label(scenarios, draft.businessScenario) }}</view></picker>
        <input v-model="draft.vehicleCount" type="number" maxlength="3" placeholder="需求车辆数" />
        <input v-model="draft.attendeeCount" type="number" maxlength="4" placeholder="参与人数" />
        <view v-for="field in schedule" :key="field.key" class="toolbar">
          <text>{{ field.label }}</text>
          <picker mode="date" @change="draft[field.key + 'Date'] = $event.detail.value"><view>{{ draft[field.key + 'Date'] || '选择日期' }}</view></picker>
          <picker mode="time" @change="draft[field.key + 'Time'] = $event.detail.value"><view>{{ draft[field.key + 'Time'] || '选择时间' }}</view></picker>
        </view>
        <picker v-for="field in storeFields" :key="field.key" :range="storeChoices" range-key="name" @change="draft[field.key] = storeChoices[Number($event.detail.value)].id"><view>{{ field.label }}：{{ storeChoices.find(item => item.id === draft[field.key])?.name || '待安排' }}</view></picker>
        <input v-model="draft.pickupCity" maxlength="60" placeholder="取车城市（选填）" />
        <input v-model="draft.budgetAmount" type="digit" placeholder="预算金额（元，选填）" />
        <textarea v-model="draft.itinerary" maxlength="1000" placeholder="行程或用车安排（选填）" />
        <view v-for="field in requirements" :key="field.key" class="toolbar"><text>{{ field.label }}</text><switch :checked="draft[field.key]" @change="draft[field.key] = $event.detail.value" /></view>
        <picker :range="settlementMethods" range-key="label" @change="draft.settlementMethod = settlementMethods[Number($event.detail.value)].code"><view>结算方式：{{ label(settlementMethods, draft.settlementMethod) }}</view></picker>
      </template>
      <template v-else>
        <view>{{ draft.row.companyName }} · {{ draft.row.requestNo }}</view>
        <picker v-if="['pending','reviewing'].includes(draft.row.status)" :range="reviewOptions" range-key="label" @change="draft.status = reviewOptions[Number($event.detail.value)].code"><view>审核状态：{{ label(reviewOptions, draft.status) }}</view></picker>
        <picker v-for="field in readinessFields.filter(field => field.code === 'contract' ? draft.row.contractRequired : field.code === 'credit' ? draft.row.creditRequired : true)" :key="field.key" :range="readinessChoices(field.code, draft.row)" range-key="label" @change="draft[field.key] = readinessChoices(field.code, draft.row)[Number($event.detail.value)].code"><view>{{ field.label }}：{{ label(readinessChoices(field.code, draft.row), draft[field.key], draft.row.readinessSummary?.items?.find(item => item.code === field.code)?.statusText) }}</view></picker>
        <textarea v-model="draft.reviewRemark" maxlength="1000" placeholder="审核备注（必填）" />
      </template>
      <textarea v-model="draft.riskNotes" maxlength="1000" placeholder="风险备注（选填）" />
      <button class="action action-primary" :loading="busy" :disabled="busy || (draft.mode === 'review' && refreshRequired)" @tap="save">{{ draft.mode === 'create' ? '保存企业需求' : '保存审核结果' }}</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { convertEnterpriseBooking } from '../../utils/enterprise-orders.js'
const base = '/ops/v1/enterprise-bookings'
function conversionBlocker(row) {
  if (row.status !== 'approved') return ''
  const pending = []
  if (row.contractRequired && row.contractStatus !== 'signed') pending.push('企业合同签署')
  if (row.creditRequired && row.creditStatus !== 'approved') pending.push('企业授信批准')
  return pending.length ? '转单前须完成' + pending.join('、') : ''
}
const options = values => Object.entries(values).map(([code, label]) => ({ code, label }))
const statusOptions = options({ all: '全部', pending: '待处理', reviewing: '审核中', approved: '已通过', rejected: '已驳回', converted: '已转单', cancelled: '已取消' })
const scenarios = options({ enterprise_rental: '企业租赁', team_building: '团队建设', event_support: '活动保障', long_term_contract: '长期合作' })
const reviewOptions = options({ none: '保持原状态', reviewing: '审核中', approved: '通过', rejected: '驳回', cancelled: '取消需求' })
const readiness = options({ not_required: '不需要', pending: '待准备', ready: '已准备', blocked: '待处理问题' })
function canReview(row) {
  return ['pending', 'reviewing', 'approved'].includes(row.status)
}
function readinessChoices(code, row) {
  if (code !== 'contract' && code !== 'credit') return readiness
  const choices = code === 'contract' ? options({ signed: '已签署' }) : options({ approved: '已通过' })
  if (row.status === 'approved' && row[code + 'Required'] && row[code + 'Status'] === choices[0].code) {
    choices.push({ code: 'blocked', label: '更正为受阻' })
  }
  return choices
}
const settlementMethods = options({ offline_bank_transfer: '对公转账', platform_balance: '平台余额', monthly_settlement: '月结' })
const readinessLabels = { contract: '合同', invoice: '发票', credit: '授信', settlement: '结算' }
const readinessFields = Object.keys(readinessLabels).map(code => ({ code, key: code + 'Status', label: readinessLabels[code] }))
const schedule = [{ key: 'start', label: '开始' }, { key: 'end', label: '结束' }]
const storeFields = [{ key: 'pickupStoreId', label: '取车门店' }, { key: 'returnStoreId', label: '还车门店' }]
const requirements = [{ key: 'contractRequired', label: '需要合同' }, { key: 'invoiceRequired', label: '需要发票' }, { key: 'creditRequired', label: '需要授信' }]
const label = (items, code, fallback) => items.find(item => item.code === code)?.label || fallback || '待核查'
const time = value => new Date(Date.parse(value) + 8 * 3600000).toISOString().slice(0, 16).replace('T', ' ')
const rows = ref([]), stores = ref([]), draft = ref(null)
const keyword = ref(''), filter = ref('all'), page = ref(1), pages = ref(0)
const busy = ref(false), loaded = ref(false), error = ref('')
const refreshRequired = ref(false)
const storeChoices = computed(() => [{ id: '', name: '待安排' }, ...stores.value])
let owner = '', revision = 0
function clearPrivateData() {
  rows.value = []; stores.value = []; draft.value = null
  keyword.value = ''; filter.value = 'all'; page.value = 1; pages.value = 0; loaded.value = false
  refreshRequired.value = false
}

async function run(operation) {
  if (busy.value || !requireSession() || !owner || owner !== getSessionAccountId()) return
  const current = revision
  const active = () => current === revision && owner === getSessionAccountId()
  busy.value = true
  error.value = ''
  try { await operation(active) }
  catch (cause) {
    if (!active()) return
    if ([401, 403].includes(cause.statusCode)) clearPrivateData()
    const messages = {
      400: '提交资料有误，请核对后重试',
      403: '您无权管理企业用车需求',
      404: '企业用车需求已不存在，请刷新列表',
      409: '企业需求或订单状态已变化，请刷新后重新核对'
    }
    refreshRequired.value = [404, 409].includes(cause.statusCode)
    error.value = [403, 404, 409].includes(cause.statusCode) ? messages[cause.statusCode] : (cause.message || messages[cause.statusCode] || '操作失败，请重试')
  }
  finally { if (active()) busy.value = false }
}
async function load(next, active) {
  loaded.value = false
  rows.value = []
  const result = await request(`${base}?page=${next}&pageSize=20&status=${encodeURIComponent(filter.value)}&keyword=${encodeURIComponent(keyword.value.trim())}`)
  if (!active()) return
  rows.value = result.requests
  page.value = result.pagination.current
  pages.value = result.pagination.pages
  loaded.value = true
  if (!draft.value) refreshRequired.value = false
}
const refresh = next => run(active => load(next, active))
function reloadCurrent() {
  draft.value = null
  refreshRequired.value = false
  return refresh(page.value)
}
function createDraft() {
  return run(async active => {
    const result = await request(base + '/stores')
    if (!active()) return
    stores.value = result
    draft.value = { mode: 'create', companyName: '', contactName: '', contactPhone: '', contactEmail: '', businessScenario: 'enterprise_rental', vehicleCount: '', attendeeCount: '', startDate: '', startTime: '', endDate: '', endTime: '', pickupStoreId: '', returnStoreId: '', pickupCity: '', budgetAmount: '', itinerary: '', contractRequired: true, invoiceRequired: true, creditRequired: false, settlementMethod: 'offline_bank_transfer', riskNotes: '' }
  })
}
function editDraft(row) {
  if (refreshRequired.value || owner !== getSessionAccountId() || !rows.value.includes(row) || !canReview(row)) return
  error.value = ''
  draft.value = { mode: 'review', row, status: 'none', reviewRemark: row.reviewRemark, riskNotes: row.riskNotes, ...Object.fromEntries(readinessFields.map(({ key }) => [key, row[key]])) }
}
function createPayload(form) {
  const { mode: _mode, startDate, startTime, endDate, endTime, budgetAmount, ...data } = form
  if (!data.companyName.trim() || !data.contactName.trim() || !/^1[3-9]\d{9}$/.test(data.contactPhone)) throw new Error('请填写企业名称、联系人及已注册手机号')
  if (!startDate || !startTime || !endDate || !endTime) throw new Error('请选择完整的起止时间')
  Object.assign(data, { startTime: `${startDate}T${startTime}:00+08:00`, endTime: `${endDate}T${endTime}:00+08:00` })
  if (Date.parse(data.endTime) <= Date.parse(data.startTime)) throw new Error('结束时间应晚于开始时间')
  if (budgetAmount) data.budgetAmount = Number(budgetAmount)
  for (const key of ['contactEmail', 'pickupStoreId', 'returnStoreId']) if (!data[key]) delete data[key]
  return data
}
function save() {
  return run(async active => {
    const form = draft.value
    if (!form || (form.mode === 'review' && refreshRequired.value)) return
    if (form.mode === 'create') {
      await request(base, { method: 'POST', data: createPayload(form) })
    } else {
      if (!canReview(form.row)) return
      const reviewRemark = String(form.reviewRemark ?? '').trim()
      if (!reviewRemark) throw new Error('请填写审核备注')
      if (!form.row.updatedAt) throw new Error('请刷新企业需求后再提交')
      const data = { expectedUpdatedAt: form.row.updatedAt, reviewRemark, riskNotes: form.riskNotes }
      for (const { key, code } of readinessFields) {
        if (form[key] !== form.row[key] && readinessChoices(code, form.row).some(item => item.code === form[key])) data[key] = form[key]
      }
      const correcting = data.contractStatus === 'blocked' || data.creditStatus === 'blocked'
      if (!correcting && form.status !== 'none') data.status = form.status
      try {
        await request(`${base}/${encodeURIComponent(form.row.id)}`, { method: 'PATCH', data })
      } catch (cause) {
        if (!correcting || cause.statusCode !== 409) throw cause
        if (!active()) return
        draft.value = null
        await load(page.value, active)
        if (active()) error.value = '企业需求状态已变化，请重新核对'
        return
      }
    }
    if (!active()) return
    draft.value = null
    uni.showToast({ title: '企业需求已保存', icon: 'success' })
    await load(1, active)
  })
}
function convert(row) {
  return run(async active => {
    if (refreshRequired.value || !rows.value.includes(row) || row.status !== 'approved' || conversionBlocker(row)) return
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认生成企业订单', content: `${row.companyName} · ${row.vehicleCount} 辆`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed || !active()) return
    const result = await convertEnterpriseBooking(row.id)
    if (!active()) return
    if (!result?.masterOrderId) throw new Error('转单结果缺少订单编号，请刷新后核对')
    uni.navigateTo({ url: `/pages/enterprise-orders/platform?id=${encodeURIComponent(result.masterOrderId)}` })
  })
}
function openMasterOrders() {
  if (owner === getSessionAccountId()) uni.navigateTo({ url: '/pages/enterprise-orders/platform' })
}
onShow(() => {
  const account = getSessionAccountId()
  if (owner !== account) {
    revision++; clearPrivateData(); busy.value = false; error.value = ''; owner = account
  }
  return refresh(1)
})
onUnload(() => { revision++ })
</script>

<style scoped>
.toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 12rpx; margin-top: 16rpx; }
.direction-b-screen .return-action { margin-bottom: 24rpx; }
input, picker, textarea {
  box-sizing: border-box;
  min-height: 96rpx;
  margin: 12rpx 0;
  padding: 20rpx;
  border: 1rpx solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}
input:focus, textarea:focus { border-color: var(--dd-action-primary); }
textarea { width: 100%; height: 144rpx; }
.blocker { color: var(--dd-warning); }
.error { margin-bottom: 16rpx; }
</style>
