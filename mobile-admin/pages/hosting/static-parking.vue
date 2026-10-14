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
        <picker :range="vehicleOptions" range-key="label" @change="selectVehicle($event.detail.value)"><view class="field">{{vehicleOptions[intakeVehicleIndex]?.label || '选择车辆'}}</view></picker><input v-model="intake.licensePlate" class="field" placeholder="车牌" />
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
      <text v-if="uploading" class="copy">上传中…</text><view class="media"><view v-for="(m,index) in media" :key="m.assetId || m.localPath || index"><image v-if="m.type==='image' && mediaPreview(m)" class="photo" :src="mediaPreview(m)" mode="aspectFit" @click="preview(m,media)" /><video v-else-if="m.type==='video' && mediaPreview(m)" class="video" :src="mediaPreview(m)" controls /><text v-if="m.pending" class="copy">等待媒体上传</text><text v-if="m.uploadError" class="error">{{m.uploadError}}</text><button size="mini" @click="media=media.filter(x=>x!==m)">移除</button></view></view>
      <button :disabled="busy||uploading" @click="submit">{{busy?'提交中…':mode==='intake'?'确认验车入场':mode==='resolve'?'提交处理结果':'保存服务记录'}}</button>
      <template v-if="mode==='records'">
        <text class="heading">服务记录</text>
        <view v-for="r in records" :key="r.id" class="row"><text class="title">{{categories[r.category]}} · {{recordStatuses[r.status]}}</text><text class="copy">{{new Date(r.occurredAt).toLocaleString()}}</text><text class="description">{{r.description}}</text>
          <view class="media"><template v-for="(m,index) in r.media" :key="m.assetId || m.localPath || index"><image v-if="m.type==='image' && mediaPreview(m)" class="photo" :src="mediaPreview(m)" mode="aspectFit" @click="preview(m,r.media)"/><video v-else-if="m.type==='video' && mediaPreview(m)" class="video" :src="mediaPreview(m)" controls /><text v-if="m.previewError" class="error">{{m.previewError}}</text></template></view>
          <view v-for="u in r.updates" :key="u.id" class="update"><text class="copy">{{new Date(u.createdAt).toLocaleString()}} · {{recordStatuses[u.status]}}</text><text class="description">{{u.description}}</text><view class="media"><template v-for="(m,index) in u.media" :key="m.assetId || m.localPath || index"><image v-if="m.type==='image' && mediaPreview(m)" class="photo" :src="mediaPreview(m)" mode="aspectFit" @click="preview(m,u.media)"/><video v-else-if="m.type==='video' && mediaPreview(m)" class="video" :src="mediaPreview(m)" controls /><text v-if="m.previewError" class="error">{{m.previewError}}</text></template></view></view>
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
import {
  createPendingStaticParkingMedia,
  hydrateStaticParkingRecords,
  requestPrivateMediaPreview,
  staticParkingMediaAssetIds
} from '@/utils/static-parking-media.mjs'
const base='/ops/v1/hosting/static-parking'
const rows=ref([]),selected=ref(null),mode=ref('intake'),loading=ref(false),busy=ref(false),uploading=ref(false),error=ref(''),records=ref([]),media=ref([]),recordId=ref('')
const intake=ref({vehicleId:'',licensePlate:'',vehicleName:'',mileage:0,signerName:'',description:''}),intakeVehicleIndex=ref(-1),vehicleOptions=ref([]),record=ref({kind:'maintenance',category:'cleaning',description:''}),resolution=ref({status:'processing',description:''})
const statusNames={PENDING_REVIEW:'待审核',APPROVED:'待验车入场',ACTIVE:'托管中',REJECTED:'已驳回'}
const recordStatuses={completed:'已完成',open:'待处理',processing:'处理中',resolved:'已解决'}
const categories={cleaning:'清洁',battery:'电瓶养护',utilities:'水电补给',inspection:'检查',repair:'维修',damage:'损伤',accident:'事故',weather:'天气',theft:'失窃',other:'其他'}
const categoryOptions=Object.entries(categories).map(([value,label])=>({value,label}))
async function load(){if(!getAccessToken()){uni.reLaunch({url:'/pages/login/index'});return}loading.value=true;error.value='';try{const [data,vehicles]=await Promise.all([get(`${base}/workbench`),get(`${base}/workbench/vehicles`)]);rows.value=Array.isArray(data)?data:[];vehicleOptions.value=(Array.isArray(vehicles)?vehicles:[]).map(v=>({ ...v,label:`${v.licensePlate||'未上牌'} · ${v.name||v.id}` }))}catch(e){error.value=e.message||'加载失败'}finally{loading.value=false}}
function selectVehicle(index){const vehicle=vehicleOptions.value[Number(index)];if(!vehicle)return;intakeVehicleIndex.value=Number(index);intake.value={...intake.value,vehicleId:vehicle.id,licensePlate:vehicle.licensePlate||'',vehicleName:vehicle.name||''}}
async function open(row,nextMode){selected.value=row;mode.value=nextMode;media.value=[];error.value='';if(nextMode==='intake'){intakeVehicleIndex.value=-1;intake.value={vehicleId:'',licensePlate:row.licensePlate||'',vehicleName:row.vehicleName||'',mileage:0,signerName:row.ownerName||'',description:''}}else{record.value={kind:'maintenance',category:'cleaning',description:''};try{const data=await get(`${base}/${row.id}/records`);records.value=await hydrateStaticParkingRecords(Array.isArray(data)?data:[], item=>readPrivateMedia(row.id,item))}catch(e){error.value=e.message||'加载记录失败'}}}
function resolve(r){recordId.value=r.id;mode.value='resolve';resolution.value={status:'processing',description:''};media.value=[]}
function mediaPreview(item){return item?.previewUrl||item?.localPath||''}
function preview(item,items){const current=mediaPreview(item);const urls=items.filter(m=>m.type==='image').map(mediaPreview).filter(Boolean);if(current&&urls.length)uni.previewImage({current,urls})}
function chooseMedia(video){if(media.value.length>=12){error.value='每条记录最多12个附件';return}const success=res=>{const path=video?res.tempFilePath:res.tempFilePaths?.[0];if(path){const pending=createPendingStaticParkingMedia(path,video?'video':'image');media.value.push(pending);void upload(path,pending)}};if(video)uni.chooseVideo({sourceType:['album','camera'],compressed:true,maxDuration:60,success,fail:()=>{error.value='未选择视频'}});else uni.chooseImage({count:1,sourceType:['album','camera'],sizeType:['compressed'],success,fail:()=>{error.value='未选择图片'}})}
async function upload(filePath,pending){uploading.value=true;error.value='';pending.uploadError='';try{const result=await new Promise((resolve,reject)=>uni.uploadFile({url:`${API_BASE_URL}${base}/${encodeURIComponent(selected.value.id)}/media`,filePath,name:'file',header:{Authorization:`Bearer ${getAccessToken()}`},success:resolve,fail:reject}));const payload=typeof result.data==='string'?JSON.parse(result.data):result.data;const data=payload?.data||{};if(result.statusCode!==200||payload.code!==0)throw new Error(payload.message||'上传失败');const assetId=typeof data.assetId==='string'&&data.assetId.trim()?data.assetId.trim():typeof data.id==='string'&&data.id.trim()?data.id.trim():'';if(!assetId)throw new Error('上传响应缺少媒体资产编号');pending.assetId=assetId;pending.type=data.type==='video'||data.mimeType?.startsWith('video/')?'video':'image';pending.pending=false}catch(e){pending.uploadError=e.message||'上传失败';error.value=pending.uploadError}finally{uploading.value=false}}
async function submit(){if(busy.value)return;busy.value=true;error.value='';try{if(media.value.some(m=>m.pending||m.uploadError)){throw new Error('请等待媒体上传完成或移除失败附件')}const id=selected.value.id,mediaIds=staticParkingMediaAssetIds(media.value);if(mode.value==='intake'){await post(`${base}/${id}/intake`,{...intake.value,mediaIds});selected.value=null;await load()}else if(mode.value==='resolve'){await post(`${base}/${id}/records/${recordId.value}/updates`,{...resolution.value,mediaIds});await open(selected.value,'records')}else{await post(`${base}/${id}/records`,{...record.value,occurredAt:new Date().toISOString(),mediaIds});await open(selected.value,'records')}uni.showToast({title:'已保存',icon:'success'})}catch(e){error.value=e.message||'提交失败'}finally{busy.value=false}}
function privatePreviewUrl(data,mimeType,assetId){if(typeof URL!=='undefined'&&typeof Blob!=='undefined'&&typeof URL.createObjectURL==='function')return URL.createObjectURL(new Blob([data],{type:mimeType}));const fileSystem=typeof uni!=='undefined'&&typeof uni.getFileSystemManager==='function'?uni.getFileSystemManager():null;const userDataPath=typeof uni!=='undefined'?uni.env?.USER_DATA_PATH:'';if(!fileSystem||!userDataPath)throw new Error('当前环境不支持私有媒体预览');const extension=(mimeType.split(';',1)[0].split('/')[1]||'bin').replace(/[^a-z0-9]/gi,'');const filePath=`${userDataPath}/static-parking-${assetId}.${extension}`;return new Promise((resolve,reject)=>fileSystem.writeFile({filePath,data,encoding:'binary',success:()=>resolve(filePath),fail:reject}))}
function readPrivateMedia(applicationId,item){return requestPrivateMediaPreview({url:`${API_BASE_URL}${base}/${encodeURIComponent(applicationId)}/media/${encodeURIComponent(item.assetId)}`,token:getAccessToken(),requestImpl:options=>uni.request(options),createObjectUrl:(data,mimeType)=>privatePreviewUrl(data,mimeType,item.assetId)})}
async function onPageShow(){if(selected.value&&mode.value==='records')await open(selected.value,'records');else await load()}
onShow(onPageShow)
</script>
<style scoped>
.parking-page{padding:28rpx}.heading,.title,.copy,.description{display:block}.heading{font-size:36rpx;font-weight:600;margin:28rpx 0}.title{font-size:30rpx;font-weight:600}.copy{color:#667085;margin:14rpx 0}.row{padding:24rpx 0;border-bottom:1px solid #d0d5dd}.field{box-sizing:border-box;width:100%;border:1px solid #d0d5dd;padding:22rpx;margin:20rpx 0;border-radius:6px;height:auto}.options{display:flex;gap:16rpx;flex-wrap:wrap;margin:20rpx 0}.media{display:flex;gap:12rpx;flex-wrap:wrap}.photo{width:200rpx;height:160rpx}.video{width:100%;height:360rpx}.description{white-space:pre-wrap}.update{border-left:4rpx solid #168574;padding-left:20rpx;margin:20rpx 0}.error{color:#b42318;display:block}
</style>
