<template>
  <el-drawer :model-value="Boolean(resolutionId)" title="异常结算更正退款" size="min(100%, 520px)" :close-on-click-modal="false" :before-close="close">
    <p>更正单不会撤销原结算。退款按原付款方式分别退回，渠道退款以实际到账状态为准。</p>
    <el-form label-position="top" @submit.prevent="submit">
      <el-form-item label="退款金额（元）" required>
        <el-input v-model="amount" inputmode="decimal" :disabled="busy" aria-label="退款金额（元）" />
      </el-form-item>
      <el-form-item label="更正原因" required>
        <el-input v-model="reason" type="textarea" maxlength="500" show-word-limit :disabled="busy" aria-label="更正原因" />
      </el-form-item>
      <el-button type="primary" native-type="submit" :loading="busy">提交更正退款</el-button>
    </el-form>
    <h3>更正记录</h3>
    <el-button :loading="loading" @click="load(page)">刷新退款状态</el-button>
    <p v-if="loadFailed" role="alert">更正记录加载失败，请刷新重试。</p>
    <p v-else-if="!loading && !items.length">暂无更正记录</p>
    <ul class="correction-history">
      <li v-for="record in items" :key="record.id">
        <strong>退款 ¥{{ money(record.amountCents) }}</strong> · {{ new Date(record.createdAt).toLocaleString('zh-CN') }}
        <p>{{ record.reason }}</p>
        <ul>
          <li v-for="line in record.lines" :key="line.id">
            {{ sourceLabels.get(line.sourceType) ?? '来源待核查' }} · {{ methodLabels.get(line.method) ?? '渠道待核查' }} · ¥{{ money(line.amountCents) }} · {{ statusLabels.get(line.status) ?? '退款状态待核查' }}
            <template v-if="canReview && ['wechat', 'alipay'].includes(line.method)">
              <el-button v-if="line.status === 'PENDING_REVIEW'" link type="primary" :disabled="busy" @click="handleChannel(record.id, line.id, 'approve')">同意原路退款</el-button>
              <el-button v-if="line.status === 'PENDING_REVIEW'" link type="danger" :disabled="busy" @click="handleChannel(record.id, line.id, 'reject')">拒绝退款</el-button>
              <el-button v-if="['SUBMITTING', 'PROCESSING', 'ABNORMAL'].includes(line.status)" link type="primary" :disabled="busy" @click="handleChannel(record.id, line.id, 'refresh')">查询渠道结果</el-button>
            </template>
          </li>
        </ul>
      </li>
    </ul>
    <el-pagination v-if="pages > 1" layout="prev, pager, next" :current-page="page" :page-count="pages" :disabled="loading" @current-change="load" />
  </el-drawer>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElButton, ElDrawer, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElPagination } from 'element-plus'
import { listRentalIncidentCorrections, refreshRentalIncidentCorrectionRefund, reviewRentalIncidentCorrectionRefund, submitRentalIncidentCorrection, type RentalIncidentCorrection } from '../../../api/rental-incident-corrections'

const props = defineProps<{ resolutionId?: string; canReview: boolean }>()
const emit = defineEmits<{ close: [] }>()
const amount = ref('')
const reason = ref('')
const busy = ref(false)
const loading = ref(false)
const loadFailed = ref(false)
const items = ref<RentalIncidentCorrection[]>([])
const page = ref(1)
const pages = ref(0)
let loadRevision = 0
const requestKeys = new Map<string, string>()
const money = (cents: number) => (cents / 100).toFixed(2)
const sourceLabels = new Map(Object.entries({ guarantee_deduction: '保证金扣款', incident_top_up: '异常补款' }))
const methodLabels = new Map(Object.entries({ wallet: '余额', wechat: '微信', alipay: '支付宝' }))
const statusLabels = new Map(Object.entries({ COMPLETED: '已退回', SUCCEEDED: '已退回', PENDING_REVIEW: '待审核', APPROVED: '已审核', SUBMITTING: '正在提交渠道', PROCESSING: '渠道处理中', FAILED: '退款失败', ABNORMAL: '渠道异常，待核对', REJECTED: '审核拒绝', CLOSED: '已关闭' }))

watch(() => props.resolutionId, id => {
  amount.value = ''
  reason.value = ''
  items.value = []
  pages.value = 0
  page.value = 1
  loadRevision++
  loading.value = false
  loadFailed.value = false
  if (id) void load(1)
}, { immediate: true })

async function load(nextPage: number) {
  if (!props.resolutionId) return
  const revision = ++loadRevision
  loading.value = true
  loadFailed.value = false
  try {
    const result = await listRentalIncidentCorrections(props.resolutionId, nextPage)
    if (revision !== loadRevision) return
    items.value = result.items
    page.value = result.pagination.current
    pages.value = result.pagination.pages
  } catch {
    if (revision === loadRevision) loadFailed.value = true
  } finally {
    if (revision === loadRevision) loading.value = false
  }
}

function close(done: () => void) {
  if (busy.value) return
  done()
  emit('close')
}

async function submit() {
  const id = props.resolutionId
  if (!id || busy.value) return
  const match = /^(\d{1,8})(?:\.(\d{1,2}))?$/.exec(amount.value.trim())
  const amountCents = match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : 0
  const note = reason.value.trim()
  if (!amountCents || amountCents > 2147483647 || !note || note.length > 500) {
    ElMessage.warning('请填写有效退款金额和更正原因')
    return
  }
  const fingerprint = JSON.stringify([id, amountCents, note])
  const idempotencyKey = requestKeys.get(fingerprint) ?? crypto.randomUUID()
  requestKeys.set(fingerprint, idempotencyKey)
  busy.value = true
  try {
    await submitRentalIncidentCorrection(id, { amountCents, reason: note, idempotencyKey })
    requestKeys.delete(fingerprint)
    amount.value = ''
    reason.value = ''
    ElMessage.success('更正单已登记，请查看各渠道退款状态')
    await load(1)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '更正单提交失败，请核对记录后重试')
  } finally {
    busy.value = false
  }
}

async function handleChannel(correctionId: string, lineId: string, action: 'approve' | 'reject' | 'refresh') {
  const id = props.resolutionId
  if (!id || !props.canReview || busy.value) return
  busy.value = true
  try {
    let remark: string | undefined
    try {
      if (action === 'approve') await ElMessageBox.confirm('同意后将提交至原付款渠道，请核对退款金额和渠道。', '确认原路退款', { type: 'warning' })
      if (action === 'reject') {
        const result = await ElMessageBox.prompt('请填写拒绝原因', '拒绝更正退款', { inputValidator: value => Boolean(value?.trim() && value.trim().length <= 300) || '请填写 1 至 300 字的原因' })
        remark = result.value.trim()
      }
    } catch {
      return
    }
    if (action === 'refresh') await refreshRentalIncidentCorrectionRefund(id, correctionId, lineId)
    else await reviewRentalIncidentCorrectionRefund(id, correctionId, lineId, { action, remark })
    ElMessage.success('已更新退款状态')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '退款处理失败，请刷新后核对状态')
  } finally {
    await load(page.value)
    busy.value = false
  }
}
</script>

<style scoped>
.correction-history { padding-inline-start: 20px; overflow-wrap: anywhere; }
.correction-history > li { margin-block: 12px; }
</style>
