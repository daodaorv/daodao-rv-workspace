<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">特惠租车中心</p>
        <h2>特惠套餐配置</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="线路 / 车辆 / 门店 / 编号" @keyup.enter="loadSpecialOffers" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadSpecialOffers">
          <el-option label="全部状态" value="all" />
          <el-option label="启用" value="active" />
          <el-option label="停用" value="inactive" />
        </el-select>
        <el-button type="primary" @click="openCreateEditor">新增套餐</el-button>
        <el-button @click="loadSpecialOffers">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert type="info" :closable="false" title="特惠套餐只维护套餐基础价；保险、服务费和异地还车等客户增值费用统一在增值费用中心维护。">
      <template #default>
        <el-button link type="primary" @click="router.push('/value-fees')">进入增值费用中心</el-button>
      </template>
    </el-alert>

    <el-table v-loading="loading" :data="specialOffers" row-key="id" border empty-text="暂无特惠套餐数据">
      <el-table-column label="套餐 / 线路" min-width="240">
        <template #default="{ row }">
          <strong>{{ row.route.from }} → {{ row.route.to }}</strong>
          <small class="muted">{{ row.routeKey }} · {{ row.id }}</small>
        </template>
      </el-table-column>
      <el-table-column label="车辆 / 门店" min-width="260">
        <template #default="{ row }">
          <strong>{{ row.vehicle.name }}</strong>
          <small class="muted">取车 {{ row.pickupStore.name }} · 还车 {{ row.returnStore.name }}</small>
        </template>
      </el-table-column>
      <el-table-column label="价格" min-width="140">
        <template #default="{ row }">
          ￥{{ row.packagePrice }}
          <small class="muted">原价 ￥{{ row.originalPrice }}</small>
        </template>
      </el-table-column>
      <el-table-column label="库存" min-width="140">
        <template #default="{ row }">
          {{ row.remainingQuota }} / {{ row.totalQuota }}
          <small class="muted">已售 {{ row.bookedCount }}</small>
        </template>
      </el-table-column>
      <el-table-column label="可售日期" min-width="170">
        <template #default="{ row }">
          {{ row.availableTimeRange.start }} - {{ row.availableTimeRange.end }}
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <span class="tag-list">
            <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
          </span>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="220">
        <template #default="{ row }">
          <el-button link type="primary" @click="showDetail(row)">详情</el-button>
          <el-button link type="primary" @click="openEditor(row)">编辑</el-button>
          <el-button
            link
            :loading="activeOfferId === row.id"
            @click="handleActiveToggle(row)"
          >
            {{ row.active ? '停用' : '启用' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" size="560px" title="特惠套餐详情">
      <pre class="detail-json">{{ selectedOfferDetailJson }}</pre>
    </el-drawer>

    <el-drawer v-model="editorVisible" size="880px" :title="editingOfferId ? '编辑特惠套餐' : '新增特惠套餐'">
      <el-form label-width="110px" class="editor-form">
        <div class="editor-grid">
          <el-form-item label="线路编码">
            <el-input v-model="draft.routeKey" />
          </el-form-item>
          <el-form-item label="出发城市">
            <el-input v-model="draft.routeFrom" />
          </el-form-item>
          <el-form-item label="到达城市">
            <el-input v-model="draft.routeTo" />
          </el-form-item>
          <el-form-item label="关联车辆">
            <VehicleLibrarySelect v-model="draft.vehicleId" @change="vehicle => { if (vehicle) draft.pickupStoreId = vehicle.storeId }" />
          </el-form-item>
          <el-form-item label="取车门店">
            <el-select v-model="draft.pickupStoreId" filterable placeholder="选择门店">
              <el-option v-for="store in storeOptions" :key="store.id" :label="store.label" :value="store.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="还车门店">
            <el-select v-model="draft.returnStoreId" filterable placeholder="选择门店">
              <el-option v-for="store in storeOptions" :key="store.id" :label="store.label" :value="store.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="套餐价">
            <el-input-number v-model="draft.packagePrice" :min="0" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="原价">
            <el-input-number v-model="draft.originalPrice" :min="0" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="租期天数">
            <el-input-number v-model="draft.rentalDays" :min="1" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="总库存">
            <el-input-number v-model="draft.totalQuota" :min="0" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="可售开始">
            <el-date-picker v-model="draft.availableStartDate" value-format="YYYY-MM-DD" format="YYYY-MM-DD" type="date" />
          </el-form-item>
          <el-form-item label="可售结束">
            <el-date-picker v-model="draft.availableEndDate" value-format="YYYY-MM-DD" format="YYYY-MM-DD" type="date" />
          </el-form-item>
          <el-form-item label="状态">
            <el-switch v-model="draft.active" />
          </el-form-item>
          <el-form-item label="排序">
            <el-input-number v-model="draft.sort" :min="0" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item class="full-span" label="套餐公告">
            <el-input v-model="draft.announcement" :rows="3" type="textarea" />
          </el-form-item>
          <el-form-item class="full-span" label="套餐包含">
            <el-input
              v-model="draft.packageIncludesText"
              :rows="4"
              placeholder="每行一条，格式：名称 | 说明"
              type="textarea"
            />
          </el-form-item>
          <el-form-item class="full-span" label="预订须知">
            <el-input
              v-model="draft.bookingNoticesText"
              :rows="4"
              placeholder="每行一条说明"
              type="textarea"
            />
          </el-form-item>
          <el-form-item class="full-span" label="退款规则">
            <el-input
              v-model="draft.cancellationPolicyText"
              :rows="4"
              placeholder="每行一条，格式：条件 | 结果"
              type="textarea"
            />
          </el-form-item>
          <el-form-item v-if="editingOfferId" class="full-span" label="套餐媒体">
            <input ref="mediaFileInput" class="hidden-file-input" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" @change="handleSpecialOfferFile" />
            <el-button :loading="mediaUploading" @click="mediaFileInput?.click()">上传封面或相册媒体</el-button>
            <span class="muted">上传后会按特惠套餐 ID 归档并创建业务引用。</span>
            <div v-if="uploadedMediaAssetIds.length" class="muted">本次上传资产：{{ uploadedMediaAssetIds.join('、') }}</div>
          </el-form-item>
        </div>

        <div class="drawer-actions">
          <el-button @click="editorVisible = false">取消</el-button>
          <el-button type="primary" :loading="activeOfferId === editingOfferId" @click="saveSpecialOffer">
            保存配置
          </el-button>
        </div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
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
import { loadSpecialOfferLookups } from '../special-offer-lookups'
import { createAdminSpecialOffer, fetchAdminSpecialOfferDetail, fetchAdminSpecialOffers, updateAdminSpecialOffer, uploadAdminSpecialOfferAsset } from '@/api/special-offers'
import type { AdminSpecialOfferRecord } from '@/api/types/special-offers'
import type { AdminVehicleRecord } from '@/api/types/vehicles'
import type { StoreItem } from '@/api/types/stores'
import type { EditableAdminSpecialOfferDraft } from '../special-offer-page-logic'
import {
  buildAdminSpecialOfferUpdatePlan,
  createEditableAdminSpecialOfferDraft,
  evaluateAdminSpecialOfferLoad,
  normalizeAdminSpecialOfferListPayload,
  normalizeAdminSpecialOfferStatusFilter
} from '../special-offer-page-logic'

const specialOffers = ref<AdminSpecialOfferRecord[]>([])
const vehicles = ref<AdminVehicleRecord[]>([])
const stores = ref<StoreItem[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const router = useRouter()
const errorMessage = ref('')
const activeOfferId = ref('')
const editingOfferId = ref('')
const editorVisible = ref(false)
const detailVisible = ref(false)
const selectedOfferDetailJson = ref('')
const mediaFileInput = ref<HTMLInputElement | null>(null)
const mediaUploading = ref(false)
const uploadedMediaAssetIds = ref<string[]>([])

const draft = ref<EditableAdminSpecialOfferDraft>(createEmptyDraft())

function createEmptyDraft(): EditableAdminSpecialOfferDraft {
  return {
    routeKey: '',
    routeFrom: '',
    routeTo: '',
    vehicleId: '',
    pickupStoreId: '',
    returnStoreId: '',
    packagePrice: 0,
    originalPrice: 0,
    rentalDays: 1,
    totalQuota: 0,
    availableStartDate: '',
    availableEndDate: '',
    announcement: '',
    packageIncludesText: '',
    bookingNoticesText: '',
    cancellationPolicyText: '',
    active: true,
    sort: 0
  }
}

const storeOptions = computed(() =>
  stores.value.map((store) => ({
    id: store.id,
    label: `${store.cityName ? `${store.cityName} · ` : ''}${store.name}`
  }))
)

async function loadLookups() {
  try {
    const lookups = await loadSpecialOfferLookups()
    vehicles.value = lookups.vehicles
    stores.value = lookups.stores
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆或门店选项加载失败'
  }
}

async function loadSpecialOffers() {
  if (evaluateAdminSpecialOfferLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminSpecialOffers({
      keyword: keyword.value,
      status: normalizeAdminSpecialOfferStatusFilter(statusFilter.value),
      page: 1,
      pageSize: 20
    })

    const normalized = normalizeAdminSpecialOfferListPayload(payload, {
      current: 1,
      pageSize: 20,
      total: 0,
      pages: 0
    })

    specialOffers.value = normalized.offers
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '特惠套餐数据加载失败'
  } finally {
    loading.value = false
  }
}

async function showDetail(offer: AdminSpecialOfferRecord) {
  try {
    const detail = await fetchAdminSpecialOfferDetail(offer.id)
    selectedOfferDetailJson.value = JSON.stringify(detail, null, 2)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '特惠套餐详情加载失败'
  }
}

function openEditor(offer: AdminSpecialOfferRecord) {
  editingOfferId.value = offer.id
  draft.value = createEditableAdminSpecialOfferDraft(offer)
  uploadedMediaAssetIds.value = []
  editorVisible.value = true
}

function openCreateEditor() {
  editingOfferId.value = ''
  draft.value = createEmptyDraft()
  uploadedMediaAssetIds.value = []
  editorVisible.value = true
}

async function handleActiveToggle(offer: AdminSpecialOfferRecord) {
  if (activeOfferId.value) {
    return
  }

  activeOfferId.value = offer.id
  try {
    await updateAdminSpecialOffer(offer.id, {
      active: !offer.active
    })
    ElMessage.success('特惠套餐状态已更新')
    await loadSpecialOffers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '特惠套餐状态更新失败'
  } finally {
    activeOfferId.value = ''
  }
}

async function saveSpecialOffer() {
  const plan = buildAdminSpecialOfferUpdatePlan({
    activeOfferId: activeOfferId.value,
    allowCreate: !editingOfferId.value,
    offerId: editingOfferId.value,
    routeKey: draft.value.routeKey,
    routeFrom: draft.value.routeFrom,
    routeTo: draft.value.routeTo,
    vehicleId: draft.value.vehicleId,
    pickupStoreId: draft.value.pickupStoreId,
    returnStoreId: draft.value.returnStoreId,
    packagePrice: draft.value.packagePrice,
    originalPrice: draft.value.originalPrice,
    rentalDays: draft.value.rentalDays,
    totalQuota: draft.value.totalQuota,
    availableStartDate: draft.value.availableStartDate,
    availableEndDate: draft.value.availableEndDate,
    announcement: draft.value.announcement,
    packageIncludesText: draft.value.packageIncludesText,
    bookingNoticesText: draft.value.bookingNoticesText,
    cancellationPolicyText: draft.value.cancellationPolicyText,
    active: draft.value.active,
    sort: draft.value.sort
  })

  if (plan.status === 'busy') {
    return
  }
  if (plan.status === 'invalid') {
    ElMessage.warning(plan.message)
    return
  }

  activeOfferId.value = plan.offerId
  try {
    if (!plan.offerId) {
      await createAdminSpecialOffer(plan.payload)
    } else {
      await updateAdminSpecialOffer(plan.offerId, plan.payload)
    }
    ElMessage.success('特惠套餐配置已保存')
    editorVisible.value = false
    editingOfferId.value = ''
    await loadSpecialOffers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '特惠套餐配置保存失败'
  } finally {
    activeOfferId.value = ''
  }
}

async function handleSpecialOfferFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !editingOfferId.value || mediaUploading.value) return
  mediaUploading.value = true
  try {
    const uploaded = await uploadAdminSpecialOfferAsset(editingOfferId.value, file)
    uploadedMediaAssetIds.value.push(uploaded.assetId)
    ElMessage.success('特惠媒体上传成功')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '特惠媒体上传失败'
  } finally {
    mediaUploading.value = false
  }
}

onMounted(async () => {
  await Promise.all([loadLookups(), loadSpecialOffers()])
})
</script>

<style scoped>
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
  grid-template-columns: 280px 140px auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
}

.muted {
  display: block;
  color: rgba(22, 33, 47, 0.6);
}

.tag-list {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.detail-json {
  white-space: pre-wrap;
  word-break: break-word;
}

.editor-form {
  display: grid;
  gap: 16px;
}

.editor-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.editor-grid :deep(.el-form-item) {
  margin-bottom: 0;
}

.full-span {
  grid-column: 1 / -1;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.hidden-file-input {
  display: none;
}
</style>
