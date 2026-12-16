<template>
  <view class="screen">
    <view v-if="error" class="error">{{ error }}</view>
    <button class="action" :disabled="busy" @tap="load">刷新待审申请</button>
    <view v-if="loaded && !rows.length" class="card">暂无待复核申请</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <button class="action" :disabled="busy" @tap="select(row)">{{ row.orderNo }} · {{ row.taskType === 'pickup' ? '交车' : '还车' }}</button>
      <view v-if="selected?.id === row.id">
        <view>申请人 {{ selected.applicantName }}</view><view>现场人员 {{ selected.onsitePerson }}</view><view>代办原因 {{ selected.reason }}</view>
        <button v-for="(asset, i) in selected.assetIds" :key="asset" class="action" :disabled="busy" @tap="preview(row, asset)">查看原始凭证 {{ i + 1 }}</button>
        <template v-if="selected.canReview">
          <textarea v-model="note" placeholder="填写复核意见" maxlength="1000" />
          <template v-if="selected.revokeOnly">
            <view>原申请人已失去签署权限，作废后请由接手人重新申请。</view>
            <button class="action" :disabled="busy || !note.trim()" @tap="review(row, 'revoke')">作废申请</button>
          </template>
          <template v-else>
            <button class="action" :disabled="busy || !note.trim()" @tap="review(row, 'approved')">通过</button>
            <button class="action" :disabled="busy || !note.trim()" @tap="review(row, 'rejected')">驳回</button>
          </template>
        </template>
        <view v-else>请由另一名授权总部员工复核。</view>
      </view>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { request, downloadPhoto } from '../../utils/api.js'
const base = '/ops/v1/handoff-delegations'
const rows = ref([]), selected = ref(null), note = ref(''), error = ref(''), busy = ref(false), loaded = ref(false)
function path(row) { return `${base}/${encodeURIComponent(row.taskId)}` }
async function run(action) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await action() } catch (e) { error.value = e.message || '操作失败，请刷新后重试' } finally { busy.value = false }
}
async function refresh() { selected.value = null; rows.value = []; loaded.value = false; rows.value = await request(base); loaded.value = true }
function load() { return run(refresh) }
onShow(load)
function select(row) { return run(async () => {
  selected.value = null; note.value = ''
  const item = await request(path(row) + '/pending')
  if (item?.id === row.id) selected.value = item
  else { await refresh(); error.value = '申请状态已变化，请重新选择' }
}) }
function preview(row, asset) { return run(async () => {
  const url = await downloadPhoto(`${path(row)}/${encodeURIComponent(row.id)}/evidence/${encodeURIComponent(asset)}`, '凭证下载失败')
  const image = await new Promise(resolve => uni.getImageInfo({ src: url, success: () => resolve(true), fail: () => resolve(false) }))
  if (image) uni.previewImage({ urls: [url] })
  else wx.previewMedia({ sources: [{ url, type: 'video' }] })
}) }
function review(row, decision) { return run(async () => {
  const item = selected.value
  if (!item?.canReview || item.id !== row.id || !note.value.trim()) return
  if (item.revokeOnly ? decision !== 'revoke' : !['approved', 'rejected'].includes(decision)) return
  await request(`${path(row)}/${encodeURIComponent(row.id)}/review`, { method: 'POST', data: { decision, note: note.value.trim() } })
  uni.showToast({ title: decision === 'revoke' ? '申请已作废' : '复核已提交' }); await refresh()
}) }
</script>
