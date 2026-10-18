<template>
  <section class="partner-inquiries">
    <header><h1>我的询价回复</h1><p>查看邀请我的采购需求，提交或更新本人报价。</p></header>
    <p v-if="!enabled" role="status">合作业务尚未启用</p>
    <template v-else>
      <div class="toolbar">
        <label>询价状态 <select v-model="status" aria-label="询价状态" :disabled="busy || loading" @change="changeStatus">
          <option value="">全部状态</option><option v-for="(label, value) in statuses" :key="value" :value="value">{{ label }}</option>
        </select></label>
        <button :disabled="loading || busy" @click="load">刷新</button>
      </div>
      <p v-if="loadError" role="alert" class="error">{{ loadError }}</p>
      <p v-if="successMessage" role="status" class="success">{{ successMessage }}</p>
      <div class="table-wrap" :aria-busy="loading">
        <table>
          <caption class="sr-only">本人受邀采购询价</caption>
          <thead><tr><th>询价单号</th><th>采购事项</th><th>类别</th><th>询价状态</th><th>回复截止时间</th><th>本人报价</th><th>操作</th></tr></thead>
          <tbody>
            <tr v-for="item in items" :key="item.id">
              <td>{{ item.inquiryNo }}</td><td>{{ item.serviceName }}</td><td>{{ services[item.serviceType] }}</td>
              <td>{{ statuses[item.status] }}</td><td>{{ deadline(item.responseDueAt) }}</td>
              <td>{{ responseLabel(item) }}<template v-if="item.responses[0]?.priceCents != null"><br>¥{{ (item.responses[0]!.priceCents! / 100).toFixed(2) }} / {{ unitLabel(item.responses[0]!.pricingUnit) }}</template></td>
              <td><button :disabled="busy || loading" @click="openDetail(item)">查看并回复</button></td>
            </tr>
            <tr v-if="!items.length"><td colspan="7">{{ loading ? '正在加载…' : '暂无受邀询价' }}</td></tr>
          </tbody>
        </table>
      </div>
      <nav class="pagination" aria-label="询价分页">
        <button :disabled="page <= 1 || loading || busy" @click="changePage(page - 1)">上一页</button>
        <span>第 {{ page }} 页，共 {{ total }} 条</span>
        <button :disabled="page * 20 >= total || loading || busy" @click="changePage(page + 1)">下一页</button>
      </nav>
      <section v-if="selected" class="detail" aria-labelledby="inquiry-detail-title">
        <div class="toolbar"><h2 id="inquiry-detail-title">{{ selected.serviceName }} · 需求详情</h2><button :disabled="busy" @click="selected = null">关闭详情</button></div>
        <dl><dt>询价单号</dt><dd>{{ selected.inquiryNo }}</dd><dt>需求说明</dt><dd class="requirement">{{ selected.requirement.description }}</dd>
          <dt>回复截止</dt><dd>{{ deadline(selected.responseDueAt) }}</dd><dt>询价状态</dt><dd>{{ statuses[selected.status] }}</dd>
          <dt>本人报价状态</dt><dd>{{ responseLabel(selected) }}</dd></dl>
        <p v-if="blockedReason" role="status">{{ blockedReason }}，不能回复。</p>
        <form @submit.prevent="submitReply" novalidate>
          <label>报价金额（元）<input v-model="amountYuan" name="amountYuan" inputmode="decimal" autocomplete="off" :disabled="busy || loading || Boolean(blockedReason)" placeholder="最多两位小数，可填写0"></label>
          <label>计价单位<select v-model="pricingUnit" name="pricingUnit" :disabled="busy || loading || Boolean(blockedReason)"><option v-for="(label, value) in units" :key="value" :value="value">{{ label }}</option></select></label>
          <label>报价说明<textarea v-model="note" name="note" rows="4" maxlength="5000" :disabled="busy || loading || Boolean(blockedReason)" placeholder="说明服务范围、材料、税费等"></textarea></label>
          <p v-if="replyError" role="alert" class="error" data-testid="reply-error">{{ replyError }}</p>
          <button type="submit" :disabled="busy || loading || Boolean(blockedReason)">{{ busy ? '正在提交…' : '提交本人报价' }}</button>
        </form>
      </section>
      <section class="detail" aria-labelledby="procurement-title">
        <div class="toolbar"><h2 id="procurement-title">我的采购履约</h2><button :disabled="busy || loading" @click="loadProcurements">刷新</button></div>
        <p v-if="procurementError" role="alert" class="error">{{ procurementError }}</p>
        <div class="table-wrap"><table><caption class="sr-only">本人采购履约单</caption><thead><tr><th>采购单号</th><th>采购事项</th><th>报价</th><th>状态</th><th>证据</th><th>操作</th></tr></thead><tbody><tr v-for="order in procurements" :key="order.id"><td>{{ order.procurementNo }}</td><td>{{ order.serviceName }}</td><td>¥{{ (order.quotedCents / 100).toFixed(2) }} / {{ unitLabel(order.pricingUnit) }}</td><td>{{ procurementStatuses[order.status] || order.status }}</td><td>{{ order.evidenceAssetIds?.length || 0 }} 项</td><td><button v-if="['pending_fulfillment','in_progress'].includes(order.status)" :disabled="busy" @click="openCompletion(order)">提交完工</button><span v-else>—</span></td></tr><tr v-if="!procurements.length"><td colspan="6">{{ procurementLoading ? '正在加载…' : '暂无采购履约单' }}</td></tr></tbody></table></div>
        <div v-if="completionOrder" class="detail completion"><h3>{{ completionOrder.procurementNo }} · 提交完工</h3><label>完工说明<textarea v-model="completionNote" rows="4" maxlength="5000" :disabled="busy"></textarea></label><label>完工照片/视频<input type="file" accept="image/*,video/mp4,video/quicktime" :disabled="busy || evidenceAssetIds.length >= 50" @change="uploadEvidence" /></label><p>已上传 {{ evidenceAssetIds.length }} 项证据</p><p v-if="completionError" role="alert" class="error">{{ completionError }}</p><button :disabled="busy || !completionNote.trim() || evidenceAssetIds.length === 0" @click="submitCompletion">提交完工验收</button></div>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { cooperationManagementEnabled as enabled } from '../../config/business-features'
import { completeMyProcurementOrder, listMyProcurementOrders, listMyServiceInquiries, respondToMyServiceInquiry, uploadMyProcurementEvidence, type InquiryPricingUnit, type MyInquiryStatus, type MyProcurementOrder, type MyServiceInquiry } from '../../api/partner-workbench'

const statuses = { published: '询价中', awarded: '已选定', cancelled: '已取消' }
const services = { repair: '维修', maintenance: '维保', campsite: '营地', tour: '旅游路线' }
const units: Record<InquiryPricingUnit, string> = { fixed: '固定总价', per_service: '每次服务', per_day: '每天', per_hour: '每小时', per_item: '每项', per_person: '每人', per_group: '每团' }
const responseStatuses: Record<string, string> = { invited: '待报价', submitted: '已报价', selected: '已选中', not_selected: '未选中' }
const procurementStatuses: Record<string, string> = { pending_fulfillment: '待履约', in_progress: '履约中', pending_acceptance: '待平台验收', completed: '已完成', cancelled: '已取消' }
const items = ref<MyServiceInquiry[]>([])
const selected = ref<MyServiceInquiry | null>(null)
const page = ref(1)
const total = ref(0)
const status = ref<MyInquiryStatus>('')
const loading = ref(false)
const busy = ref(false)
const loadError = ref('')
const replyError = ref('')
const successMessage = ref('')
const amountYuan = ref('')
const pricingUnit = ref<InquiryPricingUnit>('fixed')
const note = ref('')
const detailFresh = ref(false)
const now = ref(Date.now())
const procurements = ref<MyProcurementOrder[]>([]), procurementLoading = ref(false), procurementError = ref(''), completionOrder = ref<MyProcurementOrder | null>(null), completionNote = ref(''), evidenceAssetIds = ref<string[]>([]), completionError = ref('')
let timer: ReturnType<typeof setInterval> | undefined
let requestVersion = 0

function deadline(value: string | null) { return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '不限制回复时间' }
function unitLabel(value: string) { return units[value as InquiryPricingUnit] || value }
function responseLabel(item: MyServiceInquiry) { return responseStatuses[item.responses[0]?.status ?? ''] || '状态待确认' }
async function loadProcurements() { procurementLoading.value = true; procurementError.value = ''; try { procurements.value = (await listMyProcurementOrders()).items } catch (e) { procurementError.value = e instanceof Error ? e.message : '采购履约加载失败' } finally { procurementLoading.value = false } }
function openCompletion(order: MyProcurementOrder) { completionOrder.value = order; completionNote.value = order.completionNote || ''; evidenceAssetIds.value = [...(order.evidenceAssetIds ?? [])]; completionError.value = '' }
async function uploadEvidence(event: Event) { const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file || !completionOrder.value) return; if (file.size > 50 * 1024 * 1024) { completionError.value = '单个文件不能超过50MB'; input.value = ''; return }; busy.value = true; completionError.value = ''; try { const asset = await uploadMyProcurementEvidence(completionOrder.value.id, file); if (!asset.id) throw new Error('上传未返回资产编号'); evidenceAssetIds.value.push(asset.id) } catch (e) { completionError.value = e instanceof Error ? e.message : '证据上传失败' } finally { busy.value = false; input.value = '' } }
async function submitCompletion() { if (!completionOrder.value || busy.value) return; if (completionNote.value.trim().length < 2 || !evidenceAssetIds.value.length) { completionError.value = '请填写完工说明并至少上传一项证据'; return }; busy.value = true; completionError.value = ''; try { await completeMyProcurementOrder(completionOrder.value.id, { completionNote: completionNote.value.trim(), evidenceAssetIds: evidenceAssetIds.value }); completionOrder.value = null; await loadProcurements() } catch (e) { completionError.value = e instanceof Error ? e.message : '提交完工失败' } finally { busy.value = false } }
const blockedReason = computed(() => {
  if (!selected.value) return '请选择询价'
  if (!detailFresh.value) return '详情尚未刷新，请刷新后重试'
  if (selected.value.status !== 'published') return `询价${statuses[selected.value.status] || '状态已变更'}`
  if (!selected.value.responses.length) return '未获取到本人的邀请'
  if (selected.value.responseDueAt && !(Date.parse(selected.value.responseDueAt) > now.value)) return '询价已截止'
  return ''
})
async function load() {
  if (!enabled) return
  const version = ++requestVersion
  loading.value = true
  loadError.value = ''
  detailFresh.value = false
  try {
    const result = await listMyServiceInquiries(page.value, status.value)
    if (version !== requestVersion) return
    items.value = result.items
    total.value = result.total
    if (selected.value) {
      const fresh = result.items.find(item => item.id === selected.value!.id)
      if (fresh) { selected.value = fresh; detailFresh.value = true }
    }
  } catch (error) {
    if (version === requestVersion) loadError.value = error instanceof Error ? error.message : '加载询价失败，请重试'
  } finally {
    if (version === requestVersion) loading.value = false
  }
}
function changeStatus() { selected.value = null; page.value = 1; void load() }
function changePage(value: number) { selected.value = null; page.value = value; void load() }
function openDetail(item: MyServiceInquiry) {
  selected.value = item
  detailFresh.value = !loadError.value
  now.value = Date.now()
  const reply = item.responses[0]
  amountYuan.value = reply?.priceCents == null ? '' : (reply.priceCents / 100).toFixed(2)
  pricingUnit.value = reply && reply.pricingUnit in units ? reply.pricingUnit as InquiryPricingUnit : 'fixed'
  note.value = reply?.note ?? ''
  replyError.value = ''
  successMessage.value = ''
}
async function submitReply() {
  if (!enabled || busy.value || loading.value) return
  now.value = Date.now()
  if (blockedReason.value || !selected.value) return
  replyError.value = ''
  successMessage.value = ''
  const amount = amountYuan.value.trim()
  if (!/^\d+(?:\.\d{1,2})?$/.test(amount)) { replyError.value = '金额须为非负数字，最多两位小数'; return }
  // 分别解析元、角分，避免浮点乘法产生非整数分。
  const [yuan, decimal = ''] = amount.split('.')
  const priceCents = Number(yuan) * 100 + Number(decimal.padEnd(2, '0'))
  if (!Number.isSafeInteger(priceCents) || priceCents > 2147483647) { replyError.value = '金额不能超过21474836.47元'; return }
  if (!(pricingUnit.value in units)) { replyError.value = '请选择有效计价单位'; return }
  if (note.value.trim().length > 5000) { replyError.value = '报价说明不能超过5000字'; return }
  busy.value = true
  try {
    await respondToMyServiceInquiry(selected.value.id, { priceCents, pricingUnit: pricingUnit.value, note: note.value.trim() })
    successMessage.value = '报价已提交'
  } catch (error) {
    replyError.value = error instanceof Error ? error.message : '提交失败，请刷新后重试'
  } finally {
    // 冲突或网络失败同样刷新，以服务端结果决定能否再次回复；不覆盖草稿。
    await load()
    busy.value = false
  }
}
onMounted(() => {
  if (!enabled) return
  void load()
  void loadProcurements()
  timer = setInterval(() => { now.value = Date.now() }, 1000)
})
onUnmounted(() => { requestVersion++; if (timer) clearInterval(timer) })
</script>

<style scoped>
.partner-inquiries { display: grid; gap: 18px; color: #253248; }
header h1 { margin: 0 0 8px; font-size: 24px; }
header p { margin: 0; color: #637087; }
.toolbar, .pagination { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.toolbar { justify-content: space-between; }
.table-wrap { overflow-x: auto; background: white; border: 1px solid #dce2eb; border-radius: 8px; }
table { width: 100%; border-collapse: collapse; text-align: left; font-size: 14px; }
th, td { padding: 14px; border-bottom: 1px solid #e8edf3; min-width: 96px; }
th { background: #f4f7fb; }
button, input, select, textarea { font: inherit; border: 1px solid #bfcadb; border-radius: 6px; padding: 8px 12px; }
button { cursor: pointer; background: white; color: #235cb8; }
button:disabled { cursor: not-allowed; opacity: .55; }
button[type="submit"] { background: #235cb8; color: white; justify-self: start; }
.detail { background: white; padding: 20px; border: 1px solid #dce2eb; border-radius: 8px; }
h2 { font-size: 18px; }
dl { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 12px; }
dt { color: #637087; } dd { margin: 0; overflow-wrap: anywhere; }
.requirement { white-space: pre-wrap; }
form { display: grid; gap: 14px; max-width: 640px; }
form label { display: grid; gap: 6px; }
.error { color: #b42318; } .success { color: #087443; }
.sr-only { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip: rect(0, 0, 0, 0); }
@media (max-width: 600px) { .detail { padding: 12px; } dl { grid-template-columns: 80px minmax(0, 1fr); } }
</style>
