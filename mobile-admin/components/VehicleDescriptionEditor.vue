<template>
  <view class="card">
    <MediaSourcePicker ref="mediaPicker" />
    <button v-if="!draft" size="mini" @tap="edit">编辑车辆详情图文</button>
    <view v-else>
      <BrandDescriptionEditor :media-busy="busy" @insert-media="add($event.kind, $event.position)" removable :document="draft" @update="draft = $event" @editing="editing = $event" />
      <view v-if="error" class="error">{{ error }}</view>
      <button size="mini" :disabled="busy || editing" @tap="save">保存车辆详情</button>
      <button size="mini" :disabled="busy" @tap="cancel">取消编辑</button>
    </view>
  </view>
</template>
<script setup>
import MediaSourcePicker from './MediaSourcePicker.vue'
import { ref } from 'vue'
import BrandDescriptionEditor from './BrandDescriptionEditor.vue'
import { getSessionAccountId, request } from '../utils/api.js'
import { createVehicleDescriptionUploads } from '../utils/vehicle-description-uploads.js'
const mediaPicker = ref(null)
const props = defineProps({ vehicle: { type: Object, required: true } })
const emit = defineEmits(['refresh', 'drafting'])
const draft = ref(null), busy = ref(false), editing = ref(false), error = ref('')
let uploads, actor
function edit() {
  actor = getSessionAccountId()
  uploads = createVehicleDescriptionUploads()
  draft.value = JSON.parse(JSON.stringify(props.vehicle.richContent))
  emit('drafting', true)
  editing.value = false
  error.value = ''
}
function cancel() {
  draft.value = null
  emit('drafting', false)
}
async function add(kind, position) {
  if (busy.value || editing.value) return
  busy.value = true
  try { await uploads.add(kind, draft.value, actor, mediaPicker.value, props.vehicle.model, position) }
  catch (cause) { if (!String(cause.errMsg || '').includes('cancel')) error.value = cause.message || '详情媒体上传失败' }
  finally { busy.value = false }
}
async function save() {
  if (busy.value || editing.value || actor !== getSessionAccountId()) return
  busy.value = true
  try {
    await request('/ops/v1/vehicles/' + encodeURIComponent(props.vehicle.id) + '/description', { method: 'PATCH', data: { previous: props.vehicle.richContent, richContent: draft.value, mediaUploadSessionIds: [...uploads.used] } })
    emit('refresh')
  } catch (cause) {
    if ([403,404,409].includes(cause.statusCode)) { uni.showModal({ title: '车辆详情未保存', content: cause.message, showCancel: false }); emit('refresh') }
    else error.value = cause.message || '车辆详情保存失败'
  } finally { busy.value = false }
}
</script>
