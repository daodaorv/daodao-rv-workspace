<template>
  <section>
    <h2>合作服务执行</h2>
    <el-alert title="从服务单实时记录进出场，再完成对应统一验收。离场时间不因待签或异议延后，最终收款仍须走财务流程。" type="info" :closable="false" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button :loading="busy" @click="load">刷新执行服务</el-button>
    <el-table :data="items" v-loading="busy" empty-text="暂无已确认服务">
      <el-table-column prop="serviceNo" label="服务单号" min-width="220" /><el-table-column prop="licensePlate" label="车牌" min-width="120" />
      <el-table-column prop="assigneeName" label="现场员工" min-width="100" /><el-table-column label="状态" width="150"><template #default="{row}">{{ labels[row.status] }}</template></el-table-column>
      <el-table-column label="停车费用" width="180"><template #default="{row}">{{ row.serviceMode==='handover_pair'?'不适用':!row.parking?'待实际入场':row.parking.amountCents===null?'计费中，待实际离场':`¥${(row.parking.amountCents/100).toFixed(2)} · ${billingLabels[row.parking.billingStatus]}` }}</template></el-table-column>
      <el-table-column label="成组取还费用" width="180"><template #default="{row}">{{ row.serviceMode!=='handover_pair'?'不适用':row.handover?.amountCents==null?'待整组验收完成':`¥${(row.handover.amountCents/100).toFixed(2)} / 组 · ${billingLabels[row.handover.billingStatus]}` }}</template></el-table-column>
      <el-table-column label="操作" width="140" fixed="right"><template #default="{row}"><el-button @click="open(row.id)">执行与验收</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :total="total" :page-size="20" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-model="visible" title="合作服务执行" width="min(950px,96vw)" :close-on-click-modal="false">
      <el-alert v-if="detailError" :title="detailError" type="error" :closable="false" />
      <template v-if="detail">
        <p>{{ detail.serviceNo }} · {{ detail.vehicleName }} · {{ detail.licensePlate }}</p>
        <p v-if="detail.serviceMode==='parking'">入场：{{ date(detail.parking?.enteredAt) }}；离场：{{ date(detail.parking?.exitedAt) }}</p>
        <el-button v-if="detail.serviceMode==='parking' && detail.status==='confirmed'" type="primary" :loading="moving" @click="move('entry')">实际入场，开始验收</el-button>
        <el-button v-if="detail.serviceMode==='handover_pair' && detail.status==='confirmed'" type="primary" :loading="moving" @click="handover('pickup')">现场取车，开始交付验收</el-button>
        <el-button v-if="detail.serviceMode==='handover_pair' && detail.status==='in_progress' && detail.tasks.some(t=>t.action==='cooperation_pickup'&&t.status==='completed') && !detail.tasks.some(t=>t.action==='cooperation_return')" type="primary" :loading="moving" @click="handover('return')">现场还车，开始接收验收</el-button>
        <el-button v-if="detail.parking && !detail.parking.exitedAt" type="primary" :loading="moving" @click="move('exit')">实际离场，开始交付验收</el-button>
        <el-button :disabled="moving" @click="open(detail.id)">刷新确认结果</el-button>
        <p v-if="detail.serviceMode==='handover_pair'">取还车按预约时冻结的收费规则计费。{{ detail.handover?.amountCents==null?'整组尚未完成，不形成费用。':billingLabels[detail.handover.billingStatus] }}；减免与已收明细以财务账单为准。</p>
        <section v-for="task in detail.tasks" :key="task.id" class="task"><h3>{{ actionLabels[task.action] }} · {{ task.taskNo }}</h3><p>{{ labels[task.acceptanceStatus || task.status] || '待验收' }}</p><VehicleAcceptanceDraft :task-id="task.id" /></section>
        <template v-if="detail.parking">
          <h3>实际停车计费明细</h3><p>{{ billingLabels[detail.parking.billingStatus] }}；{{ detail.parking.days===null?'最终天数及金额待实际离场确定':`${detail.parking.days}天，¥${((detail.parking.amountCents??0)/100).toFixed(2)}` }}</p>
          <el-table :data="detail.parking.dateDetails || []" empty-text="车辆未离场，不预估最终费用"><el-table-column prop="date" label="北京时间日期" /><el-table-column label="实际占用"><template #default="{row}">{{ (row.occupiedMilliseconds/3600000).toFixed(2) }}小时</template></el-table-column><el-table-column prop="chargedDays" label="计费天数" /><el-table-column label="计费依据" min-width="200"><template #default="{row}">{{ reasons[row.reason] }}</template></el-table-column></el-table>
          <p>本表不是收款凭证。打印、单方签字或记录离场均不会自动核销费用。</p>
        </template>
      </template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { onMounted,ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import VehicleAcceptanceDraft from '../fulfillment/VehicleAcceptanceDraft.vue'
import { getCooperationParkingService,listCooperationParkingServices,recordCooperationParkingMovement,startCooperationHandover,type CooperationParkingService } from '../../api/cooperation'
const items=ref<CooperationParkingService[]>([]),total=ref(0),page=ref(1),busy=ref(false),error=ref(''),visible=ref(false),detail=ref<CooperationParkingService|null>(null),detailError=ref(''),moving=ref(false)
const requests=new Map<string,string>()
const actionLabels:Record<string,string>={cooperation_intake:'入场接收验收',cooperation_exit:'离场交付验收',cooperation_pickup:'取车交付验收',cooperation_return:'还车接收验收'}
const labels:Record<string,string>={confirmed:'已确认，待执行',in_progress:'履约中',completed:'验收完成',draft:'验收草稿',awaiting_signatures:'待双方确认',disputed:'异议待处理'}
const billingLabels:Record<string,string>={accruing:'计费中',awaiting_acceptance:'金额已按离场时间确定，验收未完成',pending_reconciliation:'验收已完成，待财务对账',unpaid:'已出账，待收款',partial:'部分收款',paid:'财务已审核收款',no_payment_due:'无需收款',disputed:'财务异议待处理'}
const reasons:Record<string,string>={within_eight_hours:'未超过8小时，减免',short_stay:'不足24小时且超过8小时，整段只计一天',full_day:'完整自然日',boundary_over_eight_hours:'首尾日超过8小时，计一天'}
const date=(value?:string|null)=>value?new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false}):'尚未发生'
async function load(){busy.value=true;error.value='';try{const data=await listCooperationParkingServices(page.value);items.value=data.items;total.value=data.total}catch(e){error.value=e instanceof Error?e.message:'读取失败'}finally{busy.value=false}}
let detailRequest=0
async function open(id:string){const request=++detailRequest;visible.value=true;detail.value=null;detailError.value='';try{const result=await getCooperationParkingService(id);if(request===detailRequest)detail.value=result}catch(e){if(request===detailRequest)detailError.value=e instanceof Error?e.message:'读取失败'}}
async function move(action:'entry'|'exit'){
  if(!detail.value||moving.value)return
  const current=detail.value
  try{await ElMessageBox.confirm(`仅在车辆此刻实际${action==='entry'?'进场':'离场'}时提交。系统记录当前时间；补录须另行核查，不得用预约时间代替。`,'确认实际进出场',{confirmButtonText:'车辆已实际'+(action==='entry'?'入场':'离场'),cancelButtonText:'取消'})}catch{return}
  moving.value=true;detailError.value='';const key=current.id+':'+action;if(!requests.has(key))requests.set(key,crypto.randomUUID())
  try{detail.value=await recordCooperationParkingMovement(current.id,{action,expectedVersion:current.version,requestId:requests.get(key)!,confirmedPhysicalMovement:true});requests.delete(key);await load()}catch(e){detailError.value=e instanceof Error?e.message:'提交失败，请刷新核对后重试'}finally{moving.value=false}
}
defineExpose({load})
async function handover(action:'pickup'|'return'){
  if(!detail.value||moving.value)return
  const current=detail.value
  try{await ElMessageBox.confirm('请确认车辆与被授权签署人已到场。此操作创建订单验收节点，双方确认后才完成交接；不自动收款。',action==='pickup'?'开始取车交付':'开始还车接收',{confirmButtonText:'确认现场执行',cancelButtonText:'取消'})}catch{return}
  moving.value=true;detailError.value='';const key=current.id+':'+action;if(!requests.has(key))requests.set(key,crypto.randomUUID())
  try{detail.value=await startCooperationHandover(current.id,{action,expectedVersion:current.version,requestId:requests.get(key)!,confirmedOnSite:true});requests.delete(key);await load()}catch(e){detailError.value=e instanceof Error?e.message:'提交失败，请刷新核对后重试'}finally{moving.value=false}
}
onMounted(load)
</script>
<style scoped>.task{border-top:1px solid #e5e7eb;margin-top:18px;padding-top:8px}h2{margin-top:28px}.el-pagination{margin:16px 0}</style>
