<template>
  <view class="parking-page">
    <text v-if="error" class="error">{{error}}</text>
    <template v-if="!selected">
      <text class="heading">静态托管现场</text><button size="mini" :disabled="loading" @click="load">刷新</button>
      <text v-if="!loading && !rows.length" class="copy">暂无指派给我的静态托管车辆</text>
      <view v-for="row in rows" :key="row.id" class="row">
        <text class="title">{{row.vehicle?.licensePlate || row.licensePlate}} · {{row.vehicleName}}</text><text class="copy">{{row.store?.name}} · {{row.ownerName}} {{row.contactPhone}}</text>
        <text class="copy">{{statusNames[row.status] || row.status}} · {{row.paymentStatus==='PAID'?'已支付':'待支付'}}</text>
        <button v-if="row.status==='APPROVED' && row.paymentStatus==='PAID'" @click="open(row,'intake')">门店验车入场</button>
        <button v-if="row.vehicle" @click="open(row,'records')">维护与特殊事件</button>
      </view>
    </template>
    <template v-else>
      <button size="mini" @click="selected=null">返回车辆列表</button><text class="title">{{selected.licensePlate}} · {{selected.store?.name}}</text>
      <template v-if="mode==='intake'">
        <input v-model="intake.vin" class="field" placeholder="17位 VIN" maxlength="17" /><input v-model="intake.licensePlate" class="field" placeholder="车牌" />
        <input v-model="intake.vehicleName" class="field" placeholder="车辆名称" /><input v-model.number="intake.mileage" type="number" class="field" placeholder="里程（公里）" />
        <input v-model="intake.signerName" class="field" placeholder="交车确认人姓名" /><textarea v-model="intake.description" class="field" placeholder="验车结论：车况、油电水、设备及交接情况" />
      </template>
      <template v-if="mode==='records'">
        <radio-group class="options" @change="record.kind=$event.detail.value"><label><radio value="maintenance" :checked="record.kind==='maintenance'" />日常维护</label><label><radio value="incident" :checked="record.kind==='incident'" />特殊事件</label></radio-group>
        <picker :range="categoryOptions" range-key="label" @change="record.category=categoryOptions[Number($event.detail.value)].value"><view class="field">{{categories[record.category]}}</view></picker>
        <textarea v-model="record.description" class="field" placeholder="维护内容或事件经过" />
      </template>
      <template v-if="mode==='resolve'">
        <radio-group class="options" @change="resolution.status=$event.detail.value"><label><radio value="processing" :checked="resolution.status==='processing'" />处理中</label><label><radio value="resolved" :checked="resolution.status==='resolved'" />已解决</label></radio-group>
        <textarea v-model="resolution.description" class="field" placeholder="处理措施及结果" />
      </template>
      <view class="options"><button size="mini" :disabled="uploading||busy" @click="chooseMedia(false)">拍照或选图</button><button size="mini" :disabled="uploading||busy" @click="chooseMedia(true)">拍摄或选择视频</button></view>
      <text v-if="uploading" class="copy">上传中…</text><view class="media"><view v-for="m in media" :key="m.id"><image v-if="m.type==='image'" class="photo" :src="m.url" mode="aspectFit" @click="preview(m.url,media)" /><video v-else class="video" :src="m.url" controls /><button size="mini" @click="media=media.filter(x=>x.id!==m.id)">移除</button></view></view>
      <button :disabled="busy||uploading" @click="submit">{{busy?'提交中…':mode==='intake'?'确认验车入场':mode==='resolve'?'提交处理结果':'保存服务记录'}}</button>
      <template v-if="mode==='records'">
        <text class="heading">服务记录</text>
        <view v-for="r in records" :key="r.id" class="row"><text class="title">{{categories[r.category]}} · {{recordStatuses[r.status]}}</text><text class="copy">{{new Date(r.occurredAt).toLocaleString()}}</text><text class="description">{{r.description}}</text>
          <view class="media"><template v-for="m in r.media" :key="m.id"><image v-if="m.type==='image'" class="photo" :src="m.url" mode="aspectFit" @click="preview(m.url,r.media)"/><video v-else class="video" :src="m.url" controls /></template></view>
          <view v-for="u in r.updates" :key="u.id" class="update"><text class="copy">{{new Date(u.createdAt).toLocaleString()}} · {{recordStatuses[u.status]}}</text><text class="description">{{u.description}}</text><view class="media"><template v-for="m in u.media" :key="m.id"><image v-if="m.type==='image'" class="photo" :src="m.url" mode="aspectFit" @click="preview(m.url,u.media)"/><video v-else class="video" :src="m.url" controls /></template></view></view>
          <button v-if="r.kind==='incident' && r.status!=='resolved'" size="mini" @click="resolve(r)">处理事件</button>
        </view>
      </template>
    </template>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { get, post, API_BASE_URL } from '@/utils/request'
import { getAccessToken } from '@/utils/session'
const base='/ops/v1/hosting/static-parking'
const rows=ref([]),selected=ref(null),mode=ref('intake'),loading=ref(false),busy=ref(false),uploading=ref(false),error=ref(''),records=ref([]),media=ref([]),recordId=ref('')
const intake=ref({vin:'',licensePlate:'',vehicleName:'',mileage:0,signerName:'',description:''}),record=ref({kind:'maintenance',category:'cleaning',description:''}),resolution=ref({status:'processing',description:''})
const statusNames={PENDING_REVIEW:'待审核',APPROVED:'待验车入场',ACTIVE:'托管中',REJECTED:'已驳回'}
const recordStatuses={completed:'已完成',open:'待处理',processing:'处理中',resolved:'已解决'}
const categories={cleaning:'清洁',battery:'电瓶养护',utilities:'水电补给',inspection:'检查',repair:'维修',damage:'损伤',accident:'事故',weather:'天气',theft:'失窃',other:'其他'}
const categoryOptions=Object.entries(categories).map(([value,label])=>({value,label}))
async function load(){if(!getAccessToken()){uni.reLaunch({url:'/pages/login/index'});return}loading.value=true;error.value='';try{const data=await get(`${base}/workbench`);rows.value=Array.isArray(data)?data:[]}catch(e){error.value=e.message||'加载失败'}finally{loading.value=false}}
async function open(row,nextMode){selected.value=row;mode.value=nextMode;media.value=[];error.value='';if(nextMode==='intake'){intake.value={vin:'',licensePlate:row.licensePlate||'',vehicleName:row.vehicleName||'',mileage:0,signerName:row.ownerName||'',description:''}}else{record.value={kind:'maintenance',category:'cleaning',description:''};try{const data=await get(`${base}/${row.id}/records`);records.value=Array.isArray(data)?data:[]}catch(e){error.value=e.message||'加载记录失败'}}}
function resolve(r){recordId.value=r.id;mode.value='resolve';resolution.value={status:'processing',description:''};media.value=[]}
function preview(url,items){uni.previewImage({current:url,urls:items.filter(m=>m.type==='image').map(m=>m.url)})}
function chooseMedia(video){if(media.value.length>=12){error.value='每条记录最多12个附件';return}const success=res=>{const path=video?res.tempFilePath:res.tempFilePaths?.[0];if(path)void upload(path)};if(video)uni.chooseVideo({sourceType:['album','camera'],compressed:true,maxDuration:60,success,fail:()=>{error.value='未选择视频'}});else uni.chooseImage({count:1,sourceType:['album','camera'],sizeType:['compressed'],success,fail:()=>{error.value='未选择图片'}})}
async function upload(filePath){uploading.value=true;error.value='';try{const result=await new Promise((resolve,reject)=>uni.uploadFile({url:`${API_BASE_URL}${base}/${selected.value.id}/media`,filePath,name:'file',header:{Authorization:`Bearer ${getAccessToken()}`},success:resolve,fail:reject}));const payload=JSON.parse(result.data);if(result.statusCode!==200||payload.code!==0)throw new Error(payload.message||'上传失败');media.value.push({id:payload.data.id,url:payload.data.url,type:payload.data.mimeType.startsWith('video/')?'video':'image'})}catch(e){error.value=e.message||'上传失败'}finally{uploading.value=false}}
async function submit(){if(busy.value)return;busy.value=true;error.value='';try{const id=selected.value.id,mediaIds=media.value.map(m=>m.id);if(mode.value==='intake'){await post(`${base}/${id}/intake`,{...intake.value,mediaIds});selected.value=null;await load()}else if(mode.value==='resolve'){await post(`${base}/${id}/records/${recordId.value}/updates`,{...resolution.value,mediaIds});await open(selected.value,'records')}else{await post(`${base}/${id}/records`,{...record.value,occurredAt:new Date().toISOString(),mediaIds});await open(selected.value,'records')}uni.showToast({title:'已保存',icon:'success'})}catch(e){error.value=e.message||'提交失败'}finally{busy.value=false}}
onShow(load)
</script>
<style scoped>
.parking-page{padding:28rpx}.heading,.title,.copy,.description{display:block}.heading{font-size:36rpx;font-weight:600;margin:28rpx 0}.title{font-size:30rpx;font-weight:600}.copy{color:#667085;margin:14rpx 0}.row{padding:24rpx 0;border-bottom:1px solid #d0d5dd}.field{box-sizing:border-box;width:100%;border:1px solid #d0d5dd;padding:22rpx;margin:20rpx 0;border-radius:6px;height:auto}.options{display:flex;gap:16rpx;flex-wrap:wrap;margin:20rpx 0}.media{display:flex;gap:12rpx;flex-wrap:wrap}.photo{width:200rpx;height:160rpx}.video{width:100%;height:360rpx}.description{white-space:pre-wrap}.update{border-left:4rpx solid #168574;padding-left:20rpx;margin:20rpx 0}.error{color:#b42318;display:block}
</style>
