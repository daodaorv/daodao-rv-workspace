<template>
  <el-config-provider :locale="zhCn"><section class="finance-page">
    <h1>合作对账与收款</h1>
    <el-alert type="info" title="核对已完成服务后出账。收款和减免须上传凭证并由另一位财务人员复核；此处登记线下到账，不发起扣款。" :closable="false" />
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <template v-if="enabled">
      <div class="toolbar">
        <el-input v-model="keyword" placeholder="账单号、服务单号或车牌" @keyup.enter="search" />
        <el-button type="primary" :loading="busy" @click="search">查询</el-button>
        <el-button :loading="statementBusy" @click="showStatement">查询期间对账汇总</el-button>
      </div>
      <el-dialog v-model="statementVisible" title="期间账单当前余额汇总" width="min(1000px,96vw)" append-to-body>
        <p>按北京时间出账日期筛选，包含起日和止日；金额为当前余额，不是历史期末余额或该期间现金流水。不自动合并不同付款责任方结算。</p>
        <el-date-picker v-model="statementDates" type="daterange" value-format="YYYY-MM-DD" start-placeholder="出账起日" end-placeholder="出账止日" />
        <el-button :loading="statementBusy" @click="queryStatement">查询汇总</el-button>
        <el-alert v-if="statementError" :title="statementError" type="error" :closable="false" />
        <el-table :data="statement?.items??[]" max-height="400" empty-text="请选择期间并查询">
          <el-table-column prop="partnerName" label="业务合作方" min-width="180" /><el-table-column prop="billCount" label="账单数" />
          <el-table-column label="原始费用" align="right"><template #default="{row}">{{ money(row.grossCents) }}</template></el-table-column>
          <el-table-column label="净收款" align="right"><template #default="{row}">{{ money(row.netPaidCents) }}</template></el-table-column>
          <el-table-column label="有效减免" align="right"><template #default="{row}">{{ money(row.netWaivedCents) }}</template></el-table-column>
          <el-table-column label="待收" align="right"><template #default="{row}">{{ money(row.outstandingCents) }}</template></el-table-column>
          <el-table-column prop="disputedCount" label="异议单数" />
        </el-table>
      </el-dialog>
      <h2>待核对出账</h2>
      <el-table :data="unbilled" empty-text="暂无已完成且未出账的服务"><el-table-column prop="serviceNo" label="服务单号" min-width="220" /><el-table-column prop="licensePlate" label="车辆" /><el-table-column prop="payer.name" label="付款责任方" /><el-table-column label="实际费用" align="right"><template #default="{row}">{{ money(row.handoverAmountCents??row.parking?.amountCents) }}</template></el-table-column><el-table-column label="操作"><template #default="{row}"><el-button v-if="manage" type="primary" link class="issue-link" :disabled="busy" @click="issue(row)">核对并出账</el-button></template></el-table-column></el-table>
      <el-pagination v-model:current-page="readyPage" :total="readyTotal" :page-size="20" layout="prev,pager,next,total" @current-change="load" />
      <h2>合作账单</h2>
      <el-table :data="bills" empty-text="暂无账单"><el-table-column prop="billNo" label="账单号" min-width="220" /><el-table-column prop="snapshot.licensePlate" label="车辆" /><el-table-column prop="snapshot.payer.name" label="付款责任方" /><el-table-column label="原始费用" align="right"><template #default="{row}">{{ money(row.grossCents) }}</template></el-table-column><el-table-column label="净收款 / 有效减免" align="right"><template #default="{row}">{{ money(row.netPaidCents) }} / {{ money(row.netWaivedCents) }}</template></el-table-column><el-table-column label="待收" align="right"><template #default="{row}">{{ money(row.outstandingCents) }}</template></el-table-column><el-table-column label="状态"><template #default="{row}"><el-tag type="info" round>{{ statuses[row.status] }}</el-tag></template></el-table-column><el-table-column label="操作"><template #default="{row}"><el-button type="primary" link @click="open(row.id)">查看账单</el-button></template></el-table-column></el-table>
      <el-pagination v-model:current-page="page" :total="total" :page-size="20" layout="prev,pager,next,total" @current-change="load" />
    </template><el-alert v-else title="合作财务尚未启用" type="warning" :closable="false" />
    <el-dialog v-model="visible" title="合作账单详情" width="min(1000px,96vw)" class="finance-detail" top="5vh" :close-on-click-modal="false">
      <el-alert v-if="detailError" :title="detailError" type="error" :closable="false" />
      <template v-if="detail">
        <h3>{{ detail.billNo }} · {{ statuses[detail.status] }}</h3><p>{{ detail.snapshot.serviceNo }} · {{ detail.snapshot.vehicleName }} · {{ detail.snapshot.licensePlate }}</p>
        <p>付款责任方：{{ detail.snapshot.payer.name }}；收费规则第{{ detail.snapshot.rule.version }}版</p>
        <p>原始费用 {{ money(detail.grossCents) }} · 有效减免 {{ money(detail.netWaivedCents) }} · 净收款 {{ money(detail.netPaidCents) }} · 待收 {{ money(detail.outstandingCents) }}</p>
        <p>累计收款 {{ money(detail.paidCents) }} · 退款 {{ money(detail.refundedCents) }} · 收款冲销 {{ money(detail.reversedReceiptCents) }} · 累计减免 {{ money(detail.waivedCents) }} · 减免冲销 {{ money(detail.reversedWaiverCents) }}</p>
        <p v-if="detail.snapshot.parking">实际停车：{{ date(detail.snapshot.parking.enteredAt) }} 至 {{ date(detail.snapshot.parking.exitedAt) }}，计费{{ detail.snapshot.parking.days }}天</p>
        <p v-else>收费单位：取车和还车一组，两次交接合计金额请按已批准规则填写。口头举例 375 元，举例或常用配置，非已生效默认。</p>
        <el-alert v-if="detail.disputed" :title="'费用异议：'+detail.disputeReason" type="warning" :closable="false" />
        <el-button :disabled="working" @click="open(detail.id)">刷新账单</el-button><el-button v-if="review" :disabled="working" @click="dispute">{{ detail.disputed?'记录解决依据并解除异议':'登记费用异议' }}</el-button>
        <h3>收款、减免与调整记录</h3>
        <el-table :data="detail.requests || []" empty-text="暂无申请" max-height="360"><el-table-column label="类型" fixed="left" width="110"><template #default="{row}">{{ kinds[row.kind as FinanceKind] }}</template></el-table-column><el-table-column label="金额" align="right" fixed="left" width="110"><template #default="{row}">{{ money(row.amountCents) }}</template></el-table-column><el-table-column prop="reason" label="申请说明" min-width="160" /><el-table-column prop="receiptReference" label="收款 / 退款流水" min-width="180" show-overflow-tooltip /><el-table-column label="状态"><template #default="{row}">{{ statuses[row.status] }}</template></el-table-column><el-table-column label="原始记录" min-width="220" show-overflow-tooltip><template #default="{row}">{{ sourceLabel(row.sourceRequestId) }}</template></el-table-column><el-table-column prop="submittedByName" label="经办人" /><el-table-column prop="reviewedByName" label="复核人" /><el-table-column prop="reviewNote" label="复核说明" min-width="140" /><el-table-column label="凭证与复核" min-width="220" fixed="right"><template #default="{row}"><el-button v-for="(asset,i) in row.assetIds" :key="asset" size="small" @click="proof(asset)">凭证{{ i+1 }}</el-button><template v-if="(isFinanceAdjustment(row.kind)?adjustReview:review)&&row.status==='pending'&&row.submittedById!==auth.profile?.id"><el-button size="small" :disabled="working||detail.disputed" @click="reviewRequest(row,true)">核验通过</el-button><el-button size="small" :disabled="working" @click="reviewRequest(row,false)">驳回</el-button></template><span v-else-if="row.status==='pending'">待其他财务人员复核</span></template></el-table-column></el-table>
        <template v-if="(manage || adjustManage) && !detail.disputed">
          <h3>新增申请（提交后不立即改变余额）</h3>
          <el-form label-position="top" :disabled="working"><el-form-item label="申请类型"><el-radio-group v-model="form.kind" @change="resetRequest"><el-radio v-if="manage" value="receipt" :disabled="detail.outstandingCents<=0">登记线下收款</el-radio><el-radio v-if="manage" value="waiver" :disabled="detail.outstandingCents<=0">申请减免</el-radio><el-radio v-if="adjustManage" value="refund">登记线下退款</el-radio><el-radio v-if="adjustManage" value="receipt_reversal">冲销错误收款</el-radio><el-radio v-if="adjustManage" value="waiver_reversal">撤销减免</el-radio></el-radio-group></el-form-item>
            <template v-if="isFinanceAdjustment(form.kind)"><el-alert title="退款仅登记已实际退回的款项；冲销用于纠正错误记账，不发生资金划转。批准后恢复待收金额，费用取消须另行申请减免。" :closable="false" /><el-form-item label="关联原始记录"><el-select v-model="form.sourceRequestId" placeholder="选择本单已批准且有可调整金额的记录" @change="resetRequest"><el-option v-for="item in sources" :key="item.id" :value="item.id" :label="sourceLabel(item.id)+'；可调整'+money(remaining(item))" /></el-select></el-form-item></template>
            <el-form-item label="金额（元）"><el-input v-model="form.amount" inputmode="decimal" placeholder="最多两位小数" @input="resetRequest" /></el-form-item>
            <template v-if="form.kind==='receipt'||form.kind==='refund'"><el-form-item :label="form.kind==='refund'?'退款流水唯一编号':'到账流水唯一编号'"><el-input v-model="form.receiptReference" maxlength="120" placeholder="填写渠道及流水编号，如BANK-20260918-001" @input="resetRequest" /></el-form-item><el-form-item :label="form.kind==='refund'?'实际退款时间（北京时间）':'实际到账时间（北京时间）'"><el-date-picker v-model="form.receivedAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss+08:00" @change="resetRequest" /></el-form-item></template>
            <el-form-item label="说明及核验依据"><el-input v-model="form.reason" type="textarea" maxlength="1000" placeholder="至少5字，减免须说明适用条件和授权依据" @input="resetRequest" /></el-form-item>
            <el-form-item label="凭证图片（每张不超过5MB，最多10张）"><input type="file" accept="image/png,image/jpeg,image/webp" :disabled="working||form.assetIds.length>=10" @change="upload" /><span>已上传{{ form.assetIds.length }}张</span></el-form-item>
            <div v-for="(asset,i) in form.assetIds" :key="asset"><el-button @click="proof(asset)">查看凭证{{ i+1 }}</el-button><el-button @click="form.assetIds.splice(i,1);resetRequest()">移出申请</el-button></div>
          </el-form><el-button type="primary" :loading="working" @click="submit">提交待复核</el-button>
        </template>
        <p>已批准记录保留原值；退款、收款冲销、减免撤销须关联原记录并独立复核；本页不发起银行退款，也不办理跨单抵扣。</p>
      </template>
    </el-dialog>
    <el-dialog v-model="proofVisible" title="财务凭证" width="min(850px,94vw)" append-to-body @closed="clearProof"><img v-if="proofUrl" :src="proofUrl" alt="财务凭证" style="max-width:100%" /></el-dialog>
  </section></el-config-provider>
</template>
<script setup lang="ts">
import { computed,onMounted,onBeforeUnmount,ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import {getCooperationStatement,type CooperationStatement} from '../../api/cooperation-finance'
import { useAuthStore } from '../../stores/auth'
import { listCooperationBills,listUnbilledCooperation,getCooperationBill,issueCooperationBill,submitBillApplication,reviewBillApplication,setBillDispute,uploadBillProof,readBillProof,type CooperationBill,type UnbilledService,type FinanceRequest,type FinanceKind,type BillApplication,isFinanceAdjustment } from '../../api/cooperation-finance'
import { cooperationManagementEnabled as enabled } from '../../config/business-features'
const props = defineProps<{ initialBillId?: string }>()
const auth=useAuthStore()
const statementVisible=ref(false),statementBusy=ref(false),statementError=ref(''),statementDates=ref<string[]>([]),statement=ref<CooperationStatement|null>(null)
function showStatement(){statementVisible.value=true}
async function queryStatement(){
  statement.value=null;statementError.value=''
  if(statementDates.value?.length!==2){statementError.value='请选择完整期间';return}
  statementBusy.value=true
  try{const from=new Date(statementDates.value[0]+'T00:00:00+08:00'),last=new Date(statementDates.value[1]+'T00:00:00+08:00');statement.value=await getCooperationStatement(from.toISOString(),new Date(last.getTime()+86400000).toISOString())}catch(e){statementError.value=message(e)}finally{statementBusy.value=false}
}
const manage=computed(()=>auth.hasPermission('cooperation.finance.manage')),review=computed(()=>auth.hasPermission('cooperation.finance.review'))
const adjustManage=computed(()=>auth.hasPermission('cooperation.finance.adjustment.manage')),adjustReview=computed(()=>auth.hasPermission('cooperation.finance.adjustment.review'))
const kinds:Record<FinanceKind,string>={receipt:'收款登记',waiver:'费用减免',refund:'线下退款',receipt_reversal:'收款冲销',waiver_reversal:'减免撤销'}
const bills=ref<CooperationBill[]>([]),unbilled=ref<UnbilledService[]>([]),page=ref(1),total=ref(0),readyPage=ref(1),readyTotal=ref(0),keyword=ref(''),busy=ref(false),error=ref(''),visible=ref(false),detail=ref<CooperationBill|null>(null),detailError=ref(''),working=ref(false)
const fresh=()=>({kind:(manage.value?'receipt':'refund') as FinanceKind,sourceRequestId:'',amount:'',receiptReference:'',receivedAt:'',reason:'',assetIds:[] as string[]})
const form=ref(fresh()),requestId=ref<string|null>(null),proofVisible=ref(false),proofUrl=ref('')
const statuses:Record<string,string>={unpaid:'待收款',partial:'部分收款',paid:'已收款',no_payment_due:'无需收款',disputed:'异议待处理',pending:'待独立复核',approved:'已批准',rejected:'已驳回'}
const money=(value:number|null|undefined)=>value==null?'待核查':`¥${(value/100).toFixed(2)}`
const date=(value:string)=>new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})
const message=(e:unknown)=>e instanceof Error?e.message:'操作失败，请刷新核对'
function remaining(item:FinanceRequest){return item.amountCents-(detail.value?.requests??[]).filter(r=>r.sourceRequestId===item.id&&r.status==='approved').reduce((sum,r)=>sum+r.amountCents,0)}
const sources=computed(()=>(detail.value?.requests??[]).filter(r=>r.status==='approved'&&r.kind===(form.value.kind==='waiver_reversal'?'waiver':'receipt')&&remaining(r)>0))
function sourceLabel(id:string|null){const item=detail.value?.requests?.find(r=>r.id===id);return item?kinds[item.kind]+' '+money(item.amountCents)+' · '+date(item.createdAt)+' · '+(item.receiptReference??'记录尾号'+item.id.slice(-8)):'—'}
function resetRequest(){requestId.value=null}
async function load(){if(!enabled)return;busy.value=true;error.value='';try{const [a,b]=await Promise.all([listCooperationBills(page.value,keyword.value),listUnbilledCooperation(readyPage.value,keyword.value)]);bills.value=a.items;total.value=a.total;unbilled.value=b.items;readyTotal.value=b.total}catch(e){error.value=message(e)}finally{busy.value=false}}
function search(){page.value=1;readyPage.value=1;void load()}
let openVersion=0
async function open(id:string){if(working.value)return;const current=++openVersion;visible.value=true;detail.value=null;detailError.value='';form.value=fresh();resetRequest();try{const value=await getCooperationBill(id);if(current===openVersion)detail.value=value}catch(e){if(current===openVersion)detailError.value=message(e)}}
async function issue(row:UnbilledService){try{await ElMessageBox.confirm(`请核对${row.serviceNo}的付款责任方、实际费用与双方验收。出账不代表收款。`,'确认对账',{confirmButtonText:'核对无误，出账',cancelButtonText:'取消'})}catch{return}busy.value=true;try{const bill=await issueCooperationBill(row);await load();await open(bill.id)}catch(e){error.value=message(e)}finally{busy.value=false}}
async function refreshDetail(id:string){detail.value=await getCooperationBill(id);await load()}
async function upload(event:Event){const input=event.target as HTMLInputElement,file=input.files?.[0];if(!detail.value||!file||working.value)return;working.value=true;detailError.value='';try{if(file.size>5*1024*1024)throw new Error('每张凭证不能超过5MB');const asset=await uploadBillProof(detail.value.id,file,isFinanceAdjustment(form.value.kind));form.value.assetIds.push(asset.id);resetRequest()}catch(e){detailError.value=message(e)}finally{working.value=false;input.value=''}}
async function submit(){
  if(!detail.value||working.value)return
  working.value=true;detailError.value=''
  try{
    if(!/^\d+(\.\d{1,2})?$/.test(form.value.amount.trim()))throw new Error('金额须为正数且最多两位小数')
    const amountCents=Math.round(Number(form.value.amount)*100),kind=form.value.kind,adjustment=isFinanceAdjustment(kind)
    const source=sources.value.find(r=>r.id===form.value.sourceRequestId)
    if(adjustment&&!source)throw new Error('请选择可调整的原始记录')
    const limit=adjustment?remaining(source!):detail.value.outstandingCents
    if(!Number.isSafeInteger(amountCents)||amountCents<=0||amountCents>limit)throw new Error('金额不能超过剩余应收或原记录可调整金额')
    requestId.value??=crypto.randomUUID()
    const common={requestId:requestId.value,expectedVersion:detail.value.version,amountCents,reason:form.value.reason,assetIds:[...form.value.assetIds]}
    let body:BillApplication
    if(kind==='receipt')body={...common,kind,receiptReference:form.value.receiptReference,receivedAt:form.value.receivedAt}
    else if(kind==='refund')body={...common,kind,sourceRequestId:form.value.sourceRequestId,receiptReference:form.value.receiptReference,receivedAt:form.value.receivedAt}
    else if(kind==='waiver')body={...common,kind}
    else body={...common,kind,sourceRequestId:form.value.sourceRequestId}
    await submitBillApplication(detail.value.id,body);form.value=fresh();resetRequest();await refreshDetail(detail.value.id)
  }catch(e){detailError.value=message(e)}finally{working.value=false}
}
async function reviewRequest(item:FinanceRequest,approved:boolean){if(!detail.value||working.value)return;let note:string;try{const result=await ElMessageBox.prompt(`${approved?'请先逐张核对凭证、付款责任及到账或减免依据。':'请说明驳回原因。'}申请金额${money(item.amountCents)}，不能自行审批。`,'独立财务复核',{inputValidator:v=>Boolean(v&&v.trim().length>=5)||'至少填写5字',confirmButtonText:approved?'凭证核验无误，批准':'确认驳回',cancelButtonText:'取消'});note=result.value}catch{return}working.value=true;detailError.value='';try{await reviewBillApplication(detail.value.id,item.id,{expectedVersion:detail.value.version,approved,note,checkedEvidence:true},item.kind);await refreshDetail(detail.value.id)}catch(e){detailError.value=message(e)}finally{working.value=false}}
async function dispute(){if(!detail.value||working.value)return;let reason:string;try{const result=await ElMessageBox.prompt(detail.value.disputed?'请说明核查结果与解决依据':'请说明费用异议原因','费用异议',{inputValidator:v=>Boolean(v&&v.trim().length>=5)||'至少填写5字',confirmButtonText:'确认记录',cancelButtonText:'取消'});reason=result.value}catch{return}working.value=true;try{await setBillDispute(detail.value.id,{expectedVersion:detail.value.version,disputed:!detail.value.disputed,reason});await refreshDetail(detail.value.id)}catch(e){detailError.value=message(e)}finally{working.value=false}}
function clearProof(){if(proofUrl.value)URL.revokeObjectURL(proofUrl.value);proofUrl.value=''}
async function proof(assetId:string){if(!detail.value)return;try{const blob=await readBillProof(detail.value.id,assetId);clearProof();proofUrl.value=URL.createObjectURL(blob);proofVisible.value=true}catch(e){detailError.value=message(e)}}
onBeforeUnmount(clearProof);onMounted(() => { void load(); if (props.initialBillId) void open(props.initialBillId) })
</script>
<style scoped>
.finance-page h1 {
  margin: 0 0 12px;
  font-size: var(--dd-pc-title);
}

.finance-page h2 {
  margin: 20px 0 12px;
  font-size: var(--dd-pc-section);
}

.finance-page > .el-alert + .el-alert { margin-top: 12px; }

.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin: 16px 0;
}

.toolbar .el-input { max-width: 400px; }
.toolbar .el-button { margin-left: 0; }
.finance-page .issue-link:not(.is-disabled) { --el-button-text-color: var(--dd-nav); }
.el-pagination { margin-top: 12px; }
:global(.finance-detail .el-dialog__body) { max-height: 80vh; overflow-y: auto; }
</style>
