<template>
  <section class="settlement-page">
    <header class="page-header"><div><h2>分润结算单</h2><p>按主体和收益身份锁定已审核分润，复核后登记结算。</p></div><el-button :loading="loading" @click="load">刷新</el-button></header>
    <el-alert title="合作方分润直接通过银行转账结算，不进入登录账号钱包。请先在线下完成银行转账，再登记银行流水和付款凭证；此操作不会发起实际转账。" :closable="false" />
    <el-form inline><el-form-item label="身份"><el-select v-model="query.partyRole" clearable placeholder="全部身份"><el-option label="分销商" value="distributor"/><el-option label="合作门店" value="store"/><el-option label="车辆来源方" value="vehicle_source"/><el-option label="合作商" value="partner"/></el-select></el-form-item><el-form-item label="状态"><el-select v-model="query.status" clearable placeholder="全部状态"><el-option label="草稿" value="draft"/><el-option label="待付款" value="approved"/><el-option label="已付款" value="paid"/></el-select></el-form-item><el-form-item label="期间"><el-date-picker v-model="query.from" type="date" value-format="YYYY-MM-DD" placeholder="开始日期"/><el-date-picker v-model="query.to" type="date" value-format="YYYY-MM-DD" placeholder="结束日期"/></el-form-item><el-button type="primary" @click="search">查询</el-button></el-form>
    <el-alert v-if="error" type="error" :title="error" :closable="false"/>
    <el-table v-loading="loading" :data="rows" @row-click="openDetail"><el-table-column prop="statementNo" label="结算单号" min-width="240"/><el-table-column label="收益身份" width="120"><template #default="{row}">{{ roleLabels[row.partyRole] || "其他收益主体" }}</template></el-table-column><el-table-column label="金额" width="140"><template #default="{row}">¥{{ (row.totalCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="结算账户" min-width="180"><template #default="{row}">{{ row.settlementAccount ? `${row.settlementAccount.accountName}（${row.settlementAccount.accountType}）` : '历史兼容/待补录' }}</template></el-table-column><el-table-column label="状态" width="100"><template #default="{row}">{{ statusLabels[row.status] || "待核对" }}</template></el-table-column><el-table-column label="分录数" width="90"><template #default="{row}">{{ row._count?.allocations ?? '-' }}</template></el-table-column><el-table-column label="操作" width="220"><template #default="{row}"><el-button v-if="row.status==='draft'" link type="primary" @click.stop="review(row)">复核</el-button><el-button v-if="row.status==='approved'" link type="primary" @click.stop="openDetail(row)">登记付款</el-button><el-button link @click.stop="openDetail(row)">明细</el-button></template></el-table-column></el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-drawer v-model="visible" title="分润结算单明细" size="70%" :before-close="closeDetail" :close-on-click-modal="!busy" :close-on-press-escape="!busy" :show-close="!busy">
      <el-alert v-if="error" type="error" :title="error" :closable="false"/>
      <template v-if="selected">
        <p><b>{{ selected.statementNo }}</b> {{ roleLabels[selected.partyRole] || '其他收益主体' }} ¥{{ (selected.totalCents/100).toFixed(2) }}</p>
        <p v-if="selectedSettlementMethod === 'bank_transfer'">银行收款账户：{{ selected.settlementAccount ? `${selected.settlementAccount.accountName} / ${selected.settlementAccount.bankName || '待核对开户行'} / ${selected.settlementAccount.accountNumber}` : '待补录收款账户，请核对合作方银行账户后再登记' }}</p>
        <p v-else-if="selectedSettlementMethod === 'wallet'">用户分润结算入钱包，不进行银行转账。</p>
        <p v-if="selected.paymentReference">已登记流水：{{ selected.paymentReference }}</p>
        <div v-if="selected.status==='approved'" class="payment-form">
          <el-input v-model="paymentReference" :disabled="busy" maxlength="120" :aria-label="selectedSettlementMethod === 'wallet' ? '结算流水号' : '银行流水号'" :placeholder="selectedSettlementMethod === 'wallet' ? '结算流水号（3至120个字符）' : '银行流水号（3至120个字符）'"/>
          <input type="file" accept="image/png,image/jpeg,image/webp" :disabled="busy" aria-label="上传付款凭证" @change="uploadProof"/>
          <span>{{ uploadingProof ? '付款凭证上传中，请稍候' : `已上传 ${proofIds.length} 张付款凭证${selectedSettlementMethod === 'bank_transfer' ? '（至少1张）' : '（可选）'}` }}</span>
        </div>
        <el-table :data="selected.allocations || []"><el-table-column prop="orderNo" label="订单号"/><el-table-column label="身份"><template #default="{row}">{{ roleLabels[row.partyRole] || '其他收益主体' }}</template></el-table-column><el-table-column label="分润金额"><template #default="{row}">¥{{ (row.amountCents/100).toFixed(2) }}</template></el-table-column><el-table-column label="退款调整"><template #default="{row}">¥{{ (row.adjustmentCents/100).toFixed(2) }}</template></el-table-column><el-table-column prop="status" label="状态"/></el-table>
        <div v-if="selected.status==='approved'" class="drawer-actions"><el-button type="primary" :loading="paymentBusy" :disabled="busy || !['bank_transfer','wallet'].includes(selectedSettlementMethod || '')" @click="paySelected">{{ selectedSettlementMethod === 'wallet' ? '结算入钱包' : '登记银行付款' }}</el-button></div>
      </template>
    </el-drawer>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, reactive } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { listCommissionAllocations, listCommissionSettlementBatches, getCommissionSettlementBatch, reviewCommissionSettlementBatch, payCommissionSettlementBatch, uploadCommissionSettlementPaymentProof, type CommissionSettlementBatch, type CommissionSettlementMethod } from '../../api/commission'
const props = defineProps<{ initialBatchId?: string }>()
const roleLabels:Record<string,string>={distributor:'分销商',store:'合作门店',vehicle_source:'车辆来源方',partner:'合作商',supplier:'供应商',user:'用户',service_provider:'服务执行方'}
const statusLabels:Record<string,string>={draft:'草稿',approved:'待付款',paid:'已付款'}
const page=ref(1), total=ref(0)
const rows=ref<CommissionSettlementBatch[]>([]), selected=ref<CommissionSettlementBatch|null>(null), visible=ref(false), loading=ref(false), error=ref(''), query=reactive({partyRole:'',status:'',from:'',to:''}), paymentReference=ref(''), proofIds=ref<string[]>([])
async function load(){loading.value=true;error.value='';try{const result=await listCommissionSettlementBatches({partyRole:query.partyRole||undefined,status:query.status||undefined,from:query.from||undefined,to:query.to||undefined,page:String(page.value),pageSize:'20'});rows.value=result.items;total.value=result.total}catch(e){error.value=e instanceof Error?e.message:'结算单加载失败'}finally{loading.value=false}}
function search(){page.value=1;void load()}
const paymentBusy=ref(false), uploadingProof=ref(false), reviewBusy=ref(false), detailBusy=ref(false)
const selectedSettlementMethod=ref<CommissionSettlementMethod|null>(null)
const busy=computed(()=>paymentBusy.value || uploadingProof.value || reviewBusy.value || detailBusy.value)
function closeDetail(done:()=>void){if(!busy.value)done()}
async function openDetail(row:Pick<CommissionSettlementBatch, 'id'>){
  if(busy.value)return
  detailBusy.value=true;error.value='';selectedSettlementMethod.value=null
  try{
    const detail=await getCommissionSettlementBatch(row.id)
    // 批次明细尚未返回结算方式，读取同主体分录的后端身份分类，避免按角色或账户猜测。
    const allocations=await listCommissionAllocations({partyId:detail.partyId,pageSize:'1'})
    selectedSettlementMethod.value=allocations.items.find(item=>item.partyId===detail.partyId)?.settlementMethod || null
    selected.value=detail;paymentReference.value=detail.paymentReference||'';proofIds.value=[];visible.value=true
    if(!['bank_transfer','wallet'].includes(selectedSettlementMethod.value || ''))error.value='无法确认结算方式，请刷新核对后再登记'
  }
  catch(e){error.value=e instanceof Error?e.message:'结算单明细加载失败'}
  finally{detailBusy.value=false}
}
async function review(row:CommissionSettlementBatch){
  if(busy.value || row.status!=='draft')return
  reviewBusy.value=true;error.value=''
  try{await ElMessageBox.confirm('复核后可登记结算；合作方须先完成线下银行转账，再登记流水及凭证，是否继续？','复核分润结算单');await reviewCommissionSettlementBatch(row.id);ElMessage.success('已复核');await load()}
  catch(e){if(e!=='cancel'&&e!=='close')error.value=e instanceof Error?e.message:'复核失败'}
  finally{reviewBusy.value=false}
}
async function uploadProof(event:Event){
  const input=event.target as HTMLInputElement
  const file=input.files?.[0]
  if(!file || !selected.value || selected.value.status!=='approved' || busy.value)return
  const batchId=selected.value.id
  uploadingProof.value=true;error.value=''
  try{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('付款凭证仅支持PNG、JPEG或WebP图片')
    if(file.size>10*1024*1024)throw new Error('凭证不能超过10MB')
    if(proofIds.value.length>=10)throw new Error('最多上传10张付款凭证')
    const proof=await uploadCommissionSettlementPaymentProof(batchId,file)
    if(selected.value?.id===batchId)proofIds.value.push(proof.id)
    ElMessage.success('银行付款凭证已上传')
  }catch(e){error.value=e instanceof Error?e.message:'凭证上传失败'}
  finally{uploadingProof.value=false;input.value=''}
}
async function paySelected(){
  if(!selected.value || busy.value)return
  error.value=''
  if(selected.value.status!=='approved'){error.value='仅已复核的结算单可以登记付款';return}
  if(!['bank_transfer','wallet'].includes(selectedSettlementMethod.value || '')){error.value='无法确认结算方式，请刷新核对后再登记';return}
  const reference=paymentReference.value.trim()
  if(reference.length<3 || reference.length>120){error.value=selectedSettlementMethod.value==='wallet'?'请填写3至120个字符的结算流水号':'请填写3至120个字符的银行流水号';return}
  if(selectedSettlementMethod.value==='bank_transfer' && !proofIds.value.length){error.value='请至少上传1张银行付款凭证';return}
  paymentBusy.value=true
  try{await payCommissionSettlementBatch(selected.value.id,reference,[...proofIds.value]);ElMessage.success('已登记付款');visible.value=false;await load()}
  catch(e){error.value=e instanceof Error?e.message:'付款登记失败'}
  finally{paymentBusy.value=false}
}

void load()
if (props.initialBatchId) void openDetail({ id: props.initialBatchId })
</script>
<style scoped>.settlement-page{display:grid;gap:18px;padding:24px}.page-header{display:flex;justify-content:space-between;align-items:flex-start}.page-header h2,.page-header p{margin:0}.page-header p{margin-top:8px;color:var(--dd-muted)}.el-select{width:180px}.payment-form{display:flex;gap:12px;align-items:center;margin:16px 0}.drawer-actions{display:flex;justify-content:flex-end;margin-top:16px}</style>


