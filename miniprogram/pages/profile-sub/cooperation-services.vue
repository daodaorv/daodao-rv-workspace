<template>
  <view class="page"><view class="title">合作服务预约</view><view class="form quote-panel"><view class="field">提交合作方报价（平台审核通过后方可用于新订单）</view><picker :range="serviceOptions" range-key="name" @change="quoteServiceIndex = Number($event.detail.value)"><view class="field">服务项目：{{ serviceOptions[quoteServiceIndex]?.name || '请选择' }}</view></picker><input v-model="quotePriceYuan" class="input" type="digit" placeholder="报价（元）" /><button class="quote-btn" size="mini" :loading="quoteSubmitting" @click="submitQuote">提交报价审核</button></view><view class="form">
    <picker :range="stores" range-key="name" @change="storeIndex = Number($event.detail.value)"><view class="field">门店：{{ stores[storeIndex]?.name || '请选择' }}</view></picker>
    <picker :range="approvedQuotes" range-key="quoteLabel" @change="quoteIndex = Number($event.detail.value)"><view class="field">平台已审核报价：{{ approvedQuotes[quoteIndex]?.quoteLabel || '请选择' }}</view></picker>
    <input v-model="form.vehicleName" class="input" placeholder="车辆名称" /><input v-model="form.licensePlate" class="input" placeholder="车牌号" /><input v-model="form.vehicleType" class="input" placeholder="车型编码" />
    <input v-model="form.contactName" class="input" placeholder="联系人" /><input v-model="form.contactPhone" class="input" type="number" placeholder="联系电话" />
    <view class="field">服务项目</view><checkbox-group @change="selectedServices = $event.detail.value"><label v-for="option in serviceOptions" :key="option.serviceCode" class="check"><checkbox :value="option.serviceCode" :checked="selectedServices.includes(option.serviceCode)" />{{ option.name }}</label></checkbox-group>
    <picker mode="date" :value="date" @change="date = $event.detail.value"><view class="field">预计开始：{{ date || '请选择日期' }}</view></picker>
    <button class="reserve-btn" :loading="submitting" @click="submit">提交预约</button>
  </view><view class="section-title">我的服务单</view><view v-for="item in items" :key="item.id" class="item"><view class="item-title">{{ item.serviceNo }} · {{ item.vehicleName }}</view><view class="muted">{{ item.licensePlate }} · {{ serviceName(item.serviceCode) }} · {{ item.status }}</view><view class="muted">统一工单：{{ item.workOrderNo || '待生成' }} · {{ workOrderStatus(item.workOrderStatus) }}</view><view v-if="item.acceptanceSnapshot" class="muted">已完成验收</view><view class="muted">{{ item.expectedStartAt }}</view></view><u-empty v-if="!loading && !items.length" mode="list" text="暂无服务单" /></view>
</template>
<script setup lang="ts">
import { ref, computed } from 'vue'; import { onLoad, onShow } from '@dcloudio/uni-app'; import { cooperationApi, type CooperationServiceOrder, type CooperationServiceOptions } from '@/api/cooperation'; import { buildRedirectUrl, isLoggedIn, requireLogin } from '@/utils/auth'; import { createCooperationSubmission } from '@/utils/cooperation-request'
const items=ref<CooperationServiceOrder[]>([]), stores=ref<CooperationServiceOptions['stores']>([]), quotes=ref<CooperationServiceOptions['quotes']>([]), serviceOptions=ref<NonNullable<CooperationServiceOptions['serviceCatalog']>>([]), storeIndex=ref(0), quoteIndex=ref(0), quoteServiceIndex=ref(0), quotePriceYuan=ref(''), quoteSubmitting=ref(false), selectedServices=ref<string[]>([]), date=ref(''), loading=ref(false), submitting=ref(false); const form=ref({vehicleName:'',licensePlate:'',vehicleType:'motorhome_c',contactName:'',contactPhone:''})
const approvedQuotes=computed(()=>quotes.value.filter(quote=>quote.status==='approved').map(quote=>({...quote,quoteLabel:`${quote.serviceCatalogItem.name} · ${(quote.priceCents/100).toFixed(2)}元/${({per_service:'次',per_day:'天',per_hour:'小时',per_item:'件',fixed:'固定价'} as Record<string,string>)[quote.pricingUnit] || quote.pricingUnit}`})))
const load=async()=>{loading.value=true;try{const r=await cooperationApi.getMyServices();items.value=r.data.items;stores.value=r.data.options.stores;quotes.value=r.data.options.quotes || [];serviceOptions.value=r.data.options.serviceCatalog || [];if (!selectedServices.value.length && serviceOptions.value.length) selectedServices.value=[serviceOptions.value[0].serviceCode]}finally{loading.value=false}}
const prepareSubmission=createCooperationSubmission()
const serviceName=(code?:string|null)=>serviceOptions.value.find(item=>item.serviceCode===code)?.name || code || '服务项目'
const submitQuote=async()=>{const service=serviceOptions.value[quoteServiceIndex.value];const price=Number(quotePriceYuan.value);if(!service||!Number.isFinite(price)||price<0)return uni.showToast({title:'请选择服务并填写有效报价',icon:'none'});quoteSubmitting.value=true;try{await cooperationApi.submitServiceQuote({serviceCode:service.serviceCode,storeScopeMode:'all_stores',storeIds:[],priceCents:Math.round(price*100),pricingUnit:'per_service'});quotePriceYuan.value='';uni.showToast({title:'报价已提交平台审核',icon:'success'});await load()}catch{uni.showToast({title:'报价提交失败，请稍后重试',icon:'none'})}finally{quoteSubmitting.value=false}}
const workOrderStatus=(status?:string|null)=>({pending_source:'待生成执行',published:'待接单',accepted:'已接单',pending_acceptance:'待验收',returned_for_rework:'整改中',completed:'已完成',cancelled:'已取消'} as Record<string,string>)[status || ''] || '待同步'
const submit=async()=>{const quote=approvedQuotes.value[quoteIndex.value];if(!stores.value[storeIndex.value]||!quote||!date.value||selectedServices.value.length===0||Object.values(form.value).some(v=>!v.trim()))return uni.showToast({title:'请选择平台已审核报价并完整填写预约信息',icon:'none'});submitting.value=true;try{const payload={storeId:stores.value[storeIndex.value].id,quoteId:quote.id,...form.value,services:[...selectedServices.value].sort(),expectedStartAt:`${date.value}T09:00:00+08:00`,expectedEndAt:null,remark:''};await cooperationApi.createMyService(prepareSubmission(payload));uni.showToast({title:'提交成功',icon:'success'});await load()}catch{uni.showToast({title:'提交失败，请稍后重试',icon:'none'})}finally{submitting.value=false}}
onLoad((o:any)=>{if(!isLoggedIn())requireLogin(buildRedirectUrl('/pages/profile-sub/cooperation-services',o||{}))});onShow(()=>{if(isLoggedIn())load()})
</script>
<style lang="scss" scoped>
.page {
  min-height: 100vh;
  padding: 28rpx;
  background: var(--dd-bg);
}

.title,
.section-title {
  font-size: 34rpx;
  font-weight: 700;
  margin: 12rpx 0 20rpx;
}

.form,
.item {
  background: var(--dd-surface);
  border-radius: 12rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
}

.field,
.input {
  min-height: 84rpx;
  line-height: 84rpx;
  border-bottom: 1rpx solid var(--dd-line-soft);
  color: var(--dd-ink);
}

.input {
  box-sizing: border-box;
  padding: 0 8rpx;
}

.check {
  display: inline-flex;
  align-items: center;
  margin: 14rpx 22rpx 10rpx 0;
}

button {
  margin-top: 24rpx;
}

.item-title {
  font-weight: 700;
  margin-bottom: 12rpx;
}

.muted {
  color: var(--dd-text-muted);
  font-size: 26rpx;
  line-height: 1.8;
}
.quote-btn {
  background: var(--dd-surface);
  color: var(--dd-nav);
  border: 1px solid var(--dd-nav);
  border-radius: var(--dd-radius);
}
.reserve-btn {
  background: var(--dd-action-primary);
  color: var(--dd-surface);
  border-radius: var(--dd-radius);
}
.quote-btn::after,
.reserve-btn::after {
  border: 0;
}
</style>
