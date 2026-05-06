<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">旅游资源</p>
        <h2>路线与团期配置</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="路线 / 目的地" @keyup.enter="loadResources" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadResources">
          <el-option label="全部状态" value="all" />
          <el-option label="上架" value="active" />
          <el-option label="下架" value="inactive" />
        </el-select>
        <el-button type="primary" @click="loadResources">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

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

    <el-drawer v-model="detailVisible" size="720px" title="旅游路线配置">
      <div v-if="selectedTour" class="drawer-body">
        <el-form label-position="top" class="edit-form">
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
          <div class="drawer-actions">
            <el-button @click="detailVisible = false">关闭</el-button>
            <el-button type="primary" :loading="activeTourId === selectedTour.id" @click="saveProfile">
              保存路线
            </el-button>
          </div>
        </el-form>

        <section class="batches">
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
              <el-button type="primary" :loading="activeBatchId === selectedBatch.id" @click="saveBatch">
                保存团期
              </el-button>
            </div>
          </el-form>
        </section>
      </div>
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
  fetchAdminTourDetail,
  fetchAdminTours,
  updateAdminTourBatch,
  updateAdminTourProfile
} from '@/api/tour'
import type { AdminTourBatchRecord, AdminTourDetailPayload, AdminTourRecord } from '@/api/types'
import { formatAmount } from '@/modules/orders/order-utils'
import {
  buildTourBatchUpdatePlan,
  buildTourProfileUpdatePlan,
  createTourBatchForm,
  createTourResourceForm,
  evaluateTourResourcesLoad,
  normalizeTourBatchPayload,
  normalizeTourDetailPayload,
  normalizeTourResourceFilter,
  normalizeTourResourceListPayload
} from '../tour-resources-page-logic'

const resources = ref<AdminTourRecord[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const detailVisible = ref(false)
const activeTourId = ref('')
const activeBatchId = ref('')
const selectedTour = ref<AdminTourDetailPayload | null>(null)
const selectedBatch = ref<AdminTourBatchRecord | null>(null)
const resourceForm = ref(createTourResourceForm(null))
const batchForm = ref(createTourBatchForm(null))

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
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '旅游详情加载失败'
  } finally {
    activeTourId.value = ''
  }
}

async function saveProfile() {
  const plan = buildTourProfileUpdatePlan({
    activeTourId: activeTourId.value,
    tourId: selectedTour.value?.id,
    form: resourceForm.value
  })
  if (plan.status !== 'ready') {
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
}

async function saveBatch() {
  const plan = buildTourBatchUpdatePlan({
    activeBatchId: activeBatchId.value,
    batchId: selectedBatch.value?.id,
    currentPeople: selectedBatch.value?.currentPeople,
    form: batchForm.value
  })
  if (plan.status !== 'ready') {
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

@media (max-width: 720px) {
  .toolbar,
  .toolbar__actions,
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
