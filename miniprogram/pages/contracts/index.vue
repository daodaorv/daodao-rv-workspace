<template>
  <view class="contracts">
    <text class="hint">合同签署与付款、车辆交接分别确认。签署返回后请刷新状态。</text>
    <button class="contract-action" @tap="load">刷新合同</button>
    <text v-if="message">{{ message }}</text>
    <view v-for="item in records" :key="item.id" class="contract-card">
      <text>{{ item.title }} · 第{{ item.version }}版</text>
      <text>{{ labels[item.status] || '待核实' }} · {{ item.archiveStatus === 'archived' ? '已归档' : item.archiveStatus === 'failed' ? '归档失败，请联系工作人员核实' : '待归档' }}</text>
      <button v-if="['pending', 'signed'].includes(item.status)"
        class="contract-action"
        :class="{ 'contract-action--primary': item.id === firstPendingId }"
        @tap="sign(item)">阅读并本人签署</button>
    </view>
    <text v-if="!records.length && !message">暂无电子合同</text>
  </view>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { isCustomerContract } from '@/utils/customer-contract'
import { request } from '@/utils/request'
type Contract = { id: string; businessType: string; title: string; version: number; status: string; archiveStatus: string }
const records = ref<Contract[]>([])
const firstPendingId = computed(() => records.value.find(record => record.status === 'pending')?.id)
const message=ref('')
const labels:Record<string,string>={draft:'合同准备中',sending:'发起中',uncertain:'发起待核实',pending:'待签署',signed:'已签待保全',preserved:'已保全',refused:'已拒签',voided:'已作废',superseded:'换车前合同'}
async function load() {
  records.value = []
  try {
    const result = await request<Contract[]>({ url: '/v1/electronic-contracts', method: 'GET' })
    records.value = result.data.filter(isCustomerContract)
    message.value = ''
  } catch { message.value = '请先登录后重试' }
}
function sign(item: Contract) {
  if (isCustomerContract(item)) uni.navigateTo({ url: '/pages/contracts/sign?id=' + encodeURIComponent(item.id) })
}
onShow(load)
</script>
<style scoped lang="scss">
.contracts {
  box-sizing: border-box;
  min-height: 100vh;
  padding: 32rpx;
  background: $dd-bg;
  color: $dd-ink;
}

.hint {
  display: block;
  margin-bottom: 24rpx;
  color: $dd-text-secondary;
}

.contract-card {
  padding: 24rpx;
  margin-top: 24rpx;
  background: $dd-surface;
  border: 1rpx solid $dd-line;
  border-radius: $dd-radius-lg;
}

.contract-card text {
  display: block;
  margin-bottom: 16rpx;
}

.contract-action {
  min-height: 88rpx;
  margin: 0;
  border: 1rpx solid $dd-teal-700;
  border-radius: $dd-radius;
  background: $dd-surface;
  color: $dd-teal-700;
  font-size: $dd-mini-button;
}

.contract-action::after {
  border: 0;
}

.contract-action--primary {
  border-color: $dd-orange-600;
  background: $dd-orange-600;
  color: var(--dd-action-primary-text);
}
.contract-action--primary:not([disabled]):hover,
.contract-action--primary:not([disabled]):active {
  color: var(--dd-action-primary-interactive-text);
  background: var(--dd-orange-700);
}
</style>
