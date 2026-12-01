<template>
  <view class="parking-delivery">
    <view>车主：{{ application.ownerName || '待完善' }} · 电话：{{ application.contactPhone || '待完善' }}</view>
    <view>车辆品牌及名称：{{ application.vehicleName || '待完善' }}</view>
    <template v-if="editing && unpaid">
      <input v-model="draft.ownerName" maxlength="40" placeholder="车主姓名" />
      <input v-model="draft.contactPhone" type="number" maxlength="11" placeholder="联系电话" />
      <input v-model="draft.licensePlate" maxlength="15" placeholder="车牌" />
      <input v-model="draft.vehicleName" maxlength="80" placeholder="车辆品牌及名称" />
      <picker :range="stores" range-key="name" :disabled="busy" @change="selectStore">
        <view>交付门店：{{ stores.find(store => store.id === draft.storeId)?.name || '请选择' }}</view>
      </picker>
      <button size="mini" :disabled="busy" @tap="save">保存修改</button>
      <button size="mini" :disabled="busy" @tap="editing = false">关闭编辑</button>
    </template>
    <button v-else-if="unpaid" size="mini" :disabled="busy" @tap="edit">修改交车资料</button>
    <view v-if="paid">付款后交车资料已锁定。</view>
    <button v-if="unpaid || paid" size="mini" :disabled="busy" @tap="cancel">
      {{ paid ? '取消订单并全额原路退款' : '取消申请' }}
    </button>
    <template v-if="application.refundStatus === 'PROCESSING'">
      <view>订单已取消，原路退款处理中。</view>
      <button size="mini" :disabled="busy" @tap="refreshRefund">查询退款进度</button>
    </template>
    <view v-else-if="application.refundStatus === 'ABNORMAL'">订单已取消，退款状态异常，请联系客服。</view>
    <view v-if="error" class="parking-delivery-error">{{ error }}</view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import type { StaticParkingApplication } from '@/api/hosting'
import { get, post, put } from '@/utils/request'

const props = defineProps<{ application: StaticParkingApplication }>()
const emit = defineEmits<{ updated: [] }>()
const path = computed(() => `/v1/hosting/static-parking/${encodeURIComponent(props.application.id)}`)
const unappliedIntake = computed(() => !props.application.vehicle && ['PENDING_REVIEW', 'APPROVED'].includes(props.application.status))
const unpaid = computed(() => unappliedIntake.value && props.application.paymentStatus === 'UNPAID')
const paid = computed(() => unappliedIntake.value && props.application.paymentStatus === 'PAID')
const stores = ref<Array<{ id: string; name: string }>>([])
const draft = ref({ ownerName: '', contactPhone: '', licensePlate: '', vehicleName: '', storeId: '' })
const editing = ref(false)
const busy = ref(false)
const error = ref('')
let expectedUpdatedAt = ''

async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await action() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '操作失败，请重试' }
  finally { busy.value = false }
}

function edit() {
  return run(async () => {
    const item = props.application
    const response = await get<Array<{ id: string; name: string }>>(`/v1/hosting/static-parking/stores?parkingType=${item.plan.parkingType}`)
    stores.value = response.data ?? []
    draft.value = {
      ownerName: item.ownerName ?? '',
      contactPhone: item.contactPhone ?? '',
      licensePlate: item.licensePlate ?? '',
      vehicleName: item.vehicleName ?? '',
      storeId: item.storeId ?? ''
    }
    expectedUpdatedAt = item.updatedAt
    editing.value = true
  })
}

function selectStore(event: { detail: { value: string | number } }) {
  draft.value.storeId = stores.value[Number(event.detail.value)]?.id ?? ''
}

function save() {
  return run(async () => {
    const { ownerName, contactPhone, licensePlate, vehicleName, storeId } = draft.value
    if (!ownerName.trim() || !/^1[3-9]\d{9}$/.test(contactPhone) || licensePlate.trim().length < 5 || !vehicleName.trim() || !storeId) {
      throw new Error('请完整填写交车资料和交付门店')
    }
    await put(`${path.value}/delivery`, { ...draft.value, expectedUpdatedAt })
    editing.value = false
    emit('updated')
  })
}

async function submitCancellation() {
  await post(`${path.value}/cancel`, {})
  editing.value = false
  emit('updated')
}

function cancel() {
  return run(async () => {
    const confirmed = await new Promise<boolean>(resolve => uni.showModal({
      title: paid.value ? '确认取消订单并退款' : '确认取消申请',
      content: paid.value ? '系统将按已付金额全额原路退回。余额退回余额，线上支付退回原渠道。' : '取消后，本次申请将关闭。',
      success: result => resolve(result.confirm),
      fail: () => resolve(false)
    }))
    if (confirmed) await submitCancellation()
  })
}

function refreshRefund() {
  return run(submitCancellation)
}
</script>

<style scoped>
.parking-delivery { display: grid; gap: 12rpx; padding: 14rpx 0; }
.parking-delivery input, .parking-delivery picker { padding: 12rpx; border: 1px solid var(--dd-line); border-radius: 8rpx; }
.parking-delivery button {
  margin: 0;
  border: 1rpx solid var(--dd-nav);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
  color: var(--dd-nav);
}
.parking-delivery button::after { border: none; }
.parking-delivery button[disabled] {
  border-color: var(--dd-line);
  background: var(--dd-line-soft);
  color: var(--dd-text-secondary);
}
.parking-delivery-error { color: var(--dd-danger); }
</style>
