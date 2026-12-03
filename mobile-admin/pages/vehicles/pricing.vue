<template>
  <view class="screen direction-b-screen">
    <VehiclePricePreview v-if="page > 0" :editing-rule="!!draft" />
    <VehiclePriceMarkers v-if="page > 0" />
    <VehiclePriceHolidays v-if="page > 0 && !draft" :can-sync="identity?.permissions.includes('system.settings.manage')" @choose="holidayRule" />
    <picker :range="kinds" range-key="label" :value="selected" @change="changeKind"><view class="card">规则类型：{{ kinds[selected].label }}</view></picker>
    <picker v-if="page && !draft" :range="creationKinds" range-key="label" @change="newRule"><view class="card">新增价格规则 · 选择类型</view></picker>
    <form v-if="draft" class="card" @submit="saveRule">
      <view class="section-title">{{ draft.id ? '编辑' : '新增' }}{{ draft.kindLabel }}</view>
      <label>规则名称<input v-model="draft.name" maxlength="100" /></label>
      <VehiclePriceTargets v-if="draft.kind !== 'time_factor'" :kind="draft.kind" :targets="draft.targets" :names="draft.targetNames" @change="setTargets" />
      <template v-if="draft.kind !== 'city_factor'">
        <picker mode="date" :value="draft.startDate" @change="draft.startDate = $event.detail.value"><view>开始日期：{{ draft.startDate }}</view></picker>
        <picker mode="date" :start="draft.startDate" :value="draft.endDate" @change="draft.endDate = $event.detail.value"><view>结束日期：{{ draft.endDate }}</view></picker>
      </template>
      <label>{{ draft.coefficient ? '价格系数' : '金额（元）' }}<input v-model="draft.number" /></label>
      <label>调整说明<textarea v-model="draft.reason" maxlength="500" /></label>
      <label>启用规则<switch :checked="draft.active" @change="draft.active = $event.detail.value" /></label>
      <view v-if="draftError" class="error">{{ draftError }}</view>
      <button class="action action-primary" size="mini" form-type="submit" :disabled="saving">保存规则</button>
      <button class="action" size="mini" :disabled="saving" @tap="draft = null">取消</button>
    </form>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.name }} · {{ row.active ? '生效' : '停用' }}</view>
      <view>{{ row.kindLabel }}：{{ row.value }}</view>
      <view>{{ row.startDate || '不限起日' }} 至 {{ row.endDate || '不限止日' }}</view>
      <view v-for="target in row.targetNames" :key="target">{{ target }}</view>
      <view v-if="row.reason">说明：{{ row.reason }}</view>
      <button class="action" size="mini" :disabled="saving || !!draft" @tap="editRule(row)">编辑规则</button>
      <button class="action" size="mini" :disabled="saving" @tap="changeStatus(row)">{{ row.active ? '停用规则' : '启用规则' }}</button>
      <button class="action action-danger" size="mini" :disabled="saving" @tap="deleteRule(row)">删除规则</button>
    </view>
    <view v-if="error" class="error">{{ error }}<button class="action" size="mini" @tap="load(page + 1)">重新查询</button></view>
    <view v-else-if="loading">正在查询价格规则</view>
    <view v-else-if="!rows.length">暂无价格规则</view>
    <button class="action" v-else-if="page < pages" size="mini" @tap="load(page + 1)">加载更多规则</button>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import VehiclePricePreview from '../../components/VehiclePricePreview.vue'
import VehiclePriceMarkers from '../../components/VehiclePriceMarkers.vue'
import VehiclePriceTargets from '../../components/VehiclePriceTargets.vue'
import VehiclePriceHolidays from '../../components/VehiclePriceHolidays.vue'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { replaceTimeRange } from '../../utils/price-time-ranges.mjs'
import { onShow } from '@dcloudio/uni-app'
import { request, requireSession } from '../../utils/api.js'
const kinds = [{ code: '', label: '全部' }, { code: 'city_factor', label: '城市系数' }, { code: 'time_factor', label: '时段系数' }, { code: 'city_add', label: '城市附加价' }, { code: 'vehicle_add', label: '车辆附加价' }, { code: 'replacement', label: '特殊替换价' }]
const selected = ref(0)
const { identity } = useStaffIdentity()
const rows = ref([])
const loading = ref(false)
const saving = ref(false)
const draft = ref(null), draftError = ref('')
const error = ref('')
const page = ref(0)
const pages = ref(0)
let version = 0
const creationKinds = kinds.slice(1)
function newRule(event) {
  const type = creationKinds[Number(event.detail.value)]
  editRule({ kind: type.code, kindLabel: type.label, name: '', reason: '', targets: [], targetNames: [], active: true, factorBasisPoints: 10000, amountCents: 0, startDate: null, endDate: null })
}
function setTargets(targets, names) { draft.value.targets = targets; draft.value.targetNames = names }
function holidayRule(range) {
  editRule({ kind: 'time_factor', kindLabel: '假期时段系数', name: range.name, reason: `${range.name}手工调价参考`, targets: [], targetNames: [], active: true, factorBasisPoints: 10000, startDate: range.startDate, endDate: range.endDate, fromHoliday: true })
}
async function createTimeRule(rule) {
  const base = '/ops/v1/vehicle-price-strategy/rules'
  const existing = []
  let next = 1, pages = 1
  do {
    const result = await request(base, { data: { kind: 'time_factor', page: next++, pageSize: 100 } })
    existing.push(...result.items)
    pages = result.pagination.pages
  } while (next <= pages)
  if (draft.value?.fromHoliday && existing.some(old => old.active && old.startDate === rule.startDate && old.endDate === rule.endDate)) throw new Error('该假期已有时段系数，请编辑原规则')
  const batch = replaceTimeRange(existing, rule)
  if (batch.delete.length) {
    const confirmed = await new Promise(resolve => uni.showModal({ title: '确认调整时段', content: `与 ${batch.delete.length} 条已启用规则重叠。保存将保留重叠区间外的日期，新时段将立即用于报价。`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (!confirmed) return false
  }
  await request(base + '/batch', { method: 'POST', data: batch })
  return true
}
function editRule(row) {
  const coefficient = ['city_factor', 'time_factor'].includes(row.kind)
  draft.value = { ...row, coefficient, number: String(coefficient ? row.factorBasisPoints / 10000 : row.amountCents / 100) }
  draftError.value = ''
  uni.pageScrollTo({ scrollTop: 0 })
}
async function saveRule() {
  const item = draft.value
  if (!item || saving.value) return
  const value = Number(item.number)
  if (!item.name.trim() || !item.reason.trim()) { draftError.value = '请填写规则名称和调整说明'; return }
  if (item.kind !== 'time_factor' && !item.targets.length) { draftError.value = '至少需要一个适用对象'; return }
  if (item.kind !== 'city_factor' && (!item.startDate || !item.endDate || item.endDate < item.startDate)) { draftError.value = '请填写有效的起止日期'; return }
  const pattern = item.coefficient ? /^\d+(\.\d{1,4})?$/ : /^-?\d+(\.\d{1,2})?$/
  if (!pattern.test(item.number.trim()) || !Number.isFinite(value) || (item.coefficient && (value <= 0 || value > 5))) { draftError.value = '请输入有效的系数或金额'; return }
  if (item.kind === 'city_add' && (value < -700 || value > 200 || value % 100 !== 0)) { draftError.value = '城市车型调整须为负七百至正二百元的整百数'; return }
  if (item.kind === 'replacement' && (!Number.isInteger(value) || value % 100 !== 99)) { draftError.value = '特殊替换价须为以 99 结尾的整数元'; return }
  saving.value = true
  const rule = { kind: item.kind, name: item.name.trim(), startDate: item.startDate, endDate: item.endDate, targets: item.targets,
    factorBasisPoints: item.coefficient ? Math.round(value * 10000) : null, amountCents: item.coefficient ? null : Math.round(value * 100), active: item.active, reason: item.reason.trim() }
  try {
    if (item.id) {
      const previous = rows.value.find(row => row.id === item.id)?.targets || []
      const key = target => [target.cityId, target.storeId, target.brandModelProfileId, target.vehicleId].join('|')
      const before = new Set(previous.map(key)), after = new Set(item.targets.map(key))
      const added = [...after].filter(id => !before.has(id)).length, removed = [...before].filter(id => !after.has(id)).length
      if (added || removed) {
        const confirmed = await new Promise(resolve => uni.showModal({ title: '确认适用范围', content: `新增 ${added} 个对象，移除 ${removed} 个对象。确认保存？`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
        if (!confirmed) return
      }
    }
    if (item.id) await request('/ops/v1/vehicle-price-strategy/rules/' + encodeURIComponent(item.id), { method: 'PUT', data: { version: item.version, rule } })
    else if (item.kind === 'time_factor' && item.active) { if (!await createTimeRule(rule)) return }
    else await request('/ops/v1/vehicle-price-strategy/rules', { method: 'POST', data: rule })
    draft.value = null
    await load(1)
  } catch (cause) {
    if ([403, 409].includes(cause.statusCode)) { draft.value = null; await load(1); uni.showModal({ title: '规则未保存', content: cause.message, showCancel: false }) }
    else draftError.value = cause.message
  } finally { saving.value = false }
}
function confirmChange(row, action, operation) {
  uni.showModal({ title: action, content: `确认${action}「${row.name}」？`, success: async result => {
    if (!result.confirm || saving.value) return
    saving.value = true
    try { await operation(); await load(1) }
    catch (cause) {
      if ([403, 409].includes(cause.statusCode)) await load(1)
      uni.showModal({ title: '价格规则操作失败', content: cause.message, showCancel: false })
    } finally { saving.value = false }
  } })
}
function changeStatus(row) {
  const { name, kind, startDate, endDate, factorBasisPoints, amountCents, reason, targets } = row
  const rule = { name, kind, startDate, endDate, factorBasisPoints, amountCents, reason, targets, active: !row.active }
  confirmChange(row, row.active ? '停用规则' : '启用规则', () => request('/ops/v1/vehicle-price-strategy/rules/' + encodeURIComponent(row.id), { method: 'PUT', data: { rule, version: row.version } }))
}
function deleteRule(row) {
  confirmChange(row, '删除规则', () => request('/ops/v1/vehicle-price-strategy/rules/batch', { method: 'POST', data: { delete: [{ id: row.id, version: row.version }] } }))
}
function changeKind(event) { selected.value = Number(event.detail.value); return load(1) }
function display(rule, labels) {
  const targetNames = rule.targets.map(target => [labels.city[target.cityId], labels.store[target.storeId], labels.brandModelProfile[target.brandModelProfileId], labels.vehicle[target.vehicleId]].filter(Boolean).join(' · '))
  return { ...rule, targetNames, kindLabel: kinds.find(kind => kind.code === rule.kind)?.label || '价格规则', value: rule.factorBasisPoints != null ? `${rule.factorBasisPoints / 10000} 倍` : `${(rule.amountCents / 100).toFixed(2)} 元` }
}
async function load(next) {
  if (next > 1 && loading.value) return
  const current = ++version
  if (next === 1) { rows.value = []; page.value = 0; pages.value = 0 }
  if (!requireSession()) return
  loading.value = true
  error.value = ''
  try {
    const kind = kinds[selected.value].code
    const result = await request('/ops/v1/vehicle-price-strategy/rules', { data: { ...(kind ? { kind } : {}), page: next, pageSize: 20 } })
    if (current !== version) return
    const fresh = result.items.map(rule => display(rule, result.targetLabels))
    rows.value = [...new Map([...rows.value, ...fresh].map(row => [row.id, row])).values()]
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  } catch (cause) {
    if (current !== version) return
    if (cause.statusCode === 403) { rows.value = []; page.value = 0; pages.value = 0 }
    error.value = cause.message
  } finally { if (current === version) loading.value = false }
}
onShow(() => { draft.value = null; return load(1) })
</script>

<style scoped>
.card {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}
.action {
  align-self: flex-start;
}
.action-primary {
  width: 100%;
}
input,
textarea,
picker > view:not(.card) {
  box-sizing: border-box;
  width: 100%;
  min-height: 96rpx;
  padding: 16rpx 20rpx;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-ink);
}
input:focus,
textarea:focus {
  border-color: var(--dd-action-primary);
}
.direction-b-screen .action.action-danger {
  color: var(--dd-danger);
  border-color: var(--dd-danger);
}
</style>
