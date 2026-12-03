<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">营销运营</p>
        <h2>优惠券中心</h2>
        <p class="muted">查看优惠券库存、生命周期、领取核销统计，并在发布前做可用性预览。</p>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="搜索名称 / 品类" @keyup.enter="loadCoupons" />
        <el-select v-model="categoryFilter" placeholder="品类" @change="loadCoupons">
          <el-option label="全部品类" value="all" />
          <el-option label="满减券" value="discount" />
          <el-option label="会员券" value="membership" />
        </el-select>
        <el-select v-model="statusFilter" placeholder="状态" @change="loadCoupons">
          <el-option label="全部状态" value="all" />
          <el-option label="草稿" value="draft" />
          <el-option label="待发布" value="pending" />
          <el-option label="已发布" value="active" />
          <el-option label="已暂停" value="paused" />
          <el-option label="已停用" value="inactive" />
          <el-option label="已归档" value="archived" />
          <el-option label="已作废" value="voided" />
        </el-select>
        <el-input v-model="lifecycleReason" clearable placeholder="生命周期操作原因" />
        <el-button type="primary" @click="openCreateCoupon">新增优惠券</el-button>
        <el-button type="primary" plain :loading="loading" @click="loadCoupons">查询</el-button>
      </div>
    </section>

    <el-alert v-if="!canManageLifecycle" type="warning" show-icon :closable="false">
      当前账号只有优惠券查看权限，发布、暂停、归档和作废按钮已禁用。
    </el-alert>
    <el-alert v-if="errorMessage" type="error" show-icon :title="errorMessage" />

    <el-table :data="coupons" border stripe v-loading="loading">
      <el-table-column prop="name" label="优惠券" min-width="220">
        <template #default="{ row }">
          <strong>{{ row.name }}</strong>
          <span class="muted">{{ row.description || row.scope }}</span>
        </template>
      </el-table-column>
      <el-table-column label="面额 / 门槛" width="140">
        <template #default="{ row }"><span v-if="row.type === 'daily_rental_day'">抵扣 1 个租赁日</span><span v-else>¥{{ row.amount }} / 满 ¥{{ row.minAmount }}</span></template>
      </el-table-column>
      <el-table-column label="库存" width="150">
        <template #default="{ row }">
          <strong>{{ row.availableStock }}</strong>
          <span class="muted">已领 {{ row.claimedCount }} / 总 {{ row.stock }}</span>
        </template>
      </el-table-column>
      <el-table-column label="适用范围" min-width="190">
        <template #default="{ row }">
          <div class="flags">
            <el-tag v-for="product in row.applicableProducts" :key="product" size="small">{{ product }}</el-tag>
            <el-tag v-if="row.isVip" size="small" type="warning">会员</el-tag>
            <el-tag v-if="row.isHot" size="small" type="danger">热门</el-tag>
          </div>
          <span class="muted">{{ row.stackRule || '未配置叠加说明' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="有效期" min-width="180">
        <template #default="{ row }">{{ formatValidity(row) }}</template>
      </el-table-column>
      <el-table-column label="状态" width="110">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : row.status === 'paused' ? 'warning' : 'info'">
            {{ row.statusText || couponStatusLabel(row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="340">
        <template #default="{ row }">
          <el-button link type="primary" @click="showDetail(row)">详情</el-button>
          <el-button link type="primary" :loading="operationLoadingId === row.id" @click="showOperations(row)">运营</el-button>
          <el-button link type="primary" :loading="previewLoadingId === row.id" @click="handlePreview(row)">预览</el-button>
          <el-button link type="primary" :disabled="!canManageLifecycle" :loading="copyLoadingId === row.id" @click="handleCopy(row)">复制</el-button>
          <el-button
            v-for="action in getRowLifecycleActions(row)"
            :key="`${row.id}-${action}`"
            link
            :type="action === 'publish' ? 'success' : action === 'pause' ? 'warning' : 'danger'"
            :disabled="!canManageLifecycle"
            :loading="activeCouponId === row.id"
            @click="handleLifecycleAction(row, action)"
          >
            {{ lifecycleActionText(action) }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer class="direction-b-drawer" v-model="detailVisible" size="min(560px, 100vw)" title="优惠券详情">
      <pre class="detail-json">{{ selectedCouponDetail }}</pre>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="operationsVisible" size="min(560px, 100vw)" title="优惠券运营摘要">
      <section v-if="operationSummary" class="drawer-section">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="生命周期">{{ operationSummary.lifecycle.statusText }}</el-descriptions-item>
          <el-descriptions-item label="下一步动作">{{ operationSummary.lifecycle.nextActions.join('、') || '无' }}</el-descriptions-item>
          <el-descriptions-item label="剩余库存">{{ operationSummary.stockSummary.availableStock }}</el-descriptions-item>
          <el-descriptions-item label="领取率">{{ operationSummary.stockSummary.claimRate }}%</el-descriptions-item>
          <el-descriptions-item label="已领取">{{ operationSummary.claimStats.total }}</el-descriptions-item>
          <el-descriptions-item label="已核销">{{ operationSummary.claimStats.used }}</el-descriptions-item>
        </el-descriptions>
        <el-divider />
        <h3>风控提示</h3>
        <ul class="hint-list">
          <li v-for="hint in operationSummary.riskHints" :key="hint">{{ hint }}</li>
          <li v-if="operationSummary.riskHints.length === 0">暂无风控提示</li>
        </ul>
      </section>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="previewVisible" size="min(560px, 100vw)" title="优惠券使用预览">
      <section v-if="selectedCouponForPreview?.type === 'daily_rental_day'" class="drawer-section">
        <p>每张券抵扣 1 个租赁日，具体可抵扣天数及金额以房车租赁结算为准。</p>
      </section>
      <section v-else class="drawer-section">
        <div class="grid-two">
          <label class="field">
            <span>订单金额</span>
            <el-input-number v-model="previewDraft.orderAmount" :min="0" :precision="2" />
          </label>
          <label class="field">
            <span>商品类型</span>
            <el-input v-model="previewDraft.productType" clearable placeholder="vehicle" />
          </label>
        </div>
        <div class="drawer-actions">
          <el-button type="primary" plain :loading="Boolean(previewLoadingId)" @click="handlePreview(selectedCouponForPreview)">重新预览</el-button>
        </div>
        <el-divider />
        <template v-if="previewResult">
          <el-alert
            :type="previewResult.available ? 'success' : 'warning'"
            show-icon
            :title="previewResult.available ? '当前条件可用' : '当前条件不可用'"
          />
          <el-descriptions :column="2" border>
            <el-descriptions-item label="预计优惠">¥{{ previewResult.discountAmount }}</el-descriptions-item>
            <el-descriptions-item label="预计应付">¥{{ previewResult.payableAmount }}</el-descriptions-item>
          </el-descriptions>
          <h3>解释</h3>
          <ul class="hint-list">
            <li v-for="item in previewResult.explanations" :key="item">{{ item }}</li>
            <li v-for="item in previewResult.blockers" :key="item" class="danger">{{ item }}</li>
          </ul>
        </template>
      </section>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="couponDrawerVisible" size="min(620px, 100vw)" title="新增优惠券">
      <el-form label-width="100px" class="drawer-form">
        <el-form-item label="名称"><el-input v-model="couponDraft.name" /></el-form-item>
            <el-form-item label="类型"><el-select v-model="couponDraft.type"><el-option label="满减券" value="discount" /><el-option label="会员券" value="membership" /><el-option label="日租抵用券" value="daily_rental_day" /></el-select></el-form-item>
            <el-form-item v-if="couponDraft.type === 'daily_rental_day'" label="抵扣规则"><span>每张券抵扣 1 个租赁日</span></el-form-item>
        <div class="grid-two">
          <el-form-item v-if="couponDraft.type !== 'daily_rental_day'" label="面额"><el-input-number v-model="couponDraft.amount" :min="0" :precision="2" /></el-form-item>
          <el-form-item v-if="couponDraft.type !== 'daily_rental_day'" label="使用门槛"><el-input-number v-model="couponDraft.minAmount" :min="0" :precision="2" /></el-form-item>
          <el-form-item label="库存"><el-input-number v-model="couponDraft.stock" :min="0" /></el-form-item>
          <el-form-item label="每人限领"><el-input-number v-model="couponDraft.limitPerUser" :min="1" /></el-form-item>
        </div>
        <el-form-item label="适用范围"><el-input v-model="couponDraft.scope" /></el-form-item>
        <el-form-item label="品类编码"><el-input v-model="couponDraft.categoryCode" /></el-form-item>
        <el-form-item label="品类名称"><el-input v-model="couponDraft.categoryName" /></el-form-item>
        <el-form-item label="适用商品"><el-input v-model="couponDraft.applicableProductsText" placeholder="每行一个商品类型" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="说明"><el-input v-model="couponDraft.description" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="可用时间"><el-date-picker v-model="couponDraft.validRange" type="datetimerange" value-format="YYYY-MM-DDTHH:mm:ss[Z]" /></el-form-item>
        <div class="drawer-actions"><el-button @click="couponDrawerVisible = false">取消</el-button><el-button type="primary" :loading="creatingCoupon" @click="saveNewCoupon">保存草稿</el-button></div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDescriptions,
  ElDescriptionsItem,
  ElDivider,
  ElDatePicker,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import {
  fetchAdminCouponDetail,
  createAdminCoupon,
  fetchAdminCouponOperationSummary,
  fetchAdminCoupons,
  previewAdminCoupon,
  copyAdminCoupon,
  updateAdminCouponStatus
} from '@/api/coupons'
import type { AdminCouponOperationSummaryPayload, AdminCouponPreviewPayload, AdminCouponRecord } from '@/api/types/coupons'
import { useAuthStore } from '@/stores/auth'
import {
  buildAdminCouponPreviewPlan,
  buildAdminCouponStatusPlan,
  buildAdminCouponCopyPlan,
  evaluateAdminCouponLoad,
  normalizeAdminCouponCategoryFilter,
  normalizeAdminCouponListPayload,
  normalizeAdminCouponOperationSummaryPayload,
  normalizeAdminCouponPreviewPayload,
  normalizeAdminCouponStatusFilter
} from '../coupons-page-logic'

const authStore = useAuthStore()
const coupons = ref<AdminCouponRecord[]>([])
const keyword = ref('')
const categoryFilter = ref('all')
const statusFilter = ref('all')
const couponStatusLabel = (status?: string | null) => ({ draft: '草稿', pending: '待发布', active: '已发布', paused: '已暂停', inactive: '已停用', archived: '已归档', voided: '已作废' } as Record<string, string>)[status || ''] || (status ? `未知状态（${status}）` : '未设置')
const lifecycleReason = ref('')
const loading = ref(false)
const errorMessage = ref('')
const activeCouponId = ref('')
const operationLoadingId = ref('')
const previewLoadingId = ref('')
const copyLoadingId = ref('')
const detailVisible = ref(false)
const operationsVisible = ref(false)
const previewVisible = ref(false)
const selectedCouponDetail = ref('')
const operationSummary = ref<AdminCouponOperationSummaryPayload | null>(null)
const previewResult = ref<AdminCouponPreviewPayload | null>(null)
const selectedCouponForPreview = ref<AdminCouponRecord>()
const previewDraft = reactive({ orderAmount: 350, productType: 'vehicle' })
const couponDrawerVisible = ref(false)
const creatingCoupon = ref(false)
const couponDraft = reactive({ name: '', type: 'discount', amount: 0, minAmount: 0, quantity: 1, scope: '全品类', stock: 0, limitPerUser: 1, categoryCode: 'discount', categoryName: '满减券', applicableProductsText: '', description: '', validRange: [] as string[] })
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const canManageLifecycle = computed(() => authStore.hasPermission('coupon.templates.manage'))

function openCreateCoupon() {
  Object.assign(couponDraft, { name: '', type: 'discount', amount: 0, minAmount: 0, quantity: 1, scope: '全品类', stock: 0, limitPerUser: 1, categoryCode: 'discount', categoryName: '满减券', applicableProductsText: '', description: '', validRange: [] })
  couponDrawerVisible.value = true
}

async function saveNewCoupon() {
  if (creatingCoupon.value) return
  if (!couponDraft.name.trim() || !couponDraft.scope.trim() || !couponDraft.categoryCode.trim() || !couponDraft.categoryName.trim()) {
    errorMessage.value = '请填写优惠券名称、适用范围和品类'
    return
  }
  creatingCoupon.value = true
  errorMessage.value = ''
  try {
    await createAdminCoupon({ name: couponDraft.name, type: couponDraft.type, couponKind: couponDraft.type === 'daily_rental_day' ? 'daily_rental_day' : 'amount_discount', unit: couponDraft.type === 'daily_rental_day' ? 'day' : 'amount', quantity: couponDraft.type === 'daily_rental_day' ? 1 : couponDraft.quantity, amount: couponDraft.type === 'daily_rental_day' ? 0 : Math.round(couponDraft.amount * 100), minAmount: couponDraft.type === 'daily_rental_day' ? 0 : Math.round(couponDraft.minAmount * 100), scope: couponDraft.scope, stock: couponDraft.stock, limitPerUser: couponDraft.limitPerUser, categoryCode: couponDraft.type === 'daily_rental_day' ? 'daily' : couponDraft.categoryCode, categoryName: couponDraft.type === 'daily_rental_day' ? '日租抵扣' : couponDraft.categoryName, applicableProducts: couponDraft.applicableProductsText.split(/\r?\n/).map(item => item.trim()).filter(Boolean), description: couponDraft.description, ...(couponDraft.validRange.length === 2 ? { validFrom: couponDraft.validRange[0], validTo: couponDraft.validRange[1] } : {}) })
    couponDrawerVisible.value = false
    ElMessage.success('优惠券草稿已创建')
    await loadCoupons()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券创建失败'
  } finally {
    creatingCoupon.value = false
  }
}

function formatValidity(coupon: AdminCouponRecord) {
  const start = coupon.validFrom ? coupon.validFrom.slice(0, 10) : ''
  const end = coupon.validTo ? coupon.validTo.slice(0, 10) : ''
  if (start && end) {
    return `${start} - ${end}`
  }
  if (end) {
    return `至 ${end}`
  }
  if (start) {
    return `自 ${start}`
  }
  return '不限'
}

function getRowLifecycleActions(coupon: AdminCouponRecord) {
  if (coupon.lifecycleActions.length > 0) {
    return coupon.lifecycleActions
  }
  if (coupon.status === 'active') {
    return ['pause', 'archive', 'void']
  }
  if (coupon.status === 'paused' || coupon.status === 'inactive') {
    return ['publish', 'archive', 'void']
  }
  return ['publish', 'archive']
}

function lifecycleActionText(action: string) {
  const labels: Record<string, string> = {
    submit: '提审',
    publish: '发布',
    pause: '暂停',
    archive: '归档',
    void: '作废'
  }
  return labels[action] ?? action
}

function lifecycleActionStatus(action: string) {
  const statuses: Record<string, string> = {
    submit: 'pending',
    publish: 'active',
    pause: 'paused',
    archive: 'archived',
    void: 'voided'
  }
  return statuses[action] ?? action
}

async function loadCoupons() {
  if (evaluateAdminCouponLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCoupons({
      keyword: keyword.value,
      category: normalizeAdminCouponCategoryFilter(categoryFilter.value),
      status: normalizeAdminCouponStatusFilter(statusFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminCouponListPayload(payload, pagination.value)
    coupons.value = normalized.coupons
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券数据加载失败'
  } finally {
    loading.value = false
  }
}

async function showDetail(coupon: AdminCouponRecord) {
  try {
    selectedCouponDetail.value = JSON.stringify(await fetchAdminCouponDetail(coupon.id), null, 2)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券详情加载失败'
  }
}

async function showOperations(coupon: AdminCouponRecord) {
  operationLoadingId.value = coupon.id
  errorMessage.value = ''
  try {
    operationSummary.value = normalizeAdminCouponOperationSummaryPayload(await fetchAdminCouponOperationSummary(coupon.id))
    operationsVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券运营摘要加载失败'
  } finally {
    operationLoadingId.value = ''
  }
}

async function handlePreview(coupon: AdminCouponRecord | undefined) {
  if (coupon?.type === 'daily_rental_day') {
    selectedCouponForPreview.value = coupon
    previewResult.value = null
    previewVisible.value = true
    return
  }
  const plan = buildAdminCouponPreviewPlan({
    activeCouponId: previewLoadingId.value,
    coupon,
    orderAmount: previewDraft.orderAmount,
    productType: previewDraft.productType
  })
  if (plan.status !== 'ready') {
    return
  }

  selectedCouponForPreview.value = coupon
  previewLoadingId.value = plan.couponId
  errorMessage.value = ''
  try {
    previewResult.value = normalizeAdminCouponPreviewPayload(await previewAdminCoupon({
      couponId: plan.couponId,
      orderAmount: plan.orderAmount,
      productType: plan.productType || undefined
    }))
    previewVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券预览失败'
  } finally {
    previewLoadingId.value = ''
  }
}

async function handleCopy(coupon: AdminCouponRecord | undefined) {
  const plan = buildAdminCouponCopyPlan({
    activeCouponId: copyLoadingId.value,
    coupon,
    reason: lifecycleReason.value,
    canManageLifecycle: canManageLifecycle.value
  })
  if (plan.status === 'forbidden') {
    ElMessage.warning('缺少优惠券生命周期管理权限')
    return
  }
  if (plan.status !== 'ready') {
    return
  }

  copyLoadingId.value = plan.couponId
  errorMessage.value = ''
  try {
    await copyAdminCoupon({ couponId: plan.couponId, reason: plan.reason })
    ElMessage.success('优惠券已复制为草稿')
    await loadCoupons()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券复制失败'
  } finally {
    copyLoadingId.value = ''
  }
}

async function handleLifecycleAction(coupon: AdminCouponRecord, action: string) {
  const plan = buildAdminCouponStatusPlan({
    activeCouponId: activeCouponId.value,
    coupon,
    status: lifecycleActionStatus(action),
    reason: lifecycleReason.value,
    canManageLifecycle: canManageLifecycle.value
  })
  if (plan.status === 'forbidden') {
    ElMessage.warning('缺少优惠券生命周期管理权限')
    return
  }
  if (plan.status !== 'ready') {
    return
  }

  activeCouponId.value = plan.couponId
  try {
    const result = await updateAdminCouponStatus({ couponId: plan.couponId, status: plan.nextStatus, reason: plan.reason })
    if (result.operationSummary) {
      operationSummary.value = normalizeAdminCouponOperationSummaryPayload(result.operationSummary)
    }
    ElMessage.success('优惠券生命周期已更新')
    await loadCoupons()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '优惠券生命周期更新失败'
  } finally {
    activeCouponId.value = ''
  }
}

onMounted(loadCoupons)
</script>

<style scoped>
.page {
  min-width: 0;
  background: var(--dd-bg);
  color: var(--dd-ink);
}

.page :deep(.el-table) {
  --el-table-bg-color: var(--dd-surface);
  --el-table-tr-bg-color: var(--dd-surface);
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
  border-radius: var(--dd-radius);
}

.direction-b-drawer {
  --el-drawer-bg-color: var(--dd-surface);
  max-width: 100vw;
}

.direction-b-drawer :deep(.el-drawer__header) {
  margin-bottom: 0;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--dd-line);
  color: var(--dd-ink);
}

.direction-b-drawer :deep(.el-drawer__title) {
  font-size: var(--dd-pc-section);
  font-weight: 600;
}

.page,
.toolbar {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: minmax(160px, 220px) 130px 130px minmax(140px, 180px) auto auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: var(--dd-pc-support);
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.flags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.detail-json {
  margin: 0;
  padding: 14px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-line-soft);
  color: var(--dd-ink);
  white-space: pre-wrap;
  word-break: break-word;
}

.toolbar__actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.drawer-section {
  display: grid;
  gap: 16px;
}

.grid-two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.field {
  display: grid;
  gap: 6px;
  color: var(--dd-text-secondary);
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
}

.hint-list {
  margin: 0;
  padding-left: 18px;
  color: var(--dd-text-secondary);
}

.danger {
  color: var(--dd-danger);
}
.page, .toolbar, .drawer-form, .drawer-section, .field {
  min-width: 0;
}

.drawer-form :deep(.el-date-editor), .drawer-form :deep(.el-input-number), .field :deep(.el-input-number) {
  max-width: 100%;
}

@media (max-width: 1100px) {
  .toolbar { grid-template-columns: minmax(0, 1fr); }
  .toolbar__actions { grid-template-columns: repeat(auto-fit, minmax(min(140px, 100%), 1fr)); }
}

@media (max-width: 620px) {
  .grid-two { grid-template-columns: minmax(0, 1fr); }
  .drawer-form :deep(.el-form-item) { display: block; }
  .drawer-form :deep(.el-form-item__label) { width: auto !important; }
}
</style>
