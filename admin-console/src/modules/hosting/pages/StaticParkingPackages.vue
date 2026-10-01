<template>
  <section>
    <h3>场地、车型与套餐价格</h3>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-form label-width="110px" style="max-width:600px">
      
      <el-form-item label="场地"><el-radio-group v-model="draft.parkingType"><el-radio value="outdoor">露天</el-radio><el-radio value="indoor">室内</el-radio></el-radio-group></el-form-item>
      <el-form-item label="车型"><el-select v-model="draft.vehicleType" placeholder="请选择房车类型" filterable><el-option v-if="draft.vehicleType && !isVehicleType(draft.vehicleType)" :value="draft.vehicleType" :label="getVehicleTypeLabel(draft.vehicleType)" disabled /><el-option-group v-for="group in VEHICLE_TYPE_GROUPS" :key="group.label" :label="group.label"><el-option v-for="option in group.options" :key="option.value" :label="option.label" :value="option.value" /></el-option-group></el-select></el-form-item>
      <el-form-item label="月价（元）"><el-input-number v-model="monthlyPrice" :min="0.01" :precision="2" /></el-form-item><el-form-item label="季度折扣"><el-input-number v-model="quarterDiscount" :min="0" :max="100" /></el-form-item><el-form-item label="年度折扣"><el-input-number v-model="yearDiscount" :min="0" :max="100" /></el-form-item><el-form-item label="预计售价">月 ¥{{monthlyPrice.toFixed(2)}} 季度 ¥{{quarterPrice.toFixed(2)}} 年度 ¥{{yearPrice.toFixed(2)}}</el-form-item>
      <el-form-item label="上架"><el-switch v-model="draft.active" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="saving" @click="save">保存套餐</el-button><el-button @click="reset">新增套餐</el-button></el-form-item>
    </el-form>
    <el-table :data="plans"><el-table-column prop="name" label="套餐" /><el-table-column label="房车类型"><template #default="{row}">{{getVehicleTypeLabel(row.vehicleType)}}</template></el-table-column><el-table-column label="场地"><template #default="{row}">{{row.parkingType==='indoor'?'室内':'露天'}}</template></el-table-column><el-table-column prop="months" label="月数" /><el-table-column label="总价"><template #default="{row}">{{(row.packageFee/100).toFixed(2)}} 元</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{row.active?'已上架':'已下架'}}</template></el-table-column><el-table-column label="操作"><template #default="{row}"><el-button @click="edit(row)">编辑</el-button></template></el-table-column></el-table>
    <h3>停放申请审核</h3>
    <el-button @click="load">刷新申请</el-button>
    <el-table :data="applications"><el-table-column prop="applicationNo" label="申请单" /><el-table-column prop="plan.name" label="套餐" /><el-table-column label="应付"><template #default="{row}">{{(row.totalFee/100).toFixed(2)}} 元</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{labels[row.status]||row.status}} / {{row.paymentStatus==='PAID'?'已支付':'未支付'}}</template></el-table-column><el-table-column label="审核"><template #default="{row}"><template v-if="row.status==='PENDING_REVIEW'"><el-button :disabled="saving" @click="review(row.id,'APPROVED')">通过</el-button><el-button :disabled="saving" @click="review(row.id,'REJECTED')">驳回</el-button></template></template></el-table-column></el-table>
  </section>
</template>
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { VEHICLE_TYPE_GROUPS, getVehicleTypeLabel, normalizeVehicleType, isVehicleType } from '@/shared/vehicle-types'
import { request } from '@/api/http'
type Plan = { id?: string; name: string; parkingType: string; vehicleType: string; months: number; baseMonthlyFee: number; vehicleMultiplierBps: number; periodDiscountBps: number; packageFee: number; active: boolean; benefits: string[] }
type Application = { id: string; applicationNo: string; totalFee: number; status: string; paymentStatus: string; plan: Plan }
const base='/admin/v1/hosting/static-parking'
const empty=():Plan=>({ name:'', parkingType:'outdoor', vehicleType:'', months:1, baseMonthlyFee:59800, vehicleMultiplierBps:10000, periodDiscountBps:10000, packageFee:59800, active:true, benefits:['24h监控','月度清洁','电瓶养护','水电补给','会员权益'] })
const draft=ref<Plan>(empty()), monthlyPrice=ref(598), quarterDiscount=ref(10), yearDiscount=ref(20), plans=ref<Plan[]>([]), applications=ref<Application[]>([]), error=ref(''), saving=ref(false)
const quarterPrice = computed(()=>monthlyPrice.value*3*(1-quarterDiscount.value/100)), yearPrice = computed(()=>monthlyPrice.value*12*(1-yearDiscount.value/100))
const labels:Record<string,string>={PENDING_REVIEW:'待审核',APPROVED:'已通过',REJECTED:'已驳回',ACTIVE:'托管中'}
function reset(){draft.value=empty();monthlyPrice.value=598;quarterDiscount.value=10;yearDiscount.value=20}
function edit(plan:Plan){draft.value={...plan,vehicleType:normalizeVehicleType(plan.vehicleType)};monthlyPrice.value=plan.baseMonthlyFee/100}
async function load(){try{plans.value=await request<Plan[]>(`${base}/plans`);applications.value=await request<Application[]>(`${base}/applications`)}catch(e){error.value=e instanceof Error?e.message:'加载失败'}}
async function save(){if(!isVehicleType(draft.value.vehicleType)){error.value='请选择有效的房车类型';return}saving.value=true;error.value='';try{for(const item of [{months:1,discount:10000},{months:3,discount:Math.round(quarterPrice.value/monthlyPrice.value*10000)},{months:12,discount:Math.round(yearPrice.value/monthlyPrice.value*10000)}]) await request(`${base}/plans`,{method:'POST',body:JSON.stringify({...draft.value,name:`${getVehicleTypeLabel(draft.value.vehicleType)}·${item.months===1?'月':item.months===3?'季':'年'}套餐`,months:item.months,baseMonthlyFee:Math.round(monthlyPrice.value*100),vehicleMultiplierBps:10000,periodDiscountBps:item.discount})});reset();await load()}catch(e){error.value=e instanceof Error?e.message:'保存失败'}finally{saving.value=false}}
async function review(id:string,decision:string){saving.value=true;try{await request(`${base}/${id}/review`,{method:'POST',body:JSON.stringify({decision})});await load()}catch(e){error.value=e instanceof Error?e.message:'审核失败'}finally{saving.value=false}}
onMounted(load)
</script>



