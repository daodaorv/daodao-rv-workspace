<template>
  <div class="page media-library-page">
    <section class="toolbar"><div><p class="eyebrow">内容与资源</p><h2>媒体资源中心</h2><p class="muted">统一查看本地上传和 OSS 镜像资源，业务页面通过资产选择器引用。</p></div><div class="toolbar__actions"><el-input v-model="keyword" clearable placeholder="文件名 / 对象路径" @keyup.enter="load" /><el-button type="primary" @click="load">刷新</el-button><el-button type="primary" @click="pickFile">上传媒体</el-button><input ref="fileInput" type="file" accept="image/*,video/*" hidden @change="upload" /></div></section>
    <el-alert v-if="error" type="error" :closable="false" :title="error" />
    <el-table v-loading="loading" :data="items" border row-key="id" empty-text="暂无媒体资源"><el-table-column prop="filename" label="文件名" min-width="220" /><el-table-column prop="kind" label="来源目录" width="180" /><el-table-column prop="mimeType" label="类型" width="160" /><el-table-column label="预览" width="110"><template #default="{row}"><img v-if="row.mimeType.startsWith('image/')" :src="row.url" class="preview" /><el-link v-else :href="row.url" target="_blank">打开</el-link></template></el-table-column><el-table-column prop="createdAt" label="上传时间" width="190" /></el-table>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElButton, ElInput, ElLink, ElMessage, ElTable, ElTableColumn, ElAlert } from 'element-plus'
import { listMediaAssets, uploadMediaAsset, type MediaAsset } from '@/api/media-library'
const keyword=ref(''), loading=ref(false), error=ref(''), items=ref<MediaAsset[]>([]), fileInput=ref<HTMLInputElement|null>(null)
async function load(){loading.value=true;error.value='';try{items.value=(await listMediaAssets({keyword:keyword.value,page:1,pageSize:50})).items}catch(e){error.value=e instanceof Error?e.message:'媒体资源加载失败'}finally{loading.value=false}}
function pickFile(){fileInput.value?.click()}
async function upload(event:Event){const file=(event.target as HTMLInputElement).files?.[0];if(!file)return;try{await uploadMediaAsset(file);ElMessage.success('媒体已上传');await load()}catch(e){error.value=e instanceof Error?e.message:'媒体上传失败'}finally{if(fileInput.value)fileInput.value.value=''}}
onMounted(load)
</script>

<style scoped>.media-library-page{padding:24px}.toolbar{display:flex;justify-content:space-between;gap:20px}.toolbar__actions{display:flex;align-items:center;gap:8px}.preview{width:64px;height:48px;object-fit:cover;border-radius:4px}</style>
