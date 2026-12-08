<template>
  <view class="direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view class="card">
      <view>{{ campsite ? '营地图片' : '线路图片' }}</view>
      <view v-for="(url, index) in tour.images" :key="url"><image :src="url" mode="aspectFit" /><text v-if="url === tour.coverImage">封面</text>
        <button class="action" v-if="index" :disabled="busy" size="mini" @tap="move(index)">向前移动</button><button class="action" v-if="url !== tour.coverImage" :disabled="busy" size="mini" @tap="remove(url)">移除图片</button>
      </view>
      <button class="action" :disabled="busy" size="mini" @tap="upload('cover')">选择封面</button><button class="action" :disabled="busy" size="mini" @tap="upload('gallery')">添加轮播图</button><view v-if="error" class="error">{{ error }}</view>
    </view>
  </view>
</template>
<script setup>
import { saveMediaSource } from '../utils/media-source.js'
import MediaSourcePicker from './MediaSourcePicker.vue'
import { ref } from 'vue'
import { request } from '../utils/api.js'
const mediaPicker = ref(null)
const props = defineProps({ campsite: { type: Boolean, default: false }, tour: { type: Object, required: true } })
const emit = defineEmits(['images'])
const busy = ref(false), error = ref('')
const path = () => (props.campsite ? '/ops/v1/campsites/' : '/ops/v1/tours/') + encodeURIComponent(props.tour.id) + '/images'
async function run(operation) {
  if (busy.value) return
  busy.value = true; error.value = ''
  try { const result = await operation(); if (result) emit('images', result) }
  catch (cause) { if (!String(cause.errMsg || '').includes('cancel')) error.value = cause.message || '图片处理失败，请重试' }
  finally { busy.value = false }
}
function upload(purpose) {
  return run(async () => {
    const source = await mediaPicker.value.choose('image', props.tour.title || props.tour.name)
    if (!source) return null
    return (await saveMediaSource(path() + '/upload?purpose=' + purpose, source))[props.campsite ? 'campsite' : 'tour']
  })
}
function move(index) {
  const images = [...props.tour.images]; [images[index - 1], images[index]] = [images[index], images[index - 1]]
  return run(() => request(path() + '/order', { method: 'PATCH', data: { images } }))
}
async function remove(url) {
  const ok = await new Promise(resolve => uni.showModal({ title: '移除图片', content: '确认移除该图片？', success: result => resolve(result.confirm), fail: () => resolve(false) }))
  if (ok) return run(() => request(path(), { method: 'DELETE', data: { url } }))
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>
