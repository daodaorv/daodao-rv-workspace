<template>
  <LibraryMediaPicker :accept="['image/jpeg', 'image/png', 'image/webp']" :folder-name="folderName" :disabled="uploading" with-upload @select="assets => model = assets[0].url" @upload="input?.click()" />
  <input ref="input" type="file" hidden accept="image/jpeg,image/png,image/webp" @change="upload" />
  <span v-if="uploading" role="status">正在上传封面…</span>
  <img v-if="model" :src="model" width="80" alt="已选封面" />
</template>
<script setup lang="ts">
import { ref, onBeforeUnmount } from 'vue'
import { ElMessage } from 'element-plus'
import { request } from '@/api/http'
import LibraryMediaPicker from './LibraryMediaPicker.vue'
const props = defineProps<{ domain: 'campsites' | 'tours'; folderName: string }>()
const model = defineModel<string>()
const emit = defineEmits<{ uploading: [value: boolean] }>()
const input = ref<HTMLInputElement>()
const uploading = ref(false)
let active = true
onBeforeUnmount(() => { active = false; emit('uploading', false) })
async function upload(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file || uploading.value) return
  uploading.value = true
  emit('uploading', true)
  try {
    const body = new FormData()
    body.append('file', file)
    const asset = await request<{ url: string }>(`/admin/v1/${props.domain}/assets/draft`, { method: 'POST', body })
    if (active) model.value = asset.url
  } catch (error) {
    if (active) ElMessage.error(error instanceof Error ? error.message : '封面上传失败')
  } finally {
    uploading.value = false
    if (active) emit('uploading', false)
  }
}
</script>
