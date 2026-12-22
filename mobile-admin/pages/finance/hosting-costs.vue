<template>
  <view class="screen direction-b-screen operation-screen">
    <OwnerPendingCostList ref="pendingList" />
    <view class="section-title">原授权收款单</view>
    <button class="action" size="mini" :disabled="busy" @tap="load">刷新授权收款单</button>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="!busy && !error && !rows.length">暂无收款单</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.plateNumber }} · {{ row.chargeNo }}</view>
      <view>{{ row.costType }} · ¥{{ row.amount }} · {{ row.reason }}</view>
      <view><text class="status-pill">{{ row.status === 'paid' ? '已收款' : row.authorized ? '车主已授权' : '待有效授权' }}</text></view>
      <view v-if="row.authorizationId" class="support">
        <text selectable>授权凭证 {{ row.authorizationId }}</text>
        <view>累计额度 ¥{{ row.authorizationLimit }}，当前剩余 ¥{{ row.authorizationRemaining }}</view>
      </view>
      <button
        v-if="row.status === 'pending' && row.authorized"
        class="action"
        :class="{ 'action-primary': rows.find(item => item.status === 'pending' && item.authorized)?.id === row.id }"
        size="mini"
        :disabled="busy"
        @tap="collect(row)"
      >
        按授权收款
      </button>
    </view>
  </view>
</template>
<script setup>
import OwnerPendingCostList from '../../components/OwnerPendingCostList.vue'
import { nextTick, ref } from 'vue'
import { onHide, onShow } from '@dcloudio/uni-app'
import { request, requireSession, getSessionAccountId } from '../../utils/api.js'
const pendingList = ref(null)
const path = '/ops/v1/hosting/cost-charges',
  rows = ref([]),
  error = ref(''),
  busy = ref(false)
let revision = 0
async function load() {
  const version = ++revision,
    actor = getSessionAccountId()
  rows.value = []
  if (!requireSession()) return
  busy.value = true
  error.value = ''
  try {
    const result = await request(path)
    if (version === revision && actor === getSessionAccountId()) rows.value = result.items.filter(item => !item.ownerConfirmationRequired)
  } catch (e) {
    if (version === revision) error.value = e.message
  } finally {
    if (version === revision) busy.value = false
  }
}
async function collect(row) {
  if (busy.value || !row.authorized || row.ownerConfirmationRequired || row.status !== 'pending') return
  const actor = getSessionAccountId(),
    version = revision
  busy.value = true
  try {
    const answer = await new Promise((resolve, reject) =>
      uni.showModal({
        title: '确认托管成本收款',
        content: `按车主授权从余额扣收 ${row.amount} 元，用于 ${row.chargeNo}。`,
        success: resolve,
        fail: reject
      })
    )
    if (!answer.confirm || actor !== getSessionAccountId() || version !== revision) return
    await request(`${path}/${encodeURIComponent(row.id)}/pay-wallet`, { method: 'POST', data: {} })
    if (version !== revision || actor !== getSessionAccountId()) return
    await load()
  } catch (e) {
    if (version !== revision) return
    if (e?.statusCode === 401 || e?.statusCode === 403) {
      rows.value = []
      error.value = e.statusCode === 401
        ? '登录状态已失效，请重新登录后重新加载收款单'
        : '需要平台财务收款权限，请确认权限后重新加载收款单'
    } else {
      error.value = e.message
    }
  } finally {
    if (version === revision) busy.value = false
  }
}
onShow(async () => {
  await nextTick()
  pendingList.value?.load()
  await load()
})
onHide(() => {
  revision += 1
  rows.value = []
  busy.value = false
  pendingList.value?.invalidate()
})
</script>
<style scoped src="../../styles/operations-direction-b.css"></style>
