<template>
  <section aria-label="服务单">
    <h2 v-if="!embedded">服务单</h2><HandoffFinanceExport/>
    <form @submit.prevent="load(1)">
      <select v-model="source" aria-label="订单来源"><option value="">全部来源</option><option value="platform">平台订单</option><option value="external">外部委托</option></select>
      <select v-model="status" aria-label="执行状态">
        <option value="">全部执行状态</option>
        <option v-for="(label, value) in statuses" :key="value" :value="value">{{ label }}</option>
      </select>
      <input v-model.trim="externalNo" placeholder="外部订单号" aria-label="外部订单号"/>
      <input v-model.trim="plate" placeholder="车牌" aria-label="车牌"/>
      <input v-model.trim="storeName" maxlength="191" placeholder="执行门店名称" aria-label="执行门店名称"/>
      <input v-model.trim="payerName" maxlength="191" placeholder="付款方名称" aria-label="付款方名称"/>
      <el-button native-type="submit" :loading="loading">查询服务单</el-button>
    </form>
    <el-alert v-if="error" :title="error" type="error"/>
    <el-table :data="items" v-loading="loading" empty-text="暂无符合条件的服务单" row-key="id">
      <el-table-column type="expand"><template #default="{ row }"><el-table :data="row.lines">
        <el-table-column label="项目" prop="revision.name"/><el-table-column label="执行门店" prop="store.name"/>
        <el-table-column label="服务内容及验收要求" prop="revision.acceptance"/>
        <el-table-column label="计划办理时间"><template #default="{row:line}">{{ line.dueAt ? new Date(line.dueAt).toLocaleString('zh-CN', { hour12: false }) : '按需办理' }}</template></el-table-column>
        <el-table-column label="执行状态"><template #default="{row:line}">{{ statuses[line.status] || '待确认' }}</template></el-table-column>
        <el-table-column label="项目金额"><template #default="{row:line}"><span v-if="line.revision.externalCents != null">对外 ¥{{ money(line.revision.externalCents) }} </span><span v-if="line.revision.storeCents != null">本店标准 ¥{{ money(line.revision.storeCents) }}</span><div v-if="line.postedStoreCents != null">本店应结 ¥{{ money(line.postedStoreCents) }}</div></template></el-table-column>
        <el-table-column v-if="!financeOnly && row.source === 'external'" label="费用减免"><template #default="{row:line}"><HandoffDiscountRequests :line-status="line.status" :line-id="line.id" :project-name="line.revision.name" /></template></el-table-column>
      </el-table><HandoffFinancePanel :order-id="row.id"/><HandoffParkingPanel v-if="!financeOnly" :order-id="row.id" @changed="refreshOrder(row.id)" /></template></el-table-column>
      <el-table-column label="来源"><template #default="{row}">{{row.source==='external'?'外部委托':'平台订单'}}</template></el-table-column>
      <el-table-column label="关联订单"><template #default="{row}">{{row.externalOrderNo || row.platformOrderId}}</template></el-table-column>
      <el-table-column label="车牌" prop="vehiclePlate"/>
      <el-table-column v-if="!financeOnly" label="委托操作"><template #default="{row}"><template v-if="row.canCancel"><el-button @click="editSchedule(row)">改期／换车</el-button><el-button :disabled="!!cancelling" @click="cancelOrder(row)">撤销委托</el-button></template></template></el-table-column>
    </el-table>
    <el-dialog v-model="editing" title="调整外部委托档期" :close-on-click-modal="false">
      <form v-if="selected" @submit.prevent="saveSchedule">
        <p>订单 {{selected.externalOrderNo}} · 原车牌 {{selected.vehiclePlate}}。如新档期冲突，将保留原安排。</p>
        <label>执行车牌<input required v-model.trim="draft.vehiclePlate" maxlength="191"></label>
        <label v-for="field in scheduleFields" :key="field.key">{{field.label}}（本地时间）<input v-model="draft[field.key]" type="datetime-local" step="any"></label>
        <template v-if="!draft.plannedPickupAt"><label v-for="line in inspections" :key="line.id">{{line.revision.name}}约定查验时间<input v-model="inspectionDates[line.id]" type="datetime-local" step="any" required></label></template>
        <label>变更原因<input required v-model.trim="draft.reason" maxlength="300"></label>
        <p v-if="scheduleError" role="alert">{{scheduleError}}</p>
        <el-button native-type="submit" :loading="saving">保存变更</el-button>
      </form>
    </el-dialog>
    <el-button :disabled="loading || page===1" @click="load(page-1)">上一页</el-button> 第 {{ page }} 页
    <el-button :disabled="loading || !hasMore" @click="load(page+1)">下一页</el-button>
  </section>
</template>
<script setup lang="ts">
defineProps<{embedded?:boolean}>()
import HandoffFinancePanel from './HandoffFinancePanel.vue'
import HandoffFinanceExport from './HandoffFinanceExport.vue'
import HandoffDiscountRequests from './HandoffDiscountRequests.vue'
import HandoffParkingPanel from './HandoffParkingPanel.vue'
import {useAuthStore} from '@/stores/auth'
import {computed,onMounted,ref} from 'vue'
import {request} from '@/api/http'
import { ElMessageBox } from 'element-plus'
interface Line {id:string;status:string;dueAt:string|null;postedStoreCents?:number|null;store:{name:string};revision:{trigger:string;name:string;acceptance:string;externalCents?:number;storeCents?:number}}
interface Order {id:string;canCancel:boolean;version:number;source:string;externalOrderNo:string|null;platformOrderId:string|null;vehiclePlate:string;lines:Line[];plannedPickupAt:string|null;plannedReturnAt:string|null;inventoryStartAt?:string;inventoryEndAt?:string}
const selected=ref<Order|null>(null),editing=ref(false),saving=ref(false),scheduleError=ref('')
const dateFields=[{key:'plannedPickupAt',label:'计划交车'},{key:'plannedReturnAt',label:'计划还车'},{key:'inventoryStartAt',label:'库存占用开始'},{key:'inventoryEndAt',label:'库存占用结束'}] as const
const draft=ref({vehiclePlate:'',reason:'',plannedPickupAt:'',plannedReturnAt:'',inventoryStartAt:'',inventoryEndAt:''})
const inspectionDates=ref<Record<string,string>>({})
const inspections=computed(()=>selected.value?.lines.filter(l=>l.revision.trigger==='before_pickup_48h') ?? [])
const scheduleFields=computed(()=>dateFields.filter(field=>field.key!=='plannedReturnAt' || selected.value?.lines.some(line=>line.revision.trigger==='return')))
async function editSchedule(item:Order){
  // 列表按状态或门店筛选后可能只含部分项目，改期必须使用整单。
  let row:Order
  try {
    row=await request<Order>('/admin/v1/handoff-services/orders/'+encodeURIComponent(item.id))
    if(!row.canCancel)throw new Error('委托已变化或已开始办理，请刷新')
  }catch(e){error.value=e instanceof Error?e.message:'读取委托失败';return}
  inspectionDates.value={}
  for(const line of row.lines){if(line.dueAt && !row.plannedPickupAt){const d=new Date(line.dueAt);inspectionDates.value[line.id]=new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,-1)}}
  selected.value=row;draft.value.vehiclePlate=row.vehiclePlate;draft.value.reason='';scheduleError.value=''
  draft.value.plannedReturnAt=''
  for(const {key} of scheduleFields.value){const d=row[key]?new Date(row[key]!):null;draft.value[key]=d?new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,-1):''}
  editing.value=true
}
async function saveSchedule(){
  if(!selected.value || saving.value)return
  saving.value=true;scheduleError.value=''
  try{const d=draft.value,iso=(s:string)=>s?new Date(s).toISOString():null
    await request('/admin/v1/handoff-services/orders/'+encodeURIComponent(selected.value.id)+'/schedule',{method:'PATCH',body:JSON.stringify({version:selected.value.version,vehiclePlate:d.vehiclePlate,reason:d.reason,inspectionTimes:d.plannedPickupAt?undefined:Object.fromEntries(inspections.value.map(l=>[l.id,iso(inspectionDates.value[l.id])])),plannedPickupAt:iso(d.plannedPickupAt),plannedReturnAt:iso(d.plannedReturnAt),inventoryStartAt:iso(d.inventoryStartAt)??undefined,inventoryEndAt:iso(d.inventoryEndAt)??undefined})})
    editing.value=false;await load(page.value)
  }catch(e){scheduleError.value=e instanceof Error?e.message:'保存失败，请刷新后重试'}finally{saving.value=false}
}
const auth = useAuthStore()
const financeOnly = computed(() => !auth.hasPermission('handoff.orders.view') && auth.hasPermission('handoff.finance.view'))
const source=ref(''),plate=ref(''),externalNo=ref(''),page=ref(1),hasMore=ref(false),items=ref<Order[]>([]),error=ref(''),loading=ref(false)
const statuses:Record<string,string>={scheduled:'已计划',pending:'待执行',in_progress:'执行中',completed:'已完成',cancelled:'已取消'}
const status=ref('')
const storeName=ref(''),payerName=ref('')
const money=(cents:number)=>(cents/100).toFixed(2)
const cancelling=ref('')
async function cancelOrder(order:Order){
  if(cancelling.value)return
  cancelling.value=order.id
  try {
    const {value}=await ElMessageBox.prompt(`撤销 ${order.externalOrderNo}（${order.vehiclePlate}）会释放本单的库存占用。请输入原因。`,'撤销外部委托',{confirmButtonText:'确认撤销',cancelButtonText:'保留委托',inputValidator:v=>!!v?.trim() && v.trim().length<=300 || '请输入 1 至 300 字的原因'})
    await request('/admin/v1/handoff-services/orders/'+encodeURIComponent(order.id)+'/cancel',{method:'POST',body:JSON.stringify({reason:value.trim()})})
    await load(page.value)
  } catch(e){if(e!=='cancel' && e!=='close')error.value=e instanceof Error?e.message:'撤销委托失败'} finally {cancelling.value=''}
}
let seq=0
async function load(target:number){
  const id=++seq;loading.value=true;error.value=''
  const q=new URLSearchParams({page:String(target)})
  for(const [k,v] of Object.entries({source:source.value,status:status.value,vehiclePlate:plate.value,externalOrderNo:externalNo.value,storeName:storeName.value,payerName:payerName.value}))if(v)q.set(k,v)
  try{const r=await request<{items:Order[];page:number;hasMore:boolean}>((financeOnly.value ? '/admin/v1/handoff-services/finance/orders?' : '/admin/v1/handoff-services/orders?')+q)
    if(id===seq){items.value=r.items;page.value=r.page;hasMore.value=r.hasMore}}
  catch(e){if(id===seq){items.value=[];hasMore.value=false;error.value=e instanceof Error?e.message:'读取服务单失败'}}
  finally{if(id===seq)loading.value=false}
}
async function refreshOrder(orderId:string) {
  try {
    const order = await request<Order>('/admin/v1/handoff-services/orders/' + encodeURIComponent(orderId))
    const row = items.value.find(item => item.id === orderId)
    if (row) row.lines = status.value ? order.lines.filter(line => line.status === status.value) : order.lines
  } catch(e) {
    error.value = e instanceof Error ? e.message : '刷新服务单失败'
  }
}
onMounted(()=>load(1))
</script>
