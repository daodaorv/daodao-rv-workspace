<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">城市门店</p>
        <h2>门店配置与运营摘要</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="门店 / 地址 / 电话" @keyup.enter="loadStores(1)" />
        <el-select v-model="selectedCityId" placeholder="城市" @change="loadStores(1)">
          <el-option label="全部城市" value="all" />
          <el-option v-for="city in cityCards" :key="city.display.rowKey" :label="city.display.name" :value="city.city.id" />
        </el-select>
        <el-button type="primary" @click="loadStores(1)">刷新</el-button>
        <el-button @click="createCityByPrompt">新增城市</el-button>
        <el-button type="primary" @click="openCreateDrawer">新增门店</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <div class="city-grid">
      <article v-for="city in cityCards" :key="city.display.rowKey" class="city-card">
        <span>{{ city.display.name }}</span>
        <strong>{{ city.display.storeCount }}</strong>
        <small>门店数</small>
      </article>
    </div>

    <el-table v-loading="loading" :data="storeRows" row-key="display.rowKey" border empty-text="暂无门店数据">
      <el-table-column label="门店" min-width="220">
        <template #default="{ row }">
          <strong>{{ row.display.name }}</strong>
          <small class="muted">{{ row.display.address }}</small>
        </template>
      </el-table-column>
      <el-table-column label="城市" min-width="120">
        <template #default="{ row }">{{ row.display.cityName }}</template>
      </el-table-column>
      <el-table-column label="营业信息" min-width="190">
        <template #default="{ row }">
          {{ row.display.businessHours }}
          <small class="muted">{{ row.display.phone }}</small>
        </template>
      </el-table-column>
      <el-table-column label="服务能力" min-width="240">
        <template #default="{ row }">
          <span class="ability-line">{{ row.config.capabilityText }}</span>
          <small class="muted">{{ row.display.facilitiesText }}</small>
        </template>
      </el-table-column>
      <el-table-column label="费用/异店" min-width="260">
        <template #default="{ row }">
          {{ row.config.feeText }}
          <small class="muted">{{ row.config.crossStoreReturnText }}</small>
        </template>
      </el-table-column>
      <el-table-column label="运营摘要" min-width="260">
        <template #default="{ row }">
          车辆 {{ row.display.vehicleCount }} / 取车 {{ row.display.pickupOrderCount }} / 还车 {{ row.display.returnOrderCount }}
          <small class="muted">托管 {{ row.display.hostingApplicationCount }} / 自用 {{ row.display.selfUseRequestCount }}</small>
        </template>
      </el-table-column>
      <el-table-column label="开业日期" min-width="120">
        <template #default="{ row }">{{ row.display.openingDate }}</template>
      </el-table-column>
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.display.status === 'disabled' ? 'info' : 'success'">
            {{ row.display.status === 'disabled' ? '停用' : '启用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="170" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="loadDetail(row.store)">配置</el-button>
          <el-button link :type="row.display.status === 'disabled' ? 'success' : 'warning'" @click="changeStoreStatus(row.store)">
            {{ row.display.status === 'disabled' ? '启用' : '停用' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-pagination
      v-if="pagination.total > pagination.pageSize"
      class="pagination"
      background
      layout="total, sizes, prev, pager, next"
      :current-page="pagination.current"
      :page-size="pagination.pageSize"
      :page-sizes="[10, 20, 50]"
      :total="pagination.total"
      @current-change="loadStores"
      @size-change="handlePageSizeChange"
    />

    <el-drawer v-model="detailVisible" size="640px" title="门店配置">
      <div v-if="selectedStoreDetail" class="drawer-body">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="门店">{{ selectedStoreDetail.name }}</el-descriptions-item>
          <el-descriptions-item label="城市">{{ selectedStoreDetail.cityName }}</el-descriptions-item>
          <el-descriptions-item label="地址">{{ selectedStoreDetail.address }}</el-descriptions-item>
          <el-descriptions-item label="运营摘要">
            车辆 {{ selectedStoreDetail.summary.vehicleCount }} / 取车 {{ selectedStoreDetail.summary.pickupOrderCount }} /
            还车 {{ selectedStoreDetail.summary.returnOrderCount }}
          </el-descriptions-item>
        </el-descriptions>

        <el-form label-position="top" class="edit-form">
          <el-form-item label="联系电话">
            <el-input v-model="editForm.phone" />
          </el-form-item>
          <el-form-item label="营业时间">
            <el-input v-model="editForm.businessHours" />
          </el-form-item>
          <div class="form-grid">
            <el-form-item label="纬度">
              <el-input-number v-model="editForm.latitude" :controls="false" />
            </el-form-item>
            <el-form-item label="经度">
              <el-input-number v-model="editForm.longitude" :controls="false" />
            </el-form-item>
          </div>
          <el-form-item label="开业日期">
            <el-date-picker v-model="editForm.openingDate" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" />
          </el-form-item>
          <el-form-item label="门店说明">
            <el-input v-model="editForm.description" type="textarea" :rows="3" />
          </el-form-item>
          <div class="form-grid">
            <el-form-item label="服务半径 km">
              <el-input-number v-model="editForm.serviceAreaRadiusKm" :min="0" :controls="false" />
            </el-form-item>
            <el-form-item label="覆盖城市 ID">
              <el-input v-model="editForm.serviceAreaCoverageCitiesText" type="textarea" :rows="2" />
            </el-form-item>
          </div>
          <el-form-item label="服务范围说明">
            <el-input v-model="editForm.serviceAreaDescription" type="textarea" :rows="2" />
          </el-form-item>
          <el-form-item label="变更原因">
            <el-input v-model="editForm.reason" />
          </el-form-item>
          <el-form-item label="设施配置">
            <el-input v-model="editForm.facilitiesText" type="textarea" :rows="4" placeholder="每行一个设施" />
          </el-form-item>
          <el-form-item label="服务范围">
            <el-input v-model="editForm.servicesText" type="textarea" :rows="4" placeholder="每行一个服务" />
          </el-form-item>

          <h3 class="section-title">运营能力</h3>
          <el-form-item label="服务能力">
            <el-input v-model="configForm.serviceCapabilitiesText" type="textarea" :rows="4" placeholder="pickup|取车交付|enabled|支持到店取车" />
          </el-form-item>
          <el-form-item label="服务费模板">
            <el-input v-model="configForm.serviceFeeRulesText" type="textarea" :rows="4" placeholder="basic_service|基础服务费|99|per_order|enabled|取还车交付" />
          </el-form-item>

          <h3 class="section-title">异店还车</h3>
          <el-form-item label="支持状态">
            <el-checkbox v-model="configForm.crossStoreReturnEnabled">支持异店还车</el-checkbox>
          </el-form-item>
          <div class="form-grid">
            <el-form-item label="定价方式">
              <el-select v-model="configForm.pricingMode">
                <el-option label="固定金额" value="fixed" />
                <el-option label="按距离" value="distance" />
              </el-select>
            </el-form-item>
            <el-form-item label="基础费">
              <el-input-number v-model="configForm.baseFee" :min="0" :controls="false" />
            </el-form-item>
            <el-form-item label="里程费">
              <el-input-number v-model="configForm.perKmFee" :min="0" :controls="false" />
            </el-form-item>
            <el-form-item label="免费距离">
              <el-input-number v-model="configForm.freeDistanceKm" :min="0" :controls="false" />
            </el-form-item>
          </div>
          <el-form-item label="可还城市">
            <el-input v-model="configForm.cityWhitelistText" type="textarea" :rows="3" placeholder="每行一个城市 ID" />
          </el-form-item>
          <el-form-item label="规则说明">
            <el-input v-model="configForm.crossStoreReturnDescription" type="textarea" :rows="2" />
          </el-form-item>

          <h3 class="section-title">通知与指派</h3>
          <el-form-item label="通知接收人">
            <el-input v-model="configForm.notificationReceiversText" type="textarea" :rows="3" placeholder="门店店长|0571-88990000|store_manager|sms,in_app" />
          </el-form-item>
          <el-form-item label="默认指派">
            <el-input v-model="configForm.defaultAssigneesText" type="textarea" :rows="3" placeholder="pickup|mobile-admin-seed|现场执行员|13700000000" />
          </el-form-item>

          <h3 class="section-title">操作审计</h3>
          <el-table :data="selectedStoreDetail.auditLogs" size="small" border empty-text="暂无审计记录">
            <el-table-column prop="action" label="动作" min-width="130" />
            <el-table-column prop="reason" label="原因" min-width="180" />
            <el-table-column prop="operatorId" label="操作人" min-width="140" />
            <el-table-column prop="createdAt" label="时间" min-width="180" />
          </el-table>

          <div class="drawer-actions">
            <el-button @click="detailVisible = false">关闭</el-button>
            <el-button type="primary" :loading="activeStoreId === selectedStoreDetail.id" @click="saveStoreProfile">
              保存基础资料
            </el-button>
            <el-button type="primary" :loading="activeStoreId === selectedStoreDetail.id" @click="saveStoreConfiguration">
              保存运营配置
            </el-button>
          </div>
        </el-form>
      </div>
    </el-drawer>

    <el-drawer v-model="createVisible" size="640px" title="新增门店">
      <el-form label-position="top" class="edit-form">
        <div class="form-grid">
          <el-form-item label="门店 ID">
            <el-input v-model="createForm.id" />
          </el-form-item>
          <el-form-item label="所属城市">
            <el-select v-model="createForm.cityId">
              <el-option v-for="city in cityCards" :key="city.display.rowKey" :label="city.display.name" :value="city.city.id" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="门店名称">
          <el-input v-model="createForm.name" />
        </el-form-item>
        <el-form-item label="地址">
          <el-input v-model="createForm.address" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="联系电话">
            <el-input v-model="createForm.phone" />
          </el-form-item>
          <el-form-item label="营业时间">
            <el-input v-model="createForm.businessHours" />
          </el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="纬度">
            <el-input-number v-model="createForm.latitude" :controls="false" />
          </el-form-item>
          <el-form-item label="经度">
            <el-input-number v-model="createForm.longitude" :controls="false" />
          </el-form-item>
        </div>
        <el-form-item label="开业日期">
          <el-date-picker v-model="createForm.openingDate" type="date" value-format="YYYY-MM-DD" placeholder="选择日期" />
        </el-form-item>
        <el-form-item label="门店说明">
          <el-input v-model="createForm.description" type="textarea" :rows="3" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="服务半径 km">
            <el-input-number v-model="createForm.serviceAreaRadiusKm" :min="0" :controls="false" />
          </el-form-item>
          <el-form-item label="覆盖城市 ID">
            <el-input v-model="createForm.serviceAreaCoverageCitiesText" type="textarea" :rows="2" />
          </el-form-item>
        </div>
        <el-form-item label="服务范围说明">
          <el-input v-model="createForm.serviceAreaDescription" type="textarea" :rows="2" />
        </el-form-item>
        <el-form-item label="设施配置">
          <el-input v-model="createForm.facilitiesText" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="服务项目">
          <el-input v-model="createForm.servicesText" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="创建原因">
          <el-input v-model="createForm.reason" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="createVisible = false">关闭</el-button>
          <el-button type="primary" :loading="activeStoreId === 'creating'" @click="saveCreatedStore">创建门店</el-button>
        </div>
      </el-form>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElCheckbox,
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
  ElTable,
  ElTableColumn,
  ElTag,
  ElMessageBox
} from 'element-plus'
import {
  createAdminCity,
  createAdminStore,
  fetchAdminStoreDetail,
  fetchAdminStores,
  fetchCities,
  updateAdminStoreConfiguration,
  updateAdminStoreProfile,
  updateAdminStoreStatus
} from '@/api/store'
import type { AdminStoreRecord, CityItem } from '@/api/types'
import {
  buildAdminStoreConfigurationUpdatePlan,
  buildAdminStoreCreatePlan,
  buildAdminStoreStatusUpdatePlan,
  buildAdminStoreUpdatePlan,
  createAdminStoreConfigurationForm,
  createAdminStoreCreateForm,
  createAdminStoreConfigurationSummaryDisplay,
  createAdminStoreProfileForm,
  createAdminStoreTableRowDisplay,
  createCityCardDisplay,
  evaluateStoreListLoad,
  normalizeAdminStoreListPayload,
  normalizeAdminStorePayload,
  normalizeSelectedCityId,
  normalizeStoreListPayload
} from '../store-list-page-logic'

const cities = ref<CityItem[]>([])
const stores = ref<AdminStoreRecord[]>([])
const selectedCityId = ref('all')
const keyword = ref('')
const loading = ref(false)
const errorMessage = ref('')
const activeStoreId = ref('')
const detailVisible = ref(false)
const createVisible = ref(false)
const selectedStoreDetail = ref<AdminStoreRecord | null>(null)
const editForm = ref(createAdminStoreProfileForm(null))
const createForm = ref(createAdminStoreCreateForm(null))
const configForm = ref(createAdminStoreConfigurationForm(null))
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })

const cityCards = computed(() =>
  cities.value.map((city) => ({
    city,
    display: createCityCardDisplay(city)
  }))
)
const storeRows = computed(() =>
  stores.value.map((store) => ({
    store,
    display: createAdminStoreTableRowDisplay(store),
    config: createAdminStoreConfigurationSummaryDisplay(store)
  }))
)

async function loadCities() {
  try {
    const cityItems = await fetchCities()
    cities.value = normalizeStoreListPayload({
      cities: cityItems,
      stores: []
    }).cities
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '城市列表加载失败'
  }
}

async function loadStores(page = pagination.value.current) {
  if (evaluateStoreListLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchAdminStores({
      cityId: normalizeSelectedCityId(selectedCityId.value),
      keyword: keyword.value,
      page,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminStoreListPayload(payload, pagination.value)
    stores.value = normalized.stores
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店配置列表加载失败'
  } finally {
    loading.value = false
  }
}

async function handlePageSizeChange(pageSize: number) {
  pagination.value = {
    ...pagination.value,
    pageSize
  }
  await loadStores(1)
}

function openCreateDrawer() {
  createForm.value = createAdminStoreCreateForm(null)
  createVisible.value = true
}

async function createCityByPrompt() {
  try {
    const idResult = await ElMessageBox.prompt('请输入城市 ID', '新增城市', {
      inputPlaceholder: '例如 330100'
    })
    const nameResult = await ElMessageBox.prompt('请输入城市名称', '新增城市', {
      inputPlaceholder: '例如 杭州'
    })
    await createAdminCity({
      id: String(idResult.value ?? ''),
      name: String(nameResult.value ?? '')
    })
    ElMessage.success('城市已保存')
    await loadCities()
  } catch (error) {
    if (error instanceof Error) {
      errorMessage.value = error.message
    }
  }
}

async function loadDetail(store: AdminStoreRecord) {
  activeStoreId.value = store.id
  errorMessage.value = ''

  try {
    const detail = normalizeAdminStorePayload(await fetchAdminStoreDetail(store.id))
    selectedStoreDetail.value = detail
    editForm.value = createAdminStoreProfileForm(detail)
    configForm.value = createAdminStoreConfigurationForm(detail)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店配置详情加载失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function saveCreatedStore() {
  const plan = buildAdminStoreCreatePlan({
    activeStoreId: activeStoreId.value,
    form: createForm.value
  })

  if (plan.status !== 'ready') {
    return
  }

  activeStoreId.value = 'creating'
  errorMessage.value = ''

  try {
    const created = normalizeAdminStorePayload(await createAdminStore(plan.payload))
    createVisible.value = false
    selectedStoreDetail.value = created
    editForm.value = createAdminStoreProfileForm(created)
    configForm.value = createAdminStoreConfigurationForm(created)
    ElMessage.success('门店已创建')
    await Promise.all([loadCities(), loadStores(1)])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店创建失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function changeStoreStatus(store: AdminStoreRecord) {
  const normalized = normalizeAdminStorePayload(store)
  const nextStatus = normalized.status === 'disabled' ? 'active' : 'disabled'
  let reason = ''

  try {
    const result = await ElMessageBox.prompt('请输入变更原因', nextStatus === 'disabled' ? '停用门店' : '启用门店')
    reason = String(result.value ?? '')
  } catch {
    return
  }

  const plan = buildAdminStoreStatusUpdatePlan({
    activeStoreId: activeStoreId.value,
    storeId: normalized.id,
    currentStatus: normalized.status,
    nextStatus,
    reason
  })

  if (plan.status !== 'ready') {
    return
  }

  activeStoreId.value = plan.storeId
  errorMessage.value = ''

  try {
    const updated = normalizeAdminStorePayload(await updateAdminStoreStatus(plan.payload))
    if (selectedStoreDetail.value?.id === updated.id) {
      selectedStoreDetail.value = updated
      editForm.value = createAdminStoreProfileForm(updated)
      configForm.value = createAdminStoreConfigurationForm(updated)
    }
    ElMessage.success('门店状态已更新')
    await Promise.all([loadCities(), loadStores(pagination.value.current)])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店状态更新失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function saveStoreProfile() {
  const plan = buildAdminStoreUpdatePlan({
    activeStoreId: activeStoreId.value,
    storeId: selectedStoreDetail.value?.id,
    form: editForm.value
  })

  if (plan.status !== 'ready') {
    return
  }

  activeStoreId.value = plan.storeId
  errorMessage.value = ''

  try {
    const updated = normalizeAdminStorePayload(await updateAdminStoreProfile(plan.payload))
    selectedStoreDetail.value = updated
    editForm.value = createAdminStoreProfileForm(updated)
    configForm.value = createAdminStoreConfigurationForm(updated)
    ElMessage.success('门店配置已保存')
    await loadStores(pagination.value.current)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店配置保存失败'
  } finally {
    activeStoreId.value = ''
  }
}

async function saveStoreConfiguration() {
  const plan = buildAdminStoreConfigurationUpdatePlan({
    activeStoreId: activeStoreId.value,
    storeId: selectedStoreDetail.value?.id,
    form: configForm.value
  })

  if (plan.status !== 'ready') {
    return
  }

  activeStoreId.value = plan.storeId
  errorMessage.value = ''

  try {
    const updated = normalizeAdminStorePayload(await updateAdminStoreConfiguration(plan.payload))
    selectedStoreDetail.value = updated
    editForm.value = createAdminStoreProfileForm(updated)
    configForm.value = createAdminStoreConfigurationForm(updated)
    ElMessage.success('门店运营配置已保存')
    await loadStores(pagination.value.current)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '门店运营配置保存失败'
  } finally {
    activeStoreId.value = ''
  }
}

onMounted(async () => {
  await Promise.all([loadCities(), loadStores(1)])
})
</script>

<style scoped>
.page,
.toolbar,
.drawer-body,
.edit-form {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: 240px 160px auto auto auto;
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

.city-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 16px;
}

.city-card {
  display: grid;
  gap: 6px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 12px;
  background: var(--dd-card);
}

.city-card strong {
  font-size: 28px;
}

.muted {
  display: block;
  color: rgba(22, 33, 47, 0.6);
}

.ability-line {
  display: block;
}

.pagination {
  justify-content: flex-end;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.section-title {
  margin: 8px 0 0;
  font-size: 16px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
</style>
