<template>
  <el-button @click="load">复核总部代办</el-button>
  <el-dialog v-model="open" title="复核总部代办" width="min(560px, 95vw)" @closed="clearPreview">
    <div v-loading="busy">
      <p v-if="error" role="alert">{{ error }}</p>
      <template v-if="item">
        <p>申请人 {{ item.applicantName }}</p><p>现场人员 {{ item.onsitePerson }}</p><p>代办原因 {{ item.reason }}</p>
        <el-button v-for="(id, index) in item.assetIds" :key="id" @click="preview(id)">查看原始凭证 {{ index + 1 }}</el-button>
        <video v-if="url && video" :src="url" controls /><img v-else-if="url" :src="url" alt="代办原始凭证" />
        <template v-if="item.canReview">
          <el-input v-model="note" type="textarea" maxlength="1000" aria-label="复核意见" placeholder="填写复核意见" />
          <el-button v-if="item.revokeOnly" :disabled="busy || !note.trim()" @click="review('revoke')">原申请人已失去签署权限，作废申请</el-button>
          <el-button v-else :disabled="busy || !note.trim()" @click="review('rejected')">驳回</el-button>
          <el-button v-if="!item.revokeOnly" type="primary" :disabled="busy || !note.trim()" @click="review('approved')">通过</el-button>
        </template>
        <p v-else>请由另一名授权总部员工复核。</p>
      </template>
      <p v-else-if="!busy && !error">当前任务没有待复核申请。</p>
    </div>
  </el-dialog>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request, requestBlob } from '../../api/http'
interface Application { revokeOnly?: boolean; id: string; applicantName: string; onsitePerson: string; reason: string; assetIds: string[]; canReview: boolean }
const props = defineProps<{ taskId: string }>()
const path = () => `/admin/v1/handoff-delegations/${encodeURIComponent(props.taskId)}`
const item = ref<Application | null>(null)
const note = ref(''), error = ref(''), url = ref('')
const busy = ref(false), open = ref(false), video = ref(false)
function clearPreview() { if (url.value) URL.revokeObjectURL(url.value); url.value = '' }
onBeforeUnmount(() => { open.value = false; clearPreview() })
async function run(action: () => Promise<void>) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { await action() } catch (cause) { error.value = cause instanceof Error ? cause.message : '操作失败，请重试' } finally { busy.value = false }
}
async function load() {
  open.value = true; item.value = null; note.value = ''; clearPreview()
  await run(async () => { item.value = await request<Application | null>(path() + '/pending') })
}
async function preview(id: string) {
  await run(async () => {
    clearPreview()
    const blob = await requestBlob(`${path()}/${encodeURIComponent(item.value!.id)}/evidence/${encodeURIComponent(id)}`)
    if (open.value) { video.value = blob.type.startsWith('video/'); url.value = URL.createObjectURL(blob) }
  })
}
async function review(decision: 'approved' | 'rejected' | 'revoke') {
  await run(async () => {
    await request(`${path()}/${encodeURIComponent(item.value!.id)}/review`, { method: 'POST', body: JSON.stringify({ decision, note: note.value.trim() }) })
    open.value = false; ElMessage.success(decision === 'revoke' ? '已作废，请由接手人重新申请代办' : decision === 'approved' ? '已通过代办申请' : '已驳回代办申请')
  })
}
</script>
<style scoped>img, video { display: block; max-width: 100%; max-height: 42vh; margin: 12px 0; } .el-textarea { margin: 12px 0; }</style>
