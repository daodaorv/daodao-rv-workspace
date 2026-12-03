<template>
  <view class="card operation-panel">
    <picker :range="tabs" range-key="label" :value="index" @change="select"><view>查询内容：{{ selected.label }}</view></picker>
    <input v-model.trim="keyword" :placeholder="selected.path === 'user-entitlements' ? '请输入会员账号、手机号或昵称' : '输入单号、姓名或手机号'" />
    <picker v-if="selected.filters" :range="selected.filters" range-key="label" :value="filter" @change="filter = Number($event.detail.value)"><view>筛选：{{ selected.filters[filter].label }}</view></picker>
    <button class="action" :class="{ 'action-primary': !action }" size="mini" @tap="load(1)">查询</button>
    <view v-if="error" class="error">{{ error }}</view><view v-else-if="busy">正在查询</view><view v-else-if="searched && !rows.length">暂无符合条件的记录</view>
    <view v-if="account">会员：{{ account.nickname }} · {{ account.phone }}</view>
    <view v-if="account && !action" class="operation-actions">
      <button class="action" v-if="permissions.includes('membership.packages.manage')" size="mini" @tap="begin('grant', { account })">发放会员套餐</button>
      <button class="action" v-if="permissions.includes('membership.growth.adjust')" size="mini" @tap="begin('adjust', { account })">调整成长值</button>
    </view>
    <MembershipAction v-if="action" :key="action.code + (target.id || target.account?.id)" :action="action" :row="target" @cancel="action = null" @saved="refreshAfterAction" />
    <view v-for="row in rows" :key="row.id" class="card">
      <view v-if="row.account">{{ row.account.nickname }} · {{ row.account.phone }}</view>
      <template v-if="selected.path === 'orders'"><view>{{ row.orderNo }} · {{ row.statusText }}</view><view>{{ row.package?.name }} · {{ row.orderTypeText }} · ¥{{ row.amount }}</view></template>
      <template v-else-if="selected.path === 'refunds'"><view>{{ row.refundNo }} · {{ row.statusText }}</view><view>订单 {{ row.orderNo }} · ¥{{ Number(row.amount).toFixed(2) }}</view><view>原因：{{ row.reason }}</view></template>
      <template v-else-if="selected.path === 'growth-ledgers'"><view>成长值变动：{{ row.points }} · 变动后：{{ row.balanceAfter }}</view><view>{{ row.reason }}</view></template>
      <template v-else><view>{{ row.benefitName }} · {{ entitlementStatus[row.status] || '状态待核对' }}</view><view>可用 {{ row.remainingQuantity }} · 已用 {{ row.usedQuantity }} · 预留 {{ row.reservedQuantity }}</view></template>
      <view v-if="!action" class="operation-actions"><button class="action" v-for="code in actionsFor(row)" :key="code" size="mini" @tap="begin(code, row)">{{ actions[code].label }}</button></view>
    </view>
    <button class="action" v-if="page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">加载更多</button>
  </view>
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { getSessionAccountId, request } from '../utils/api.js'
import MembershipAction from './MembershipAction.vue'
const props = defineProps({ permissions: { type: Array, required: true } })
const options = entries => Object.entries(entries).map(([value,label]) => ({value,label}))
const entitlementStatus = { active: '可用', frozen: '冻结', expired: '已过期', revoked: '已撤销', consumed: '已用完' }
const actions = {
  refund: { label: '申请退款', permission: 'membership.refunds.create', number: '退款金额（元）' },
  approve: { label: '同意退款', permission: 'membership.refunds.review' }, reject: { label: '驳回退款', permission: 'membership.refunds.review' },
  consume: { label: '核销权益', permission: 'membership.entitlements.consume', number: '核销数量' }, freeze: { label: '冻结权益', permission: 'membership.entitlements.freeze' }, revoke: { label: '撤销权益', permission: 'membership.entitlements.revoke' },
  grant: { label: '发放会员套餐' }, adjust: { label: '调整成长值', permission: 'membership.growth.adjust', number: '调整分值（可为负数）' },
}
const action = ref(null), target = ref({})
function begin(code, row) { target.value = row; action.value = { code, ...actions[code] } }
function refreshAfterAction() { action.value = null; load(1) }
function actionsFor(row) {
  let codes = []
  if (selected.value.key === 'orders' && ['active','paid'].includes(row.status)) codes = ['refund']
  if (selected.value.key === 'refunds' && row.status === 'pending') codes = ['approve','reject']
  if (selected.value.key === 'ledgers') codes = ['adjust']
  if (selected.value.key === 'entitlements') codes = row.status === 'active' ? ['consume','freeze','revoke'] : row.status === 'frozen' ? ['revoke'] : []
  return codes.filter(code => props.permissions.includes(actions[code].permission))
}
const tabs = computed(() => [
  { path: 'orders', key: 'orders', label: '会员订单', filters: options({ '': '全部状态', pending: '待支付', paid: '已支付', active: '已生效', refunded: '已退款', closed: '已关闭' }) },
  { path: 'refunds', key: 'refunds', label: '会员退款', filters: options({ '': '全部状态', pending: '待审核', approved: '已通过', rejected: '已拒绝', processing: '处理中', succeeded: '已退款', abnormal: '异常', closed: '已关闭' }) },
  { path: 'growth-ledgers', key: 'ledgers', label: '成长值流水', filters: options({ '': '全部类型', purchase_reward: '购买奖励', refund_reversal: '退款扣回', manual_adjust: '后台调整' }) },
  ...(props.permissions.includes('membership.entitlements.view') ? [{ path: 'user-entitlements', key: 'entitlements', label: '会员持有权益' }] : [])
])
const index = ref(0), filter = ref(0), keyword = ref(''), selected = computed(() => tabs.value[index.value] || tabs.value[0])
const rows = ref([]), account = ref(null), busy = ref(false), searched = ref(false), error = ref(''), page = ref(0), pages = ref(0)
let version = 0, applied = {}
function select(event) { action.value = null; index.value = Number(event.detail.value) }
watch(selected, () => { version++; filter.value = 0; keyword.value = ''; rows.value = []; account.value = null; page.value = 0; pages.value = 0; busy.value = false; searched.value = false; error.value = '' })
async function load(next) {
  const current = ++version, actor = getSessionAccountId(), tab = selected.value
  if (next === 1) {
    action.value = null
    rows.value = []; account.value = null; page.value = 0; pages.value = 0; searched.value = false
    const value = tab.filters?.[filter.value]?.value
    applied = { keyword: keyword.value || undefined, ...(value ? { [tab.path === 'growth-ledgers' ? 'eventType' : 'status']: value } : {}) }
  }
  if (tab.key === 'entitlements' && !applied.keyword) { error.value = '请输入会员账号、手机号或昵称'; busy.value = false; return }
  busy.value = true; error.value = ''
  try {
    const result = await request('/ops/v1/membership/' + tab.path, { data: { ...applied, page: next, pageSize: 20 } })
    if (version !== current || getSessionAccountId() !== actor) return
    rows.value.push(...result[tab.key]); account.value = result.account || null; page.value = next; pages.value = result.pagination?.pages || 0; searched.value = true
  } catch (cause) { if (version === current) error.value = cause.message }
  finally { if (version === current) busy.value = false }
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>
