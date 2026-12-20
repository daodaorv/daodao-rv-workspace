<template>
  <section class="parking-packages">
    <h3>场地、车型与套餐价格</h3>
    <p v-if="plansLoading" role="status">套餐目录加载中…</p>
    <el-alert v-if="plansError" :title="plansError" type="error" :closable="false" />
    <el-alert v-if="saveError" :title="saveError" type="error" :closable="false" />
    <el-form label-width="110px" class="package-editor" :disabled="saving">
      <el-form-item label="场地"><el-radio-group v-model="draft.parkingType"><el-radio value="outdoor">露天</el-radio><el-radio value="indoor">室内</el-radio></el-radio-group></el-form-item>
      <el-form-item label="车型"><el-select v-model="draft.vehicleType" placeholder="请选择房车类型" filterable><el-option v-if="draft.vehicleType && !isVehicleType(draft.vehicleType)" :value="draft.vehicleType" :label="getVehicleTypeLabel(draft.vehicleType)" disabled /><el-option-group v-for="group in VEHICLE_TYPE_GROUPS" :key="group.label" :label="group.label"><el-option v-for="option in group.options" :key="option.value" :label="option.label" :value="option.value" /></el-option-group></el-select></el-form-item>
      <el-form-item label="1个月套餐价（元）"><el-input-number v-model="prices[1]" :min="0.01" :precision="2" /></el-form-item>
      <el-form-item label="3个月套餐价（元）"><el-input-number v-model="prices[3]" :min="0.01" :precision="2" /></el-form-item>
      <el-form-item label="12个月套餐价（元）"><el-input-number v-model="prices[12]" :min="0.01" :precision="2" /></el-form-item>
      <el-form-item label="上架"><el-switch v-model="draft.active" /></el-form-item>
      <el-form-item><el-button type="primary" :loading="saving" :disabled="!canSave" @click="save">保存套餐</el-button><el-button type="primary" plain :disabled="saving" @click="reset">新增套餐</el-button></el-form-item>
    </el-form>
    <el-table :data="plans"><el-table-column prop="name" label="套餐" /><el-table-column label="房车类型"><template #default="{row}">{{getVehicleTypeLabel(row.vehicleType)}}</template></el-table-column><el-table-column label="场地"><template #default="{row}">{{row.parkingType==='indoor'?'室内':'露天'}}</template></el-table-column><el-table-column prop="months" label="月数" /><el-table-column label="总价"><template #default="{row}">{{(row.packageFee/100).toFixed(2)}} 元</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{row.active?'已上架':'已下架'}}</template></el-table-column><el-table-column label="操作"><template #default="{row}"><el-button type="primary" link :disabled="!canSave" @click="edit(row)">编辑</el-button></template></el-table-column></el-table>
    <h3>停放申请审核</h3>
    <el-alert v-if="applicationsError" :title="applicationsError" type="error" :closable="false" />
    <el-button type="primary" plain :disabled="saving" @click="refresh">刷新申请</el-button>
    <el-table :data="applications"><el-table-column prop="applicationNo" label="申请单" /><el-table-column prop="plan.name" label="套餐" /><el-table-column label="应付"><template #default="{row}">{{(row.totalFee/100).toFixed(2)}} 元</template></el-table-column><el-table-column label="状态"><template #default="{row}">{{labels[row.status]||row.status}} / {{row.paymentStatus==='PAID'?'已支付':'未支付'}}</template></el-table-column><el-table-column label="审核"><template #default="{row}"><template v-if="row.status==='PENDING_REVIEW'"><el-button type="primary" link :disabled="saving" @click="review(row.id,'APPROVED')">通过</el-button><el-button type="danger" link :disabled="saving" @click="review(row.id,'REJECTED')">驳回</el-button></template></template></el-table-column></el-table>
  </section>
</template>
<script setup lang="ts">
import { computed, ref, onActivated, onMounted } from 'vue'
import { VEHICLE_TYPE_GROUPS, getVehicleTypeLabel, normalizeVehicleType, isVehicleType } from '@/shared/vehicle-types'
import { request } from '@/api/http'
type Plan = { id?: string; name: string; parkingType: string; vehicleType: string; months: number; packageFee: number; active: boolean; benefits: string[] }
type SavedPlan = Plan & { id: string }
type Application = { id: string; applicationNo: string; totalFee: number; status: string; paymentStatus: string; plan: Plan }
const emit = defineEmits<{
  (event: 'plans-updated', plans: SavedPlan[]): void
  (event: 'plans-saved', plans: SavedPlan[]): void
}>()
const base='/admin/v1/hosting/static-parking'
const empty=():Plan=>({ name:'', parkingType:'outdoor', vehicleType:'', months:1, packageFee:0, active:true, benefits:['24h监控','月度清洁','电瓶养护','水电补给','会员权益'] })
const emptyPrices=()=>({1:0,3:0,12:0})
const draft=ref<Plan>(empty()), prices=ref<Record<1|3|12,number>>(emptyPrices()), plans=ref<SavedPlan[]>([]), applications=ref<Application[]>([]), saving=ref(false)
const labels:Record<string,string>={PENDING_REVIEW:'待审核',APPROVED:'已通过',REJECTED:'已驳回',ACTIVE:'托管中'}
function reset(){draft.value=empty();prices.value=emptyPrices();saveError.value=''}
function edit(plan:Plan){
  draft.value={...plan,vehicleType:normalizeVehicleType(plan.vehicleType)}
  const matching=plans.value.filter(item=>item.parkingType===plan.parkingType && normalizeVehicleType(item.vehicleType)===draft.value.vehicleType)
  prices.value={1:0,3:0,12:0}
  for(const item of matching) if(item.months===1||item.months===3||item.months===12) prices.value[item.months]=item.packageFee/100
  saveError.value=''
}
const plansReady = ref(false)
const plansLoading = ref(false)
const plansError = ref('')
const applicationsError = ref('')
const saveError = ref('')
const canSave = computed(() => plansReady.value && !plansLoading.value && !saving.value)
let plansGeneration = 0
let needsCatalogRefresh = false
let applicationsGeneration = 0

async function loadPlans() {
  if (plansLoading.value) return
  needsCatalogRefresh = false
  const requestId = ++plansGeneration
  plansLoading.value = true
  plansError.value = ''
  try {
    const nextPlans = await request<SavedPlan[]>(`${base}/plans`)
    if (requestId !== plansGeneration) return
    if (!Array.isArray(nextPlans)) throw new Error('套餐目录加载失败，请刷新后重试')
    plans.value = nextPlans
    plansReady.value = true
    emit('plans-updated', [...plans.value])
  } catch (cause) {
    if (requestId !== plansGeneration) return
    plansReady.value = false
    plansError.value = cause instanceof Error ? cause.message : '套餐目录加载失败，请刷新后重试'
  } finally {
    if (requestId === plansGeneration) plansLoading.value = false
  }
}

async function loadApplications() {
  const requestId = ++applicationsGeneration
  applicationsError.value = ''
  try {
    const nextApplications = await request<Application[]>(`${base}/applications`)
    if (requestId === applicationsGeneration) {
      applications.value = Array.isArray(nextApplications) ? nextApplications : []
    }
  } catch (cause) {
    if (requestId === applicationsGeneration) {
      applicationsError.value = cause instanceof Error ? cause.message : '申请加载失败'
    }
  }
}

function load() {
  return Promise.all([loadPlans(), loadApplications()])
}

function refresh() {
  if (!saving.value) return load()
}

function finishWrite() {
  saving.value = false
  // 成功写入后的正常回读也可满足切页刷新，审核失败则只补读目录，保留审核错误。
  if (needsCatalogRefresh) void loadPlans()
}

async function save() {
  if (!canSave.value) return
  if (!isVehicleType(draft.value.vehicleType)) { saveError.value = '请选择有效的房车类型'; return }
  if (([1, 3, 12] as const).some(months => !Number.isFinite(prices.value[months]) || Math.round(prices.value[months] * 100) <= 0)) { saveError.value = '请填写三个周期的有效套餐价格'; return }
  const { parkingType, vehicleType, active, benefits } = draft.value
  const confirmedPrices = { ...prices.value }
  const confirmedBenefits = [...benefits]
  saving.value = true
  saveError.value = ''
  applicationsGeneration += 1
  const savedPlans: SavedPlan[] = []
  try {
    for (const months of [1, 3, 12] as const) {
      const existing = plans.value.find(item => item.parkingType === parkingType && normalizeVehicleType(item.vehicleType) === vehicleType && item.months === months)
      const saved = await request<SavedPlan>(`${base}/plans`, {
        method: 'POST',
        body: JSON.stringify({
          ...(existing?.id ? { id: existing.id } : {}),
          name: `${getVehicleTypeLabel(vehicleType)}·${months === 1 ? '月' : months === 3 ? '季' : '年'}套餐`,
          parkingType, vehicleType, months,
          packageFee: Math.round(confirmedPrices[months] * 100), active, benefits: confirmedBenefits
        })
      })
      plans.value = existing ? plans.value.map(item => item.id === existing.id ? saved : item) : [...plans.value, saved]
      savedPlans.push(saved)
    }
    emit('plans-saved', savedPlans)
    reset()
    await load()
  } catch (e) {
    if (savedPlans.length) {
      emit('plans-saved', savedPlans)
    }
    saveError.value = `${e instanceof Error ? e.message : '保存失败'}${savedPlans.length ? `；已确认保存 ${savedPlans.map(plan => plan.months).join('、')} 个月套餐，请核对后重试` : ''}`
    // 创建可能已落库但响应丢失。回读失败时 plansReady 会阻止无 ID 重试。
    await loadPlans()
  } finally {
    finishWrite()
  }
}
async function review(id: string, decision: string) {
  if (saving.value) return
  saving.value = true
  applicationsError.value = ''
  applicationsGeneration += 1
  try {
    await request(`${base}/${id}/review`, { method: 'POST', body: JSON.stringify({ decision }) })
    await load()
  } catch (cause) {
    applicationsError.value = cause instanceof Error ? cause.message : '审核失败'
  } finally {
    finishWrite()
  }
}
onMounted(refresh)
let activated = false
onActivated(() => {
  if (!activated) {
    activated = true
    return
  }
  // 写入锁只能延迟新读取，不能让上一次激活的目录响应继续生效。
  plansGeneration += 1
  plansLoading.value = false
  plansReady.value = false
  needsCatalogRefresh = true
  refresh()
})
</script>

<style scoped>
.parking-packages {
  display: grid;
  gap: 12px;
  justify-items: start;
}

.parking-packages h3 {
  margin: 0;
}

.package-editor {
  box-sizing: border-box;
  width: min(600px, 100%);
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}
</style>



