<template>
  <view v-if="vehicle.image || vehicle.images?.length" class="card">
    <button v-if="!draft" size="mini" @tap="edit">整理车辆图片</button>
    <view v-else>
      <view>车辆封面</view>
      <image v-if="draft.image" :src="draft.image" mode="aspectFit" />
      <button v-if="draft.image" size="mini" @tap="draft.image = ''">移除封面</button>
      <view v-for="(url, index) in draft.images" :key="index">
        <image :src="url" mode="aspectFit" /><text>轮播图 {{ index + 1 }}</text>
        <button size="mini" @tap="draft.image = url">设为封面</button>
        <button v-if="index" size="mini" @tap="move(index)">上移</button>
        <button size="mini" @tap="draft.images.splice(index, 1)">移出轮播</button>
      </view>
      <view v-if="error" class="error">{{ error }}</view>
      <button size="mini" :disabled="busy" @tap="save">保存图片设置</button>
      <button size="mini" :disabled="busy" @tap="draft = null">取消编辑</button>
    </view>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { request } from '../utils/api.js'
const props = defineProps({ vehicle: { type: Object, required: true } })
const emit = defineEmits(['refresh'])
const draft = ref(null), busy = ref(false), error = ref('')
function edit() { error.value = ''; draft.value = { image: props.vehicle.image, images: [...props.vehicle.images] } }
function move(index) { draft.value.images.splice(index - 1, 0, draft.value.images.splice(index, 1)[0]) }
async function save() {
  if (busy.value) return
  busy.value = true
  try {
    await request('/ops/v1/vehicles/' + encodeURIComponent(props.vehicle.id) + '/gallery', { method: 'PATCH', data: { previous: { image: props.vehicle.image, images: props.vehicle.images }, changes: draft.value } })
    emit('refresh')
  } catch (cause) {
    if ([403,404,409].includes(cause.statusCode)) { uni.showModal({ title: '图片设置未保存', content: cause.message, showCancel: false }); emit('refresh') }
    else error.value = cause.message || '图片设置保存失败'
  } finally { busy.value = false }
}
</script>
