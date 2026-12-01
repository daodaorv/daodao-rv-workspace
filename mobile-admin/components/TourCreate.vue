<template>
  <view class="direction-b-screen">
    <view class="card">
      <button class="action" v-if="!draft" size="mini" @tap="start">新增旅游产品</button>
      <form v-else @submit="save"><label>产品名称<input v-model.trim="draft.title" maxlength="160" /></label><label>目的地<input v-model.trim="draft.destination" maxlength="160" /></label>
        <label v-for="field in numbers" :key="field.key">{{ field.name }}<input v-model="draft[field.key]" :type="field.type" /></label>
        <picker :range="covers" range-key="filename" @change="draft.coverImage = covers[Number($event.detail.value)].url"><view>{{ draft.coverImage ? '更换封面图片' : '选择媒体库封面图片' }}</view></picker><image v-if="draft.coverImage" :src="draft.coverImage" mode="aspectFit" />
        <button class="action" :class="{ 'action-primary': primary }" :disabled="busy" form-type="submit">保存为下架产品</button><button class="action" size="mini" :disabled="busy" @tap="draft = null">取消</button>
      </form>
      <view v-if="error" class="error">{{ error }}</view>
    </view>
  </view>
</template>
<script setup>
import { ref, watch } from 'vue'
import { request } from '../utils/api.js'
defineProps({ primary: Boolean })
const emit = defineEmits(['created', 'editing'])
const error = ref(''), busy = ref(false), draft = ref(null), covers = ref([])
watch(() => Boolean(draft.value), value => emit('editing', value))
const numbers = [{ key: 'days', name: '行程天数', type: 'number' }, { key: 'minPeople', name: '最低成团人数', type: 'number' }, { key: 'maxPeople', name: '最多报名人数', type: 'number' }, { key: 'pricePerPerson', name: '成人价（元）', type: 'digit' }, { key: 'childPrice', name: '儿童价（元）', type: 'digit' }]
async function start() {
  if (busy.value) return
  busy.value = true; error.value = ''
  try {
    covers.value = await request('/ops/v1/tours/cover-options')
    if (!covers.value.length) { error.value = '媒体资源中心暂无可用的公开封面图片'; return }
    draft.value = { title: '', destination: '', coverImage: '', days: 1, minPeople: 1, maxPeople: 10, pricePerPerson: 0, childPrice: 0 }
  } catch (cause) { error.value = cause.message }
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
