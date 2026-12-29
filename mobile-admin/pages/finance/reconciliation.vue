<template>
  <view class="screen direction-b-screen operation-screen finance-screen"
    ><view v-if="error || identityError" class="error">{{ error || identityError }}</view
    ><view v-if="identity && !enabled" class="error">暂无对账与结算访问权限</view>
    <template v-if="enabled">
      <navigator v-if="canViewSummary" class="action" url="/pages/finance/center">前往财务中心查看经营报表</navigator>
      <view v-if="!canHistory">暂无历史差异批次查看权限</view>
      <view v-if="canExport" class="card"
        ><text class="section-title">平台对账文件</text
        ><picker mode="date" :value="from" @change="from = $event.detail.value"
          ><view>开始 {{ from }}</view></picker
        ><picker mode="date" :value="to" @change="to = $event.detail.value"
          ><view>结束 {{ to }}</view></picker
        ><button class="action action-primary" size="mini" :disabled="busy" @tap="generate">生成对账文件</button
        ><template v-if="file"
          ><text selectable>{{ file.fileNo }} · {{ file.rowCount }} 行</text
          ><button class="action" size="mini" :disabled="busy" @tap="saveFile">导出 CSV 文件</button></template
        ></view
      >
      <view v-if="canManage" class="card"
        ><text class="section-title">渠道账单核对</text><textarea v-if="!file" v-model="internalCsv" maxlength="-1" placeholder="粘贴平台对账文件内容（含表头）" /><input v-model.trim="provider" placeholder="渠道名称" /><button class="action"
          size="mini"
          :disabled="busy"
          @tap="pickCsv"
        >
          选取渠道 CSV 文件</button
        ><text>{{ filename }}</text
        ><textarea v-model="csv" maxlength="-1" placeholder="也可粘贴渠道账单 CSV（含表头）" /><button class="action"
          size="mini"
          :disabled="busy || (!file && !internalCsv.trim())"
          @tap="compare"
        >
          新建核对批次
        </button></view
      >
      <view v-if="canHistory" class="card"
        ><text class="section-title">历史核对批次</text><button class="action" size="mini" :disabled="busy" @tap="history(1)">刷新</button
        ><view v-for="b in batches" :key="b.id"
          ><text selectable>{{ b.batchNo }} · {{ b.provider }} · {{ b.differenceCount }} 项差异</text
          ><button class="action" size="mini" :disabled="busy" @tap="openBatch(b)">查看差异</button></view
        ><button class="action" v-if="bp * 20 < bt" size="mini" :disabled="busy" @tap="history(bp + 1)">
          更多批次
        </button></view
      >
      <view v-if="canHistory && selected" class="card"
        ><text class="section-title">{{ selected.batchNo }} 差异明细</text><view v-if="!busy && !diffs.length">无差异</view
        ><view v-for="d in diffs" :key="d.id"
          ><text selectable>{{ d.transactionId }}</text
          ><view>平台 ¥{{ d.internalAmount ?? '—' }} 渠道 ¥{{ d.channelAmount ?? '—' }} · {{ d.state }}</view
          ><view v-if="d.reviewRemark">复核说明：{{ d.reviewRemark }}</view
          ><view v-if="d.adjustmentPostingNo">调整凭证：{{ d.adjustmentPostingNo }}</view
          ><template v-if="canManage && d.status === 'pending_review'"
            ><button class="action" size="mini" :disabled="busy" @tap="review(d, 'resolve')">标记已处理</button
            ><button class="action" size="mini" :disabled="busy" @tap="review(d, 'ignore')">忽略差异</button></template
          ><button class="action"
            v-if="canAdjust && d.status === 'resolved' && !d.adjustmentPostingNo"
            size="mini"
            :disabled="busy"
            @tap="review(d, 'adjust')"
          >
            生成调整凭证
          </button></view
        ><button class="action" v-if="dp * 20 < dt" size="mini" :disabled="busy" @tap="differences(dp + 1)">
          更多差异
        </button></view
      ></template
    ></view
  >
</template>
<script setup>
import { computed, ref, watch } from 'vue'
import { request, getSessionAccountId, downloadPhoto } from '../../utils/api.js'
import { useStaffIdentity } from '../../utils/staff-identity.js'
import { confirmFinance, financeState } from '../../utils/finance-center.js'
const { identity, identityError } = useStaffIdentity()
function can(code) {
  return Boolean(identity.value?.isPlatformStaff && identity.value.permissions.includes(code))
}
const canViewSummary = computed(() => can('finance.view')),
  canExport = computed(() => can('finance.reconciliation.export')),
  canManage = computed(() => can('finance.reconciliation.channel_diff.manage')),
  canHistory = computed(() => canManage.value || canExport.value),
  canAdjust = computed(() => can('finance.reconciliation.adjust')),
  enabled = computed(() => canViewSummary.value || canHistory.value || canAdjust.value)
function requirePermission(permission, message) {
  if (!permission.value) throw Error(message)
}
const base = '/ops/v1/finance/reconciliation/',
  today = new Date(),
  day = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  from = ref(day.slice(0, 8) + '01'),
  to = ref(day),
  file = ref(null),
  internalCsv = ref(''),
  provider = ref(''),
  csv = ref(''),
  filename = ref(''),
  selected = ref(null),
  batches = ref([]),
  diffs = ref([]),
  bt = ref(0),
  bp = ref(0),
  dt = ref(0),
  dp = ref(0),
  busy = ref(false),
  error = ref('')
let revision = 0
function wxCall(obj, method, args) {
  return new Promise((resolve, reject) => obj[method]({ ...args, success: resolve, fail: reject }))
}
async function work(fn) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  const v = revision,
    actor = getSessionAccountId(),
    valid = () => v === revision && actor === getSessionAccountId()
  try {
    await fn(valid)
  } catch (e) {
    if (valid() && !String(e.errMsg).includes('cancel')) error.value = e.message || '办理失败，请重试'
  } finally {
    if (valid()) busy.value = false
  }
}
function generate() {
  return work(async (valid) => {
    requirePermission(canExport, '缺少财务对账导出权限')
    if (!from.value || from.value > to.value) throw Error('请核对起止日期')
    if (!(await confirmFinance(`生成 ${from.value} 至 ${to.value} 的平台对账文件？`)) || !valid()) return
    requirePermission(canExport, '缺少财务对账导出权限')
    const r = await request(base + 'export', { data: { from: from.value, to: to.value } })
    if (valid()) file.value = r.file
  })
}
function saveFile() {
  return work(async (valid) => {
    requirePermission(canExport, '缺少财务对账导出权限')
    if (!file.value) return
    const f = file.value,
      temp = await downloadPhoto(
        base + 'files/' + encodeURIComponent(f.id) + '/download',
        '对账文件下载失败，请重试'
      )
    if (!valid()) return
    const fs = wx.getFileSystemManager(),
      dest = wx.env.USER_DATA_PATH + '/' + f.fileNo + '.csv'
    await wxCall(fs, 'copyFile', { srcPath: temp, destPath: dest })
    try {
      if (valid()) await wxCall(wx, 'shareFileMessage', { filePath: dest, fileName: f.fileName })
    } finally {
      await wxCall(fs, 'unlink', { filePath: dest })
    }
  })
}
function pickCsv() {
  return work(async (valid) => {
    requirePermission(canManage, '缺少渠道差异管理权限')
    const pick = await wxCall(wx, 'chooseMessageFile', { count: 1, type: 'file', extension: ['csv'] })
    const f = pick.tempFiles[0]
    if (!f || f.size > 1024 * 1024) throw Error('请选择不超过 1 MB 的 CSV 文件')
    const data = await wxCall(wx.getFileSystemManager(), 'readFile', { filePath: f.path, encoding: 'utf8' })
    if (valid()) {
      csv.value = data.data
      filename.value = f.name
    }
  })
}
async function loadHistory(page, valid) {
  requirePermission(canHistory, '缺少历史差异批次查看权限')
  const r = await request(base + 'batches', { data: { page, pageSize: 20 } })
  if (valid()) {
    batches.value = page === 1 ? r.items : [...batches.value, ...r.items]
    bp.value = page
    bt.value = r.total
  }
}
function history(page) {
  return work((valid) => loadHistory(page, valid))
}
async function loadDiffs(b, page, valid) {
  requirePermission(canHistory, '缺少历史差异批次查看权限')
  const r = await request(base + 'batches/' + encodeURIComponent(b.id) + '/differences', { data: { page } })
  if (valid()) {
    selected.value = b
    const all = r.items.map((d) => ({ ...d, state: financeState(d.status) }))
    diffs.value = page === 1 ? all : [...diffs.value, ...all]
    dp.value = page
    dt.value = r.total
  }
}
function openBatch(b) {
  return work((valid) => loadDiffs(b, 1, valid))
}
function differences(p) {
  return work((valid) => loadDiffs(selected.value, p, valid))
}
function compare() {
  return work(async (valid) => {
    requirePermission(canManage, '缺少渠道差异管理权限')
    if ((!file.value && !internalCsv.value.trim()) || !provider.value || !csv.value.trim()) throw Error('请提供平台对账文件并填写渠道账单')
    if (!(await confirmFinance('确认以所选渠道账单新建核对批次？')) || !valid()) return
    requirePermission(canManage, '缺少渠道差异管理权限')
    const r = await request(base + 'channel-diffs', {
      method: 'POST',
      data: {
        provider: provider.value,
        ...(file.value ? { internalFileId: file.value.id } : { internalCsv: internalCsv.value.trim() }),
        channelStatementCsv: csv.value,
        channelStatementFileName: filename.value || '渠道账单.csv'
      }
    })
    if (valid()) {
      csv.value = ''
      filename.value = ''
      await loadHistory(1, valid)
      if (valid()) await loadDiffs(r.batch, 1, valid)
    }
  })
}
function review(d, action) {
  return work(async (valid) => {
    const adjust = action === 'adjust'
    function checkPermission() {
      if (adjust) requirePermission(canAdjust, '缺少渠道对账调整权限')
      else requirePermission(canManage, '缺少渠道差异管理权限')
    }
    checkPermission()
    const answer = await confirmFinance(
        (adjust ? '生成渠道对账调整凭证' : action === 'resolve' ? '将差异标记为已处理' : '忽略此笔差异') + `？交易 ${d.transactionId}，平台金额 ${d.internalAmount ?? '无'} 元，渠道金额 ${d.channelAmount ?? '无'} 元。`,
        true
      )
    if (!answer || !valid()) return
    checkPermission()
    if (!answer.remark) throw Error('请填写办理说明')
    const data = adjust
      ? { remark: answer.remark, secondConfirmText: '确认生成渠道对账调整凭证' }
      : { action, remark: answer.remark }
    await request(
      base + 'channel-differences/' + encodeURIComponent(d.id) + '/' + (adjust ? 'adjustment' : 'review'),
      { method: adjust ? 'POST' : 'PATCH', data }
    )
    if (valid()) await loadDiffs(selected.value, 1, valid)
  })
}
watch(identity, () => {
  revision++
  busy.value = false
  file.value = null
  internalCsv.value = ''
  csv.value = ''
  filename.value = ''
  batches.value = []
  diffs.value = []
  selected.value = null
  bt.value = 0
  dt.value = 0
  error.value = ''
  if (canHistory.value) return history(1)
})
</script>

<style scoped src="../../styles/operations-direction-b.css"></style>
<style scoped src="./finance-direction-b.css"></style>
