<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">旅游资源</p>
        <h2>可售旅游产品与团期</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="路线 / 目的地" @keyup.enter="loadResources" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadResources">
          <el-option label="全部状态" value="all" />
          <el-option label="上架" value="active" />
          <el-option label="下架" value="inactive" />
        </el-select>
        <el-button type="primary" @click="openCreateTour">新增旅游产品</el-button>
        <el-button @click="loadResources">刷新</el-button>
      </div>
    </section>
    <el-alert class="resource-scope" type="info" :closable="false" title="此处维护面向游客销售的旅游产品、价格、图片和团期；供应商成本请在合作方供应产品目录维护并随订单冻结。" />

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-dialog v-model="createVisible" title="新增旅游产品" width="620px">
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="产品名称"><el-input v-model="createForm.title" /></el-form-item>
          <el-form-item label="目的地"><el-input v-model="createForm.destination" /></el-form-item>
          <el-form-item label="天数"><el-input-number v-model="createForm.days" :min="1" /></el-form-item>
          <el-form-item label="成人价"><el-input-number v-model="createForm.pricePerPerson" :min="0" /></el-form-item>
          <el-form-item label="儿童价"><el-input-number v-model="createForm.childPrice" :min="0" /></el-form-item>
          <el-form-item label="最小成团"><el-input-number v-model="createForm.minPeople" :min="1" /></el-form-item>
          <el-form-item label="路线容量"><el-input-number v-model="createForm.maxPeople" :min="1" /></el-form-item>
          <el-form-item label="封面图片"><el-select v-model="createForm.coverImage" filterable placeholder="从媒体资源中心选择图片"><el-option v-for="asset in mediaAssets" :key="asset.id" :label="asset.filename" :value="asset.url" /></el-select></el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="createTour">保存</el-button>
      </template>
    </el-dialog>

    <el-table v-loading="loading" :data="resources" row-key="id" border empty-text="暂无旅游路线">
      <el-table-column label="路线" min-width="260">
        <template #default="{ row }">
          <strong>{{ row.title }}</strong>
          <small class="muted">{{ row.destination }} · {{ row.days }} 天</small>
        </template>
      </el-table-column>
      <el-table-column label="价格 / 人数" min-width="170">
        <template #default="{ row }">
          {{ formatAmount(row.minPrice) }}
          <small class="muted">儿童 {{ formatAmount(row.childPrice) }} · {{ row.minPeople }}-{{ row.maxPeople }} 人</small>
        </template>
      </el-table-column>
      <el-table-column label="团期" min-width="130">
        <template #default="{ row }">
          {{ row.activeBatchCount }} / {{ row.batchCount }}
          <small class="muted">订单 {{ row.bookingCount }}</small>
        </template>
      </el-table-column>
      <el-table-column label="供应商 / 产品" min-width="220">
        <template #default="{ row }">
          {{ getSupplierSummaryLabel(row.supplierType, row.supplierName, row.supplierProductName) }}
          <small class="muted">{{ row.supplierContactName || '--' }} / {{ row.supplierContactPhone || '--' }}</small>
        </template>
      </el-table-column>
      <el-table-column label="热度" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.isHot ? 'danger' : 'info'">{{ row.isHot ? '热门' : '普通' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ getTourStatusLabel(row.status) }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="120" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="loadDetail(row)">配置</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" size="720px" title="旅游路线配置">
      <div v-if="selectedTour" class="drawer-body">
        <el-form label-position="top" class="edit-form">
          <div class="form-grid">
            <el-form-item label="供应类型">
              <el-select v-model="resourceForm.supplierType">
                <el-option v-for="option in TOUR_SUPPLIER_TYPE_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
              </el-select>
            </el-form-item>
            <el-form-item label="历史供应信息" class="legacy-supplier-fields">
              <el-alert type="warning" :closable="false" title="旧版手工供应商字段仅作历史展示，新配置请在下方选择合作方供应产品。" />
              <div class="legacy-supplier-summary">{{ resourceForm.supplierName || '未记录供应商' }} · {{ resourceForm.supplierProductName || '未记录供应产品' }}{{ resourceForm.supplierProductCode ? `（${resourceForm.supplierProductCode}）` : '' }}</div>
            </el-form-item>
          </div>
          <div class="form-grid">
            <el-form-item label="成人价">
              <el-input-number v-model="resourceForm.pricePerPerson" :min="0" :step="100" />
            </el-form-item>
            <el-form-item label="儿童价">
              <el-input-number v-model="resourceForm.childPrice" :min="0" :step="100" />
            </el-form-item>
            <el-form-item label="最小成团">
              <el-input-number v-model="resourceForm.minPeople" :min="1" :step="1" />
            </el-form-item>
            <el-form-item label="路线容量">
              <el-input-number v-model="resourceForm.maxPeople" :min="1" :step="1" />
            </el-form-item>
          </div>
          <el-form-item label="状态">
            <el-select v-model="resourceForm.status">
              <el-option label="上架" value="active" />
              <el-option label="下架" value="inactive" />
            </el-select>
          </el-form-item>
          <el-form-item label="热门">
            <el-switch v-model="resourceForm.isHot" />
          </el-form-item>
          <el-form-item label="公告">
            <el-input v-model="resourceForm.announcement" type="textarea" :rows="2" />
          </el-form-item>
          <el-form-item label="标签">
            <el-input v-model="resourceForm.tagsText" type="textarea" :rows="3" placeholder="每行一个标签" />
          </el-form-item>
          <el-form-item label="费用包含">
            <el-input v-model="resourceForm.priceIncludesText" type="textarea" :rows="3" placeholder="每行一条" />
          </el-form-item>
          <el-form-item label="费用不含">
            <el-input v-model="resourceForm.priceExcludesText" type="textarea" :rows="3" placeholder="每行一条" />
          </el-form-item>
          <el-form-item label="预订须知">
            <el-input v-model="resourceForm.bookingNoticesText" type="textarea" :rows="4" placeholder="每行一条" />
          </el-form-item>
          <el-form-item label="取消规则">
            <el-input v-model="resourceForm.cancellationPolicyText" type="textarea" :rows="4" placeholder="条件|结果" />
          </el-form-item>
          <el-divider content-position="left">保险与附加服务</el-divider>
          <el-alert type="info" :closable="false" title="保险与附加服务已统一迁移到增值费用中心；本页面只显示已关联费用。" />
          <el-button link type="primary" @click="router.push('/value-fees')">进入增值费用中心</el-button>
          <el-divider content-position="left">分润收费项</el-divider>
          <el-alert v-if="commissionRuleError" type="error" :closable="false" :title="commissionRuleError" />
          <el-alert v-if="commissionEnabled" type="info" :closable="false" title="未勾选的收费项默认参与分润；仅勾选‘不参与分润’的项目会从分润基数排除。" />
          <div v-if="commissionEnabled" class="commission-fee-rules">
            <div v-for="rule in commissionFeeRules" :key="rule.feeType" class="commission-fee-rule">
              <span>{{ rule.label }}</span>
              <el-checkbox v-model="rule.excludeFromCommission" :disabled="commissionRuleSaving" @change="saveCommissionFeeRule(rule)">不参与分润</el-checkbox>
            </div>
          </div>
          <div class="drawer-actions">
            <el-button @click="detailVisible = false">关闭</el-button>
            <el-button type="primary" :loading="activeTourId === selectedTour.id" @click="saveProfile">
              保存路线
            </el-button>
          </div>
        </el-form>

        <section class="supplier-lines">
          <el-divider content-position="left">供应方与供应产品</el-divider>
          <el-alert type="info" :closable="false" title="供应方必须来自合作方供应产品目录，不能手工填写名称或编码。" />
          <div class="supplier-line-editor">
            <el-select v-model="supplierPartnerId" filterable placeholder="选择合作方" @change="loadSupplierProducts">
              <el-option v-for="partner in supplierPartners" :key="partner.id" :label="`${partner.name}（${partner.partnerNo}）`" :value="partner.id" />
            </el-select>
            <el-select v-model="supplierProductId" filterable placeholder="选择供应产品">
              <el-option v-for="product in supplierProducts" :key="product.id" :label="`${product.name}（${product.code}）`" :value="product.id" />
            </el-select>
            <el-select v-model="supplierRole" placeholder="供应角色">
              <el-option label="营地供应" value="campsite" />
              <el-option label="车辆供应" value="vehicle" />
              <el-option label="其他服务" value="service" />
            </el-select>
            <el-button type="primary" :disabled="!supplierProductId" @click="saveSupplierLine">添加供应方</el-button>
          </div>
          <el-table :data="supplierLines" size="small" empty-text="暂无供应方">
            <el-table-column label="合作方"><template #default="{ row }">{{ row.supplierProduct?.partner?.name || '--' }}</template></el-table-column>
            <el-table-column label="供应产品"><template #default="{ row }">{{ row.supplierProduct?.name || row.supplierProductId }}</template></el-table-column>
            <el-table-column prop="role" label="角色" />
            <el-table-column label="操作"><template #default="{ row }"><el-button link type="danger" @click="removeSupplierLine(row.id)">停用</el-button></template></el-table-column>
          </el-table>
        </section>

        <section class="batches">
          <el-alert type="info" :closable="false" title="图片、团期日历价库存、路线保存会写入后台审计日志，可在系统审计中按 tour 模块追踪。" />
          <h3>图片管理</h3>
          <el-form label-position="top" class="batch-form">
            <el-form-item label="选择媒体图片">
              <el-select v-model="imageForm.url" filterable clearable placeholder="从媒体资源中心选择图片">
                <el-option v-for="asset in mediaAssets" :key="asset.id" :label="asset.filename" :value="asset.url" />
              </el-select>
            </el-form-item>
            <el-form-item label="插入位置">
              <el-input-number v-model="imageForm.sort" :min="0" :step="1" />
            </el-form-item>
            <div class="drawer-actions">
              <label class="upload-media-button">
                <input type="file" accept="image/jpeg,image/png,image/webp" :disabled="!canManageResources || activeImageKey !== ''" @change="uploadImage" />
                上传到旅游目录
              </label>
              <el-button type="primary" :disabled="!canManageResources" :loading="activeImageKey === `${selectedTour.id}:add`" @click="addImage">
                新增图片
              </el-button>
            </div>
          </el-form>
          <el-table :data="selectedTour.images" border empty-text="暂无旅游图片">
            <el-table-column label="图片地址" min-width="260">
              <template #default="{ row }">
                <span>{{ row }}</span>
                <el-tag v-if="row === selectedTour.coverImage" class="inline-tag" type="success">封面</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" min-width="190">
              <template #default="{ row, $index }">
                <el-button link type="primary" :disabled="!canManageResources || $index === 0" @click="moveImage(row, -1)">上移</el-button>
                <el-button link type="primary" :disabled="!canManageResources || $index === selectedTour.images.length - 1" @click="moveImage(row, 1)">下移</el-button>
                <el-button link type="danger" :disabled="!canManageResources || row === selectedTour.coverImage" :loading="activeImageKey === `${selectedTour.id}:${row}`" @click="deleteImage(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>

          <h3>团期配置</h3>
          <el-table :data="selectedTour.batches" row-key="id" border>
            <el-table-column prop="departureDate" label="出发日" min-width="120" />
            <el-table-column label="报名" min-width="120">
              <template #default="{ row }">{{ row.currentPeople }} / {{ row.maxPeople }}</template>
            </el-table-column>
            <el-table-column label="状态" min-width="110">
              <template #default="{ row }">{{ getBatchStatusLabel(row.status) }}</template>
            </el-table-column>
            <el-table-column label="操作" min-width="100">
              <template #default="{ row }">
                <el-button link type="primary" @click="editBatch(row)">编辑</el-button>
              </template>
            </el-table-column>
          </el-table>

          <el-form v-if="selectedBatch" label-position="top" class="batch-form">
            <strong>{{ selectedBatch.departureDate }} · {{ selectedBatch.currentPeople }} 人已报名</strong>
            <el-form-item label="出发日">
              <el-input v-model="batchForm.departureDate" placeholder="YYYY-MM-DD" />
            </el-form-item>
            <el-form-item label="最大人数">
              <el-input-number v-model="batchForm.maxPeople" :min="1" :step="1" />
            </el-form-item>
            <el-form-item label="状态">
              <el-select v-model="batchForm.status">
                <el-option label="招募中" value="recruiting" />
                <el-option label="已成团" value="confirmed" />
                <el-option label="已出发" value="departed" />
                <el-option label="已完成" value="completed" />
                <el-option label="已取消" value="cancelled" />
              </el-select>
            </el-form-item>
            <div class="drawer-actions">
              <el-button type="primary" :disabled="!canManageResources" :loading="activeBatchId === selectedBatch.id" @click="saveBatch">
                保存团期
              </el-button>
            </div>
          </el-form>

          <el-form v-if="selectedBatch" label-position="top" class="batch-form">
            <h3>日历价 / 库存日历</h3>
            <div class="form-grid">
              <el-form-item label="开始日期">
                <el-input v-model="calendarForm.startDate" placeholder="2026-06-18" />
              </el-form-item>
              <el-form-item label="结束日期">
                <el-input v-model="calendarForm.endDate" placeholder="2026-06-30" />
              </el-form-item>
            </div>
            <el-form-item label="日历行">
              <el-input v-model="calendarForm.rowsText" type="textarea" :rows="6" placeholder="日期|成人价|儿童价|库存|available/closed|备注" />
            </el-form-item>
            <div class="drawer-actions">
              <el-button :disabled="!canManageResources" :loading="activeCalendarBatchId === selectedBatch.id" @click="loadCalendar">加载日历</el-button>
              <el-button type="primary" :disabled="!canManageResources" :loading="activeCalendarBatchId === selectedBatch.id" @click="saveCalendar">保存日历价库存</el-button>
            </div>
          </el-form>
        </section>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElDrawer,
  ElDialog,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import {
  addAdminTourImage,
  uploadAdminTourImage,
  deleteAdminTourImage,
  fetchAdminTourBatchCalendar,
  fetchAdminTourDetail,
  fetchAdminTours,
  fetchAdminTourSuppliers,
  saveAdminTourSupplierLine,
  removeAdminTourSupplierLine,
  reorderAdminTourImages,
  updateAdminTourBatch,
  updateAdminTourBatchCalendar,
  updateAdminTourProfile,
  createAdminTour
} from '@/api/tour'
import type { AdminTourBatchRecord, AdminTourDetailPayload, AdminTourRecord } from '@/api/types/tours'
import { listPartners, listPartnerSupplierProducts, type CooperationSupplierProduct } from '@/api/cooperation'
import { useAuthStore } from '@/stores/auth'
import { listCommissionFeeRules, saveCommissionFeeRule as saveCommissionFeeRuleApi, type CommissionFeeRule } from '@/api/commission'
import { listMediaAssets, type MediaAsset } from '@/api/media-library'
import { formatAmount } from '@/modules/orders/order-utils'
import {
  buildTourBatchUpdatePlan,
  buildTourCalendarLoadPlan,
  buildTourCalendarSavePlan,
  buildTourImageAddPlan,
  buildTourImageDeletePlan,
  buildTourImageOrderPlan,
  buildTourProfileUpdatePlan,
  createTourBatchForm,
  createTourCalendarEditorForm,
  createTourImageForm,
  createTourResourceForm,
  evaluateTourResourcesLoad,
  getSupplierSummaryLabel,
  normalizeTourBatchPayload,
  normalizeTourDetailPayload,
  normalizeTourResourceFilter,
  normalizeTourResourceListPayload,
  TOUR_SUPPLIER_TYPE_OPTIONS
} from '../tour-resources-page-logic'

const authStore = useAuthStore()
const router = useRouter()
const resources = ref<AdminTourRecord[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const detailVisible = ref(false)
const activeTourId = ref('')
const activeBatchId = ref('')
const activeImageKey = ref('')
const activeCalendarBatchId = ref('')
const selectedTour = ref<AdminTourDetailPayload | null>(null)
const supplierLines = ref<Awaited<ReturnType<typeof fetchAdminTourSuppliers>>>([])
const supplierPartners = ref<Array<{ id: string; name: string; partnerNo: string }>>([])
const supplierProducts = ref<CooperationSupplierProduct[]>([])
const supplierPartnerId = ref('')
const supplierProductId = ref('')
const supplierRole = ref('service')
const mediaAssets = ref<MediaAsset[]>([])
const createVisible = ref(false)
const creating = ref(false)
const createForm = ref({ title: '', destination: '', days: 1, minPeople: 1, maxPeople: 10, pricePerPerson: 0, childPrice: 0, coverImage: '' })
const selectedBatch = ref<AdminTourBatchRecord | null>(null)
const resourceForm = ref(createTourResourceForm(null))
const batchForm = ref(createTourBatchForm(null))
const imageForm = ref(createTourImageForm())
const calendarForm = ref(createTourCalendarEditorForm([]))
const canManageResources = authStore.hasPermission('tour.resources.manage')
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const commissionRuleSaving = ref(false)
const commissionRuleError = ref('')
const commissionFeeRules = ref<Array<CommissionFeeRule & { label: string }>>([])
const tourFeeLabels: Record<string, string> = { adult_fee: '成人费用', child_fee: '儿童费用', services_fee: '附加服务费', insurance_fee: '保险费' }

function showPlanMessage(plan: { status: string; message?: string }) {
  if (plan.status === 'forbidden' || plan.status === 'invalid') {
    ElMessage.warning(plan.message || '当前操作不可执行')
  }
}

function getTourStatusLabel(status?: string | null) {
  return status === 'active' ? '上架' : status === 'inactive' ? '下架' : status || '--'
}

function getBatchStatusLabel(status?: string | null) {
  return (
    {
      recruiting: '招募中',
      confirmed: '已成团',
      departed: '已出发',
      completed: '已完成',
      cancelled: '已取消'
    }[status || ''] || status || '--'
  )
}

async function loadResources() {
  if (evaluateTourResourcesLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminTours({
      status: normalizeTourResourceFilter(statusFilter.value),
      keyword: keyword.value
    })
    resources.value = normalizeTourResourceListPayload(payload)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游资源加载失败'
  } finally {
    loading.value = false
  }
}

async function loadDetail(tour: AdminTourRecord) {
  activeTourId.value = tour.id
  errorMessage.value = ''
  try {
    const detail = normalizeTourDetailPayload(await fetchAdminTourDetail(tour.id))
    selectedTour.value = detail
    resourceForm.value = createTourResourceForm(detail)
    selectedBatch.value = detail.batches[0] ?? null
    batchForm.value = createTourBatchForm(selectedBatch.value)
    imageForm.value = createTourImageForm()
    calendarForm.value = createTourCalendarEditorForm([])
    supplierLines.value = await fetchAdminTourSuppliers(detail.id)
    mediaAssets.value = (await listMediaAssets({ kind: 'media-library', page: 1, pageSize: 50 })).items.filter(item => item.mimeType.startsWith('image/'))
    const partnerPayload = await listPartners('', 1)
    supplierPartners.value = partnerPayload.items.filter((item) => item.status === 'active').map((item) => ({ id: item.id, name: item.name, partnerNo: item.partnerNo }))
    supplierPartnerId.value = ''
    supplierProductId.value = ''
    supplierProducts.value = []
    commissionRuleError.value = ''
    commissionFeeRules.value = commissionEnabled ? Object.entries(tourFeeLabels).map(([feeType, label]) => ({ id: '', resourceType: 'tour', resourceId: detail.id, feeType, excludeFromCommission: false, version: 0, status: 'active', label })) : []
    if (commissionEnabled) {
      try {
        const savedRules = await listCommissionFeeRules('tour', detail.id)
        commissionFeeRules.value = commissionFeeRules.value.map(rule => ({ ...rule, ...(savedRules.find(item => item.feeType === rule.feeType) ?? {}) }))
      } catch (error) {
        commissionRuleError.value = error instanceof Error ? error.message : '分润收费项规则加载失败'
      }
    }
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游详情加载失败'
  } finally {
    activeTourId.value = ''
  }
}

async function loadSupplierProducts() {
  supplierProductId.value = ''
  supplierProducts.value = supplierPartnerId.value ? await listPartnerSupplierProducts(supplierPartnerId.value, '', 'active') : []
}

async function saveSupplierLine() {
  if (!selectedTour.value || !supplierProductId.value) return
  try {
    await saveAdminTourSupplierLine({ tourId: selectedTour.value.id, supplierProductId: supplierProductId.value, role: supplierRole.value })
    supplierLines.value = await fetchAdminTourSuppliers(selectedTour.value.id)
    ElMessage.success('供应方已添加')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '供应方添加失败'
  }
}

async function removeSupplierLine(lineId: string) {
  if (!selectedTour.value) return
  try {
    await removeAdminTourSupplierLine(selectedTour.value.id, lineId)
    supplierLines.value = await fetchAdminTourSuppliers(selectedTour.value.id)
    ElMessage.success('供应关系已停用')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '供应关系停用失败'
  }
}

async function openCreateTour() {
  try { mediaAssets.value = (await listMediaAssets({ kind: 'media-library', page: 1, pageSize: 50 })).items.filter(item => item.mimeType.startsWith('image/')) } catch { mediaAssets.value = [] }
  createForm.value = { title: '', destination: '', days: 1, minPeople: 1, maxPeople: 10, pricePerPerson: 0, childPrice: 0, coverImage: '' }
  createVisible.value = true
}

async function createTour() {
  if (!createForm.value.title.trim() || !createForm.value.destination.trim() || !createForm.value.coverImage.trim()) {
    ElMessage.warning('请填写产品名称、目的地并选择封面图片')
    return
  }
  if (createForm.value.maxPeople < createForm.value.minPeople) {
    ElMessage.warning('路线容量不能小于最小成团人数')
    return
  }
  creating.value = true
  try {
    await createAdminTour({ ...createForm.value, images: [createForm.value.coverImage], tags: [], itinerary: [], priceIncludes: [], priceExcludes: [], bookingNotices: [], cancellationPolicy: [], status: 'inactive' })
    ElMessage.success('旅游产品已创建，请继续配置供应方和团期')
    createVisible.value = false
    await loadResources()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游产品创建失败'
  } finally {
    creating.value = false
  }
}

async function saveCommissionFeeRule(rule: CommissionFeeRule & { label: string }) {
  if (!selectedTour.value || commissionRuleSaving.value) return
  commissionRuleSaving.value = true
  commissionRuleError.value = ''
  try {
    const saved = await saveCommissionFeeRuleApi({ resourceType: 'tour', resourceId: selectedTour.value.id, feeType: rule.feeType, excludeFromCommission: rule.excludeFromCommission, ...(rule.version ? { expectedVersion: rule.version } : {}) })
    Object.assign(rule, saved)
  } catch (error) {
    commissionRuleError.value = error instanceof Error ? error.message : '分润收费项规则保存失败'
  } finally {
    commissionRuleSaving.value = false
  }
}

async function saveProfile() {
  const plan = buildTourProfileUpdatePlan({
    activeTourId: activeTourId.value,
    tourId: selectedTour.value?.id,
    form: resourceForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeTourId.value = plan.tourId
  errorMessage.value = ''
  try {
    const updated = normalizeTourDetailPayload(await updateAdminTourProfile(plan.payload))
    selectedTour.value = updated
    resourceForm.value = createTourResourceForm(updated)
    ElMessage.success('旅游路线配置已保存')
    await loadResources()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游路线配置保存失败'
  } finally {
    activeTourId.value = ''
  }
}

function editBatch(batch: AdminTourBatchRecord) {
  const normalized = normalizeTourBatchPayload(batch)
  selectedBatch.value = normalized
  batchForm.value = createTourBatchForm(normalized)
  calendarForm.value = createTourCalendarEditorForm([])
}

async function saveBatch() {
  const plan = buildTourBatchUpdatePlan({
    activeBatchId: activeBatchId.value,
    batchId: selectedBatch.value?.id,
    currentPeople: selectedBatch.value?.currentPeople,
    form: batchForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeBatchId.value = plan.batchId
  errorMessage.value = ''
  try {
    const updated = normalizeTourDetailPayload(await updateAdminTourBatch(plan.payload))
    selectedTour.value = updated
    selectedBatch.value = updated.batches.find((item) => item.id === plan.batchId) ?? null
    batchForm.value = createTourBatchForm(selectedBatch.value)
    ElMessage.success('旅游团期配置已保存')
    await loadResources()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游团期配置保存失败'
  } finally {
    activeBatchId.value = ''
  }
}

async function addImage() {
  const plan = buildTourImageAddPlan({
    activeImageKey: activeImageKey.value,
    tourId: selectedTour.value?.id,
    form: imageForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeImageKey.value = `${plan.tourId}:add`
  errorMessage.value = ''
  try {
    selectedTour.value = normalizeTourDetailPayload(await addAdminTourImage(plan.payload))
    imageForm.value = createTourImageForm()
    ElMessage.success('旅游图片已新增，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游图片新增失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function uploadImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const tour = selectedTour.value
  if (!file || !tour) return
  activeImageKey.value = `${tour.id}:upload`
  errorMessage.value = ''
  try {
    const payload = await uploadAdminTourImage(tour.id, file)
    selectedTour.value = normalizeTourDetailPayload(payload.tour)
    ElMessage.success('图片已上传并归档到旅游目录')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游图片上传失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function moveImage(imageUrl: string, offset: number) {
  const images = [...(selectedTour.value?.images ?? [])]
  const index = images.indexOf(imageUrl)
  const targetIndex = index + offset
  if (index < 0 || targetIndex < 0 || targetIndex >= images.length) {
    return
  }
  const [item] = images.splice(index, 1)
  images.splice(targetIndex, 0, item)
  const plan = buildTourImageOrderPlan({
    activeImageKey: activeImageKey.value,
    tourId: selectedTour.value?.id,
    images,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeImageKey.value = `${plan.tourId}:order`
  errorMessage.value = ''
  try {
    selectedTour.value = normalizeTourDetailPayload(await reorderAdminTourImages(plan.payload))
    ElMessage.success('旅游图片排序已保存，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游图片排序失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function deleteImage(imageUrl: string) {
  const plan = buildTourImageDeletePlan({
    activeImageKey: activeImageKey.value,
    tourId: selectedTour.value?.id,
    imageUrl,
    coverImage: selectedTour.value?.coverImage,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeImageKey.value = `${plan.tourId}:${plan.imageUrl}`
  errorMessage.value = ''
  try {
    selectedTour.value = normalizeTourDetailPayload(await deleteAdminTourImage(plan.payload))
    ElMessage.success('旅游图片已删除，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游图片删除失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function loadCalendar() {
  const plan = buildTourCalendarLoadPlan({
    activeCalendarBatchId: activeCalendarBatchId.value,
    batchId: selectedBatch.value?.id,
    form: calendarForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeCalendarBatchId.value = plan.batchId
  errorMessage.value = ''
  try {
    const payload = await fetchAdminTourBatchCalendar(plan.payload)
    calendarForm.value = createTourCalendarEditorForm(payload.items, calendarForm.value)
    ElMessage.success('旅游日历价库存已加载')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游日历价库存加载失败'
  } finally {
    activeCalendarBatchId.value = ''
  }
}

async function saveCalendar() {
  const plan = buildTourCalendarSavePlan({
    activeCalendarBatchId: activeCalendarBatchId.value,
    batchId: selectedBatch.value?.id,
    currentPeople: selectedBatch.value?.currentPeople ?? 0,
    form: calendarForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeCalendarBatchId.value = plan.batchId
  errorMessage.value = ''
  try {
    const payload = await updateAdminTourBatchCalendar(plan.payload)
    calendarForm.value = createTourCalendarEditorForm(payload.items, calendarForm.value)
    ElMessage.success('旅游日历价库存已保存，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游日历价库存保存失败'
  } finally {
    activeCalendarBatchId.value = ''
  }
}

onMounted(loadResources)
</script>

<style scoped>
.page,
.toolbar,
.drawer-body,
.edit-form,
.batches,
.batch-form {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions,
.form-grid {
  display: grid;
  gap: 10px;
}

.toolbar__actions {
  grid-template-columns: 240px 140px auto;
}

.form-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2,
.batches h3 {
  margin: 0;
}

.muted {
  display: block;
  color: rgba(22, 33, 47, 0.6);
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}
.upload-media-button { position: relative; display: inline-flex; align-items: center; padding: 8px 14px; border: 1px solid #dcdfe6; border-radius: 4px; cursor: pointer; color: #409eff; background: #fff; }
.upload-media-button input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }

@media (max-width: 720px) {
  .toolbar,
  .toolbar__actions,
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
