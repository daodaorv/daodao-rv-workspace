<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">特惠租车中心</p>
        <h2>特惠套餐配置</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="线路 / 车辆 / 门店 / 编号" @keyup.enter="loadSpecialOffers(1)" @clear="loadSpecialOffers(1)" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadSpecialOffers(1)">
          <el-option label="全部状态" value="all" />
          <el-option label="启用" value="active" />
          <el-option label="停用" value="inactive" />
        </el-select>
        <el-button type="primary" @click="openCreateEditor">新增套餐</el-button>
        <el-button type="primary" plain @click="loadSpecialOffers()">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />
    <el-alert class="offer-policy" type="info" :closable="false" title="套餐价已含按时归还至指定门店的异地还车费。保险与增选服务沿用普通租赁规则。">
      <template #default>
        <el-button link type="primary" @click="router.push('/value-fees')">进入增值费用中心</el-button>
      </template>
    </el-alert>

    <div class="table-surface">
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
            <small class="muted">取车 {{ row.pickupStore.name }} · 候选还车 {{ formatReturnStores(row) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="价格" align="right" min-width="140">
          <template #default="{ row }">
            ￥{{ row.packagePrice }}
            <small class="muted">原价 ￥{{ row.originalPrice }}</small>
          </template>
        </el-table-column>
        <el-table-column label="活动名额" min-width="140">
          <template #default="{ row }">
            {{ row.remainingQuota }} / {{ row.totalQuota }}
            <small class="muted">已占用 {{ row.bookedCount }}</small>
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
    </div>
    <el-pagination
      v-if="pagination.total > pagination.pageSize"
      :current-page="pagination.current"
      :page-size="pagination.pageSize"
      :total="pagination.total"
      :disabled="loading"
      layout="total, prev, pager, next"
      @current-change="loadSpecialOffers"
    />

    <el-drawer class="direction-b-drawer" v-model="detailVisible" size="560px" title="特惠套餐详情">
      <el-descriptions v-if="selectedOfferDetail" :column="1" border>
        <el-descriptions-item label="线路">{{ selectedOfferDetail.route.from }} → {{ selectedOfferDetail.route.to }}</el-descriptions-item>
        <el-descriptions-item label="指定车辆">{{ selectedOfferDetail.vehicle.name }}</el-descriptions-item>
        <el-descriptions-item label="取车门店">{{ selectedOfferDetail.pickupStore.name }}</el-descriptions-item>
        <el-descriptions-item label="候选还车门店">{{ formatReturnStores(selectedOfferDetail) }}</el-descriptions-item>
        <el-descriptions-item label="固定租期">{{ selectedOfferDetail.rentalDays }} 天</el-descriptions-item>
        <el-descriptions-item label="可售取车日期">{{ selectedOfferDetail.availableTimeRange.start }} 至 {{ selectedOfferDetail.availableTimeRange.end }}</el-descriptions-item>
        <el-descriptions-item label="套餐价">￥{{ selectedOfferDetail.packagePrice }}</el-descriptions-item>
        <el-descriptions-item label="套餐公告">{{ selectedOfferDetail.announcement }}</el-descriptions-item>
        <el-descriptions-item v-if="selectedOfferDetail.packageIncludes.length" label="套餐包含">
          <p v-for="item in selectedOfferDetail.packageIncludes" :key="item.name">{{ item.name }} · {{ item.description }}</p>
        </el-descriptions-item>
        <el-descriptions-item v-if="selectedOfferDetail.bookingNotices.length" label="预订须知">
          <p v-for="notice in selectedOfferDetail.bookingNotices" :key="notice">{{ notice }}</p>
        </el-descriptions-item>
        <el-descriptions-item v-if="selectedOfferDetail.cancellationPolicy.length" label="取消规则">
          <p v-for="rule in selectedOfferDetail.cancellationPolicy" :key="rule.condition">{{ rule.condition }} · {{ rule.result }}</p>
        </el-descriptions-item>
      </el-descriptions>
    </el-drawer>

    <el-drawer class="direction-b-drawer" v-model="editorVisible" size="880px" :title="editingOfferId ? '编辑特惠套餐' : '新增特惠套餐'">
      <el-form label-width="110px" class="editor-form">
        <div class="editor-grid">
          <el-form-item label="线路编码">
            <el-input v-model="draft.routeKey" />
          </el-form-item>
          <el-form-item label="出发城市">
            <el-input v-model="draft.routeFrom" />
          </el-form-item>
          <el-form-item label="目的地文案">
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
          <el-form-item label="候选还车门店">
            <el-select v-model="draft.returnStoreIds" multiple :multiple-limit="50" filterable placeholder="选择一个或多个门店">
              <el-option v-for="store in storeOptions" :key="store.id" :label="store.label" :value="store.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="套餐价">
            <el-input-number v-model="draft.packagePrice" :min="1" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="原价">
            <el-input-number v-model="draft.originalPrice" :min="0" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="租期天数">
            <el-input-number v-model="draft.rentalDays" :min="1" :max="30" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="活动总名额">
            <el-input-number v-model="draft.totalQuota" :min="0" :precision="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="取车日期起">
            <el-date-picker v-model="draft.availableStartDate" value-format="YYYY-MM-DD" format="YYYY-MM-DD" type="date" />
          </el-form-item>
          <el-form-item label="取车日期止">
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
          <el-form-item class="full-span" label="取消与还车">
            <div class="muted">未付款取消或超时会释放车辆档期。付款后用户主动取消扣留套餐费，已付增选收费原路退回。平台原因取消时，已付款项全额原路退回。逾期或错还按普通租赁重算。特惠套餐不支持续租。</div>
          </el-form-item>
          <el-form-item v-if="editingOfferId" class="full-span" label="套餐媒体">
            <input ref="mediaFileInput" class="hidden-file-input" type="file" accept="image/jpeg,image/png,image/webp" @change="handleSpecialOfferFile" />
            <LibraryMediaPicker label="从素材库选择封面" :folder-name="draft.routeKey" folder-domain="special-offers" :owner-id="editingOfferId" :disabled="mediaUploading" :accept="['image/jpeg','image/png','image/webp']" @select="assets => selectOfferMedia(assets[0].id, 'cover')" />
            <LibraryMediaPicker label="从素材库选择相册图片" :folder-name="draft.routeKey" folder-domain="special-offers" :owner-id="editingOfferId" :disabled="mediaUploading" :accept="['image/jpeg','image/png','image/webp']" @select="assets => selectOfferMedia(assets[0].id, 'gallery')" />
            <el-button :loading="mediaUploading" @click="chooseOfferImage('cover')">上传封面</el-button>
            <el-button :loading="mediaUploading" @click="chooseOfferImage('gallery')">上传相册图片</el-button>
          </el-form-item>
        </div>

        <div class="drawer-actions">
          <el-button :disabled="savingOffer || mediaUploading" @click="editorVisible = false">取消</el-button>
          <el-button type="primary" :loading="savingOffer" @click="saveSpecialOffer">
            保存配置
          </el-button>
        </div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import LibraryMediaPicker from '@/shared/components/LibraryMediaPicker.vue'
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDescriptions,
  ElDescriptionsItem,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import { loadSpecialOfferLookups } from '../special-offer-lookups'
import { createAdminSpecialOffer, fetchAdminSpecialOfferDetail, fetchAdminSpecialOffers, updateAdminSpecialOffer, uploadAdminSpecialOfferAsset } from '@/api/special-offers'
import type { AdminSpecialOfferRecord } from '@/api/types/special-offers'
import type { StoreItem } from '@/api/types/stores'
import type { EditableAdminSpecialOfferDraft } from '../special-offer-page-logic'
import {
  buildAdminSpecialOfferUpdatePlan,
  createEditableAdminSpecialOfferDraft,
  evaluateAdminSpecialOfferLoad,
  normalizeAdminSpecialOfferListPayload,
  normalizeAdminSpecialOfferPayload,
  normalizeAdminSpecialOfferStatusFilter
} from '../special-offer-page-logic'

const specialOffers = ref<AdminSpecialOfferRecord[]>([])
const stores = ref<StoreItem[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const router = useRouter()
const errorMessage = ref('')
const activeOfferId = ref('')
const savingOffer = ref(false)
const editingOfferId = ref('')
const editorVisible = ref(false)
const detailVisible = ref(false)
const selectedOfferDetail = ref<AdminSpecialOfferRecord | null>(null)
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const mediaFileInput = ref<HTMLInputElement | null>(null)
const mediaUploading = ref(false)
const mediaPurpose = ref<'cover' | 'gallery'>('cover')

const draft = ref<EditableAdminSpecialOfferDraft>(createEmptyDraft())

function createEmptyDraft(): EditableAdminSpecialOfferDraft {
  return {
    routeKey: '',
    routeFrom: '',
    routeTo: '',
    vehicleId: '',
    pickupStoreId: '',
    returnStoreIds: [],
    packagePrice: 1,
    originalPrice: 1,
    rentalDays: 1,
    totalQuota: 0,
    availableStartDate: '',
    availableEndDate: '',
    announcement: '',
    packageIncludesText: '',
    bookingNoticesText: '',
    active: false,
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
    stores.value = lookups.stores
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆或门店选项加载失败'
  }
}

function formatReturnStores(offer: AdminSpecialOfferRecord) {
  return offer.returnStores.map((store) => store.name).join('、')
}

async function loadSpecialOffers(page = pagination.value.current) {
  if (evaluateAdminSpecialOfferLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminSpecialOffers({
      keyword: keyword.value,
      status: normalizeAdminSpecialOfferStatusFilter(statusFilter.value),
      page,
      pageSize: pagination.value.pageSize
    })

    const normalized = normalizeAdminSpecialOfferListPayload(payload, { ...pagination.value, current: page })

    specialOffers.value = normalized.offers
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '特惠套餐数据加载失败'
  } finally {
    loading.value = false
  }
}

async function showDetail(offer: AdminSpecialOfferRecord) {
  try {
    const detail = await fetchAdminSpecialOfferDetail(offer.id)
    selectedOfferDetail.value = normalizeAdminSpecialOfferPayload(detail)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '特惠套餐详情加载失败'
  }
}

function openEditor(offer: AdminSpecialOfferRecord) {
  editingOfferId.value = offer.id
  draft.value = createEditableAdminSpecialOfferDraft(offer)
  editorVisible.value = true
}

function openCreateEditor() {
  editingOfferId.value = ''
  draft.value = createEmptyDraft()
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
  if (savingOffer.value) return
  const plan = buildAdminSpecialOfferUpdatePlan({
    activeOfferId: activeOfferId.value,
    allowCreate: !editingOfferId.value,
    offerId: editingOfferId.value,
    routeKey: draft.value.routeKey,
    routeFrom: draft.value.routeFrom,
    routeTo: draft.value.routeTo,
    vehicleId: draft.value.vehicleId,
    pickupStoreId: draft.value.pickupStoreId,
    returnStoreIds: draft.value.returnStoreIds,
    packagePrice: draft.value.packagePrice,
    originalPrice: draft.value.originalPrice,
    rentalDays: draft.value.rentalDays,
    totalQuota: draft.value.totalQuota,
    availableStartDate: draft.value.availableStartDate,
    availableEndDate: draft.value.availableEndDate,
    announcement: draft.value.announcement,
    packageIncludesText: draft.value.packageIncludesText,
    bookingNoticesText: draft.value.bookingNoticesText,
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

  savingOffer.value = true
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

function chooseOfferImage(purpose: 'cover' | 'gallery') {
  mediaPurpose.value = purpose
  mediaFileInput.value?.click()
}

async function selectOfferMedia(assetId: string, purpose: 'cover' | 'gallery') {
  if (!editingOfferId.value || mediaUploading.value) return
  mediaUploading.value = true
  try {
    await uploadAdminSpecialOfferAsset(editingOfferId.value, { assetId }, purpose)
    ElMessage.success('套餐图片已保存')
  } catch (reason) { errorMessage.value = reason instanceof Error ? reason.message : '套餐图片保存失败' }
  finally { mediaUploading.value = false }
}

async function handleSpecialOfferFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !editingOfferId.value || mediaUploading.value) return
  mediaUploading.value = true
  try {
    await uploadAdminSpecialOfferAsset(editingOfferId.value, file, mediaPurpose.value)
    ElMessage.success('套餐图片上传成功')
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
  grid-template-columns: minmax(160px, 280px) 140px auto auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: var(--dd-nav);
  font-size: 12px;
}

.toolbar h2 {
  margin: 0;
  font-size: var(--dd-pc-title);
}

.muted {
  display: block;
  color: var(--dd-text-secondary);
}

.tag-list {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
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
.offer-policy {
  --el-alert-bg-color: var(--dd-teal-50);
}

@media (max-width: 960px) {
  .toolbar,
  .toolbar__actions,
  .editor-grid {
    grid-template-columns: 1fr;
  }
}
.page {
  min-width: 0;
}

.table-surface {
  min-width: 0;
  overflow-x: auto;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.table-surface :deep(.el-table),
.direction-b-drawer :deep(.el-table) {
  --el-table-header-bg-color: var(--dd-line-soft);
  --el-table-header-text-color: var(--dd-text-secondary);
  --el-table-border-color: var(--dd-line);
  --el-table-row-hover-bg-color: var(--dd-teal-50);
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
</style>
