<template>
  <section class="paper-panel">
    <h3>纸质签字回传与复核</h3>
    <p>上传全部主表与附件，一页一张。车况或条款有手工改写时，应先更正验收版本再重新签署。上传人与复核人必须不同。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button :disabled="busy" @click="load">刷新纸签记录</el-button>
    <template v-if="status === 'awaiting_signatures'">
      <el-checkbox-group v-model="roles" :disabled="busy"><el-checkbox value="customer">客户本人纸签</el-checkbox><el-checkbox value="staff">上传员工本人纸签</el-checkbox></el-checkbox-group>
      <el-form label-position="top" :disabled="busy">
        <el-form-item label="实际纸签时间"><el-date-picker v-model="signedAt" type="datetime" placeholder="选择实际签署时间" /></el-form-item>
        <el-form-item label="原件保管位置"><el-input v-model="location" maxlength="500" placeholder="门店、档案柜及档案编号，至少5字" /></el-form-item>
        <el-form-item label="已签纸质总页数（含附件）"><el-input-number v-model="pageCount" :min="1" :max="100" /></el-form-item>
        <el-form-item label="逐页上传签回照片"><input type="file" accept="image/png,image/jpeg,image/webp" :disabled="busy" @change="upload" /></el-form-item>
      </el-form>
      <div v-for="(asset,index) in assets" :key="asset"><el-button :disabled="busy" @click="preview(asset)">查看第{{ index+1 }}页</el-button><el-button :disabled="busy" @click="assets.splice(index,1)">移出本次回传</el-button></div>
      <el-button :loading="busy" :disabled="!roles.length || assets.length !== pageCount || !signedAt || location.trim().length < 5" @click="submit">提交纸签待复核</el-button>
    </template>
    <article v-for="paper in papers" :key="paper.id">
      <p>版本{{ paper.version }} · {{ statusLabels[paper.status] }} · {{ paper.pageCount }}页 · {{ paper.roles.map(role=>role==='staff'?'员工':'客户').join('、') }}</p>
      <p>签署时间：{{ new Date(paper.signedAt).toLocaleString('zh-CN') }} · 原件：{{ paper.originalLocation }}</p>
      <el-button v-for="(asset,index) in paper.assetIds" :key="asset" :disabled="busy" @click="preview(asset)">核对第{{ index+1 }}页</el-button>
      <p v-if="paper.reviewNote">复核意见：{{ paper.reviewNote }}</p>
      <div v-if="paper.status==='pending'">
        <el-checkbox-group v-model="checks" :disabled="busy"><el-checkbox value="pages">全部页面清晰齐全</el-checkbox><el-checkbox value="signers">签名及身份核实</el-checkbox><el-checkbox value="version">单号版本匹配</el-checkbox><el-checkbox value="changes">无手工改写</el-checkbox></el-checkbox-group>
        <el-input v-model="note" :disabled="busy" maxlength="1000" placeholder="复核意见，至少5字" />
        <el-button :disabled="busy || checks.length !== 4 || note.trim().length < 5 || !paper.assetIds.every(asset=>viewed.includes(asset))" @click="review(paper.id,true)">复核通过并确认对应角色</el-button>
        <el-button :disabled="busy || note.trim().length < 5" @click="review(paper.id,false)">驳回补证</el-button>
      </div>
    </article>
    <el-dialog v-model="previewVisible" title="纸签页面核对" width="min(900px,96vw)" append-to-body @closed="clearPreview"><img v-if="previewUrl" :src="previewUrl" alt="纸签扫描页" style="max-width:100%" /></el-dialog>
  </section>
</template>
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { request, requestText } from '../../api/http'
const props=defineProps<{path:string;version:number;contentHash:string;status:string}>()
const emit=defineEmits<{changed:[]}>()
interface Paper {id:string;version:number;status:string;pageCount:number;roles:string[];assetIds:string[];signedAt:string;originalLocation:string;reviewNote:string|null}
const papers=ref<Paper[]>([]),roles=ref<string[]>(['customer']),signedAt=ref<Date|null>(null),location=ref(''),pageCount=ref(1),assets=ref<string[]>([])
const busy=ref(false),error=ref(''),note=ref(''),checks=ref<string[]>([]),viewed=ref<string[]>([]),previewVisible=ref(false),previewUrl=ref('')
const statusLabels:Record<string,string>={pending:'待复核',approved:'已核验',rejected:'已驳回'}
function clearPreview(){if(previewUrl.value)URL.revokeObjectURL(previewUrl.value);previewUrl.value=''}
onBeforeUnmount(clearPreview)
async function load(){busy.value=true;error.value='';try{papers.value=await request<Paper[]>(props.path+'/paper')}catch(e){error.value=e instanceof Error?e.message:'加载纸签记录失败'}finally{busy.value=false}}
onMounted(load)
watch(()=>props.version,()=>{assets.value=[];checks.value=[];viewed.value=[];note.value='';load()})
async function preview(id:string){try{const response=await requestText(props.path+'/paper/photos/'+encodeURIComponent(id));clearPreview();previewUrl.value=URL.createObjectURL(await response.blob());previewVisible.value=true;if(!viewed.value.includes(id))viewed.value.push(id)}catch(e){error.value=e instanceof Error?e.message:'照片加载失败'}}
async function upload(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0];if(!file)return;if(file.size>5*1024*1024){error.value='每张不超过5MB';input.value='';return}busy.value=true;error.value='';try{const form=new FormData();form.append('file',file);const result=await request<{id:string}>(props.path+'/paper/photos',{method:'POST',body:form});assets.value.push(result.id)}catch(e){error.value=e instanceof Error?e.message:'上传失败'}finally{busy.value=false;input.value=''}}
async function submit(){busy.value=true;error.value='';try{await request(props.path+'/paper',{method:'POST',body:JSON.stringify({expectedVersion:props.version,contentHash:props.contentHash,roles:roles.value,assetIds:assets.value,signedAt:signedAt.value!.toISOString(),originalLocation:location.value,pageCount:pageCount.value})});assets.value=[];await load()}catch(e){error.value=e instanceof Error?e.message:'提交失败，当前资料已保留'}finally{busy.value=false}}
async function review(id:string,approved:boolean){busy.value=true;error.value='';try{await request(props.path+'/paper/'+encodeURIComponent(id)+'/review',{method:'POST',body:JSON.stringify({approved,note:note.value,checkedAllPages:checks.value.includes('pages'),checkedSigners:checks.value.includes('signers'),checkedVersion:checks.value.includes('version'),noHandwrittenChanges:checks.value.includes('changes')})});checks.value=[];note.value='';await load();emit('changed')}catch(e){error.value=e instanceof Error?e.message:'复核失败'}finally{busy.value=false}}
</script>
<style scoped>.paper-panel{margin-top:24px;border-top:1px solid #ddd;padding-top:12px}article{padding:16px 0;border-bottom:1px solid #ddd}</style>
