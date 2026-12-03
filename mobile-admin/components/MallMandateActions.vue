<template>
  <view v-if="available.length || mode || error" class="mall-step direction-b-screen">
    <view v-if="!mode" class="operation-actions"><button class="action" v-for="key in available" :key="key" size="mini" @tap="begin(key)">{{ label[key] }}</button></view>
    <view v-else>
      <view class="section-title">{{ label[mode] }}</view>
      <input v-if="mode === 'listing'" v-model="form.title" maxlength="120" placeholder="寄售车源展示标题" />
      <template v-if="mode === 'assessment'">
        <input v-model="form.grade" maxlength="40" placeholder="车况等级" /><input v-model="form.mileage" type="number" placeholder="里程（公里，选填）" />
        <input v-model="form.estimate" type="digit" placeholder="预估售价（元，选填）" /><textarea v-model="form.findings" maxlength="1000" placeholder="评估发现" />
      </template>
      <template v-if="mode === 'paper' || mode === 'electronic'">
        <input v-model="form.scope" maxlength="300" placeholder="授权范围" /><picker mode="date" @change="form.until = $event.detail.value"><view>{{ form.until || '选择授权截止日期' }}</view></picker>
        <template v-if="mode === 'paper'"><input v-model="form.reference" maxlength="120" placeholder="已签纸质协议编号" /><button class="action" size="mini" :disabled="busy" @tap="upload">{{ form.asset ? '重新上传协议凭证' : '上传协议凭证' }}</button></template>
        <template v-else><button class="action" size="mini" :disabled="busy" @tap="loadContracts">刷新已签协议</button><picker :range="contracts" range-key="label" @change="form.contract = contracts[Number($event.detail.value)]"><view>{{ form.contract?.label || '选择本委托已签协议' }}</view></picker></template>
      </template>
      <textarea v-if="mode !== 'listing'" v-model="form.reason" maxlength="300" placeholder="填写办理原因" />
      <view class="operation-actions">
        <button class="action" size="mini" :disabled="busy" @tap="mode = ''">取消</button>
        <button class="action" size="mini" :class="{ 'action-primary': primary }" :disabled="busy" @tap="save">确认办理</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
  </view>
</template>
<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { getSessionAccountId, request, uploadPhoto } from '../utils/api.js'
const props = defineProps({ primary: Boolean, mandate: { type: Object, required: true }, permissions: { type: Array, required: true } })
const emit = defineEmits(['saved', 'activate'])
const actor = getSessionAccountId(), mandateId = props.mandate.id
let mounted = true
const current = () => mounted && !!actor && actor === getSessionAccountId() && mandateId === props.mandate.id
onBeforeUnmount(() => { mounted = false })
const actions = { submitted: ['assessment','evaluating','rejected'], evaluating: ['assessment','pending_authorization','rejected'], pending_authorization: ['rejected'], authorized: ['vehicle_linked','cancelled'] }
const label = { assessment: '录入评估', evaluating: '开始评估', pending_authorization: '请求授权', rejected: '驳回委托', vehicle_linked: '核对已关联车辆', cancelled: '取消委托', paper: '复核纸质协议', electronic: '复核电子协议', listing: '建立寄售车源草稿' }
const available = computed(() => {
  if (props.mandate.status === 'vehicle_linked' && props.permissions.includes('mall.listings.edit')) return ['listing']
  const manage = props.permissions.includes('mall.consignments.manage') ? actions[props.mandate.status] || [] : []
  return props.mandate.status === 'pending_authorization' && props.permissions.includes('mall.consignments.review') ? [...manage, 'paper', 'electronic'] : manage
})
const base = computed(() => '/ops/v1/mall/consignment-mandates/' + encodeURIComponent(props.mandate.id))
const mode = ref(''), form = ref({}), contracts = ref([]), busy = ref(false), error = ref('')
async function run(action) {
  if (busy.value || !current()) return
  busy.value = true
  error.value = ''
  try { await action() } catch (cause) { error.value = cause.message || '办理失败，请重试' } finally { busy.value = false }
}
function begin(key) {
  if (busy.value || !current() || !available.value.includes(key)) return
  mode.value = key
  emit('activate')
  error.value = ''
  const evaluation = props.mandate.evaluation || {}
  form.value = { reason: '', grade: evaluation.conditionGrade || '', mileage: String(evaluation.mileage ?? ''), estimate: evaluation.estimatedValueCents ? String(evaluation.estimatedValueCents / 100) : '', findings: evaluation.findings || '', scope: '', until: '', reference: '', asset: '', contract: null }
  if (key === 'electronic') loadContracts()
}
function loadContracts() {
  return run(async () => {
    form.value.contract = null
    contracts.value = []
    const rows = await request(base.value + '/signed-contracts')
    if (!current() || mode.value !== 'electronic') return
    contracts.value = rows.map(row => ({ id: row.id, label: row.title + ' · 第' + row.version + '版' }))
    if (!rows.length) error.value = '暂无本委托已签协议'
  })
}
function upload() {
  return run(async () => {
    const file = await new Promise(resolve => wx.chooseMessageFile({ count: 1, type: 'file', extension: ['pdf','jpg','jpeg','png','webp'], success: res => resolve(res.tempFiles?.[0]), fail: () => resolve(null) }))
    if (!file || !current() || mode.value !== 'paper') return
    const uploaded = await uploadPhoto(base.value + '/authorization-asset', file.path, '授权凭证上传失败，请重试')
    if (current() && mode.value === 'paper') form.value.asset = uploaded.id
  })
}
function save() {
  return run(async () => {
    const f = form.value, reason = f.reason.trim()
    if (mode.value === 'listing') {
      const title = String(f.title || '').trim()
      if (!title) throw new Error('请填写寄售车源展示标题')
      await request('/ops/v1/mall/listings', { method: 'POST', data: { title, listingType: 'used', sourceType: 'consignment', consignmentMandateId: props.mandate.id, vehicleId: props.mandate.vehicleId, storeId: props.mandate.storeId } })
      if (!current()) return
      mode.value = ''
      uni.navigateTo({ url: '/pages/mall/listings' })
      return
    }
    if (!reason) throw new Error('请填写办理原因')
    let path = '/status', data = { status: mode.value, message: reason }
    if (mode.value === 'assessment') {
      path = '/assessment'
      if (!f.grade.trim() || !f.findings.trim()) throw new Error('请填写车况等级和评估发现')
      data = { reason, conditionGrade: f.grade.trim(), findings: f.findings.trim() }
      if (f.mileage) { if (!/^\d+$/.test(f.mileage)) throw new Error('里程须为非负整数'); data.mileage = Number(f.mileage) }
      if (f.estimate) { if (!/^\d+(\.\d{1,2})?$/.test(f.estimate) || Number(f.estimate) <= 0) throw new Error('请核对预估售价'); data.estimatedValueCents = Math.round(Number(f.estimate) * 100) }
    } else if (mode.value === 'paper' || mode.value === 'electronic') {
      if (!f.scope.trim() || !f.until) throw new Error('请填写授权范围和有效期')
      data.status = 'authorized'
      const auth = { validUntil: f.until + 'T23:59:59+08:00', scope: f.scope.trim() }
      if (mode.value === 'paper') {
        if (!f.asset || f.reference.trim().length < 3) throw new Error('请核对协议编号并上传已签凭证')
        data.authorization = { ...auth, method: 'manual_document', reference: f.reference.trim(), evidenceAssetId: f.asset }
      } else {
        if (!f.contract) throw new Error('请选择已签协议')
        data.authorization = { ...auth, method: 'electronic_contract', signedContractId: f.contract.id }
      }
    }
    await request(base.value + path, { method: 'POST', data })
    if (!current()) return
    mode.value = ''
    uni.showToast({ title: '已办理', icon: 'success' })
    emit('saved')
  })
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>

<style scoped>
.mall-step {
  display: flex;
  flex-direction: column;
  gap: 16rpx;
  padding-top: 16rpx;
  border-top: 1px solid var(--dd-line);
}
</style>
