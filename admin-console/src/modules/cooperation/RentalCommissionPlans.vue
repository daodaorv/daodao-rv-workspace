<template>
  <section>
    <h2>分润与合作方案</h2>
    <p>订单完成后入账，退款按比例冲减。先锁定供车方，再分配平台剩余。未发生的贡献归平台。</p>
    <p>普通用户与 Plus 会员通过下单归因参与推广。本期按所选获客规则结算。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button type="primary" @click="open()">新建方案</el-button>
    <router-link class="secondary-link" to="/vehicles">去车辆库核对车上的值</router-link>
    <el-table v-loading="loading" :data="plans">
      <el-table-column prop="planNo" label="方案名称" />
      <el-table-column label="适用对象"><template #default="{ row }">{{ sources[termsFor(row)?.sourceType ?? ''] || '未设置' }}</template></el-table-column>
      <el-table-column label="合作方式或锁定规则"><template #default="{ row }">{{ describe(termsFor(row)) }}</template></el-table-column>
      <el-table-column label="状态"><template #default="{ row }">{{ planStatus(row) }}</template></el-table-column>
      <el-table-column label="操作" min-width="230"><template #default="{ row }">
        <el-button link type="primary" @click="open(row)">复制为新版本</el-button>
        <el-button v-if="row.status === 'draft'" link type="primary" @click="approve(row)">批准</el-button>
        <el-button v-if="row.status === 'approved' && !row.effectiveTo && termsFor(row)?.cooperationTerms" link type="primary" @click="openApply(row)">套到车辆</el-button>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-model="visible" title="分润与合作方案" width="720px" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="方案名称"><el-input v-model.trim="form.planNo" maxlength="80" /></el-form-item>
        <el-form-item label="适用对象">
          <el-select v-model="form.sourceType">
            <el-option v-for="(label, value) in sources" :key="value" :value="value" :label="label" />
          </el-select>
        </el-form-item>
        <template v-if="form.sourceType === 'hosting'">
          <el-form-item label="车主锁定比例（%）"><el-input-number v-model="form.ownerPercent" :min="0" :max="100" :precision="2" /></el-form-item>
          <p>举例或常用值，非已生效默认：车主比例 70% 或 60%。七三方案由车主承担维保，六四方案由平台承担维保。</p>
        </template>
        <template v-else-if="form.sourceType === 'partner'">
          <VehicleCooperationTermsFields :key="editorKey" v-model="form.cooperationTerms" @validity="valid => termsValid = valid" />
          <p>方案可以批量套到车辆，生效值以车辆当前保存的合作方式为准。</p>
        </template>
        <p v-else>自营车辆没有供车方锁定金额，全部可分润基数进入待分配池。</p>
        <h3>平台剩余再分</h3>
        <el-form-item label="获客方式">
          <el-radio-group v-model="form.acquisition" @change="form.acquisitionPercent = undefined">
            <el-radio value="">无</el-radio><el-radio value="user">分享用户</el-radio><el-radio value="distributor">渠道</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="form.acquisition" label="获客比例（%）"><el-input-number v-model="form.acquisitionPercent" :min="0" :max="100" :precision="2" /></el-form-item>
        <el-checkbox v-model="form.storeEnabled">履约门店参与平台剩余分润</el-checkbox>
        <p>门店服务费照收，剩余分润从平台剩余计算。两项分列。</p>
        <template v-if="form.storeEnabled">
          <el-form-item label="履约门店"><el-select v-model="form.storeId" filterable><el-option v-for="party in byRole('store')" :key="party.id" :label="party.name" :value="party.id" /></el-select></el-form-item>
          <el-form-item label="履约门店比例（%）"><el-input-number v-model="form.storePercent" :min="0" :max="100" :precision="2" /></el-form-item>
        </template>
        <el-form-item label="经营方">
          <el-select v-model="form.operatorId" filterable clearable placeholder="无">
            <el-option v-for="party in byRole('operator')" :key="party.id" :label="party.name" :value="party.id" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="form.operatorId" label="经营方比例（%）"><el-input-number v-model="form.operatorPercent" :min="0" :max="100" :precision="2" /></el-form-item>
        <p>平台 {{ platformBasisPoints / 100 }}%，各方合计须为 100%。</p>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存方案</el-button>
      </template>
    </el-dialog>
    <el-dialog v-model="applyVisible" title="把方案套到所选车辆" width="640px">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <p>本操作会覆盖所选车辆的合作方式与有效期。车辆后来手工保存的值优先。</p>
      <el-select v-model="vehicleIds" multiple filterable remote :remote-method="searchVehicles" placeholder="搜索合作供车">
        <el-option v-for="vehicle in vehicles" :key="vehicle.id" :label="(vehicle.licensePlate || '未录入车牌') + ' · ' + vehicle.name" :value="vehicle.id" />
      </el-select>
      <template #footer><el-button type="primary" :disabled="!vehicleIds.length" :loading="saving" @click="apply">把方案套到所选车辆</el-button></template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { approveCommissionPlan, createCommissionPlan, listCommissionPlans, type CommissionPlan } from '@/api/commission'
import { listRentalParties, type RentalPlanTerms } from '@/api/rental-settlements'
import { applyVehicleCooperationTerms, fetchAdminVehicles } from '@/api/vehicles'
import type { AdminVehicleRecord, VehicleCooperationTerms } from '@/api/types/vehicles'
import VehicleCooperationTermsFields from '../vehicles/components/VehicleCooperationTermsFields.vue'

const sources: Record<string, string> = { self_operated: '自营', hosting: '托管', partner: '合作供车' }
const plans = ref<CommissionPlan[]>([])
const parties = ref<Awaited<ReturnType<typeof listRentalParties>>['items']>([])
const byRole = (role: string) => parties.value.filter(item => item.roles.includes(role))
const page = ref(1)
const total = ref(0)
const error = ref('')
const formError = ref('')
const loading = ref(false)
const saving = ref(false)
const visible = ref(false)
const applyVisible = ref(false)
const editorKey = ref(0)
const termsValid = ref(true)
const applyTerms = ref<VehicleCooperationTerms>()
const vehicleIds = ref<string[]>([])
const vehicles = ref<AdminVehicleRecord[]>([])
const emptyForm = () => ({
  planNo: '', sourceType: 'self_operated' as RentalPlanTerms['sourceType'], ownerPercent: undefined as number | undefined,
  cooperationTerms: undefined as VehicleCooperationTerms | null | undefined,
  acquisition: '' as '' | 'user' | 'distributor', acquisitionPercent: undefined as number | undefined,
  storeEnabled: false, storeId: '', storePercent: undefined as number | undefined,
  operatorId: '', operatorPercent: undefined as number | undefined,
})
const form = ref(emptyForm())
const scale = (percent: number | null | undefined) => Math.round((percent ?? 0) * 100)
const shareRows = computed(() => [
  { partyId: 'attributed', role: form.value.acquisition, basisPoints: form.value.acquisition ? scale(form.value.acquisitionPercent) : 0 },
  { partyId: form.value.storeId, role: 'store', basisPoints: form.value.storeEnabled ? scale(form.value.storePercent) : 0 },
  { partyId: form.value.operatorId, role: 'operator', basisPoints: form.value.operatorId ? scale(form.value.operatorPercent) : 0 },
].filter(item => item.basisPoints > 0))
const platformBasisPoints = computed(() => 10000 - shareRows.value.reduce((sum, row) => sum + row.basisPoints, 0))
const termsFor = (plan: CommissionPlan) => plan.snapshot?.rentalTerms ?? plan.rentalTerms
function describe(terms: RentalPlanTerms | null | undefined) {
  if (!terms) return '待填写'
  if (terms.sourceType === 'hosting') return terms.ownerBasisPoints == null ? '待填写' : '车主锁定 ' + terms.ownerBasisPoints / 100 + '%'
  if (terms.sourceType === 'self_operated') return '全部可分润基数进入待分配池'
  const vehicle = terms.cooperationTerms
  if (!vehicle) return '待填写'
  return vehicle.mode === 'points' ? '平台分润点 ' + vehicle.platformBasisPoints / 100 + '%' : '每天底价 ' + vehicle.dailyCents / 100 + ' 元'
}
const planStatus = (plan: CommissionPlan) => plan.effectiveTo ? '已换版' : plan.status === 'approved' ? '已批准' : plan.status === 'draft' ? '草稿' : '待核对'

async function load() {
  loading.value = true
  try {
    const result = await listCommissionPlans({ businessType: 'vehicle_rental', page: String(page.value) })
    plans.value = result.items
    total.value = result.total
  } catch (cause) { error.value = cause instanceof Error ? cause.message : '分润方案加载失败' }
  finally { loading.value = false }
}
async function loadParties() {
  try { parties.value = (await listRentalParties('plan')).items }
  catch (cause) { formError.value = cause instanceof Error ? cause.message : '合作方选项加载失败' }
}
function open(plan?: CommissionPlan) {
  form.value = emptyForm()
  editorKey.value++
  termsValid.value = true
  formError.value = ''
  visible.value = true
  void loadParties()
  if (!plan) return
  const terms = termsFor(plan)
  const user = plan.participants.find(item => item.role === 'user' || item.role === 'distributor')
  const store = plan.participants.find(item => item.role === 'store')
  const operator = plan.participants.find(item => item.role === 'operator')
  form.value = {
    ...form.value, planNo: plan.planNo, sourceType: terms?.sourceType ?? 'self_operated',
    ownerPercent: terms?.ownerBasisPoints == null ? undefined : terms.ownerBasisPoints / 100,
    cooperationTerms: terms?.cooperationTerms,
    acquisition: user ? (user.role as 'user' | 'distributor') : '', acquisitionPercent: user ? user.basisPoints / 100 : undefined,
    storeEnabled: !!store, storeId: store?.partyId ?? '', storePercent: store ? store.basisPoints / 100 : undefined,
    operatorId: operator?.partyId ?? '', operatorPercent: operator ? operator.basisPoints / 100 : undefined,
  }
}
async function approve(plan: CommissionPlan) {
  error.value = ''
  loading.value = true
  try { await approveCommissionPlan(plan.id, '核对并批准租赁分润方案'); await load() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '方案批准失败' }
  finally { loading.value = false }
}
async function save() {
  const input = form.value
  if (!input.planNo || platformBasisPoints.value < 0 || shareRows.value.some(row => !row.partyId) ||
    (input.sourceType === 'hosting' && input.ownerPercent == null) ||
    (input.sourceType === 'partner' && (!input.cooperationTerms || !termsValid.value)) ||
    (input.acquisition && input.acquisitionPercent == null) || (input.storeEnabled && (!input.storeId || input.storePercent == null)) ||
    (input.operatorId && input.operatorPercent == null)) {
    formError.value = '请完整填写方案，核对参与主体、合作方式及比例合计'
    return
  }
  const rentalTerms: RentalPlanTerms = { sourceType: input.sourceType }
  if (input.sourceType === 'hosting') rentalTerms.ownerBasisPoints = scale(input.ownerPercent)
  if (input.sourceType === 'partner' && input.cooperationTerms) rentalTerms.cooperationTerms = input.cooperationTerms
  saving.value = true
  formError.value = ''
  try {
    await createCommissionPlan({
      planNo: input.planNo, businessType: 'vehicle_rental', basisType: 'fee_items',
      settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', refundWindowDays: 0,
      rentalTerms, participants: [...shareRows.value, { partyId: 'platform', role: 'platform', basisPoints: platformBasisPoints.value }],
    })
    visible.value = false
    ElMessage.success('方案已保存，请批准后使用')
    await load()
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '方案保存失败' }
  finally { saving.value = false }
}
async function searchVehicles(keyword: string) {
  try {
    const result = await fetchAdminVehicles({ sourceType: 'partner', keyword, pageSize: 50 })
    const kept = vehicles.value.filter(vehicle => vehicleIds.value.includes(vehicle.id))
    vehicles.value = [...new Map([...kept, ...result.vehicles].map(item => [item.id, item])).values()]
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '车辆加载失败' }
}
function openApply(plan: CommissionPlan) {
  applyTerms.value = termsFor(plan)?.cooperationTerms
  formError.value = ''
  vehicleIds.value = []
  applyVisible.value = true
  void searchVehicles('')
}
async function apply() {
  if (!applyTerms.value || !vehicleIds.value.length) return
  saving.value = true
  formError.value = ''
  try {
    await applyVehicleCooperationTerms(vehicleIds.value, applyTerms.value)
    applyVisible.value = false
    ElMessage.success('方案已套用，可前往车辆库核对')
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '套用方案失败' }
  finally { saving.value = false }
}
onMounted(load)
</script>

<style scoped>
.secondary-link { margin-left: 12px; color: #055e6b; }
.el-table, .el-pagination { margin-top: 16px; }
</style>
