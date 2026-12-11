<template>
  <el-button v-if="auth.hasPermission('handoff.finance.view')" @click="open">账务明细</el-button>
  <el-drawer v-model="visible" title="账务明细" size="min(860px, 100vw)">
    <el-button @click="load" :disabled="busy">刷新明细</el-button>
    <p v-if="error" role="alert">{{ error }}</p>
    <section v-for="line in data?.lines" :key="line.id" class="finance-line">
      <h3>{{ line.name }} · {{ line.storeName }}</h3>
      <p v-if="!line.posted">{{ line.status === 'cancelled' ? '已取消' : '待入账' }}</p>
      <template v-else>
        <p v-if="line.payerCents != null">应收 {{ money(line.payerCents) }} 实收 {{ money(line.receivedCents) }} {{ balanceLabel(line.payerBalanceCents,'待收','待退款') }}</p>
        <p>门店应结 {{ money(line.storeCents) }} 已付 {{ money(line.paidCents) }} {{ balanceLabel(line.storeBalanceCents,'待付','待收回') }}</p>
        <p v-if="line.platformCents != null">平台所得 {{ money(line.platformCents) }} 平台承担 {{ money(line.fundingCents) }}</p>
        <template v-if="line.payerCents != null && auth.hasPermission('handoff.finance.record')">
          <el-button v-for="choice in choices(line)" :key="choice.kind" :disabled="busy" @click="begin(line,choice)">{{ labels[choice.kind] }}</el-button>
        </template>
        <form v-if="draft?.lineId === line.id && draft" @submit.prevent="record">
          <h4>{{ labels[draft.kind] }}</h4>
          <label>实际金额（元）<input v-model="draft.amount" type="number" min="0.01" :max="draft.limit/100" step="0.01" required></label>
          <label>收付款凭据号<input v-model.trim="draft.reference" maxlength="191" required></label>
          <button :disabled="busy">确认登记</button><button type="button" :disabled="busy" @click="draft=null">取消</button>
        </form>
        <ul v-if="data?.entries.some(e=>e.lineId===line.id)">
          <li v-for="e in data.entries.filter(e=>e.lineId===line.id)" :key="e.id">
            {{ new Date(e.createdAt).toLocaleString('zh-CN') }} · {{ labels[e.kind] }}
            <span v-if="e.reference"> · {{ e.reference }}</span>
            <span v-if="e.storeDelta"> · 门店应结变动 {{ money(e.storeDelta) }}</span>
            <span v-if="e.paidDelta"> · 门店实付变动 {{ money(e.paidDelta) }}</span>
            <span v-if="e.payerDelta"> · 应收变动 {{ money(e.payerDelta) }}</span>
            <span v-if="e.receivedDelta"> · 实收变动 {{ money(e.receivedDelta) }}</span>
          </li>
        </ul>
      </template>
    </section>
    <template #footer><el-button @click="visible=false">关闭</el-button></template>
  </el-drawer>
</template>
<script setup lang="ts">
import {ref} from 'vue'
import {ElMessage} from 'element-plus'
import {request} from '@/api/http'
import {useAuthStore} from '@/stores/auth'
const props=defineProps<{orderId:string}>()
const auth=useAuthStore()
type Kind='receipt'|'refund'|'payout'|'recovery'
interface Line {id:string;name:string;storeName:string;posted:boolean;status:string;payerCents?:number;receivedCents?:number;payerBalanceCents?:number;storeCents:number;paidCents:number;storeBalanceCents:number;platformCents?:number;fundingCents?:number}
interface Entry {id:string;lineId:string;createdAt:string;kind:string;reference?:string;storeDelta:number;paidDelta:number;payerDelta?:number;receivedDelta?:number}
interface Choice {kind:Kind;limit:number}
interface Draft extends Choice {lineId:string;amount:string;reference:string;requestKey:string}
const base='/admin/v1/handoff-services'
const data=ref<{lines:Line[];entries:Entry[]}>(),visible=ref(false),busy=ref(false),error=ref(''),draft=ref<Draft|null>(null)
const labels:Record<string,string>={receipt:'登记收款',refund:'登记退款',payout:'登记门店付款',recovery:'登记门店收回',accrual:'履约计费',adjustment:'金额调整'}
const money=(v=0)=>'¥'+(v/100).toFixed(2)
const balanceLabel=(value=0,positive:string,negative:string)=>(value<0?negative:positive)+' '+money(Math.abs(value))
function choices(line:Line):Choice[]{
  const payer=line.payerBalanceCents??0,store=line.storeBalanceCents
  const options:Choice[]=[{kind:payer<0?'refund':'receipt',limit:Math.abs(payer)},{kind:store<0?'recovery':'payout',limit:Math.abs(store)}]
  return options.filter(v=>v.limit>0)
}
function begin(line:Line,choice:Choice){draft.value={...choice,lineId:line.id,amount:(choice.limit/100).toFixed(2),reference:'',requestKey:crypto.randomUUID()}}
function open(){visible.value=true;draft.value=null;void load()}
async function load(){
  busy.value=true;error.value='';data.value=undefined
  try{data.value=await request(base+'/orders/'+encodeURIComponent(props.orderId)+'/finance')}
  catch(e){error.value=e instanceof Error?e.message:'读取账务失败'}finally{busy.value=false}
}
async function record(){
  const form=draft.value
  if(!form || busy.value)return
  const amountCents=Math.round(Number(form.amount)*100)
  if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>form.limit||!form.reference)return
  busy.value=true;error.value=''
  try{
    await request(base+'/lines/'+encodeURIComponent(form.lineId)+'/finance-movements',{method:'POST',body:JSON.stringify({kind:form.kind,amountCents,reference:form.reference,requestKey:form.requestKey})})
    draft.value=null;ElMessage.success('凭据已登记');await load()
  }catch(e){error.value=e instanceof Error?e.message:'凭据登记失败'}finally{busy.value=false}
}
</script>
<style scoped>
.finance-line{border-bottom:1px solid var(--el-border-color);padding:12px 0}.finance-line form{display:grid;gap:8px;max-width:320px}.finance-line label{display:grid;gap:3px}
</style>
