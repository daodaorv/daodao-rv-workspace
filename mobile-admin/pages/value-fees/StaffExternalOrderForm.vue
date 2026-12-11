<template><view class="card"><button v-if="!creating" :disabled="busy" @tap="start">新建外部服务单</button><view v-else>
<button :disabled="busy" @tap="temporary=!temporary">付款方：{{temporary?'临时付款方':'合作方'}}（切换）</button>
<template v-if="temporary"><input v-model.trim="name" placeholder="付款方名称"/><input v-model.trim="contact" placeholder="联系方式"/></template>
<picker v-else :range="partners" range-key="name" @change="partner=Number($event.detail.value)"><view>{{partners[partner]?.name || '选择付款合作方'}}</view></picker>
          <input v-model.trim="form.externalOrderNo" placeholder="外部订单号" maxlength="191" />
          <input v-model.trim="form.vehiclePlate" placeholder="执行车辆牌照" maxlength="191" />
          <view v-for="project in projects" :key="project.code" class="project">
            <button size="mini" :disabled="busy" @tap="toggle(project)">{{ selected[project.code] ? '已选' : '选择' }} · {{ project.name }}</button>
            <picker v-if="selected[project.code]" :range="stores" range-key="name" @change="storeIndex[project.code]=Number($event.detail.value)">
              <view>执行门店 {{ stores[storeIndex[project.code]]?.name || '请选择' }}</view>
            </picker>
          </view>
          <view v-for="t in timeFields" :key="t.key">
            <view>{{ t.label }}（北京时间）</view>
            <picker mode="date" @change="dates[t.key]=$event.detail.value"><view>{{ dates[t.key] || '选择日期' }}</view></picker>
            <picker mode="time" @change="times[t.key]=$event.detail.value"><view>{{ times[t.key] || '选择时间' }}</view></picker>
            <button v-if="t.optional && (dates[t.key] || times[t.key])" size="mini" :disabled="busy" @tap="clearOptionalTime(t.key)">清除已选时间</button>
          </view>
          <button :disabled="busy" @tap="submit">提交委托</button>
<button :disabled="busy" @tap="creating=false">取消</button></view><view v-if="error">{{ error }}</view></view></template>
<script setup>
import {computed,ref} from 'vue'
import {request} from '../../utils/api.js'
import {newOperationRequestId} from '../../utils/operation-request-id.mjs'
const emit=defineEmits(['created'])
const busy=ref(false),error=ref(''),creating=ref(false),projects=ref([]),stores=ref([]),partners=ref([]),partner=ref(-1),temporary=ref(true),name=ref(''),contact=ref('')
const form=ref({}),selected=ref({}),storeIndex=ref({}),dates=ref({}),times=ref({})
async function perform(fn){if(busy.value)return;busy.value=true;error.value='';try{await fn()}catch(e){error.value=e.message || '操作失败，请重试'}finally{busy.value=false}}
const chosen=computed(()=>projects.value.filter(p=>selected.value[p.code]))
const timeFields=computed(()=>{
  const result=[]
  const requiresPickup=chosen.value.some(p=>['pickup','before_pickup_24h'].includes(p.trigger))
  const inspections=chosen.value.filter(p=>p.trigger==='before_pickup_48h')
  if(requiresPickup || inspections.length)result.push({key:'plannedPickupAt',label:requiresPickup?'约定交车时间':'约定交车时间（独立查验可不填）',optional:!requiresPickup})
  if(!requiresPickup && !dates.value.plannedPickupAt && !times.value.plannedPickupAt){
    for(const p of inspections)result.push({key:'inspection:'+p.code,label:p.name+'约定查验时间',projectCode:p.code})
  }
  if(chosen.value.some(p=>p.trigger==='return'))result.push({key:'plannedReturnAt',label:'约定还车时间'})
  result.push({key:'inventoryStartAt',label:'库存占用开始（未另填时取约定交车时间）',optional:true},
    {key:'inventoryEndAt',label:'库存占用结束（未另填时取约定还车时间）',optional:true})
  return result
})
function clearOptionalTime(key){delete dates.value[key];delete times.value[key]}
let requestKey=''
function start(){return perform(async()=>{
  const result=await request('/ops/v1/handoff-services/order-options')
  partners.value=result.partners;partner.value=-1;temporary.value=true;name.value='';contact.value='';stores.value=result.stores;projects.value=result.projects;form.value={externalOrderNo:'',vehiclePlate:''}
  selected.value={};storeIndex.value={};dates.value={};times.value={};requestKey=newOperationRequestId();creating.value=true
})}
function toggle(project){
  selected.value[project.code]=!selected.value[project.code]
  if(stores.value.length===1)storeIndex.value[project.code]=0
}
function submit(){return perform(async()=>{
  if(!form.value.externalOrderNo || !form.value.vehiclePlate || !chosen.value.length)throw new Error('请填写外部订单号、车牌并选择项目')
  const lines=chosen.value.map(p=>{
    const store=stores.value[storeIndex.value[p.code]]
    if(!store)throw new Error('请为每项服务选择执行门店')
    return {code:p.code,version:p.version,storeId:store.id}
  })
  const schedule={}
  for(const t of timeFields.value){
    if(t.optional && !dates.value[t.key] && !times.value[t.key])continue
    if(!dates.value[t.key] || !times.value[t.key])throw new Error('请选择'+t.label)
    const at=dates.value[t.key]+'T'+times.value[t.key]+':00+08:00'
    if(t.projectCode)lines.find(line=>line.code===t.projectCode).agreedAt=at
    else schedule[t.key]=at
  }
  const payer=temporary.value?{type:'temporary',name:name.value,contact:contact.value}:{type:'partner',partnerId:partners.value[partner.value]?.id}
  if(temporary.value ? !name.value : !payer.partnerId)throw new Error('请选择付款方或填写付款方名称')
  if(temporary.value && !contact.value)throw new Error('请填写临时付款方联系方式')
  await request('/ops/v1/handoff-services/orders',{method:'POST',data:{payer,...form.value,...schedule,requestKey,lines}})
  creating.value=false;emit('created');uni.showToast({title:'服务单已创建'})
})}
</script>
