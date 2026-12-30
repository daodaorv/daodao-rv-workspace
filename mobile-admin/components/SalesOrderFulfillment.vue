<template>
  <view v-if="mode || canTransfer || canDeliver || canComplete" class="mall-step direction-b-screen">
    <view class="section-title">平台交付</view>
    <view v-if="!mode" class="operation-actions">
      <button class="action" v-if="canTransfer" size="mini" @tap="begin('transfer-evidence')">登记过户凭证</button>
      <button class="action" v-if="canDeliver" size="mini" @tap="begin('delivery')">登记已交付</button>
      <button class="action" v-if="canComplete" size="mini" @tap="begin('complete')">完成销售订单</button>
    </view>
    <view v-else class="form">
      <view>{{ title }} · {{ order.orderNo }}</view>
      <input v-model="reference" maxlength="120" :disabled="busy" placeholder="凭证编号" />
      <template v-if="mode === 'transfer-evidence'">
        <view class="operation-actions">
          <picker mode="date" :value="date" :disabled="busy" @change="date = $event.detail.value"><view>{{ date || '选择过户日期' }}</view></picker>
          <picker mode="time" :value="time" :disabled="busy" @change="time = $event.detail.value"><view>{{ time || '选择过户时间' }}</view></picker>
        </view>
        <button class="action" size="mini" :disabled="busy || assets.length >= 10" @tap="addFile">上传过户凭证</button>
        <view v-for="(asset, index) in assets" :key="asset.id" class="operation-actions">
          <text>{{ asset.name }}</text>
          <button class="action" size="mini" :disabled="busy" @tap="assets.splice(index, 1)">移除</button>
        </view>
      </template>
      <textarea v-model="remark" maxlength="500" :disabled="busy" placeholder="填写实际办理说明" />
      <view class="operation-actions">
        <button class="action" size="mini" :disabled="busy" @tap="mode = ''; $emit('close')">返回</button>
        <button class="action" size="mini" :class="{ 'action-primary': primary }" :disabled="busy" @tap="save">确认办理</button>
      </view>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="message">{{ message }}</view>
  </view>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { getSessionAccountId, request, uploadPhoto } from '../utils/api.js'

const props = defineProps({ access: { type: Object, required: true }, primary: Boolean, order: { type: Object, required: true } })
const emit = defineEmits(['saved', 'activate', 'close'])
const actor = getSessionAccountId()
const orderId = props.order.id
let active = true
const current = () => active && !!actor && actor === getSessionAccountId() && orderId === props.order.id
onBeforeUnmount(() => { active = false })
const canTransfer = computed(() => props.access.manage && ['used_vehicle_sale', 'consignment_sale'].includes(props.order.businessType) && ['paid', 'delivered'].includes(props.order.status))
const canDeliver = computed(() => props.access.manage && props.order.status === 'paid' && props.order.paidAmountCents > props.order.refundedAmountCents)
const canComplete = computed(() => props.access.complete && props.order.status === 'delivered')
const base = computed(() => `/ops/v1/sales-orders/${encodeURIComponent(props.order.id)}`)
const mode = ref('')
const reference = ref('')
const date = ref('')
const time = ref('')
const remark = ref('')
const assets = ref([])
const error = ref('')
const message = ref('')
const busy = ref(false)
const title = computed(() => ({ 'transfer-evidence': '登记过户凭证', delivery: '登记已交付', complete: '完成销售订单' })[mode.value])

const allowed = action => action === 'complete' ? canComplete.value : action === 'delivery' ? canDeliver.value : action === 'transfer-evidence' && canTransfer.value
function begin(action) {
  if (!allowed(action)) return
  mode.value = action
  emit('activate')
  reference.value = ''
  date.value = ''
  time.value = ''
  remark.value = ''
  assets.value = []
  error.value = ''
  message.value = ''
}

async function run(action) {
  if (props.access.checking || busy.value || !current()) return
  busy.value = true
  error.value = ''
  try {
    await action()
  } catch (cause) {
    error.value = cause.message || '办理失败，请重试'
  } finally {
    busy.value = false
  }
}

function addFile() {
  if (!canTransfer.value) return
  return run(async () => {
    const file = await new Promise(resolve => wx.chooseMessageFile({ count: 1, type: 'file', extension: ['pdf', 'jpg', 'jpeg', 'png', 'webp'], success: result => resolve(result.tempFiles?.[0]), fail: () => resolve(null) }))
    if (props.access.checking) await props.access.checking
    if (!file || !current() || props.access.checking || !canTransfer.value) return
    if (!/\.(pdf|jpe?g|png|webp)$/i.test(file.name || '') || !file.size || file.size > 15 * 1024 * 1024) throw new Error('请选择 15 MB 以内的 PDF 或图片')
    const uploaded = await uploadPhoto(`${base.value}/transfer-evidence/upload`, file.path, '过户凭证上传失败，请重试')
    if (!current()) return
    assets.value.push({ id: uploaded.id, name: file.name })
  })
}

function save() {
  return run(async () => {
    const action = mode.value
    if (!allowed(action)) return
    const number = reference.value.trim()
    const note = remark.value.trim()
    if (number.length < 3 || !note) throw new Error('请填写有效凭证编号和办理说明')
    let data = { reference: number, evidence: { source: 'mobile_admin', remark: note } }
    if (action === 'transfer-evidence') {
      if (!date.value || !time.value || !assets.value.length) throw new Error('请选择过户日期、时间并上传凭证')
      data = { reference: number, transferredAt: `${date.value}T${time.value}:00+08:00`, assetIds: assets.value.map(asset => asset.id), remark: note }
    }
    const confirmed = await new Promise(resolve => uni.showModal({ title: title.value, content: `请确认已核对实际办理结果。\n订单 ${props.order.orderNo}\n凭证 ${number}`, success: result => resolve(result.confirm), fail: () => resolve(false) }))
    if (props.access.checking || !confirmed || !current() || !allowed(action)) return
    const updated = await request(`${base.value}/${action}`, { method: 'POST', data })
    if (!current()) return
    message.value = action === 'transfer-evidence' ? '过户凭证已登记' : '销售订单已更新'
    mode.value = ''
    if (action === 'transfer-evidence') emit('close')
    else emit('saved', updated)
    uni.showToast({ title: message.value, icon: 'success' })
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
