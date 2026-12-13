<template>
  <section>
    <h2>B端分润方案</h2>
    <p>供车方按实际执行车辆结算，服务门店按订单归属分润，平台取得最终余额。</p>
    <p>收费项是否参与分润仅由费用中心维护，本页面不重复配置。C端订单推广奖励读取“营销与通知 → 分享推广与邀请奖励”。</p>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <el-button type="primary" @click="open()">新建方案</el-button>
    <router-link class="secondary-link" to="/vehicles">查看车辆成本</router-link>
    <el-table v-loading="loading" :data="plans">
      <el-table-column prop="planNo" label="方案名称" />
      <el-table-column label="适用对象"><template #default="{ row }">{{ sources[termsFor(row)?.sourceType ?? ''] || '未设置' }}</template></el-table-column>
      <el-table-column label="合作方式或锁定规则"><template #default="{ row }">{{ describe(termsFor(row)) }}</template></el-table-column>
      <el-table-column prop="version" label="版本" />
      <el-table-column label="状态"><template #default="{ row }">{{ planStatus(row) }}</template></el-table-column>
      <el-table-column label="操作" min-width="265"><template #default="{ row }">
        <el-button link type="primary" @click="open(row)">复制为新版本</el-button>
        <el-button v-if="row.status === 'draft' && isCurrent(termsFor(row))" link type="primary" @click="approve(row)">批准</el-button>
        <el-button v-if="typeof row.isReferenced === 'boolean' && row.status !== 'disabled'" link type="danger" :disabled="removing" @click="remove(row)">{{ row.isReferenced ? '停用' : '删除' }}</el-button>
      </template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="page" :page-size="20" :total="total" layout="prev,pager,next,total" @current-change="load" />
    <el-dialog v-model="visible" title="B端分润方案" width="720px" :close-on-click-modal="false">
      <el-alert v-if="formError" :title="formError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="saving">
        <el-form-item label="方案名称"><el-input v-model.trim="form.planNo" maxlength="80" /></el-form-item>
        <el-form-item label="适用对象">
          <el-select v-model="form.sourceType">
            <el-option v-for="(label, value) in sources" :key="value" :value="value" :label="label" />
          </el-select>
        </el-form-item>
        <template v-if="form.sourceType === 'hosting'">
          <p>车主分润比例由实际交车时的托管合同锁定，可在订单分账明细查看。</p>
          <p>车主、服务门店和适用的订单推广奖励均按订单可分配金额计算，平台取得最终余额。</p>
        </template>
        <p v-else-if="form.sourceType === 'partner'">供车方结算依据取自实际执行车辆的有效租赁成本。按比例时，以该车履约期间的可分配金额乘以合作方比例；按日金额时，按实际履约时长折算。各方应付合计超过订单可分配金额时，订单进入待核对。</p>
        <p v-else>平台直营车辆的租赁成本用于经营分析。门店和订单推广按订单可分配金额计提，平台取得最终余额。</p>
        <router-link v-if="form.sourceType === 'partner'" to="/vehicles" target="_blank" rel="noopener">查看车辆成本（新窗口）</router-link>
        <h3>订单服务方分润</h3>
        <p>Ｃ端订单推广奖励只读取“营销与通知 → 分享推广与邀请奖励”，本方案不重复配置。</p>
        <p>服务方由订单执行门店自动归因，不在方案中手工选择具体门店。</p>
        <el-form-item label="直营门店服务比例（%）"><el-input-number v-model="form.directStorePercent" :min="0" :max="100" :precision="2" /></el-form-item>
        <el-form-item label="加盟门店服务比例（%）"><el-input-number v-model="form.franchiseStorePercent" :min="0" :max="100" :precision="2" /></el-form-item>
        <el-form-item label="渠道商门店服务比例（%）"><el-input-number v-model="form.channelStorePercent" :min="0" :max="100" :precision="2" /></el-form-item>
        <el-form-item label="异地还车：发车门店占服务费（%）"><el-input-number v-model="form.departureStorePercent" :min="0" :max="100" :precision="2" /></el-form-item>
        <el-form-item label="异地还车：还车门店占服务费（%）">{{ returnPercent == null ? '待填写发车比例' : returnPercent + '%' }}</el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="visible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="save">保存方案</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { approveCommissionPlan, createCommissionPlan, listCommissionPlans, removeCommissionPlan, type CommissionPlan, type ListedCommissionPlan } from '@/api/commission'
import type { RentalPlanTerms } from '@/api/rental-settlements'

const sources: Record<string, string> = { self_operated: '直营车辆', hosting: '托管', partner: '合作供车' }
const plans = ref<ListedCommissionPlan[]>([])
const page = ref(1)
const total = ref(0)
const error = ref('')
const formError = ref('')
const loading = ref(false)
const saving = ref(false)
const removing = ref(false)
const visible = ref(false)
const emptyForm = () => ({
  planNo: '', sourceType: 'self_operated' as RentalPlanTerms['sourceType'],
  directStorePercent: undefined as number | undefined, franchiseStorePercent: undefined as number | undefined, channelStorePercent: undefined as number | undefined,
  departureStorePercent: undefined as number | undefined,
})
const copiedScopes = ref<CommissionPlan['scopes']>([])
const form = ref(emptyForm())
const scale = (percent: number | null | undefined) => Math.round((percent ?? 0) * 100)
const returnPercent = computed(() => form.value.departureStorePercent == null ? undefined : (10000 - scale(form.value.departureStorePercent)) / 100)
const termsFor = (plan: CommissionPlan) => plan.snapshot?.rentalTerms ?? plan.rentalTerms
const serviceRulesFor = (plan: CommissionPlan) => plan.snapshot?.serviceRules ?? plan.serviceRules
function describe(terms: RentalPlanTerms | null | undefined) {
  if (!terms) return '待填写'
  if (terms.sourceType === 'hosting') return terms.hostingBasis === 'order_distributable' ? '实际交车时的托管合同' : '旧版 · 车主锁定 ' + (terms.ownerBasisPoints ?? 0) / 100 + '%'
  if (terms.distributionBasis === 'order_distributable') return terms.sourceType === 'partner' ? '执行车辆的有效租赁成本' : '平台直营，余额归平台'
  if (terms.sourceType === 'self_operated') return '旧版 · 自营分润方案'
  const vehicle = terms.cooperationTerms
  if (!vehicle) return '待填写'
  return vehicle.mode === 'points' ? '旧版 · 平台分润点 ' + vehicle.platformBasisPoints / 100 + '%' : '旧版 · 每天底价 ' + vehicle.dailyCents / 100 + ' 元'
}
const isCurrent = (terms?: RentalPlanTerms | null) => (terms?.sourceType === 'hosting' ? terms.hostingBasis : terms?.distributionBasis) === 'order_distributable'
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
function open(plan?: CommissionPlan) {
  form.value = emptyForm()
  copiedScopes.value = plan?.scopes ?? []
  formError.value = ''
  visible.value = true
  if (!plan) return
  const terms = termsFor(plan)
  const serviceRules = serviceRulesFor(plan)
  if (terms?.sourceType === 'hosting' && !terms.hostingBasis) ElMessage.info('新版本按交车合同和执行门店分润，原方案的固定车主比例与经营方不会复制')
  form.value = {
    ...form.value, planNo: plan.planNo, sourceType: terms?.sourceType ?? 'self_operated',
    directStorePercent: serviceRules?.directBps == null ? undefined : serviceRules.directBps / 100,
    franchiseStorePercent: serviceRules?.franchiseBps == null ? undefined : serviceRules.franchiseBps / 100,
    channelStorePercent: serviceRules?.channelBps == null ? undefined : serviceRules.channelBps / 100,
    departureStorePercent: serviceRules?.departureBps == null ? undefined : serviceRules.departureBps / 100,
  }
}
async function approve(plan: CommissionPlan) {
  error.value = ''
  loading.value = true
  try { await approveCommissionPlan(plan.id, '核对并批准租赁分润方案'); await load() }
  catch (cause) { error.value = cause instanceof Error ? cause.message : '方案批准失败' }
  finally { loading.value = false }
}
async function remove(plan: ListedCommissionPlan) {
  if (removing.value) return
  const action = plan.isReferenced ? '停用' : '删除'
  const impact = plan.isReferenced ? '新订单将停止匹配此版本，已引用该版本的订单继续按原规则结算。' : '此版本尚未被引用，删除后无法恢复。'
  removing.value = true
  try {
    await ElMessageBox.confirm(`确定${action}“${plan.planNo}”（版本 ${plan.version}）吗？${impact}`, `${action}方案版本`, {
      type: 'warning', confirmButtonText: `确认${action}`, cancelButtonText: '取消',
    })
  } catch {
    removing.value = false
    return
  }
  error.value = ''
  try {
    const result = await removeCommissionPlan(plan.id, plan.isReferenced ? 'disabled' : 'deleted')
    ElMessage.success(result.action === 'disabled' ? '方案版本已停用' : '方案版本已删除')
    if (plans.value.length === 1 && page.value > 1) page.value--
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `方案${action}失败`
  } finally {
    await load()
    removing.value = false
  }
}
async function save() {
  const input = form.value
  if (!input.planNo) { formError.value = '请填写方案名称'; return }
  const rentalTerms: RentalPlanTerms = input.sourceType === 'hosting'
    ? { sourceType: input.sourceType, hostingBasis: 'order_distributable' }
    : { sourceType: input.sourceType, distributionBasis: 'order_distributable' }
  saving.value = true
  formError.value = ''
  try {
    await createCommissionPlan({
      planNo: input.planNo, businessType: 'vehicle_rental', basisType: 'fee_items',
      settlementTrigger: 'order_completed_refund_window', settlementCycle: 'monthly', refundAdjustmentRule: 'proportional', refundWindowDays: 0,
      rentalTerms,
      scopes: copiedScopes.value.map(({ resourceType, resourceId, role }) => ({ resourceType, resourceId, ...(role ? { role } : {}) })),
      serviceRules: {
        directBps: scale(input.directStorePercent), franchiseBps: scale(input.franchiseStorePercent), channelBps: scale(input.channelStorePercent),
        departureBps: input.departureStorePercent == null ? undefined : scale(input.departureStorePercent),
        returnBps: returnPercent.value == null ? undefined : scale(returnPercent.value),
      },
      participants: [{ partyId: 'platform', role: 'platform', basisPoints: 10000 }],
    })
    visible.value = false
    ElMessage.success('方案已保存，请批准后使用')
    await load()
  } catch (cause) { formError.value = cause instanceof Error ? cause.message : '方案保存失败' }
  finally { saving.value = false }
}
onMounted(load)
</script>

<style scoped>
.secondary-link { margin-left: 12px; color: #055e6b; }
.el-table, .el-pagination { margin-top: 16px; }
</style>
