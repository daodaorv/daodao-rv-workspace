<template>
  <view class="screen direction-b-screen operation-screen system-screen">
    <form class="card" @submit="load(1)">
      <picker :range="modules" range-key="label" :value="moduleIndex" @change="moduleIndex = Number($event.detail.value)"><view>模块：{{ modules[moduleIndex].label }}</view></picker>
      <input v-model.trim="action" placeholder="动作编码" /><input v-model.trim="targetId" placeholder="目标编号" />
      <input v-model.trim="actorId" placeholder="操作人编号" />
      <picker mode="date" :value="from" :end="to || undefined" @change="from = $event.detail.value"><view>开始日期：{{ from || '不限' }}</view></picker>
      <picker mode="date" :value="to" :start="from || undefined" @change="to = $event.detail.value"><view>结束日期：{{ to || '不限' }}</view></picker>
      <button class="action" v-if="from || to" size="mini" @tap="clearDates">清除日期</button>
      <picker :range="targets" range-key="label" :value="targetIndex" @change="targetIndex = Number($event.detail.value)"><view>目标：{{ targets[targetIndex].label }}</view></picker>
      <button class="action action-primary" size="mini" form-type="submit" :disabled="busy">查询日志</button>
      <button class="action" v-if="allowed" size="mini" :disabled="busy" @tap="exportCsv">导出当前筛选结果</button>
    </form>
    <view v-if="error" class="error">{{ error }}</view>
    <view v-if="busy">正在处理</view><view v-else-if="allowed && !rows.length">暂无符合条件的日志</view>
    <view v-for="row in rows" :key="row.id" class="card">
      <view class="section-title">{{ row.action }} · {{ displayDate(row.createdAt) }}</view>
      <view>操作人：{{ row.actorName || row.actorPhone || row.actorId || '系统' }}</view>
      <view>目标：{{ row.targetType }} {{ row.targetId }}</view><view v-if="row.reason">原因：{{ row.reason }}</view>
      <button class="action" size="mini" @tap="detail = detail === row.id ? '' : row.id">{{ detail === row.id ? '收起详情' : '查看详情' }}</button>
      <text v-if="detail === row.id" class="detail-panel" selectable>{{ row.detailText }}</text>
    </view>
    <button class="action" v-if="page < pages" size="mini" :disabled="busy" @tap="load(page + 1)">更多日志</button>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { getSessionAccountId, request, requireSession } from '../../utils/api.js'
const options = values => Object.entries(values).map(([code, label]) => ({ code, label }))
const modules = options({ '': '全部模块', system: '系统权限', fulfillment: '履约协同', orders: '订单售后', finance: '财务资金', hosting: '托管运营', vehicles: '车辆库存', content: '内容运营', marketing: '营销增长' })
const targets = options({ '': '全部目标', account: '账号', role: '角色' })
const moduleIndex = ref(0), targetIndex = ref(0), action = ref(''), targetId = ref(''), detail = ref('')
const rows = ref([]), page = ref(0), pages = ref(0), busy = ref(false), allowed = ref(false), error = ref('')
const path = '/ops/v1/system/audit-logs'
const actorId = ref(''), from = ref(''), to = ref('')
function clearDates() {
  from.value = ''
  to.value = ''
}
let applied = {}, version = 0
const filters = () => ({
  module: modules[moduleIndex.value].code || undefined,
  targetType: targets[targetIndex.value].code || undefined,
  action: action.value || undefined,
  targetId: targetId.value || undefined,
  actorId: actorId.value || undefined,
  from: from.value ? `${from.value}T00:00:00.000+08:00` : undefined,
  to: to.value ? `${to.value}T23:59:59.999+08:00` : undefined,
})
const displayDate = value => new Date(Date.parse(value) + 28800000).toISOString().slice(0, 19).replace('T', ' ')
async function load(next) {
  const current = ++version, actor = getSessionAccountId()
  if (next === 1) { rows.value = []; page.value = 0; pages.value = 0; allowed.value = false; detail.value = ''; applied = filters() }
  if (!requireSession()) return
  busy.value = true; error.value = ''
  try {
    const result = await request(path, { data: { ...applied, page: next, pageSize: 20 } })
    if (current !== version || actor !== getSessionAccountId()) return
    rows.value.push(...result.logs.map(row => ({ ...row, detailText: JSON.stringify(row, null, 2) })))
    page.value = result.pagination.current; pages.value = result.pagination.pages; allowed.value = true
  } catch (cause) {
    if (current !== version) return
    if (cause.statusCode === 403) { rows.value = []; pages.value = 0; allowed.value = false }
    error.value = cause.message
  } finally { if (current === version) busy.value = false }
}
async function exportCsv() {
  if (!allowed.value || busy.value || !requireSession()) return
  const actor = getSessionAccountId()
  busy.value = true; error.value = ''
  try {
    const result = await request(path + '/export', { data: { ...applied, pageSize: 1000 } })
    if (actor !== getSessionAccountId()) return
    const fileName = result.exportBatchNo + '.csv'
    const filePath = wx.env.USER_DATA_PATH + '/' + fileName
    const fs = wx.getFileSystemManager()
    await new Promise((resolve, reject) => fs.writeFile({ filePath, data: result.csvText, encoding: 'utf8', success: resolve, fail: reject }))
    try {
      if (actor === getSessionAccountId()) await new Promise((resolve, reject) => wx.shareFileMessage({ filePath, fileName, success: resolve, fail: reject }))
    } finally { fs.unlink({ filePath }) }
  } catch (cause) { if (!String(cause.errMsg || '').includes('cancel')) error.value = cause.message || '导出失败，请重试' }
  finally { busy.value = false }
}
onShow(() => load(1))
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="./system-direction-b.css"></style>
