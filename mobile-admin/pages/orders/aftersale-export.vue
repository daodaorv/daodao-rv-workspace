<template>
  <view class="screen direction-b-screen">
    <view class="card aftersale-fee-stack">
      <picker class="aftersale-fee-field aftersale-fee-picker" mode="date" :value="from" @change="from = $event.detail.value"><view>起始日期：{{ from || '请选择' }}</view></picker>
      <picker class="aftersale-fee-field aftersale-fee-picker" mode="date" :value="to" @change="to = $event.detail.value"><view>结束日期：{{ to || '请选择' }}</view></picker>
      <input class="aftersale-fee-field" v-model.trim="orderNo" placeholder="订单号（选填）" />
      <input class="aftersale-fee-field" v-model.trim="vendorName" placeholder="供应商名称（选填）" />
      <button class="action action-primary" :disabled="busy" @tap="generate">生成对账文件</button>
    </view>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="report" class="card aftersale-fee-stack">
      <view class="aftersale-fee-title">批次 {{ report.exportBatchNo }}</view>
      <view>费用 {{ report.summary.expenseCount }} 笔，合计 {{ report.summary.expenseAmount }} 元</view>
      <view>应付 {{ report.summary.settlementCount }} 笔，合计 {{ report.summary.payableAmount }} 元</view>
      <view class="aftersale-fee-warning" v-if="report.summary.expenseCount === 500 || report.summary.settlementCount === 500">已达到单类 500 笔导出上限，请缩小日期范围核对。</view>
      <button class="action aftersale-fee-secondary" :disabled="busy" @tap="share">分享此批次 CSV</button>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
const from = ref(''), to = ref(''), orderNo = ref(''), vendorName = ref('')
const busy = ref(false), error = ref(''), report = ref(null)
let owner = ''
onShow(() => {
  if (owner !== getSessionAccountId()) report.value = null
  owner = getSessionAccountId()
  requireSession()
})
async function generate() {
  if (busy.value || !requireSession()) return
  report.value = null
  error.value = ''
  if (!from.value || !to.value || from.value > to.value) { error.value = '请选择有效的起止日期'; return }
  busy.value = true
  const account = getSessionAccountId()
  try {
    const result = await request('/ops/v1/orders/incidents/reconciliation/export', { data: { from: from.value, to: to.value, orderNo: orderNo.value, vendorName: vendorName.value } })
    if (account === getSessionAccountId()) report.value = result
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
function call(target, name, options) {
  return new Promise((resolve, reject) => target[name]({ ...options, success: resolve, fail: reject }))
}
async function share() {
  if (busy.value || !report.value || !requireSession() || owner !== getSessionAccountId()) return
  const fileName = report.value.exportBatchNo + '.csv'
  const filePath = wx.env.USER_DATA_PATH + '/' + fileName
  const fs = wx.getFileSystemManager()
  busy.value = true
  error.value = ''
  try {
    await call(fs, 'writeFile', { filePath, data: '\uFEFF' + report.value.csvText, encoding: 'utf8' })
    if (owner === getSessionAccountId()) await call(wx, 'shareFileMessage', { filePath, fileName })
  } catch { error.value = '文件分享未完成，可重新分享' } finally {
    await call(fs, 'unlink', { filePath }).catch(() => {})
    busy.value = false
  }
}
</script>

<style scoped src="../../styles/aftersale-ledger-direction-b.css"></style>
