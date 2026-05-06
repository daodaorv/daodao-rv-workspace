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
        <el-button type="primary" @click="loadResources">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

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
          <div class="drawer-actions">
            <el-button @click="detailVisible = false">关闭</el-button>
            <el-button type="primary" :loading="activeCampsiteId === selectedCampsite.id" @click="saveProfile">
              保存营地
            </el-button>
          </div>
        </el-form>

        <section class="site-types">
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
              <el-button type="primary" :loading="activeSiteTypeId === selectedSiteType.id" @click="saveSiteType">
                保存营位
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
  fetchAdminCampsiteDetail,
  fetchAdminCampsites,
  updateAdminCampsiteProfile,
  updateAdminCampsiteSiteType
} from '@/api/campsite'
import type { AdminCampsiteDetailPayload, AdminCampsiteRecord, AdminCampsiteSiteTypeRecord } from '@/api/types'
import {
  buildCampsiteProfileUpdatePlan,
  buildCampsiteSiteTypeUpdatePlan,
  createCampsiteResourceForm,
  createCampsiteSiteTypeForm,
  evaluateCampsiteResourcesLoad,
  normalizeCampsiteDetailPayload,
  normalizeCampsiteResourceFilter,
  normalizeCampsiteResourceListPayload,
  normalizeCampsiteSiteTypePayload
} from '../campsite-resources-page-logic'

const resources = ref<AdminCampsiteRecord[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const detailVisible = ref(false)
const activeCampsiteId = ref('')
const activeSiteTypeId = ref('')
const selectedCampsite = ref<AdminCampsiteDetailPayload | null>(null)
const selectedSiteType = ref<AdminCampsiteSiteTypeRecord | null>(null)
const resourceForm = ref(createCampsiteResourceForm(null))
const siteTypeForm = ref(createCampsiteSiteTypeForm(null))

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
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '营地详情加载失败'
  } finally {
    activeCampsiteId.value = ''
  }
}

async function saveProfile() {
  const plan = buildCampsiteProfileUpdatePlan({
    activeCampsiteId: activeCampsiteId.value,
    campsiteId: selectedCampsite.value?.id,
    form: resourceForm.value
  })
  if (plan.status !== 'ready') {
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
}

async function saveSiteType() {
  const plan = buildCampsiteSiteTypeUpdatePlan({
    activeSiteTypeId: activeSiteTypeId.value,
    siteTypeId: selectedSiteType.value?.id,
    form: siteTypeForm.value
  })
  if (plan.status !== 'ready') {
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
</style>
