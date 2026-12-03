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
    <el-alert class="resource-scope" type="info" :closable="false" title="此处仅维护旅行产品、价格、图片和团期；营地预订资源与旅行产品完全独立。" />

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-dialog class="create-dialog" v-model="createVisible" title="新增旅游产品" width="620px">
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

    <el-drawer v-model="detailVisible" size="min(720px, 100%)" title="旅游路线配置">
      <div v-if="selectedTour" class="drawer-body">
        <el-form
          label-position="top"
          class="edit-form drawer-panel"
          @focusin="editingSection = 'profile'"
          @pointerdown="editingSection = 'profile'"
        >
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
          <div class="drawer-actions">
            <el-button @click="detailVisible = false">关闭</el-button>
            <el-button type="primary" :plain="editingSection !== 'profile'" :loading="activeTourId === selectedTour.id" @click="saveProfile">
              保存路线
            </el-button>
          </div>
        </el-form>


        <section class="batches">
          <el-alert type="info" :closable="false" title="图片、团期日历价库存、路线保存会写入后台审计日志，可在系统审计中按 tour 模块追踪。" />
          <h3>图片管理</h3>
          <el-form
            label-position="top"
            class="batch-form drawer-panel"
            @focusin="editingSection = 'images'"
            @pointerdown="editingSection = 'images'"
          >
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
              <el-button type="primary" :plain="editingSection !== 'images'" :disabled="!canManageResources" :loading="activeImageKey === `${selectedTour.id}:add`" @click="addImage">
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

          <el-form
            v-if="selectedBatch"
            label-position="top"
            class="batch-form drawer-panel"
            @focusin="editingSection = 'batch'"
            @pointerdown="editingSection = 'batch'"
          >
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
              <el-button type="primary" :plain="editingSection !== 'batch'" :disabled="!canManageResources" :loading="activeBatchId === selectedBatch.id" @click="saveBatch">
                保存团期
              </el-button>
            </div>
          </el-form>

          <el-form
            v-if="selectedBatch"
            label-position="top"
            class="batch-form drawer-panel"
            @focusin="editingSection = 'calendar'"
            @pointerdown="editingSection = 'calendar'"
          >
            <h3>日历价 / 库存日历</h3>
            <div class="form-grid">
              <el-form-item label="开始日期">
                <el-date-picker v-model="calendarForm.startDate" type="date" value-format="YYYY-MM-DD" placeholder="选择开始日期" />
              </el-form-item>
              <el-form-item label="结束日期">
                <el-date-picker v-model="calendarForm.endDate" type="date" value-format="YYYY-MM-DD" placeholder="选择结束日期" />
              </el-form-item>
            </div>
            <HolidayRangeHint :start-date="calendarForm.startDate" :end-date="calendarForm.endDate" />
            <el-form-item label="日历行">
              <el-input v-model="calendarForm.rowsText" type="textarea" :rows="6" placeholder="日期|成人价|儿童价|库存|available/closed|备注" />
            </el-form-item>
            <div class="drawer-actions">
              <el-button :disabled="!canManageResources" :loading="activeCalendarBatchId === selectedBatch.id" @click="loadCalendar">加载日历</el-button>
              <el-button type="primary" :plain="editingSection !== 'calendar'" :disabled="!canManageResources" :loading="activeCalendarBatchId === selectedBatch.id" @click="saveCalendar">保存日历价库存</el-button>
            </div>
          </el-form>
        </section>
      </div>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import HolidayRangeHint from '@/components/HolidayRangeHint.vue'
import { useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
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
  reorderAdminTourImages,
  updateAdminTourBatch,
  updateAdminTourBatchCalendar,
  updateAdminTourProfile,
  createAdminTour
} from '@/api/tour'
import type { AdminTourBatchRecord, AdminTourDetailPayload, AdminTourRecord } from '@/api/types/tours'
import { useAuthStore } from '@/stores/auth'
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
  normalizeTourBatchPayload,
  normalizeTourDetailPayload,
  normalizeTourResourceFilter,
  normalizeTourResourceListPayload
} from '../tour-resources-page-logic'

const authStore = useAuthStore()
const router = useRouter()
const resources = ref<AdminTourRecord[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const detailVisible = ref(false)
const editingSection = ref<'profile' | 'images' | 'batch' | 'calendar'>('profile')
const activeTourId = ref('')
const activeBatchId = ref('')
const activeImageKey = ref('')
const activeCalendarBatchId = ref('')
const selectedTour = ref<AdminTourDetailPayload | null>(null)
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
    mediaAssets.value = (await listMediaAssets({ kind: 'media-library', page: 1, pageSize: 50 })).items.filter(item => item.mimeType.startsWith('image/'))
    editingSection.value = 'profile'
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游详情加载失败'
  } finally {
    activeTourId.value = ''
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
  editingSection.value = 'batch'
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
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: end;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.toolbar__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.create-dialog {
  --el-dialog-border-radius: var(--dd-radius);
}

.toolbar__actions :deep(.el-input) {
  width: 240px;
  max-width: 100%;
}

.toolbar__actions :deep(.el-select) {
  width: 140px;
  max-width: 100%;
}

.toolbar__actions :deep(.el-button + .el-button),
.drawer-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.toolbar h2 {
  font-size: var(--dd-pc-title);
  line-height: var(--dd-leading-title);
}

.drawer-panel {
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  background: var(--dd-card);
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-link);
  font-size: var(--dd-pc-support);
}

.toolbar h2,
.batches h3 {
  margin: 0;
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.drawer-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.upload-media-button {
  position: relative;
  display: inline-flex;
  align-items: center;
  padding: 8px 14px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius);
  cursor: pointer;
  color: var(--dd-link);
  background: var(--dd-card);
}

.upload-media-button:focus-within {
  outline: 2px solid var(--dd-link);
  outline-offset: 2px;
}
.upload-media-button input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }

@media (max-width: 720px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
