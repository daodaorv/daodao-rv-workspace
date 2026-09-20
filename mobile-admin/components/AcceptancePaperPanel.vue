<template>
  <view class="paper-panel">
    <text class="line">纸质签字回传</text>
    <text class="line">每页拍一张清晰照片，含主表及全部附件；上传后由另一位PC管理人员复核。热敏摘要不能作为完整签回件。</text>
    <text v-if="message" class="line">{{ message }}</text>
    <button :disabled="busy" @click="load">刷新纸签记录</button>
    <view v-if="status==='awaiting_signatures'">
      <checkbox-group @change="roles=$event.detail.value"><label><checkbox value="customer" :checked="roles.includes('customer')" :disabled="busy" />客户本人纸签</label><label><checkbox value="staff" :checked="roles.includes('staff')" :disabled="busy" />上传员工本人纸签</label></checkbox-group>
      <picker mode="date" :value="signedDate" :disabled="busy" @change="signedDate=$event.detail.value"><view class="line">纸签日期：{{ signedDate || '请选择' }}</view></picker>
      <picker mode="time" :value="signedTime" :disabled="busy" @change="signedTime=$event.detail.value"><view class="line">纸签时间（北京时间）：{{ signedTime || '请选择' }}</view></picker>
      <input v-model="location" :disabled="busy" :maxlength="500" placeholder="原件保管门店、档案柜及编号" />
      <input v-model="pageCount" :disabled="busy" type="number" placeholder="全部纸质页数（含附件）" />
      <button :disabled="busy" @click="upload">拍摄一页签回件</button>
      <view v-for="(asset,index) in assets" :key="asset"><button size="mini" :disabled="busy" @click="preview(asset)">查看第{{ index+1 }}页</button><button size="mini" :disabled="busy" @click="assets.splice(index,1)">移出</button></view>
      <button :disabled="busy || !roles.length || !assets.length || assets.length!==Number(pageCount) || !signedDate || !signedTime || location.trim().length<5" @click="submit">提交纸签待复核</button>
    </view>
    <view v-for="paper in papers" :key="paper.id"><text class="line">版本{{ paper.version }} · {{ {pending:'待复核',approved:'已核验',rejected:'已驳回'}[paper.status] }} · {{ paper.pageCount }}页</text><text v-if="paper.reviewNote" class="line">{{ paper.reviewNote }}</text><button v-for="(asset,index) in paper.assetIds" :key="asset" size="mini" :disabled="busy" @click="preview(asset)">查看第{{ index+1 }}页</button></view>
  </view>
</template>
<script setup>
import { ref, onMounted, watch } from 'vue'
import { get, post, API_BASE_URL } from '../utils/request'
import { getAccessToken } from '../utils/session'
const props=defineProps({path:{type:String,required:true},version:{type:Number,required:true},contentHash:{type:String,required:true},status:{type:String,required:true}})
const busy=ref(false),message=ref(''),papers=ref([]),roles=ref(['customer']),signedDate=ref(''),signedTime=ref(''),location=ref(''),pageCount=ref(''),assets=ref([])
async function load(){busy.value=true;message.value='';try{papers.value=await get(props.path+'/paper')}catch(e){message.value=e.message||'加载失败'}finally{busy.value=false}}
onMounted(load)
watch(()=>props.version,()=>{assets.value=[];load()})
async function upload(){busy.value=true;message.value='';try{const selected=await new Promise((resolve,reject)=>uni.chooseImage({count:1,sizeType:['compressed'],sourceType:['camera','album'],success:resolve,fail:reject}));const result=await new Promise((resolve,reject)=>uni.uploadFile({url:API_BASE_URL+props.path+'/paper/photos',filePath:selected.tempFilePaths[0],name:'file',header:{Authorization:'Bearer '+getAccessToken()},success:resolve,fail:reject}));const data=JSON.parse(result.data);if(result.statusCode!==200||data.code!==0)throw new Error(data.message||'上传失败');assets.value.push(data.data.id)}catch(e){message.value=(e.errMsg||'').includes('cancel')?'已取消拍摄':e.message||'上传失败'}finally{busy.value=false}}
async function preview(id){busy.value=true;try{const result=await new Promise((resolve,reject)=>uni.downloadFile({url:API_BASE_URL+props.path+'/paper/photos/'+encodeURIComponent(id),header:{Authorization:'Bearer '+getAccessToken()},success:resolve,fail:reject}));if(result.statusCode!==200)throw new Error('签回件读取失败');uni.previewImage({urls:[result.tempFilePath]})}catch(e){message.value=e.message||'读取失败'}finally{busy.value=false}}
async function submit(){busy.value=true;message.value='';try{await post(props.path+'/paper',{expectedVersion:props.version,contentHash:props.contentHash,roles:roles.value,assetIds:assets.value,signedAt:signedDate.value+'T'+signedTime.value+':00+08:00',originalLocation:location.value,pageCount:Number(pageCount.value)});assets.value=[];await load();message.value='已提交，待另一位管理人员核验；订单尚未因此完成'}catch(e){message.value=e.message||'提交失败，当前资料已保留'}finally{busy.value=false}}
</script>
<style scoped>.paper-panel{margin:24rpx 0;padding:20rpx;border-top:1px solid #ddd}.line{display:block;margin:16rpx 0}input{margin:20rpx 0;background:#f5f7fa;padding:12rpx}</style>
