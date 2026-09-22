<template>
  <section class="earnings-page">
    <header class="page-header">
      <div>
        <h2>我的分润</h2>
        <p>仅展示当前账号所属合作方的分润、退款调整和结算状态。</p>
      </div>
      <el-button :loading="exporting" @click="handleExport">导出对账单</el-button>
    </header>

    <div class="summary-grid">
      <div><span>累计分润</span><strong>{{ money(payload.summary.amountCents) }}</strong></div>
      <div><span>退款调整</span><strong>{{ money(payload.summary.adjustmentCents) }}</strong></div>
      <div><span>当前可结算</span><strong>{{ money(payload.summary.payableCents) }}</strong></div>
    </div>

    <el-form inline class="filters">
      <el-form-item label="业务线">
        <el-select v-model="query.businessType" clearable placeholder="全部业务线">
          <el-option label="车辆租赁" value="vehicle_rental" />
          <el-option label="营地" value="campsite" />
          <el-option label="旅游" value="tour" />
          <el-option label="服务" value="service" />
          <el-option label="新车销售" value="new_vehicle_sale" />
          <el-option label="二手车销售" value="used_vehicle_sale" />
          <el-option label="寄售销售" value="consignment_sale" />
          <el-option label="商城" value="marketplace" />
          <el-option label="配件" value="accessory" />
        </el-select>
      </el-form-item>
      <el-form-item label="收益身份">
        <el-select v-model="query.partyRole" clearable placeholder="全部身份">
          <el-option label="分销商" value="distributor" />
          <el-option label="合作门店" value="store" />
          <el-option label="车辆来源方" value="vehicle_source" />
          <el-option label="合作商" value="partner" />
          <el-option label="服务执行方" value="service_provider" />
        </el-select>
      </el-form-item>
      <el-form-item label="状态">
        <el-select v-model="query.status" clearable placeholder="全部状态">
          <el-option label="待审核" value="pending_review" />
          <el-option label="已审核" value="approved" />
          <el-option label="调整复核" value="adjusted" />
          <el-option label="已结算" value="settled" />
        </el-select>
      </el-form-item>
      <el-form-item label="账期">
        <el-date-picker v-model="period" type="daterange" value-format="YYYY-MM-DD" start-placeholder="开始日期" end-placeholder="结束日期" />
      </el-form-item>
      <el-button type="primary" :loading="loading" @click="search">查询</el-button>
      <el-button @click="reset">重置</el-button>
    </el-form>

    <el-alert v-if="error" type="error" :title="error" :closable="false" />
    <el-table v-loading="loading" :data="payload.items" empty-text="当前筛选范围内暂无分润记录">
      <el-table-column prop="orderNo" label="订单号" min-width="170" />
      <el-table-column label="业务线" width="110"><template #default="{ row }">{{ businessLabels[row.businessType] || row.businessType || '-' }}</template></el-table-column>
      <el-table-column label="身份" width="110"><template #default="{ row }">{{ roleLabels[row.partyRole] || row.partyRole }}</template></el-table-column>
      <el-table-column label="分润金额" width="120"><template #default="{ row }">{{ money(row.amountCents) }}</template></el-table-column>
      <el-table-column label="退款调整" width="120"><template #default="{ row }">{{ money(row.adjustmentCents) }}</template></el-table-column>
      <el-table-column label="可结算" width="120"><template #default="{ row }">{{ money(row.payableCents) }}</template></el-table-column>
      <el-table-column label="状态" width="110"><template #default="{ row }">{{ statusLabels[row.status] || row.status }}</template></el-table-column>
      <el-table-column label="不参与分润项目" min-width="180"><template #default="{ row }"><span v-if="!row.excludedItems.length">无</span><span v-else>{{ row.excludedItems.map((item:any) => item.name).join('、') }}（{{ money(row.excludedCents) }}）</span></template></el-table-column>
      <el-table-column label="创建时间" min-width="170"><template #default="{ row }">{{ formatTime(row.createdAt) }}</template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="payload.total" layout="prev, pager, next, total" @current-change="load" />
    <section class="statements"><h3>我的结算单</h3><el-table v-loading="statementsLoading" :data="statements" empty-text="暂无正式结算单"><el-table-column prop="statementNo" label="结算单号" min-width="220"/><el-table-column prop="partyRole" label="身份" width="110"/><el-table-column label="金额" width="130"><template #default="{row}">¥{{ (row.totalCents/100).toFixed(2) }}</template></el-table-column><el-table-column prop="status" label="状态" width="100"/><el-table-column label="分录数" width="90"><template #default="{row}">{{ row._count?.allocations ?? '-' }}</template></el-table-column></el-table></section>
  </section>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { exportMyCommissionEarnings, listMyCommissionEarnings, listMyCommissionSettlementBatches, type MyCommissionEarningsPayload, type MyCommissionSettlementBatch } from '../../api/commission'

const emptyPayload=():MyCommissionEarningsPayload=>({items:[],total:0,page:1,pageSize:20,summary:{amountCents:0,adjustmentCents:0,payableCents:0}})
const payload=ref(emptyPayload()), loading=ref(false), exporting=ref(false), error=ref(''), page=ref(1), period=ref<string[]>([])
const statements=ref<MyCommissionSettlementBatch[]>([]), statementsLoading=ref(false)
const query=reactive({businessType:'',status:'',partyRole:''})
const businessLabels:Record<string,string>={vehicle_rental:'车辆租赁',campsite:'营地',tour:'旅游',service:'服务',new_vehicle_sale:'新车销售',used_vehicle_sale:'二手车销售',consignment_sale:'寄售销售',marketplace:'商城',accessory:'配件'}
const roleLabels:Record<string,string>={partner:'合作商',supplier:'供应商',vehicle_source:'车辆来源方',distributor:'分销商',store:'合作门店',service_provider:'服务执行方',user:'用户'}
const statusLabels:Record<string,string>={pending_review:'待审核',approved:'已审核',adjusted:'调整复核',settled:'已结算'}
const money=(cents:number)=>`¥${(Number(cents||0)/100).toFixed(2)}`
const formatTime=(value:string)=>new Date(value).toLocaleString('zh-CN',{hour12:false})
function params(){return {businessType:query.businessType||undefined,status:query.status||undefined,partyRole:query.partyRole||undefined,from:period.value?.[0]?`${period.value[0]}T00:00:00.000+08:00`:undefined,to:period.value?.[1]?`${period.value[1]}T23:59:59.999+08:00`:undefined}}
async function load(){loading.value=true;statementsLoading.value=true;error.value='';try{const [earnings,batches]=await Promise.all([listMyCommissionEarnings({...params(),page:String(page.value),pageSize:'20'}),listMyCommissionSettlementBatches({partyRole:query.partyRole||undefined,status:query.status||undefined,page:'1',pageSize:'50'})]);payload.value=earnings;statements.value=batches.items}catch(e){error.value=e instanceof Error?e.message:'收益记录加载失败';payload.value=emptyPayload();statements.value=[]}finally{loading.value=false;statementsLoading.value=false}}
function search(){page.value=1;void load()}
function reset(){query.businessType='';query.status='';query.partyRole='';period.value=[];search()}
async function handleExport(){exporting.value=true;error.value='';try{const response=await exportMyCommissionEarnings(params());const url=URL.createObjectURL(await response.blob());const link=document.createElement('a');link.href=url;link.download=`我的分润对账单-${new Date().toISOString().slice(0,10)}.csv`;link.click();URL.revokeObjectURL(url)}catch(e){error.value=e instanceof Error?e.message:'对账单导出失败'}finally{exporting.value=false}}
void load()
</script>

<style scoped>
.earnings-page{display:grid;gap:20px;padding:24px}.page-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.page-header h2,.page-header p{margin:0}.page-header p{margin-top:8px;color:var(--dd-muted)}.summary-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--dd-line);border-radius:8px;background:var(--dd-card)}.summary-grid div{display:grid;gap:8px;padding:18px;border-right:1px solid var(--dd-line)}.summary-grid div:last-child{border-right:0}.summary-grid span{color:var(--dd-muted);font-size:13px}.summary-grid strong{font-size:24px}.filters{display:flex;align-items:center;gap:8px}.el-pagination{justify-self:end}@media(max-width:800px){.summary-grid{grid-template-columns:1fr}.summary-grid div{border-right:0;border-bottom:1px solid var(--dd-line)}.page-header{display:grid}}
</style>
