<template>
  <div class="page value-fee-page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">费用与增值</p>
        <h2>增值费用中心</h2>
        <p class="muted">维护保障、增值及其他服务费用。门店服务费在门店管理配置，异地还车费在系统配置维护。</p>
      </div>
      <div class="toolbar__actions">
        <router-link v-if="handoffServicesEnabled ? (auth.hasPermission('handoff.catalog.manage') || (auth.hasPermission('handoff.orders.view') || auth.hasPermission('handoff.finance.view')) || auth.hasPermission('handoff.orders.create') || auth.hasPermission('handoff.discounts.manage')) : (cooperationManagementEnabled && auth.hasPermission('cooperation.partners.manage'))" to="/value-fees/handoff-services">取还车服务</router-link>
        <el-input v-model="filters.keyword" clearable placeholder="费用名称 / 编码" @keyup.enter="load" />
        <el-select v-model="filters.businessLine" placeholder="业务线" @change="load">
          <el-option label="全部业务线" value="all" />
          <el-option label="租车" value="rental" />
          <el-option label="营地" value="campsite" />
          <el-option label="旅游" value="tour" />
          <el-option label="托管" value="hosting" /><el-option label="静态停放保管增值" value="static_parking" />
        </el-select>
        <el-select v-model="filters.status" placeholder="状态" @change="load">
          <el-option label="全部状态" value="all" />
          <el-option label="启用" value="active" />
          <el-option label="停用" value="inactive" />
        </el-select>
        <el-button v-if="canCreate" type="primary" @click="openCreate">新增费用</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-table v-loading="loading" :data="items" row-key="id" border empty-text="暂无增值费用">
      <el-table-column prop="code" label="编码" min-width="180" />
      <el-table-column label="费用名称" min-width="190"><template #default="{ row }"><strong>{{ row.name }}</strong><small class="muted">{{ row.description }}</small></template></el-table-column>
      <el-table-column label="费用类型" min-width="130"><template #default="{ row }">{{ feeTypeLabel(row.feeType) }}</template></el-table-column>
      <el-table-column label="业务线" width="110"><template #default="{ row }">{{ businessLineLabel(row.businessLine) }}</template></el-table-column>
      <el-table-column label="计价单位" width="110"><template #default="{ row }">{{ pricingUnitLabel(row.pricingUnit) }}</template></el-table-column>
      <el-table-column label="现价 / 收费上限" align="right" min-width="250"><template #default="{ row }">{{ valueFeePriceLabel(row) }}</template></el-table-column>
      <el-table-column label="适用范围" min-width="180"><template #default="{ row }">{{ scopeLabel(row) }}</template></el-table-column>
      <el-table-column label="状态" width="90"><template #default="{ row }"><el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ row.businessLine === 'static_parking' ? (row.status === 'active' ? '已上架' : '已下架') : (row.status === 'active' ? '启用' : '停用') }}</el-tag></template></el-table-column>
      <el-table-column label="操作" width="230" fixed="right"><template #default="{ row }"><el-button v-if="row.actions.includes('value-fees.update')" link type="primary" @click="openEdit(row)">编辑</el-button><el-button v-if="row.status === 'active' && row.actions.includes('value-fees.disable')" link type="danger" @click="disable(row)">停用</el-button><el-button v-if="row.status === 'inactive' && row.actions.includes('value-fees.update')" link type="success" @click="enable(row)">启用</el-button><el-button v-if="row.actions.includes('value-fees.delete')" link type="danger" :loading="deletingId === row.id" :disabled="Boolean(deletingId)" @click="remove(row)">删除</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-model:current-page="filters.page" v-model:page-size="filters.pageSize" layout="total, prev, pager, next, sizes" :total="total" @current-change="load" @size-change="load" />

    <el-drawer v-model="drawerVisible" class="value-fee-drawer" size="min(560px, 100vw)" :title="editing ? '编辑增值费用' : '新增增值费用'">
      <el-form label-position="top">
        <el-form-item label="费用编码"><el-input v-model="draft.code" disabled placeholder="保存时自动生成" /></el-form-item>
        <el-form-item label="费用名称" required><el-input v-model="draft.name" /></el-form-item>
        <el-form-item label="业务线" required><el-select v-model="draft.businessLine" @change="changeBusinessLine"><el-option label="租车" value="rental" /><el-option label="营地" value="campsite" /><el-option label="旅游" value="tour" /><el-option label="合作服务" value="cooperation" /><el-option label="托管" value="hosting" /><el-option v-if="!storeScoped" label="静态停放保管增值" value="static_parking" /></el-select></el-form-item>
        <el-form-item label="费用类型" required><el-select v-model="draft.feeType" placeholder="请选择费用类型"><el-option v-if="!feeTypeLabels[draft.feeType]" :label="feeTypeLabel(draft.feeType)" :value="draft.feeType" /><el-option v-for="(label, value) in availableFeeTypes" :key="value" :label="label" :value="value" /></el-select></el-form-item>
        <template v-if="draft.businessLine === 'rental'">
          <el-form-item label="不参与分润"><el-switch v-model="draft.excludeFromCommission" /><span class="muted">开启后该费用不参与任何分润和任何优惠。</span></el-form-item>
          <el-form-item label="数量单位"><el-select v-model="draft.quantityUnit" clearable><el-option label="件" value="item" /><el-option label="套" value="set" /></el-select></el-form-item>
          <el-form-item v-if="draft.quantityUnit" label="单笔数量上限"><el-input-number v-model="draft.maxQuantity" :min="1" :max="1000" :precision="0" /></el-form-item>
        </template>
        <el-form-item label="计价单位" required><el-select v-model="draft.pricingUnit" :disabled="isParkingAddon" @change="onPricingUnitChange"><el-option v-for="(label, value) in pricingUnitLabels" :key="value" :label="label" :value="value" /></el-select></el-form-item>
        <el-form-item label="费用金额" required><el-input-number v-model="draft.priceYuan" :min="0" :precision="2" /></el-form-item>
        <el-form-item label="适用范围"><el-select v-model="draft.scopeType" :disabled="storeScoped || isParkingAddon"><el-option label="全平台" value="platform" /><el-option label="指定门店" value="store" /><el-option label="指定资源" value="resource" /></el-select></el-form-item>
        <el-form-item v-if="draft.scopeType === 'store'" label="门店 ID"><el-input v-model="storeIdsText" :readonly="storeScoped" placeholder="多个门店 ID 用逗号分隔" /></el-form-item>
        <el-form-item v-if="draft.pricingUnit === 'per_day'" label="收费封顶天数"><el-input-number v-model="draft.maxDays" :min="1" :max="365" :precision="0" aria-label="收费封顶天数" placeholder="不填写则不封顶" /><span class="muted">可选，1–365 日；仅限制收费天数，不限制使用天数。</span></el-form-item>
        <el-form-item label="收费预览"><span>{{ valueFeePriceLabel({ priceCents: Math.round(draft.priceYuan * 100), pricingUnit: draft.pricingUnit, maxDays: draft.maxDays ?? null }) }}</span></el-form-item>
        <el-form-item v-if="!isParkingAddon" label="必选"><el-switch v-model="draft.required" /></el-form-item>
        <el-form-item v-if="!isParkingAddon" label="默认选中"><el-switch v-model="draft.defaultSelected" /></el-form-item>
        <el-form-item label="费用说明">
          <RichContentEditor :folder-name="draft.name" folder-domain="value-fees" :owner-id="editing?.id" v-model="descriptionHtml" :visible="drawerVisible" :draft-key="editing?.id" :disabled="saving" :upload="upload" @uploading="editorUploading = $event" />
        </el-form-item>
      </el-form>
      <template #footer><el-button @click="drawerVisible = false">取消</el-button><el-button type="primary" :loading="saving" :disabled="editorUploading" @click="save">{{ isParkingAddon && !editing ? '保存并上架' : '保存' }}</el-button></template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { handoffServicesEnabled, cooperationManagementEnabled } from '@/config/business-features'
import { useAuthStore } from '@/stores/auth'
const auth = useAuthStore()
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { createValueFee, deleteValueFee, disableValueFee, enableValueFee, fetchValueFees, updateValueFee, type ValueFeeListItem } from '@/api/value-fees'
import RichContentEditor from '@/shared/components/RichContentEditor.vue'
import { useVehicleDraftMediaUpload } from '@/modules/vehicles/composables/use-rich-text-editor'
import { readFeeDescription, writeFeeDescription } from '../fee-description'
import { feeTypeLabel, feeTypeLabels, pricingUnitLabel, pricingUnitLabels, staticParkingAddonCategory, valueFeePriceLabel } from '../value-fee-page-logic'

const items = ref<ValueFeeListItem[]>([])
const total = ref(0)
const loading = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const drawerVisible = ref(false)
const editing = ref<ValueFeeListItem | null>(null)
const descriptionHtml = ref('')
const editorUploading = ref(false)
const { upload, getSessionIds } = useVehicleDraftMediaUpload({
  domain: 'value-fees', visible: drawerVisible, draftKey: computed(() => editing.value?.id)
})
const filters = reactive({ keyword: '', businessLine: 'all', status: 'active', page: 1, pageSize: 20 })
const draft = reactive({ code: '', name: '', businessLine: 'rental', feeType: 'value_added_service', quantityUnit: null as string | null, maxQuantity: null as number | null, excludeFromCommission: false, pricingUnit: 'per_order', priceYuan: 0, scopeType: 'platform', scope: {} as Record<string, unknown>, description: '', required: false, defaultSelected: false, maxDays: null as number | null, sort: 0 })
const isParkingAddon = computed(() => draft.businessLine === 'static_parking')
const availableFeeTypes = computed(() => Object.fromEntries(
  Object.entries(feeTypeLabels).filter(([key]) => (key === staticParkingAddonCategory) === isParkingAddon.value)
))
function changeBusinessLine() {
  if (isParkingAddon.value) {
    Object.assign(draft, {
      feeType: staticParkingAddonCategory, pricingUnit: 'per_order', scopeType: 'platform',
      scope: {}, maxDays: null, required: false, defaultSelected: false
    })
  } else if (draft.feeType === staticParkingAddonCategory) {
    draft.feeType = 'value_added_service'
  }
}
const storeIdsText = ref('')
const canCreate = ref(false)
const storeScoped = ref(false)
const storeId = ref<string | null>(null)
const deletingId = ref('')
function onPricingUnitChange(value: string) { if (value !== 'per_day') draft.maxDays = null }

const businessLineLabel = (value: string) => ({ rental: '租车', campsite: '营地', tour: '旅游', hosting: '托管', static_parking: '静态停放' }[value] || value)
const scopeLabel = (row: ValueFeeListItem) => row.scopeType === 'platform' ? '全平台' : row.scopeType === 'store' ? `指定门店 ${(row.scope.storeIds as string[] | undefined)?.length || 0} 个` : '指定资源'

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await fetchValueFees(filters)
    items.value = result.items
    total.value = result.pagination.total
    storeScoped.value = result.scopeType === 'store'
    storeId.value = result.storeId
    canCreate.value = result.permissions.includes('value-fees.create') && (!storeScoped.value || Boolean(storeId.value))
  } catch (error) {
    items.value = []
    total.value = 0
    canCreate.value = false
    errorMessage.value = error instanceof Error ? error.message : '费用加载失败'
  } finally { loading.value = false }
}
function resetDraft(row?: ValueFeeListItem) {
  descriptionHtml.value = readFeeDescription(row?.descriptionContent, row?.description)
  Object.assign(draft, row ? { ...row, priceYuan: row.priceCents / 100, code: row.code, scope: row.scope, excludeFromCommission: row.excludeFromCommission === true } : { code: '', name: '', businessLine: 'rental', feeType: 'value_added_service', quantityUnit: null, maxQuantity: null, excludeFromCommission: false, pricingUnit: 'per_order', priceYuan: 0, scopeType: 'platform', scope: {}, description: '', required: false, defaultSelected: false, maxDays: null, sort: 0 }); storeIdsText.value = row?.scope?.storeIds instanceof Array ? (row.scope.storeIds as string[]).join(',') : '' }
function openCreate() {
  if (!canCreate.value) return
  editing.value = null
  resetDraft()
  if (filters.businessLine === 'static_parking' && !storeScoped.value) {
    draft.businessLine = 'static_parking'
    changeBusinessLine()
  }
  if (storeScoped.value && storeId.value) {
    draft.scopeType = 'store'
    storeIdsText.value = storeId.value
  }
  drawerVisible.value = true
}
function openEdit(row: ValueFeeListItem) { editing.value = row; resetDraft(row); drawerVisible.value = true }
async function save() {
  if (saving.value || editorUploading.value) return
  saving.value = true
  try {
    const scope = draft.scopeType === 'store'
      ? { storeIds: storeIdsText.value.split(',').map(value => value.trim()).filter(Boolean) }
      : draft.scope
    const payload = {
      ...draft, scope, priceYuan: Number(draft.priceYuan),
      ...writeFeeDescription(descriptionHtml.value), mediaUploadSessionIds: getSessionIds()
    }
    if (editing.value) await updateValueFee(editing.value.id, editing.value.version, payload)
    else await createValueFee(payload)
    ElMessage.success(editing.value ? '增值费用已更新' : '增值费用已创建')
    drawerVisible.value = false
    await load()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '保存失败')
  } finally {
    saving.value = false
  }
}
async function disable(row: ValueFeeListItem) { try { await ElMessageBox.confirm(`停用“${row.name}”后，新订单不可再选择，历史快照不受影响。`, '确认停用', { type: 'warning' }); await disableValueFee(row.id, row.version, '统一增值费用中心停用'); ElMessage.success('费用已停用'); await load() } catch (error) { if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '停用失败') } }
async function enable(row: ValueFeeListItem) { try { await enableValueFee(row.id, row.version); ElMessage.success('费用已启用'); await load() } catch (error) { ElMessage.error(error instanceof Error ? error.message : '启用失败') } }
async function remove(row: ValueFeeListItem) {
  if (!row.actions.includes('value-fees.delete') || deletingId.value) return
  deletingId.value = row.id
  try {
    await ElMessageBox.confirm(`确认删除“${row.name}”？删除后无法恢复；正在使用的费用不能删除，历史订单费用快照不会改变。`, '删除增值费用', { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' })
    await deleteValueFee(row.id, row.version)
    ElMessage.success('费用已删除')
    if (items.value.length === 1 && filters.page > 1) filters.page -= 1
    await load()
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') ElMessage.error(error instanceof Error ? error.message : '删除失败')
  } finally { deletingId.value = '' }
}
onMounted(load)
</script>

<style scoped>
.value-fee-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.value-fee-page .toolbar {
  display: grid;
  gap: 16px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-surface);
}

.value-fee-page .toolbar h2 { margin: 4px 0; font-size: var(--dd-pc-title); }
.value-fee-page .eyebrow { margin: 0; color: var(--dd-nav); }
.value-fee-page .muted,
.value-fee-drawer .muted { display: block; color: var(--dd-text-secondary); font-size: var(--dd-pc-support); }

.toolbar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.toolbar__actions .el-input { width: min(100%, 260px); }
.toolbar__actions .el-select { width: min(100%, 180px); }
.value-fee-page .el-pagination { justify-content: flex-end; flex-wrap: wrap; }

.value-fee-page :deep(.el-table) {
  min-width: 0;
  --el-table-border-color: var(--dd-line);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-text-color: var(--dd-ink);
}

.value-fee-page :deep(.el-table th) { font-size: var(--dd-pc-support); }

:global(.value-fee-drawer.el-drawer) {
  --el-drawer-bg-color: var(--dd-bg);
  color: var(--dd-ink);
}

:global(.value-fee-drawer .el-drawer__body) {
  background: var(--dd-surface);
}

:global(.value-fee-drawer .el-drawer__footer) {
  border-top: 1px solid var(--dd-line);
}
</style>
