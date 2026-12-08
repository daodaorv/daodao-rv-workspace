<template>
  <view class="direction-b-screen">
    <MediaSourcePicker ref="mediaPicker" />
    <view class="card">
      <button class="action" v-if="!draft" size="mini" @tap="start">新增旅游产品</button>
      <form v-else @submit="save"><label>产品名称<input v-model.trim="draft.title" maxlength="160" /></label><label>目的地<input v-model.trim="draft.destination" maxlength="160" /></label>
        <label v-for="field in numbers" :key="field.key">{{ field.name }}<input v-model="draft[field.key]" :type="field.type" /></label>
        <button class="action" :disabled="busy" size="mini" @tap="chooseCover">{{ draft.coverImage ? '更换封面图片' : '添加封面图片' }}</button><image v-if="draft.coverImage" :src="draft.coverImage" mode="aspectFit" />
        <button class="action" :class="{ 'action-primary': primary }" :disabled="busy" form-type="submit">保存为下架产品</button><button class="action" size="mini" :disabled="busy" @tap="draft = null">取消</button>
      </form>
      <view v-if="error" class="error">{{ error }}</view>
    </view>
  </view>
</template>
<script setup>
import MediaSourcePicker from './MediaSourcePicker.vue'
import { ref, watch } from 'vue'
import { request, uploadPhoto } from '../utils/api.js'
const mediaPicker = ref(null)
defineProps({ primary: Boolean })
const emit = defineEmits(['created', 'editing'])
const error = ref(''), busy = ref(false), draft = ref(null)
watch(() => Boolean(draft.value), value => emit('editing', value))
const numbers = [{ key: 'days', name: '行程天数', type: 'number' }, { key: 'minPeople', name: '最低成团人数', type: 'number' }, { key: 'maxPeople', name: '最多报名人数', type: 'number' }, { key: 'pricePerPerson', name: '成人价（元）', type: 'digit' }, { key: 'childPrice', name: '儿童价（元）', type: 'digit' }]
function start() {
  if (!busy.value) draft.value = { title: '', destination: '', coverImage: '', days: 1, minPeople: 1, maxPeople: 10, pricePerPerson: 0, childPrice: 0 }
}
async function chooseCover() {
  if (busy.value) return
  const item = draft.value
  busy.value = true; error.value = ''
  try {
    const source = await mediaPicker.value.choose('image', item.title)
    if (!source || draft.value !== item) return
    const asset = source.asset || await uploadPhoto('/ops/v1/tours/assets/draft', source.file)
    if (draft.value === item) item.coverImage = asset.url
  } catch (cause) { error.value = cause.message || '选择封面失败' }
  finally { busy.value = false }
}
async function save() {
  if (busy.value) return
  const data = { ...draft.value, images: [draft.value.coverImage], status: 'inactive' }
  if (!data.coverImage || !data.title || !data.destination) { error.value = '请填写名称、目的地并选择封面'; return }
  for (const field of numbers) { if (String(data[field.key]).trim() === '') { error.value = '请填写' + field.name; return }; data[field.key] = Number(data[field.key]) }
  busy.value = true; error.value = ''
  try { await request('/ops/v1/tours', { method: 'POST', data }); draft.value = null; emit('created') }
  catch (cause) { error.value = cause.message }
  finally { busy.value = false }
}
</script>

<style scoped src="../styles/operations-direction-b.css"></style>
