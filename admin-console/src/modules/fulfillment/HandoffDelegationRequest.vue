<template>
  <el-button @click="open = true">申请总部代办</el-button>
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
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '../../api/http'

const props = defineProps<{ taskId: string }>()
const open = ref(false)
const busy = ref(false)
const onsitePerson = ref('')
const reason = ref('')
const file = ref<File>()
const assetId = ref('')

function close(done: () => void) { if (!busy.value) done() }
function chooseFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0]
  assetId.value = ''
}
async function submit() {
  if (busy.value || !file.value || !onsitePerson.value.trim() || !reason.value.trim()) return
  busy.value = true
  const path = `/admin/v1/handoff-delegations/${encodeURIComponent(props.taskId)}`
  try {
    if (!assetId.value) {
      const form = new FormData()
      form.append('file', file.value)
      assetId.value = (await request<{ id: string }>(`${path}/evidence`, { method: 'POST', body: form })).id
    }
    await request(path, { method: 'POST', body: JSON.stringify({ onsitePerson: onsitePerson.value.trim(), reason: reason.value.trim(), assetIds: [assetId.value] }) })
    open.value = false
    ElMessage.success('申请已提交，待另一名总部人员复核')
  } catch (error) { ElMessage.error(error instanceof Error ? error.message : '提交代办申请失败') }
  finally { busy.value = false }
}
</script>
