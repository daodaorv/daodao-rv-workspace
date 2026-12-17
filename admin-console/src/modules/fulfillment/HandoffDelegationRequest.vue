<template>
  <el-button @click="open = true">申请总部代办</el-button>
  <el-button :loading="checking" @click="loadMine(true)">查询本人代办</el-button>
  <span v-if="mine" role="status">{{ delegationStatus[mine.status] || '状态待核对' }}</span>
  <el-button v-if="mine?.status === 'approved'" :loading="checking" @click="readAcceptance">核对并签署</el-button>
  <el-dialog v-model="signOpen" title="核对并签署代办验收" width="min(950px, 95vw)">
    <template v-if="review">
      <p>验收版本 {{ review.version }}</p>
      <iframe title="待签署验收单与照片" :srcdoc="review.html" sandbox="" style="width: 100%; height: 52vh; border: 1px solid #8897a8" />
      <AcceptanceSignaturePad :path="`${review.path}/sign`" :version="review.version" :content-hash="review.contentHash" @signed="onSigned" />
    </template>
  </el-dialog>
  <el-dialog v-model="open" title="申请总部代办" width="min(480px, 95vw)" :before-close="close">
    <el-form label-position="top" @submit.prevent="submit">
      <el-form-item label="实际现场人员" required><el-input v-model="onsitePerson" maxlength="120" /></el-form-item>
      <el-form-item label="代办原因" required><el-input v-model="reason" type="textarea" maxlength="1000" /></el-form-item>
      <el-form-item label="原始凭证" required><input type="file" accept="image/*,video/*" @change="chooseFile" /></el-form-item>
      <el-button type="primary" native-type="submit" :loading="busy" :disabled="!onsitePerson.trim() || !reason.trim() || !file">提交复核</el-button>
    </el-form>
  </el-dialog>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '../../api/http'
import AcceptanceSignaturePad from './AcceptanceSignaturePad.vue'

const props = defineProps<{ taskId: string }>()
const emit = defineEmits<{ signed: [] }>()
const open = ref(false)
const busy = ref(false)
const onsitePerson = ref('')
const reason = ref('')
const file = ref<File>()
const assetId = ref('')
const checking = ref(false)
const signOpen = ref(false)
type Delegation = { id: string; status: 'pending_review' | 'approved' | 'rejected' | 'executed' | 'expired' }
type Review = { version: number; contentHash: string; html: string }
const mine = ref<Delegation | null>(null)
const review = ref<(Review & { path: string }) | null>(null)
const delegationStatus = { pending_review: '待复核', approved: '复核通过，待代办签署', rejected: '复核未通过', executed: '已完成代办签署', expired: '申请已失效' }
const delegationPath = () => `/admin/v1/handoff-delegations/${encodeURIComponent(props.taskId)}`

async function loadMine(showResult = false) {
  checking.value = true
  try {
    mine.value = await request<Delegation | null>(`${delegationPath()}/mine`)
    if (showResult && !mine.value) ElMessage.info('暂无本人代办申请')
  } catch (error) {
    if (showResult) ElMessage.error(error instanceof Error ? error.message : '查询代办申请失败')
  } finally { checking.value = false }
}
onMounted(() => loadMine())

async function readAcceptance() {
  if (mine.value?.status !== 'approved') return
  checking.value = true
  const path = `/admin/v1/fulfillment/tasks/${encodeURIComponent(props.taskId)}/acceptance/delegations/${encodeURIComponent(mine.value.id)}`
  try {
    review.value = { ...await request<Review>(path), path }
    signOpen.value = true
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '读取待签验收失败') }
  finally { checking.value = false }
}

function onSigned() {
  signOpen.value = false
  review.value = null
  ElMessage.success('总部代办签署已保存')
  void loadMine()
  emit('signed')
}

function close(done: () => void) { if (!busy.value) done() }
function chooseFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
  assetId.value = ''
}
async function submit() {
  if (busy.value || !file.value || !onsitePerson.value.trim() || !reason.value.trim()) return
  busy.value = true
  const path = delegationPath()
  try {
    if (!assetId.value) {
      const form = new FormData()
      form.append('file', file.value)
      assetId.value = (await request<{ id: string }>(`${path}/evidence`, { method: 'POST', body: form })).id
    }
    mine.value = await request<Delegation>(path, { method: 'POST', body: JSON.stringify({ onsitePerson: onsitePerson.value.trim(), reason: reason.value.trim(), assetIds: [assetId.value] }) })
    open.value = false
    ElMessage.success('申请已提交，待另一名总部人员复核')
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '提交代办申请失败') }
  finally { busy.value = false }
}
</script>
