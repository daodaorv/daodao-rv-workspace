<template>
  <view class="page">
    <button :loading="loading" @tap="load(1)">刷新交付任务</button>
    <text v-if="error" class="error">{{ error }}</text>
    <text v-if="!loading&&!items.length">暂无分配给本人的销售交付任务</text>
    <view v-for="item in items" :key="item.id" class="card">
      <text class="title">订单 {{ item.orderId }}</text>
      <text>状态：{{ labels[item.status] || item.status }}</text>
      <view v-if="item.status==='pending'||item.status==='in_progress'">
        <input v-model="form[item.id].receiver" placeholder="填写接收人" />
        <button size="mini" @tap="chooseEvidence(item)">{{ form[item.id].evidenceAssetId ? '已选择交付凭证' : '拍照/选择交付凭证' }}</button>
        <textarea v-model="form[item.id].note" maxlength="300" placeholder="填写交付说明" />
        <button :loading="saving===item.id" :disabled="saving===item.id" @tap="complete(item)">完成交付</button>
      </view>
    </view>
    <button v-if="items.length<total" :loading="loading" @tap="load(page+1)">加载更多</button>
  </view>
</template>
<script setup>
import { reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { fetchMallDeliveries, completeMallDelivery, uploadMallDeliveryEvidence } from '@/utils/api'
const items=ref([]), total=ref(0), page=ref(1), loading=ref(false), saving=ref(''), error=ref(''), form=reactive({})
const labels={pending:'待交付',in_progress:'交付中',completed:'已完成'}
async function load(next=1){if(loading.value)return;loading.value=true;error.value='';try{const response=await fetchMallDeliveries(next);const data=response.data??response;items.value=next===1?data.items:[...items.value,...data.items];total.value=data.total;page.value=next;data.items.forEach(item=>{if(!form[item.id])form[item.id]={receiver:'',evidenceAssetId:'',note:''}})}catch(e){error.value=e.message||'交付任务加载失败'}finally{loading.value=false}}
async function complete(item){const value=form[item.id];if(!value.receiver.trim()||!value.evidenceAssetId.trim()||!value.note.trim()){uni.showToast({title:'请填写接收人、凭证和说明',icon:'none'});return}saving.value=item.id;try{await completeMallDelivery(item.id,{expectedVersion:item.expectedVersion,evidenceAssetId:value.evidenceAssetId.trim(),receiver:value.receiver.trim(),note:value.note.trim()});uni.showToast({title:'交付已登记',icon:'success'});await load(1)}catch(e){uni.showToast({title:e.message||'交付提交失败，请刷新重试',icon:'none'})}finally{saving.value=''}}
async function chooseEvidence(item){try{const selected=await new Promise(r=>uni.chooseImage({count:1,sizeType:['compressed'],sourceType:['camera','album'],success:r,fail:()=>r(null)}));const path=selected?.tempFilePaths?.[0];if(!path)return;const payload=await uploadMallDeliveryEvidence(item.id,path);form[item.id].evidenceAssetId=payload.data.assetId;uni.showToast({title:'凭证已上传',icon:'success'})}catch(e){uni.showToast({title:e.message||'凭证上传失败',icon:'none'})}}
onShow(()=>void load(1))
</script>
<style scoped>.page{padding:24rpx}.card{padding:24rpx;margin:20rpx 0;background:#fff;border-radius:16rpx}.title{display:block;font-weight:600;margin-bottom:12rpx}.card text{display:block;margin:10rpx 0}input,textarea{width:100%;box-sizing:border-box;padding:14rpx;margin-top:12rpx;background:#f5f5f5;border-radius:8rpx}.error{display:block;color:#b42318;margin:16rpx 0}</style>
