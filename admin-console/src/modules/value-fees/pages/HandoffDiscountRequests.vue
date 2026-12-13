<template>
  <el-button link @click="open">项目减免</el-button>
  <el-dialog v-model="visible" :title="projectName + ' · 单次减免'" width="min(560px,95vw)">
    <p v-if="loading" role="status">正在读取减免申请…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="loaded">
      <p v-if="!records.length">暂无减免申请</p>
      <article v-for="record in records" :key="record.id">
        <strong>{{ labels[record.status] || '状态待确认' }} · {{ formatDiscount(record.discountBps) }}</strong>
        <p>申请原因：{{ record.reason }}</p>
        <p v-if="record.decisionReason">处理说明：{{ record.decisionReason }}</p>
        <template v-if="record.status === 'pending'">
          <template v-if="canReview && record.applicantId !== auth.profile?.id">
            <label>审核意见<input v-model.trim="decisionReasons[record.id]" maxlength="500"></label>
            <el-button :disabled="busy || !decisionReasons[record.id]" @click="decide(record, 'approve')">批准减免</el-button>
            <el-button :disabled="busy || !decisionReasons[record.id]" @click="decide(record, 'reject')">驳回申请</el-button>
          </template>
          <template v-if="canApply && record.applicantId === auth.profile?.id">
            <label>撤回原因<input v-model.trim="decisionReasons[record.id]" maxlength="500"></label>
            <el-button :disabled="busy || !decisionReasons[record.id]" @click="decide(record, 'withdraw')">撤回申请</el-button>
          </template>
        </template>
      </article>
      <form v-if="canApply && lineStatus !== 'cancelled' && !records.some(item => item.status === 'pending')" @submit.prevent="apply">
        <label>申请折扣（折）<input v-model.number="discount" type="number" required min="0" max="10" step="0.001"></label>
        <p>填 8 表示按标准价的 80% 收费，填 0 表示全免。批准后本项使用申请折扣。</p>
        <label>申请原因<textarea v-model.trim="reason" required maxlength="500"/></label>
        <el-button type="primary" native-type="submit" :disabled="busy || !reason">提交减免申请</el-button>
      </form>
    </template>
    <template #footer><el-button :disabled="busy || loading" @click="load">刷新申请</el-button></template>
  </el-dialog>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { request } from '@/api/http'
import { fetchWorkspace } from '@/api/auth'
import { useAuthStore } from '@/stores/auth'

interface DiscountRequest {id:string;status:string;discountBps:number;reason:string;applicantId:string;decisionReason?:string}
const props = defineProps<{lineId:string;projectName:string;lineStatus:string}>()
const auth = useAuthStore()
const visible = ref(false), busy = ref(false), loading = ref(false), loaded = ref(false)
const canApply = ref(false), canReview = ref(false), error = ref('')
const records = ref<DiscountRequest[]>([]), decisionReasons = ref<Record<string,string>>({})
const discount = ref<number | ''>(''), reason = ref('')
const labels:Record<string,string> = {pending:'待审核',approved:'已批准',rejected:'已驳回',withdrawn:'已撤回'}
const formatDiscount = (bps:number) => bps === 0 ? '全免' : String(bps / 1000) + '折'
const base = '/admin/v1/handoff-services'
const listPath = () => base + '/lines/' + encodeURIComponent(props.lineId) + '/discount-requests'
let signature = '', requestKey = ''

async function open() {
  visible.value = true
  await load()
}
async function load() {
  loading.value = true
  loaded.value = false
  error.value = ''
  try {
    const rows = await request<DiscountRequest[]>(listPath())
    canApply.value = false
    canReview.value = false
    if (auth.hasPermission('handoff.discount.apply') || auth.hasPermission('handoff.discount.review')) {
      const scope = await fetchWorkspace()
      canApply.value = !!scope.currentStoreId && auth.hasPermission('handoff.discount.apply')
      canReview.value = !scope.currentStoreId && scope.scope === 'headquarters' && auth.hasPermission('handoff.discount.review')
    }
    records.value = rows
    loaded.value = true
  } catch(e) {
    error.value = e instanceof Error ? e.message : '读取减免记录失败'
  } finally {
    loading.value = false
  }
}
async function send(path:string,data:object) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await request(path,{method:'POST',body:JSON.stringify(data)})
    signature = ''
    reason.value = ''
    discount.value = ''
    decisionReasons.value = {}
    await load()
  } catch(e) {
    error.value = e instanceof Error ? e.message : '提交减免操作失败'
  } finally {
    busy.value = false
  }
}
function apply() {
  if (discount.value === '' || !reason.value) return
  const data = {discountBps:Math.round(discount.value * 1000),reason:reason.value}
  const next = props.lineId + JSON.stringify(data)
  if (next !== signature) {
    signature = next
    requestKey = crypto.randomUUID()
  }
  return send(listPath(),{...data,requestKey})
}
function decide(record:DiscountRequest,action:'withdraw'|'approve'|'reject') {
  const explanation = decisionReasons.value[record.id]
  if (explanation) return send(base + '/discount-requests/' + encodeURIComponent(record.id) + '/decision',{action,reason:explanation})
}
</script>
<style scoped>
article, form { display: grid; gap: .5rem; padding: .8rem 0; border-bottom: 1px solid var(--el-border-color); }
label { display: grid; gap: .3rem; }
p { margin: .25rem 0; }
[role="alert"] { color: var(--el-color-danger); }
</style>
