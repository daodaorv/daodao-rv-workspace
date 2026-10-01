<template><view class="page"><button :loading="loading" @tap="load(1)">刷新看车任务</button><text v-if="error">{{ error }}</text><text v-if="!loading&&!items.length">暂无分配给本人的看车预约</text><view v-for="item in items" :key="item.id" class="card"><text>{{ labels[item.status]||item.status }}</text><text>{{ time(item.startsAt) }} 至 {{ time(item.endsAt) }}</text><button v-if="item.status==='confirmed'" @tap="selected=item;reason=''">登记看车结果</button><view v-if="selected?.id===item.id"><picker :range="['已完成看车','未到店']" @change="status=Number($event.detail.value)===0?'completed':'no_show'"><view>结果：{{ status==='completed'?'已完成看车':'未到店' }}</view></picker><textarea v-model="reason" maxlength="300" placeholder="填写现场核验说明"/><button :loading="saving" :disabled="saving" @tap="save">确认提交</button></view></view><button v-if="items.length<total" :loading="loading" @tap="load(page+1)">加载更多</button></view></template>
<script setup>
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { fetchMallAppointments,recordMallViewingResult } from '@/utils/api'
const items=ref([]),total=ref(0),page=ref(1),loading=ref(false),saving=ref(false),error=ref(''),selected=ref(null),reason=ref(''),status=ref('completed')
const labels={requested:'待门店确认',confirmed:'待接待',completed:'已完成看车',no_show:'未到店',cancelled:'已取消'}
const time=value=>new Date(Date.parse(value)+8*3600000).toISOString().slice(0,16).replace('T',' ')
async function load(next=1){if(loading.value)return;loading.value=true;error.value='';try{const response=await fetchMallAppointments(next);const data=response.data??response;items.value=next===1?data.items:[...items.value,...data.items];total.value=data.total;page.value=next}catch(e){error.value=e.message||'看车任务加载失败'}finally{loading.value=false}}
async function save(){if(saving.value||!selected.value)return;if(!reason.value.trim()){uni.showToast({title:'请填写核验说明',icon:'none'});return}saving.value=true;try{await recordMallViewingResult(selected.value.id,{status:status.value,reason:reason.value.trim(),expectedVersion:selected.value.updatedAt});selected.value=null;uni.showToast({title:'结果已保存',icon:'success'});await load(1)}catch(e){uni.showToast({title:e.message||'提交失败，请刷新重试',icon:'none'})}finally{saving.value=false}}
onShow(()=>void load(1))
</script>
<style scoped>.page{padding:24rpx}.card{padding:24rpx;margin:20rpx 0;background:white;border-radius:16rpx}.card text{display:block;margin:12rpx 0}textarea{width:100%;padding:12rpx;box-sizing:border-box;background:#f5f5f5}</style>
