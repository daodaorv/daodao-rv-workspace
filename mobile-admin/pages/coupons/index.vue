<template>
  <view class="screen direction-b-screen operation-screen">
    <form class="card" @submit="load(1)">
      <input v-model.trim="keyword" placeholder="优惠券名称或编号" /><input v-model.trim="category" placeholder="品类编码" />
      <picker :range="statuses" range-key="label" :value="statusIndex" @change="statusIndex = Number($event.detail.value)"><view>状态：{{ statuses[statusIndex].label }}</view></picker>
      <view class="operation-actions">
        <button class="action" size="mini" form-type="submit" :disabled="busy">查询</button>
        <button class="action" :class="{ 'action-primary': !creating }" v-if="canManage" size="mini" :disabled="busy" @tap="creating = !creating">{{ creating ? '收起新建表单' : '新增优惠券' }}</button>
      </view>
    </form>
    <CouponDraft v-if="creating && canManage" @saved="created" @cancel="creating = false" />
    <view v-if="error" class="error">{{ error }}</view><view v-if="busy">正在处理</view>
    <view v-else-if="!error && !rows.length">暂无符合条件的优惠券</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.name }} · <text class="status-pill">{{ row.statusText }}</text></view><view class="support">{{ row.categoryName }} · 已领取 {{ row.claimedCount }} 张</view>
      <button class="action" size="mini" :disabled="busy" @tap="toggle(row)">{{ selected === row.id ? '收起' : '详情与领用记录' }}</button>
      <template v-if="selected === row.id && summary">
        <view>适用范围：{{ row.scope }}</view><view>{{ row.description }}</view><view v-if="row.couponKind === 'daily_rental_day'">每张券抵扣一个租赁日</view><view v-else>面额 ¥{{ row.amount }} · 门槛 ¥{{ row.minAmount }}</view>
        <view>库存 {{ row.stock }} · 可用 {{ summary.claimStats.available }} · 已用 {{ summary.claimStats.used }} · 已过期 {{ summary.claimStats.expired }}</view>
        <view v-for="hint in summary.riskHints" :key="hint">{{ hint }}</view>
        <view class="support" v-for="claim in claims" :key="claim.id">{{ claim.account.nickname }} · {{ claimLabels[claim.status] || '暂不可用' }} · {{ time(claim.claimedAt) }}</view>
        <button class="action" v-if="claimPage < claimPages" size="mini" :disabled="busy" @tap="moreClaims(row)">更多领用记录</button>
        <input v-model="amount" type="digit" placeholder="试算订单金额（元）" /><input v-model.trim="product" placeholder="商品类型（选填）" /><input v-model.trim="account" placeholder="会员账号编号（选填）" />
        <button class="action" size="mini" :disabled="busy" @tap="preview(row)">优惠试算</button>
        <view v-if="result">{{ result.available ? '可使用' : '不可使用' }} · 优惠 ¥{{ result.discountAmount }} · 应付 ¥{{ result.payableAmount }}<view v-for="line in result.blockers.concat(result.explanations)" :key="line">{{ line }}</view></view>
        <template v-if="canManage"><input v-model.trim="reason" maxlength="200" placeholder="操作原因" />
          <button class="action" size="mini" :disabled="busy" @tap="act(row, 'copy')">复制为草稿</button>
          <button class="action" v-for="action in row.lifecycleActions" :key="action" size="mini" :disabled="busy" @tap="act(row, action)">{{ actions[action].label }}</button>
        </template>
      </template>
    </view>
    <button class="action" v-if="page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">更多优惠券</button>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import CouponDraft from '../../components/CouponDraft.vue'
const path = '/ops/v1/coupons'
const { identity } = useStaffIdentity()
const canManage = computed(() => identity.value?.isPlatform && identity.value.permissions.includes('coupon.templates.manage'))
const actions = { copy: { label: '复制为草稿' }, submit: { label: '提审', status: 'pending' }, publish: { label: '发布', status: 'active' }, pause: { label: '暂停', status: 'paused' }, archive: { label: '归档', status: 'archived' }, void: { label: '作废', status: 'voided' } }
const statuses = Object.entries({ '': '全部', draft: '草稿', pending: '待发布', active: '已发布', inactive: '已停用', paused: '已暂停', expired: '已过期', archived: '已归档', voided: '已作废' }).map(([code,label]) => ({ code,label }))
const claimLabels = { available: '可使用', used: '已使用', expired: '已过期', reserved: '已预留', unavailable: '不可使用' }
const rows = ref([]), claims = ref([]), page = ref(0), pages = ref(0), claimPage = ref(0), claimPages = ref(0)
const keyword = ref(''), category = ref(''), statusIndex = ref(0), selected = ref(''), summary = ref(null), result = ref(null), reason = ref('')
const product = ref(''), account = ref(''), amount = ref(''), creating = ref(false), busy = ref(false), error = ref('')
let version = 0, filters = {}
const time = value => new Date(Date.parse(value) + 28800000).toISOString().slice(0,16).replace('T',' ')
async function run(work) {
  const current = ++version
  error.value = ''; busy.value = true
  try { await work(() => version === current) } catch (cause) { if (version === current) error.value = cause.message }
  finally { if (version === current) busy.value = false }
}
function load(next) {
  if (next === 1) { selected.value = ''; rows.value = []; page.value = pages.value = 0; filters = { keyword: keyword.value || undefined, category: category.value || undefined, status: statuses[statusIndex.value].code || undefined } }
  if (!requireSession()) return
  return run(async current => { const data = await request(path, { data: { ...filters, page: next, pageSize: 20 } }); if (current()) { rows.value.push(...data.coupons); page.value = next; pages.value = data.pagination.pages } })
}
const base = row => path + '/' + encodeURIComponent(row.id)
function toggle(row) {
  if (selected.value === row.id) { selected.value = ''; return }
  selected.value = row.id; result.value = summary.value = null; claims.value = []; reason.value = product.value = account.value = amount.value = ''
  return run(async current => { const [stats,data] = await Promise.all([request(base(row) + '/operations'),request(base(row) + '/claims', { data: { page: 1, pageSize: 10 } })]); if (current()) { summary.value = stats; claims.value = data.claims; claimPage.value = 1; claimPages.value = data.pagination.pages } })
}
function moreClaims(row) { return run(async current => { const data = await request(base(row) + '/claims', { data: { page: claimPage.value + 1, pageSize: 10 } }); if (current()) { claims.value.push(...data.claims); claimPage.value++; claimPages.value = data.pagination.pages } }) }
function preview(row) { result.value = null; return run(async current => { const data = await request(base(row) + '/preview', { data: { orderAmount: amount.value || 0, productType: product.value || undefined, accountId: account.value || undefined } }); if (current()) result.value = data }) }
async function act(row, action) {
  const confirmed = await new Promise(resolve => uni.showModal({ title: '确认优惠券操作', content: `确定对「${row.name}」执行${actions[action].label}吗？`, success: res => resolve(res.confirm), fail: () => resolve(false) }))
  if (!confirmed || !canManage.value || busy.value || selected.value !== row.id) return
  await run(async current => { const copy = action === 'copy'; await request(base(row) + (copy ? '/copy' : '/status'), { method: copy ? 'POST' : 'PATCH', data: { reason: reason.value || undefined, ...(copy ? {} : { status: actions[action].status, previousStatus: row.status }) } }); if (current()) await load(1) })
}
function created() { creating.value = false; load(1) }
onShow(() => load(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
