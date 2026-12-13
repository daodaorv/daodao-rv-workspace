<template>
  <view>
    <input v-model.trim="actualWorker" :placeholder="partner ? '实际服务人员姓名' : '实际技师姓名'" maxlength="120" />
    <input v-if="partner" v-model.trim="serviceDocumentNo" placeholder="合作服务单号" maxlength="120" />
    <textarea v-model.trim="result" placeholder="填写实际完工结果" maxlength="2000" />
    <button size="mini" :disabled="busy || assetIds.length >= 30" @tap="addEvidence">上传{{ partner ? '服务单凭证' : '完工凭证' }}（{{ assetIds.length }}）</button>
    <view v-if="error" class="error">{{ error }}</view>
    <button size="mini" :disabled="busy || !actualWorker || !result || !assetIds.length || (partner && !serviceDocumentNo)" @tap="submit">登记完工并提交验收</button>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request, uploadPhoto } from '../utils/api.js'
const props = defineProps({ orderId: { type: String, required: true }, partner: Boolean })
const emit = defineEmits(['saved'])
const actualWorker = ref(''), serviceDocumentNo = ref(''), result = ref(''), assetIds = ref([]), busy = ref(false), error = ref('')
function path(action) { return '/ops/v1/service-work-orders/' + encodeURIComponent(props.orderId) + '/' + action }
async function addEvidence() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const selected = await new Promise(resolve => uni.chooseImage({ count: 1, sourceType: ['camera', 'album'], success: resolve, fail: () => resolve(null) }))
    const file = selected?.tempFilePaths?.[0]
    if (file) {
      const photo = await uploadPhoto(path('evidence/upload'), file)
      assetIds.value.push(photo.id)
    }
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
async function submit() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const proxy = { actualWorker: actualWorker.value, result: result.value }
    if (props.partner) proxy.serviceDocumentNo = serviceDocumentNo.value
    await request(path('complete'), { method: 'POST', data: { assetIds: assetIds.value, proxy } })
    emit('saved')
  } catch (cause) { error.value = cause.message } finally { busy.value = false }
}
</script>
