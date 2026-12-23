<template>
  <view class="screen direction-b-screen operation-screen">
    <view class="operation-actions mall-tabs">
      <button class="action" size="mini" :class="{ 'tab-current': tab === 'mandates' }" :disabled="busy" @tap="openTab('mandates')">寄售委托</button>
      <button class="action" id="mall-sell-applications" size="mini" :class="{ 'tab-current': tab === 'applications' }" :disabled="busy" @tap="openTab('applications')">卖车申请</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="!busy && !error && !items.length" class="card support">暂无{{ tab === 'mandates' ? '寄售委托' : '卖车申请' }}</view>
    <view v-for="row in items" :key="row.id" class="card">
      <view class="operation-actions">
        <text class="section-title">{{ row.brandModelText || (tab === 'mandates' ? '寄售委托' : '卖车申请') }}</text>
        <text class="status-pill">{{ statusLabels[row.status] || '待核查' }}</text>
      </view>
      <view class="support">编号 {{ row.id }}</view>
      <template v-if="tab === 'mandates'">
        <button v-if="acceptanceEnabled" class="action" size="mini" @tap="openIntake(row)">办理实车入场</button><view v-if="row.evaluation?.findings">车况评估 · {{ row.evaluation.findings }}</view>
        <MallMandateActions :mandate="row" :permissions="permissions" :primary="activeForm === 'mandate:' + row.id" @activate="activeForm = 'mandate:' + row.id" @saved="reload" />
        <MallSettlementActions :mandate="row" :permissions="permissions" :primary="activeForm === 'settlement:' + row.id" @activate="activeForm = 'settlement:' + row.id" @saved="reload" />
      </template>
      <template v-else-if="row.status === 'submitted' && permissions.includes('mall.consignments.manage')">
        <button class="action" v-if="selected !== row.id" size="mini" :disabled="busy" @tap="selectApplication(row)">建立寄售委托</button>
        <view v-else>
          <textarea v-model="reason" maxlength="300" placeholder="填写转为寄售委托的原因" />
          <view class="operation-actions">
            <button class="action" size="mini" :disabled="busy" @tap="selected = ''">取消</button>
            <button class="action action-primary" id="confirm-consignment" size="mini" :disabled="busy || !reason.trim()" @tap="convert(row)">确认建立委托</button>
          </view>
        </view>
      </template>
    </view>
    <button class="action" v-if="items.length < total" :disabled="busy" @tap="load(page + 1)">加载更多</button>
  </view>
</template>

<script setup>
const acceptanceEnabled = import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED === 'true'
function openIntake(row){uni.navigateTo({url:'/pages/vehicles/acceptance?scene=consignment&sourceId='+encodeURIComponent(row.id)+'&storeId='+encodeURIComponent(row.storeId || '')+'&vehicleId='+encodeURIComponent(row.vehicleId || '')})}
import { computed, ref } from 'vue'
import { onShow, onUnload } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import MallMandateActions from '../../components/MallMandateActions.vue'
import MallSettlementActions from '../../components/MallSettlementActions.vue'

const { identity } = useStaffIdentity()
const permissions = computed(() => identity.value?.permissions || [])
const statusLabels = { submitted: '已提交', reviewing: '审核中', evaluating: '评估中', pending_authorization: '待授权', authorized: '已授权', vehicle_linked: '已关联车辆', listed: '已上架', sold: '已售出', settlement_pending: '结算中', settled: '已结算', rejected: '已驳回', cancelled: '已取消' }
const tab = ref('mandates')
const endpoint = computed(() => '/ops/v1/mall/' + (tab.value === 'mandates' ? 'consignment-mandates' : 'sell-applications'))
const items = ref([])
const total = ref(0)
const page = ref(1)
const selected = ref('')
const activeForm = ref('')
const reason = ref('')
const busy = ref(false)
const error = ref('')
let actor = '', revision = 0

function clearRows() {
  items.value = []; total.value = 0; page.value = 1; selected.value = ''; reason.value = ''
  activeForm.value = ''
}

async function run(action) {
  if (busy.value || !requireSession() || !actor || actor !== getSessionAccountId()) return
  const version = revision
  const current = () => version === revision && actor === getSessionAccountId()
  busy.value = true
  error.value = ''
  try { await action(current) } catch (cause) {
    if (!current()) return
    if ([401, 403].includes(cause.statusCode)) clearRows()
    error.value = cause.message || '寄售业务读取或办理失败，请重试'
  } finally { if (current()) busy.value = false }
}
async function read(next, current) {
  const data = await request(endpoint.value, { data: { page: next, pageSize: 20 } })
  if (!current()) return
  items.value = next === 1 ? data.items : [...items.value, ...data.items]
  page.value = next
  total.value = data.total
}
function load(next) { return run(current => read(next, current)) }
function reload() { return load(1) }
function openTab(value) {
  if (busy.value) return
  selected.value = ''
  activeForm.value = ''
  items.value = []
  total.value = 0
  tab.value = value
  reload()
}
function selectApplication(row) {
  selected.value = row.id
  reason.value = ''
}
function convert(row) {
  return run(async current => {
    if (tab.value !== 'applications' || selected.value !== row.id || !reason.value.trim() || !permissions.value.includes('mall.consignments.manage')) return
    await request(endpoint.value + '/' + encodeURIComponent(row.id) + '/consignment-mandate', { method: 'POST', data: { reason: reason.value.trim() } })
    if (!current()) return
    clearRows()
    tab.value = 'mandates'
    uni.showToast({ title: '已建立寄售委托', icon: 'success' })
    await read(1, current)
  })
}
onShow(() => {
  const loggedIn = getSessionAccountId()
  if (actor !== loggedIn) {
    revision++
    actor = loggedIn
    busy.value = false
    tab.value = 'mandates'
    clearRows()
  }
  return reload()
})
onUnload(() => { revision++; clearRows() })
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>

<style scoped>
.mall-tabs .tab-current {
  color: var(--dd-nav);
  border-color: var(--dd-nav);
  background: var(--dd-teal-100);
}
</style>
