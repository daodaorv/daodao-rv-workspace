<template>
  <view class="screen direction-b-screen">
    <view v-if="!enabled">取还车服务暂未开放</view>
    <template v-else>
      <navigator v-if="legacyEnabled" url="/pages/cooperation/applications">查询旧服务申请</navigator>
      <view v-if="error" class="error">{{ error }}</view>
      <view v-if="!token" class="card">
        <view class="section-title">合作商登录</view>
        <input v-model.trim="phone" type="number" maxlength="11" placeholder="请输入手机号" />
        <input v-model="password" password placeholder="请输入密码" />
        <button :disabled="busy" @tap="login">登录</button>
      </view>
      <template v-else>
        <view class="card">{{ partnerName }}<button size="mini" :disabled="busy" @tap="logout">退出登录</button></view>
        <view v-if="creating" class="card">
          <view class="section-title">新建服务委托</view>
          <input v-model.trim="form.externalOrderNo" placeholder="外部订单号" maxlength="191" />
          <input v-model.trim="form.vehiclePlate" placeholder="执行车辆牌照" maxlength="191" />
          <view v-for="project in projects" :key="project.code" class="project">
            <button size="mini" :disabled="busy" @tap="toggle(project)">{{ selected[project.code] ? '已选' : '选择' }} · {{ project.name }}</button>
            <view>对外标准价 ¥{{ money(project.externalCents) }} / {{ units[project.unit] }}</view>
            <view>{{ project.acceptance }}</view>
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
          <button :disabled="busy" @tap="creating=false">返回服务单</button>
        </view>
        <template v-else>
          <button :disabled="busy" @tap="start">新建服务委托</button>
          <view class="section-title">本组织服务单</view>
          <button size="mini" :disabled="busy" @tap="turn(page)">刷新服务单</button>
          <view v-if="!orders.length && !busy && !error">暂无服务单</view>
          <view v-for="o in orders" :key="o.id" class="card">
            <view>{{ o.externalOrderNo }} · {{ o.vehiclePlate }}</view>
            <view>整单折扣 {{ discount(o.payerDiscountBps) }}</view>
            <view v-for="line in o.lines" :key="line.id">{{ line.store.name }} · {{ line.revision.name }} · {{ states[line.status] || '待核对' }} · 对外标价 ¥{{ money(line.revision.externalCents) }} / {{ units[line.revision.unit] }}<text v-if="line.parkingSubtotalCents != null"> · 停车小计 ¥{{ money(line.parkingSubtotalCents) }}</text> · {{ line.postedPayableCents != null ? '账单应付 ¥'+money(line.postedPayableCents) : '预计应付 '+(line.estimatedPayableCents == null ? '待出场计费' : '¥'+money(line.estimatedPayableCents)) }}</view>
          </view>
          <view><button size="mini" :disabled="busy || page===1" @tap="turn(page-1)">上一页</button> 第 {{ page }} 页 <button size="mini" :disabled="busy || !hasMore" @tap="turn(page+1)">下一页</button></view>
        </template>
      </template>
    </template>
  </view>
</template>
<script setup>
import { computed, ref } from 'vue'
import { requestPartnerHandoff } from '../../utils/api.js'
import { newOperationRequestId } from '../../utils/operation-request-id.mjs'
const enabled=import.meta.env.VITE_HANDOFF_SERVICES_ENABLED==='true'
const legacyEnabled=import.meta.env.VITE_COOPERATION_MANAGEMENT_ENABLED==='true' && import.meta.env.VITE_UNIFIED_ACCEPTANCE_ENABLED==='true'
const phone=ref(''),password=ref(''),token=ref(''),partnerName=ref(''),error=ref(''),busy=ref(false),creating=ref(false)
const stores=ref([]),projects=ref([]),orders=ref([]),hasMore=ref(false),page=ref(1)
const form=ref({}),selected=ref({}),storeIndex=ref({}),dates=ref({}),times=ref({})
const units={occurrence:'次',vehicle:'辆',day:'天'},states={scheduled:'已计划',pending:'待办理',in_progress:'办理中',completed:'已完成',cancelled:'已取消'}
const money=cents=>(cents/100).toFixed(2)
const discount=bps=>bps===10000?'原价':bps===0?'全免':(bps/1000)+'折'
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
  result.push({key:'inventoryStartAt',label:'库存占用开始（默认取交车时间）',optional:true},{key:'inventoryEndAt',label:'库存占用结束（默认取还车时间）',optional:true})
  return result
})
let requestKey=''
function clearOptionalTime(key){delete dates.value[key];delete times.value[key]}
function logout(){token.value='';password.value='';partnerName.value='';creating.value=false;orders.value=[];projects.value=[];stores.value=[];error.value=''}
async function perform(action){
  if(!enabled || busy.value)return
  busy.value=true;error.value=''
  try{await action()}catch(e){if(e.statusCode===401 || e.statusCode===403)logout();error.value=e.message || '操作失败，请重试'}finally{busy.value=false}
}
async function load(target){
  const data=await requestPartnerHandoff('/orders',token.value,{data:{page:target}})
  orders.value=data.items;hasMore.value=data.hasMore;page.value=target
}
function turn(target){return perform(()=>load(target))}
function login(){return perform(async()=>{
  if (!/^1[3-9]\d{9}$/.test(phone.value) || !password.value) throw new Error('请输入有效手机号和密码')
  const result=await requestPartnerHandoff('/login','',{method:'POST',data:{phone:phone.value,password:password.value}})
  token.value=result.accessToken;password.value='';partnerName.value=result.partnerName;await load(1)
})}
function start(){return perform(async()=>{
  const result=await requestPartnerHandoff('/order-options',token.value)
  stores.value=result.stores;projects.value=result.projects;form.value={externalOrderNo:'',vehiclePlate:''}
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
  await requestPartnerHandoff('/orders',token.value,{method:'POST',data:{...form.value,...schedule,requestKey,lines}})
  creating.value=false;await load(1)
})}
</script>
<style scoped>.project{padding:24rpx 0;border-bottom:1px solid #ddd}picker{padding:12rpx 0;color:#055e6b}</style>
