<template>
  <main class="portal">
    <h1>合作商取还车服务</h1>
    <router-link v-if="cooperationServiceEnabled" :to="{name:'partner-service-history'}">查询旧服务申请</router-link>
    <p v-if="error" role="alert">{{ error }}</p>
    <form v-if="!token" @submit.prevent="login">
      <label>手机号<input v-model.trim="phone" autocomplete="username" required /></label>
      <label>密码<input v-model="password" type="password" autocomplete="current-password" required /></label>
      <button :disabled="busy">登录</button>
    </form>
    <template v-else>
      <header><strong>{{ partnerName }}</strong><button :disabled="busy" @click="logout">退出登录</button></header>
      <button v-if="!creating" :disabled="busy" @click="start">新建服务委托</button>
      <form v-if="creating" @submit.prevent="submit">
        <h2>新建服务委托</h2>
        <label>外部订单号<input v-model.trim="form.externalOrderNo" required maxlength="191" /></label>
        <label>车牌<input v-model.trim="form.vehiclePlate" required maxlength="191" /></label>
        <fieldset><legend>服务项目与执行门店</legend>
          <div v-for="p in options.projects" :key="p.code">
            <label><input v-model="selected" type="checkbox" :value="p.code" />
              {{ p.name }} ¥{{ money(p.externalCents) }} / {{ units[p.unit] }}
            </label>
            <small>{{ p.acceptance }}</small>
            <label v-if="selected.includes(p.code)">执行门店
              <select v-model="storeIds[p.code]" required><option value="">请选择</option><option v-for="s in options.stores" :key="s.id" :value="s.id">{{ s.name }}</option></select>
            </label>
          </div>
        </fieldset>
        <label v-if="pickup">约定交车时间<input v-model="form.pickup" type="datetime-local" :required="requiresPickup" /></label>
        <template v-if="!form.pickup && !requiresPickup"><label v-for="p in chosen.filter(p=>p.trigger==='before_pickup_48h')" :key="p.code">{{p.name}}约定查验时间<input v-model="agreed[p.code]" type="datetime-local" required /></label></template>
        <label v-if="drop">约定还车时间<input v-model="form.drop" type="datetime-local" required /></label>
        <label>库存占用开始（默认取交车时间）<input v-model="form.inventoryStartAt" type="datetime-local"></label>
        <label>库存占用结束（默认取还车时间）<input v-model="form.inventoryEndAt" type="datetime-local"></label>
        <button :disabled="busy || !selected.length">提交委托</button>
        <button type="button" :disabled="busy" @click="creating=false">返回服务单</button>
      </form>
      <section v-else>
        <h2>本组织服务单</h2>
        <button :disabled="busy" @click="turn(page)">刷新服务单</button>
        <p v-if="!orders.length && !busy && !error">暂无服务单</p>
        <details v-for="order in orders" :key="order.id"><summary>{{ order.externalOrderNo }} {{ order.vehiclePlate }}</summary>
          <p>整单折扣 {{ discount(order.payerDiscountBps) }}</p>
          <p v-for="line in order.lines" :key="line.id">{{ line.store.name }} · {{ line.revision.name }} · {{ states[line.status] || '待核对' }} · 对外标价 ¥{{ money(line.revision.externalCents) }} / {{ units[line.revision.unit] }}<span v-if="line.parkingSubtotalCents != null"> · 停车小计 ¥{{ money(line.parkingSubtotalCents) }}</span> · {{ line.postedPayableCents != null ? '账单应付 ¥'+money(line.postedPayableCents) : '预计应付 '+(line.estimatedPayableCents == null ? '待出场计费' : '¥'+money(line.estimatedPayableCents)) }}</p>
        </details>
        <button :disabled="busy || page===1" @click="turn(page-1)">上一页</button>
        第 {{ page }} 页 <button :disabled="busy || !hasMore" @click="turn(page+1)">下一页</button>
      </section>
    </template>
  </main>
</template>
<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { cooperationServiceEnabled } from '@/config/business-features'
import { PartnerSessionExpired, requestPartner } from '@/api/partner-service-applications'
const base = '/v1/handoff-services/partner'
interface Project { code:string; name:string; trigger:string; version:number; externalCents:number; acceptance:string; unit:string }
interface Options { projects:Project[]; stores:{id:string;name:string}[] }
interface Order { id:string; externalOrderNo:string; vehiclePlate:string; payerDiscountBps:number; lines:{id:string;status:string;estimatedPayableCents:number|null;postedPayableCents:number|null;parkingSubtotalCents:number|null;revision:Project;store:{name:string}}[] }
const units:Record<string,string>={occurrence:'次',vehicle:'辆',day:'天'}
const states:Record<string,string>={scheduled:'已计划',pending:'待办理',in_progress:'办理中',completed:'已完成',cancelled:'已取消'}
const money=(cents:number)=>(cents/100).toFixed(2)
const discount=(bps:number)=>bps===10000?'原价':bps===0?'全免':(bps/1000)+'折'
const phone=ref(''),password=ref(''),token=ref(''),partnerName=ref(''),error=ref(''),busy=ref(false),creating=ref(false)
const options=ref<Options>({projects:[],stores:[]}),orders=ref<Order[]>([]),page=ref(1),hasMore=ref(false)
const selected=ref<string[]>([]),storeIds=ref<Record<string,string>>({})
const chosen=computed(()=>options.value.projects.filter(p=>selected.value.includes(p.code)))
const pickup=computed(()=>chosen.value.some(p=>['pickup','before_pickup_48h','before_pickup_24h'].includes(p.trigger)))
const agreed=ref<Record<string,string>>({})
const requiresPickup=computed(()=>chosen.value.some(p=>['pickup','before_pickup_24h'].includes(p.trigger)))
const drop=computed(()=>chosen.value.some(p=>p.trigger==='return'))
const form=reactive({externalOrderNo:'',vehiclePlate:'',pickup:'',drop:'',inventoryStartAt:'',inventoryEndAt:''})
let requestKey=''
function logout(){token.value='';partnerName.value='';creating.value=false;orders.value=[];options.value={stores:[],projects:[]};error.value='';password.value=''}
async function perform(action:()=>Promise<void>){
  if(busy.value)return
  busy.value=true;error.value=''
  try{await action()}catch(e){if(e instanceof PartnerSessionExpired)logout();error.value=e instanceof Error?e.message:'操作失败，请重试'}finally{busy.value=false}
}
async function load(target:number){
  const data=await requestPartner<{items:Order[];hasMore:boolean}>(base+'/orders?page='+target,token.value)
  orders.value=data.items;hasMore.value=data.hasMore;page.value=target
}
function login(){return perform(async()=>{
  const result=await requestPartner<{accessToken:string;partnerName:string}>(base+'/login','',{phone:phone.value,password:password.value})
  password.value='';token.value=result.accessToken;partnerName.value=result.partnerName;await load(1)
})}
function start(){return perform(async()=>{
  options.value=await requestPartner<Options>(base+'/order-options',token.value)
  agreed.value={};selected.value=[];storeIds.value=Object.fromEntries(options.value.projects.map(p=>[p.code,options.value.stores.length===1?options.value.stores[0]!.id:'']))
  Object.assign(form,{externalOrderNo:'',vehiclePlate:'',pickup:'',drop:'',inventoryStartAt:'',inventoryEndAt:''});requestKey=crypto.randomUUID();creating.value=true
})}
function turn(target:number){return perform(()=>load(target))}
function submit(){return perform(async()=>{
  await requestPartner(base+'/orders',token.value,{requestKey,externalOrderNo:form.externalOrderNo,vehiclePlate:form.vehiclePlate,
    inventoryStartAt: form.inventoryStartAt ? new Date(form.inventoryStartAt).toISOString() : undefined,
    inventoryEndAt: form.inventoryEndAt ? new Date(form.inventoryEndAt).toISOString() : undefined,
    ...(pickup.value && form.pickup?{plannedPickupAt:new Date(form.pickup).toISOString()}:{}),...(drop.value?{plannedReturnAt:new Date(form.drop).toISOString()}:{}),
    lines:chosen.value.map(p=>({code:p.code,version:p.version,storeId:storeIds.value[p.code],agreedAt:!form.pickup && p.trigger==='before_pickup_48h'?new Date(agreed.value[p.code]).toISOString():undefined}))})
  creating.value=false;await load(1)
})}
</script>
<style scoped>
.portal{max-width:760px;margin:2rem auto;padding:1.5rem;color:#1d3435}
form,section,fieldset{display:grid;gap:1rem}label{display:flex;align-items:center;gap:.75rem}
header,fieldset>div{display:flex;align-items:center;flex-wrap:wrap;gap:.75rem}header{justify-content:space-between;margin-bottom:1rem}
button,select,input{font:inherit;padding:.45rem}button{width:fit-content}summary{cursor:pointer}[role=alert]{color:#a32929}
</style>
