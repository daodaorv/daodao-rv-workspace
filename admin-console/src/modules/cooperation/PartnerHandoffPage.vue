<template>
  <main class="portal">
    <p v-if="error" role="alert">{{ error }}</p>
    <button v-if="error && !token" :disabled="busy" @click="connect">重新加载</button>
    <template v-if="token">
      <strong>{{ partnerName }}</strong>
      <nav>
        <button :disabled="busy" :aria-pressed="!vehicles && !applications" @click="turn(1);vehicles=false;applications=false">我的服务单</button>
        <button :disabled="busy" :aria-pressed="vehicles" @click="applications=false;loadVehicles(1)">车辆订单</button>
        <button v-if="cooperationServiceEnabled" :disabled="busy" :aria-pressed="applications" @click="applications=true;vehicles=false">合作申请</button>
      </nav>
      <PartnerServiceApplicationsPage v-if="applications" :embedded-token="token" @expired="logout" />
      <section v-else-if="vehicles">
        <h2>本组织车辆订单</h2>
        <button :disabled="busy" @click="loadVehicles(vehiclePage)">刷新订单</button>
        <p v-if="!rentals.length && !busy && !error">暂无车辆订单</p>
        <article v-for="r in rentals" :key="r.orderNo">
          <strong>{{ r.vehicle.licensePlate }} · {{ r.vehicle.name }}</strong>
          <p>{{ r.orderNo }} · {{ Object.prototype.hasOwnProperty.call(rentalStates, r.status) ? rentalStates[r.status] : '状态待核对' }}</p>
          <p>取车 {{ date(r.pickupTime) }} · {{ r.pickupStore.name }}</p>
          <p>还车 {{ date(r.returnTime) }} · {{ r.returnStore.name }}</p>
        </article>
        <div><button :disabled="busy || vehiclePage===1" @click="loadVehicles(vehiclePage-1)">上一页</button>
        第 {{ vehiclePage }} 页 <button :disabled="busy || !vehicleMore" @click="loadVehicles(vehiclePage+1)">下一页</button></div>
      </section>
      <template v-else>
      <HandoffExternalOrderForm label="新增服务单" :partner="{token,name:partnerName}" @created="turn(1)" @expired="logout" />
      <section>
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
    </template>
  </main>
</template>
<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { request } from '@/api/http'
import { cooperationServiceEnabled } from '@/config/business-features'
import PartnerServiceApplicationsPage from './PartnerServiceApplicationsPage.vue'
const applications = ref(false)
import { PartnerSessionExpired, requestPartner } from '@/api/partner-service-applications'
const base = '/v1/handoff-services/partner'
interface Project { code:string; name:string; trigger:string; version:number; externalCents:number; acceptance:string; unit:string }
import HandoffExternalOrderForm from '@/modules/value-fees/pages/HandoffExternalOrderForm.vue'
interface Order { id:string; externalOrderNo:string; vehiclePlate:string; payerDiscountBps:number; lines:{id:string;status:string;estimatedPayableCents:number|null;postedPayableCents:number|null;parkingSubtotalCents:number|null;revision:Project;store:{name:string}}[] }
const units:Record<string,string>={occurrence:'次',vehicle:'辆',day:'天'}
const states:Record<string,string>={scheduled:'已计划',pending:'待办理',in_progress:'办理中',completed:'已完成',cancelled:'已取消'}
const money=(cents:number)=>(cents/100).toFixed(2)
const discount=(bps:number)=>bps===10000?'原价':bps===0?'全免':(bps/1000)+'折'
const token=ref(''),partnerName=ref(''),error=ref(''),busy=ref(false)
const orders=ref<Order[]>([]),page=ref(1),hasMore=ref(false)
interface Rental {orderNo:string;status:string;pickupTime:string;returnTime:string;vehicle:{name:string;licensePlate:string|null};pickupStore:{name:string};returnStore:{name:string}}
const rentals=ref<Rental[]>([]),vehicles=ref(false),vehiclePage=ref(1),vehicleMore=ref(false)
const rentalStates:Record<string,string>={pending:'待付款',pending_payment:'待付款',paid:'已付款',confirmed:'已确认',ready:'待取车',in_use:'用车中',suspended:'还车异常处理中',settled_pending_payment:'异常费用待补款',returned:'已还车',completed:'已完成',cancelled:'已取消',refunded:'已退款'}
const date=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
function loadVehicles(target:number){return perform(async()=>{
  vehicles.value=true
  const data=await requestPartner<{items:Rental[];hasMore:boolean}>(base+'/vehicle-orders?page='+target,token.value)
  rentals.value=data.items;vehiclePage.value=target;vehicleMore.value=data.hasMore
})}
function logout(){vehicles.value=false;rentals.value=[];vehiclePage.value=1;vehicleMore.value=false;token.value='';partnerName.value='';orders.value=[];error.value='登录已失效，请重新加载'}
async function perform(action:()=>Promise<void>){
  if(busy.value)return
  busy.value=true;error.value=''
  try{await action()}catch(e){if(e instanceof PartnerSessionExpired)logout();error.value=e instanceof Error?e.message:'操作失败，请重试'}finally{busy.value=false}
}
async function load(target:number){
  const data=await requestPartner<{items:Order[];hasMore:boolean}>(base+'/orders?page='+target,token.value)
  orders.value=data.items;hasMore.value=data.hasMore;page.value=target
}
function connect(){return perform(async()=>{
  const result=await request<{accessToken:string;partnerName:string}>(base+'/session',{method:'POST'})
  token.value=result.accessToken;partnerName.value=result.partnerName;await load(1)
})}
onMounted(connect)
function turn(target:number){return perform(()=>load(target))}
</script>
<style scoped>
nav{display:flex;gap:1rem;align-items:center;flex-wrap:wrap;margin-bottom:1rem}
button[aria-pressed=true]{background:#04545b;color:white}
article,details{padding:1rem;border:1px solid #d3e3df;border-radius:8px;background:white}
.portal{padding:1rem 0;color:#1d3435}
form,section,fieldset{display:grid;gap:1rem}label{display:flex;align-items:center;gap:.75rem}
header,fieldset>div{display:flex;align-items:center;flex-wrap:wrap;gap:.75rem}header{justify-content:space-between;margin-bottom:1rem}
button,select,input{font:inherit;padding:.45rem}button{width:fit-content}summary{cursor:pointer}[role=alert]{color:#a32929}
</style>
