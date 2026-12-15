<template>
  <section class="media">
    <input ref="fileInput" hidden type="file" accept="image/jpeg,image/png,image/webp" @change="handleFile" />
    <div class="controls">
      <LibraryMediaPicker v-for="kind in kinds" :key="kind.value" :label="kind.label" :folder-name="offerId" folder-domain="special-offers" :owner-id="offerId" :disabled="busy" :accept="['image/jpeg','image/png','image/webp']" @select="assets => bind({assetId:assets[0].id},kind.value)" />
      <el-button :disabled="busy" @click="choose('cover')">上传封面</el-button>
      <el-button :disabled="busy" @click="choose('gallery')">上传相册图片</el-button>
      <el-button link :disabled="busy" @click="refresh">刷新图片</el-button>
    </div>
    <p>图片修改即时生效。移除引用不会删除素材库中的原文件。</p>
    <el-alert v-if="error" type="error" :title="error" :closable="false"/>
    <div class="items">
      <figure v-for="item in assets" :key="item.purpose + item.assetId">
        <img v-if="item.purpose !== 'video'" :src="item.url" :alt="item.filename" />
        <figcaption>{{ purposeNames[item.purpose] }} · {{ item.filename }}</figcaption>
        <el-button type="danger" link :disabled="busy" @click="remove(item)">移除引用</el-button>
      </figure>
    </div>
  </section>
</template>
<script setup lang="ts">
import { ref, onMounted, watch } from 'vue'
import { ElAlert, ElButton, ElMessage } from 'element-plus'
import LibraryMediaPicker from '@/shared/components/LibraryMediaPicker.vue'
import { fetchSpecialOfferAssets, uploadAdminSpecialOfferAsset, unlinkSpecialOfferAsset } from '@/api/special-offers'
import type { OfferAsset } from '@/api/types/special-offers'
const props=defineProps<{offerId:string}>()
const emit=defineEmits<{cover:[url:string]; busy:[value:boolean]}>()
const fileInput=ref<HTMLInputElement>()
const selected=ref<'cover'|'gallery'>('cover')
const assets=ref<OfferAsset[]>([])
const busy=ref(false)
const error=ref('')
const kinds=[{value:'cover',label:'从素材库选择封面'},{value:'gallery',label:'从素材库选择相册图片'}] as const
const purposeNames={cover:'封面',gallery:'相册',detail:'详情',video:'视频'}
const added=new Map<string,OfferAsset>()
watch(busy,value=>emit('busy',value),{flush:'sync'})
async function read() {
  assets.value=await fetchSpecialOfferAssets(props.offerId)
  emit('cover',assets.value.find(i=>i.purpose==='cover')?.url || '')
}
async function perform(action:()=>Promise<void>) {
  if (busy.value) return
  busy.value=true
  error.value=''
  try { await action() }
  catch(e) {error.value=e instanceof Error ? e.message : '媒体操作失败，请重试'}
  finally {busy.value=false}
}
function refresh() {return perform(read)}
function choose(purpose:'cover'|'gallery') {
  selected.value=purpose
  fileInput.value?.click()
}
function handleFile(event:Event) {
  const input=event.target as HTMLInputElement
  const file=input.files?.[0]
  input.value=''
  if(file) void bind(file,selected.value)
}
function bind(file:File|{assetId:string}, purpose:'cover'|'gallery') {
  return perform(async()=>{
    const result=await uploadAdminSpecialOfferAsset(props.offerId,file,purpose)
    if(!assets.value.some(i=>i.assetId===result.assetId && i.purpose===purpose)){
      added.set(purpose+result.assetId,{...result,purpose,filename:''})
    }
    await read()
    ElMessage.success('套餐图片已保存')
  })
}
function remove(item:OfferAsset) {
  return perform(async()=>{
    await unlinkSpecialOfferAsset(props.offerId,item)
    added.delete(item.purpose+item.assetId)
    await read()
  })
}
async function releaseDraftAssets() {
  for(const [key,item] of added) {
    await unlinkSpecialOfferAsset(props.offerId,item)
    added.delete(key)
  }
}
defineExpose({releaseDraftAssets})
onMounted(refresh)
</script>
<style scoped>
.media{grid-column:1/-1}
.controls,.items{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
p,figcaption{color:var(--dd-text-secondary);font-size:13px}
figure{width:120px;margin:0}
img{width:100%;height:80px;object-fit:cover;border-radius:8px}
figcaption{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style>
