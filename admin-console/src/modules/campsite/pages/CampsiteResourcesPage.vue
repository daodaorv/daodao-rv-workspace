<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">营地资源</p>
        <h2>营地与营位配置</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="营地 / 城市 / 地址" @keyup.enter="loadResources" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadResources">
          <el-option label="全部状态" value="all" />
          <el-option label="上架" value="active" />
          <el-option label="下架" value="inactive" />
        </el-select>
        <el-button type="primary" @click="openCreateCampsite">新增营地</el-button>
        <el-button @click="loadResources">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert type="info" :closable="false" title="客户增值费用（保险、服务费、异地还车费等）统一在增值费用中心维护；本页面的分润收费项仅用于财务分润规则。">
      <template #default>
        <el-button link type="primary" @click="router.push('/value-fees')">进入增值费用中心</el-button>
      </template>
    </el-alert>

    <el-table v-loading="loading" :data="resources" row-key="id" border empty-text="暂无营地资源">
      <el-table-column label="营地" min-width="240">
        <template #default="{ row }">
          <strong>{{ row.name }}</strong>
          <small class="muted">{{ row.address }}</small>
        </template>
      </el-table-column>
      <el-table-column label="城市" min-width="120">
        <template #default="{ row }">{{ row.cityName || '--' }}</template>
      </el-table-column>
      <el-table-column label="价格 / 库存" min-width="150">
        <template #default="{ row }">
          ¥{{ row.minPrice }}
          <small class="muted">营位 {{ row.siteTypeCount }} / 库存 {{ row.totalStock }}</small>
        </template>
      </el-table-column>
      <el-table-column label="供应商 / 产品" min-width="220">
        <template #default="{ row }">
          {{ getSupplierSummaryLabel(row.supplierType, row.supplierName, row.supplierProductName) }}
          <small class="muted">{{ row.supplierContactName || '--' }} / {{ row.supplierContactPhone || '--' }}</small>
        </template>
      </el-table-column>
      <el-table-column label="热度" min-width="110">
        <template #default="{ row }">
          <el-tag :type="row.isHot ? 'danger' : 'info'">{{ row.isHot ? '热门' : '普通' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ row.status || '--' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="预订" min-width="100">
        <template #default="{ row }">{{ row.bookingCount }}</template>
      </el-table-column>
      <el-table-column label="操作" min-width="120" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="loadDetail(row)">配置</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" size="680px" title="营地资源配置">
      <div v-if="selectedCampsite" class="drawer-body">
        <el-form label-position="top" class="edit-form">
          <div class="form-grid">
            <el-form-item label="供应类型">
              <el-select v-model="resourceForm.supplierType">
                <el-option v-for="option in RESOURCE_SUPPLIER_TYPE_OPTIONS" :key="option.value" :label="option.label" :value="option.value" />
              </el-select>
            </el-form-item>
            <el-form-item label="供应商名称">
              <el-input v-model="resourceForm.supplierName" />
            </el-form-item>
            <el-form-item label="联系人">
              <el-input v-model="resourceForm.supplierContactName" />
            </el-form-item>
            <el-form-item label="联系电话">
              <el-input v-model="resourceForm.supplierContactPhone" />
            </el-form-item>
            <el-form-item label="供应产品">
              <el-input v-model="resourceForm.supplierProductName" />
            </el-form-item>
            <el-form-item label="产品编码">
              <el-input v-model="resourceForm.supplierProductCode" />
            </el-form-item>
          </div>
          <el-form-item label="起价">
            <el-input-number v-model="resourceForm.minPrice" :min="0" :step="10" />
          </el-form-item>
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
          <el-form-item label="特色">
            <el-input v-model="resourceForm.featuresText" type="textarea" :rows="3" placeholder="每行一个特色" />
          </el-form-item>
          <el-form-item label="设施">
            <el-input v-model="resourceForm.facilitiesText" type="textarea" :rows="4" placeholder="设施名|图标" />
          </el-form-item>
          <el-form-item label="入住须知">
            <el-input v-model="resourceForm.checkInNoticesText" type="textarea" :rows="4" placeholder="每行一条" />
          </el-form-item>
          <el-form-item label="取消规则">
            <el-input v-model="resourceForm.cancellationPolicyText" type="textarea" :rows="4" placeholder="条件|结果" />
          </el-form-item>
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
            <el-button type="primary" :loading="activeCampsiteId === selectedCampsite.id" @click="saveProfile">
              保存营地
            </el-button>
          </div>
        </el-form>

        <section class="site-types">
          <el-alert type="info" :closable="false" title="图片、日历价库存、资源保存会写入后台审计日志，可在系统审计中按 campsite 模块追踪。" />
          <h3>图片管理</h3>
          <el-form label-position="top" class="site-type-form">
            <el-form-item label="新增图片地址">
              <el-input v-model="imageForm.url" placeholder="https://..." />
            </el-form-item>
            <el-form-item label="插入位置">
              <el-input-number v-model="imageForm.sort" :min="0" :step="1" />
            </el-form-item>
            <div class="drawer-actions">
              <label class="upload-media-button">
                <input type="file" accept="image/jpeg,image/png,image/webp" :disabled="!canManageResources || activeImageKey !== ''" @change="uploadImage" />
                上传到营地目录
              </label>
              <el-button type="primary" :disabled="!canManageResources" :loading="activeImageKey === `${selectedCampsite.id}:add`" @click="addImage">
                新增图片
              </el-button>
            </div>
          </el-form>
          <el-table :data="selectedCampsite.images" border empty-text="暂无营地图片">
            <el-table-column label="图片地址" min-width="260">
              <template #default="{ row }">
                <span>{{ row }}</span>
                <el-tag v-if="row === selectedCampsite.coverImage" class="inline-tag" type="success">封面</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" min-width="190">
              <template #default="{ row, $index }">
                <el-button link type="primary" :disabled="!canManageResources || $index === 0" @click="moveImage(row, -1)">上移</el-button>
                <el-button link type="primary" :disabled="!canManageResources || $index === selectedCampsite.images.length - 1" @click="moveImage(row, 1)">下移</el-button>
                <el-button link type="danger" :disabled="!canManageResources || row === selectedCampsite.coverImage" :loading="activeImageKey === `${selectedCampsite.id}:${row}`" @click="deleteImage(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>

          <h3>营位类型</h3>
          <el-table :data="selectedCampsite.siteTypes" row-key="id" border>
            <el-table-column prop="name" label="营位" min-width="170" />
            <el-table-column prop="price" label="价格" min-width="90" />
            <el-table-column prop="totalStock" label="库存" min-width="90" />
            <el-table-column prop="status" label="状态" min-width="90" />
            <el-table-column label="操作" min-width="100">
              <template #default="{ row }">
                <el-button link type="primary" @click="editSiteType(row)">编辑</el-button>
              </template>
            </el-table-column>
          </el-table>

          <el-form v-if="selectedSiteType" label-position="top" class="site-type-form">
            <strong>{{ selectedSiteType.name }}</strong>
            <el-form-item label="价格">
              <el-input-number v-model="siteTypeForm.price" :min="0" :step="10" />
            </el-form-item>
            <el-form-item label="库存">
              <el-input-number v-model="siteTypeForm.totalStock" :min="0" :step="1" />
            </el-form-item>
            <el-form-item label="状态">
              <el-select v-model="siteTypeForm.status">
                <el-option label="上架" value="active" />
                <el-option label="下架" value="inactive" />
              </el-select>
            </el-form-item>
            <div class="drawer-actions">
              <el-button type="primary" :disabled="!canManageResources" :loading="activeSiteTypeId === selectedSiteType.id" @click="saveSiteType">
                保存营位
              </el-button>
            </div>
          </el-form>

          <el-form v-if="selectedSiteType" label-position="top" class="site-type-form">
            <h3>日历价 / 库存日历</h3>
            <div class="form-grid">
              <el-form-item label="开始日期">
                <el-input v-model="calendarForm.startDate" placeholder="2026-06-01" />
              </el-form-item>
              <el-form-item label="结束日期">
                <el-input v-model="calendarForm.endDate" placeholder="2026-06-30" />
              </el-form-item>
            </div>
            <el-form-item label="日历行">
              <el-input v-model="calendarForm.rowsText" type="textarea" :rows="6" placeholder="日期|价格|库存|available/closed|备注" />
            </el-form-item>
            <div class="drawer-actions">
              <el-button :disabled="!canManageResources" :loading="activeCalendarSiteTypeId === selectedSiteType.id" @click="loadCalendar">加载日历</el-button>
              <el-button type="primary" :disabled="!canManageResources" :loading="activeCalendarSiteTypeId === selectedSiteType.id" @click="saveCalendar">保存日历价库存</el-button>
            </div>
          </el-form>
        </section>
      </div>
    </el-drawer>

    <el-drawer v-model="createVisible" size="520px" title="新增营地">
      <el-form label-position="top" class="edit-form">
        <el-form-item label="营地名称"><el-input v-model="createForm.name" /></el-form-item>
        <el-form-item label="营地类型"><el-input v-model="createForm.type" placeholder="房车营地" /></el-form-item>
        <el-form-item label="地址"><el-input v-model="createForm.address" /></el-form-item>
        <div class="form-grid"><el-form-item label="纬度"><el-input-number v-model="createForm.latitude" :min="-90" :max="90" :precision="6" /></el-form-item><el-form-item label="经度"><el-input-number v-model="createForm.longitude" :min="-180" :max="180" :precision="6" /></el-form-item></div>
        <el-form-item label="封面图片"><el-input v-model="createForm.coverImage" placeholder="https://..." /></el-form-item>
        <el-form-item label="起价"><el-input-number v-model="createForm.minPrice" :min="0" :precision="2" /></el-form-item>
        <el-form-item label="描述"><el-input v-model="createForm.description" type="textarea" :rows="4" /></el-form-item>
        <el-form-item label="状态"><el-select v-model="createForm.status"><el-option label="下架" value="inactive" /><el-option label="上架" value="active" /></el-select></el-form-item>
        <div class="drawer-actions"><el-button @click="createVisible = false">取消</el-button><el-button type="primary" :loading="creatingCampsite" @click="saveNewCampsite">保存营地</el-button></div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElDrawer,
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
  addAdminCampsiteImage,
  uploadAdminCampsiteImage,
  createAdminCampsite,
  deleteAdminCampsiteImage,
  fetchAdminCampsiteDetail,
  fetchAdminCampsiteSiteCalendar,
  fetchAdminCampsites,
  reorderAdminCampsiteImages,
  updateAdminCampsiteSiteCalendar,
  updateAdminCampsiteProfile,
  updateAdminCampsiteSiteType
} from '@/api/campsite'
import type { AdminCampsiteDetailPayload, AdminCampsiteRecord, AdminCampsiteSiteTypeRecord } from '@/api/types/campsites'
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'
import { listCommissionFeeRules, saveCommissionFeeRule as saveCommissionFeeRuleApi, type CommissionFeeRule } from '@/api/commission'
import {
  buildCampsiteCalendarLoadPlan,
  buildCampsiteCalendarSavePlan,
  buildCampsiteImageAddPlan,
  buildCampsiteImageDeletePlan,
  buildCampsiteImageOrderPlan,
  buildCampsiteProfileUpdatePlan,
  buildCampsiteSiteTypeUpdatePlan,
  createCampsiteCalendarEditorForm,
  createCampsiteImageForm,
  createCampsiteResourceForm,
  createCampsiteSiteTypeForm,
  evaluateCampsiteResourcesLoad,
  getSupplierSummaryLabel,
  normalizeCampsiteDetailPayload,
  normalizeCampsiteResourceFilter,
  normalizeCampsiteResourceListPayload,
  normalizeCampsiteSiteTypePayload,
  RESOURCE_SUPPLIER_TYPE_OPTIONS
} from '../campsite-resources-page-logic'

const authStore = useAuthStore()
const router = useRouter()
const resources = ref<AdminCampsiteRecord[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const detailVisible = ref(false)
const createVisible = ref(false)
const creatingCampsite = ref(false)
const activeCampsiteId = ref('')
const activeSiteTypeId = ref('')
const activeImageKey = ref('')
const activeCalendarSiteTypeId = ref('')
const selectedCampsite = ref<AdminCampsiteDetailPayload | null>(null)
const selectedSiteType = ref<AdminCampsiteSiteTypeRecord | null>(null)
const resourceForm = ref(createCampsiteResourceForm(null))
const createForm = ref({ name: '', type: '房车营地', address: '', latitude: 0, longitude: 0, coverImage: '', minPrice: 0, description: '', status: 'inactive' as 'active' | 'inactive' })
const siteTypeForm = ref(createCampsiteSiteTypeForm(null))
const imageForm = ref(createCampsiteImageForm())
const calendarForm = ref(createCampsiteCalendarEditorForm([]))
const canManageResources = authStore.hasPermission('campsite.resources.manage')
const commissionEnabled = import.meta.env.VITE_COMMISSION_MANAGEMENT_ENABLED === 'true'
const commissionRuleSaving = ref(false)
const commissionRuleError = ref('')
const commissionFeeRules = ref<Array<CommissionFeeRule & { label: string }>>([])
const campsiteFeeLabels: Record<string, string> = { site_fee: '营位费', cleaning_fee: '整理服务费', insurance_fee: '保险费', services_fee: '附加服务费' }

function openCreateCampsite() {
  createForm.value = { name: '', type: '房车营地', address: '', latitude: 0, longitude: 0, coverImage: '', minPrice: 0, description: '', status: 'inactive' }
  createVisible.value = true
}

async function saveNewCampsite() {
  if (creatingCampsite.value) return
  const form = createForm.value
  if (!form.name.trim() || !form.type.trim() || !form.address.trim() || !form.coverImage.trim() || !form.description.trim()) {
    ElMessage.warning('请填写营地名称、类型、地址、封面和描述')
    return
  }
  creatingCampsite.value = true
  try {
    await createAdminCampsite({ ...form, name: form.name.trim(), type: form.type.trim(), address: form.address.trim(), coverImage: form.coverImage.trim(), description: form.description.trim() })
    ElMessage.success('营地已创建，请继续配置营位')
    createVisible.value = false
    await loadResources()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地创建失败'
  } finally {
    creatingCampsite.value = false
  }
}

function showPlanMessage(plan: { status: string; message?: string }) {
  if (plan.status === 'forbidden' || plan.status === 'invalid') {
    ElMessage.warning(plan.message || '当前操作不可执行')
  }
}

async function loadResources() {
  if (evaluateCampsiteResourcesLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCampsites({
      status: normalizeCampsiteResourceFilter(statusFilter.value),
      keyword: keyword.value
    })
    resources.value = normalizeCampsiteResourceListPayload(payload)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地资源加载失败'
  } finally {
    loading.value = false
  }
}

async function loadDetail(campsite: AdminCampsiteRecord) {
  activeCampsiteId.value = campsite.id
  errorMessage.value = ''
  try {
    const detail = normalizeCampsiteDetailPayload(await fetchAdminCampsiteDetail(campsite.id))
    selectedCampsite.value = detail
    resourceForm.value = createCampsiteResourceForm(detail)
    selectedSiteType.value = detail.siteTypes[0] ?? null
    siteTypeForm.value = createCampsiteSiteTypeForm(selectedSiteType.value)
    imageForm.value = createCampsiteImageForm()
    calendarForm.value = createCampsiteCalendarEditorForm([])
    commissionRuleError.value = ''
    commissionFeeRules.value = commissionEnabled ? Object.entries(campsiteFeeLabels).map(([feeType, label]) => ({ id: '', resourceType: 'campsite', resourceId: detail.id, feeType, excludeFromCommission: false, version: 0, status: 'active', label })) : []
    if (commissionEnabled) {
      try {
        const savedRules = await listCommissionFeeRules('campsite', detail.id)
        commissionFeeRules.value = commissionFeeRules.value.map(rule => ({ ...rule, ...(savedRules.find(item => item.feeType === rule.feeType) ?? {}) }))
      } catch (error) {
        commissionRuleError.value = error instanceof Error ? error.message : '分润收费项规则加载失败'
      }
    }
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地详情加载失败'
  } finally {
    activeCampsiteId.value = ''
  }
}

async function saveCommissionFeeRule(rule: CommissionFeeRule & { label: string }) {
  if (!selectedCampsite.value || commissionRuleSaving.value) return
  commissionRuleSaving.value = true
  commissionRuleError.value = ''
  try {
    const saved = await saveCommissionFeeRuleApi({ resourceType: 'campsite', resourceId: selectedCampsite.value.id, feeType: rule.feeType, excludeFromCommission: rule.excludeFromCommission, ...(rule.version ? { expectedVersion: rule.version } : {}) })
    Object.assign(rule, saved)
  } catch (error) {
    commissionRuleError.value = error instanceof Error ? error.message : '分润收费项规则保存失败'
  } finally {
    commissionRuleSaving.value = false
  }
}

async function saveProfile() {
  const plan = buildCampsiteProfileUpdatePlan({
    activeCampsiteId: activeCampsiteId.value,
    campsiteId: selectedCampsite.value?.id,
    form: resourceForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeCampsiteId.value = plan.campsiteId
  errorMessage.value = ''
  try {
    const updated = normalizeCampsiteDetailPayload(await updateAdminCampsiteProfile(plan.payload))
    selectedCampsite.value = updated
    resourceForm.value = createCampsiteResourceForm(updated)
    ElMessage.success('营地配置已保存')
    await loadResources()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地配置保存失败'
  } finally {
    activeCampsiteId.value = ''
  }
}

function editSiteType(siteType: AdminCampsiteSiteTypeRecord) {
  const normalized = normalizeCampsiteSiteTypePayload(siteType)
  selectedSiteType.value = normalized
  siteTypeForm.value = createCampsiteSiteTypeForm(normalized)
  calendarForm.value = createCampsiteCalendarEditorForm([])
}

async function saveSiteType() {
  const plan = buildCampsiteSiteTypeUpdatePlan({
    activeSiteTypeId: activeSiteTypeId.value,
    siteTypeId: selectedSiteType.value?.id,
    form: siteTypeForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeSiteTypeId.value = plan.siteTypeId
  errorMessage.value = ''
  try {
    const updated = normalizeCampsiteDetailPayload(await updateAdminCampsiteSiteType(plan.payload))
    selectedCampsite.value = updated
    selectedSiteType.value = updated.siteTypes.find((item) => item.id === plan.siteTypeId) ?? null
    siteTypeForm.value = createCampsiteSiteTypeForm(selectedSiteType.value)
    ElMessage.success('营位配置已保存')
    await loadResources()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营位配置保存失败'
  } finally {
    activeSiteTypeId.value = ''
  }
}

async function addImage() {
  const plan = buildCampsiteImageAddPlan({
    activeImageKey: activeImageKey.value,
    campsiteId: selectedCampsite.value?.id,
    form: imageForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeImageKey.value = `${plan.campsiteId}:add`
  errorMessage.value = ''
  try {
    const updated = normalizeCampsiteDetailPayload(await addAdminCampsiteImage(plan.payload))
    selectedCampsite.value = updated
    imageForm.value = createCampsiteImageForm()
    ElMessage.success('营地图片已新增，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地图片新增失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function uploadImage(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const campsite = selectedCampsite.value
  if (!file || !campsite) return
  activeImageKey.value = `${campsite.id}:upload`
  errorMessage.value = ''
  try {
    const payload = await uploadAdminCampsiteImage(campsite.id, file)
    selectedCampsite.value = normalizeCampsiteDetailPayload(payload.campsite)
    ElMessage.success('图片已上传并归档到营地目录')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地图片上传失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function moveImage(imageUrl: string, offset: number) {
  const images = [...(selectedCampsite.value?.images ?? [])]
  const index = images.indexOf(imageUrl)
  const targetIndex = index + offset
  if (index < 0 || targetIndex < 0 || targetIndex >= images.length) {
    return
  }
  const [item] = images.splice(index, 1)
  images.splice(targetIndex, 0, item)
  const plan = buildCampsiteImageOrderPlan({
    activeImageKey: activeImageKey.value,
    campsiteId: selectedCampsite.value?.id,
    images,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeImageKey.value = `${plan.campsiteId}:order`
  errorMessage.value = ''
  try {
    selectedCampsite.value = normalizeCampsiteDetailPayload(await reorderAdminCampsiteImages(plan.payload))
    ElMessage.success('营地图片排序已保存，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地图片排序失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function deleteImage(imageUrl: string) {
  const plan = buildCampsiteImageDeletePlan({
    activeImageKey: activeImageKey.value,
    campsiteId: selectedCampsite.value?.id,
    imageUrl,
    coverImage: selectedCampsite.value?.coverImage,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeImageKey.value = `${plan.campsiteId}:${plan.imageUrl}`
  errorMessage.value = ''
  try {
    selectedCampsite.value = normalizeCampsiteDetailPayload(await deleteAdminCampsiteImage(plan.payload))
    ElMessage.success('营地图片已删除，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地图片删除失败'
  } finally {
    activeImageKey.value = ''
  }
}

async function loadCalendar() {
  const plan = buildCampsiteCalendarLoadPlan({
    activeCalendarSiteTypeId: activeCalendarSiteTypeId.value,
    siteTypeId: selectedSiteType.value?.id,
    form: calendarForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeCalendarSiteTypeId.value = plan.siteTypeId
  errorMessage.value = ''
  try {
    const payload = await fetchAdminCampsiteSiteCalendar(plan.payload)
    calendarForm.value = createCampsiteCalendarEditorForm(payload.items, calendarForm.value)
    ElMessage.success('营地日历价库存已加载')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地日历价库存加载失败'
  } finally {
    activeCalendarSiteTypeId.value = ''
  }
}

async function saveCalendar() {
  const plan = buildCampsiteCalendarSavePlan({
    activeCalendarSiteTypeId: activeCalendarSiteTypeId.value,
    siteTypeId: selectedSiteType.value?.id,
    form: calendarForm.value,
    permissionSet: authStore.permissionSet
  })
  if (plan.status !== 'ready') {
    showPlanMessage(plan)
    return
  }

  activeCalendarSiteTypeId.value = plan.siteTypeId
  errorMessage.value = ''
  try {
    const payload = await updateAdminCampsiteSiteCalendar(plan.payload)
    calendarForm.value = createCampsiteCalendarEditorForm(payload.items, calendarForm.value)
    ElMessage.success('营地日历价库存已保存，操作已记录审计')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地日历价库存保存失败'
  } finally {
    activeCalendarSiteTypeId.value = ''
  }
}

onMounted(loadResources)
</script>

<style scoped>
.page,
.toolbar,
.drawer-body,
.edit-form,
.site-types,
.site-type-form {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: 240px 140px auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2,
.site-types h3 {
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
</style>
