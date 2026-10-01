<template><view class="page"><view v-if="loading">正在加载…</view><view v-else-if="error" class="error">{{ error }}</view><view v-else-if="item"><text class="title">{{ item.title }}</text><text class="meta">{{ typeLabel(item.listingType) }}</text><text v-if="item.quote" class="price">¥{{ (item.quote.amountCents / 100).toFixed(2) }}</text><text class="body">{{ summary(item.publicSnapshot) }}</text><button type="primary" @tap="lead">咨询这台车</button><button @tap="appointment">预约看车</button></view></view></template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getMallListing, submitMallLead, submitViewingAppointment, type MallListing } from '@/api/mall'
const item=ref<MallListing>(); const loading=ref(true); const error=ref(''); const id=String((getCurrentPages().at(-1) as any)?.options?.id ?? '')
async function load(){try{item.value=await getMallListing(id)}catch(e){error.value=e instanceof Error?e.message:'详情加载失败'}finally{loading.value=false}}
async function lead(){try{await submitMallLead({listingId:id});uni.showToast({title:'咨询已提交',icon:'success'})}catch(e){uni.showToast({title:e instanceof Error?e.message:'提交失败',icon:'none'})}}
async function appointment(){const startsAt=new Date(Date.now()+86400000).toISOString();const endsAt=new Date(Date.now()+90000000).toISOString();try{await submitViewingAppointment({listingId:id,startsAt,endsAt,contact:{source:'miniprogram'}});uni.showToast({title:'看车预约已提交',icon:'success'})}catch(e){uni.showToast({title:e instanceof Error?e.message:'预约失败',icon:'none'})}}
function typeLabel(type: MallListing['listingType']){return type==='new_stock'?'新车现车':type==='new_preorder'?'新车预售':'二手车'} function summary(v:Record<string,unknown>){return typeof v.description==='string'?v.description:'欢迎咨询车辆配置、车况和看车安排'} onMounted(()=>void load())
</script><style scoped>.page{padding:32rpx}.title,.meta,.price,.body{display:block}.title{font-size:40rpx;font-weight:700}.meta{margin-top:16rpx;color:#86909c}.price{margin-top:24rpx;color:#f56c6c;font-size:36rpx}.body{margin:36rpx 0;line-height:1.8}.error{color:#d03050}</style>

