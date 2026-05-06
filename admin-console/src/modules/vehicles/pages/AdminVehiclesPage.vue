<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">车辆中心</p>
        <h2>车辆资源台账</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="车辆 / 品牌 / 型号 / 车牌 / VIN" @keyup.enter="loadVehicles" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadVehicles">
          <el-option label="全部状态" value="all" />
          <el-option label="可租" value="available" />
          <el-option label="维修" value="maintenance" />
          <el-option label="清洁" value="cleaning" />
          <el-option label="下线" value="offline" />
        </el-select>
        <el-button type="primary" @click="loadVehicles">刷新</el-button>
        <el-button @click="openModelEditor()">新增车型</el-button>
        <el-button @click="openVehicleCreate">新增车辆</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="model-panel">
      <div class="model-panel__header">
        <h3>车型库</h3>
        <div class="model-panel__filters">
          <el-input v-model="modelKeyword" clearable placeholder="车型 / 品牌" @keyup.enter="loadVehicleModels" />
          <el-select v-model="modelStatusFilter" @change="loadVehicleModels">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
          <el-button @click="loadVehicleModels">刷新</el-button>
        </div>
      </div>
      <el-table :data="vehicleModels" row-key="id" border empty-text="暂无车型模板">
        <el-table-column label="车型" min-width="220">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.brand }} {{ row.model }} / {{ row.code }}</small>
          </template>
        </el-table-column>
        <el-table-column label="默认日租价" min-width="110">
          <template #default="{ row }">¥{{ row.defaultDailyPrice }}</template>
        </el-table-column>
        <el-table-column label="配置" min-width="160">
          <template #default="{ row }">{{ row.seats }} 座 / {{ row.beds }} 床 / {{ row.transmission }}</template>
        </el-table-column>
        <el-table-column label="状态" prop="status" min-width="100" />
        <el-table-column label="操作" min-width="100">
          <template #default="{ row }">
            <el-button link type="primary" @click="openModelEditor(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-table v-loading="loading" :data="vehicles" row-key="id" border empty-text="暂无车辆数据">
      <el-table-column label="车辆" min-width="240">
        <template #default="{ row }">
          <strong>{{ row.name }}</strong>
          <small class="muted">{{ row.brand }} {{ row.model }}</small>
          <small class="muted">{{ row.licensePlate || '未录入车牌' }} / {{ row.vin || '未录入 VIN' }}</small>
        </template>
      </el-table-column>
      <el-table-column label="门店" min-width="160">
        <template #default="{ row }">{{ row.store.name }}</template>
      </el-table-column>
      <el-table-column label="证照" min-width="220">
        <template #default="{ row }">
          <span>{{ row.operationCertificateNo || '未录入运营证' }}</span>
          <small class="muted">保险 {{ row.insuranceStatus || '-' }} / 年检 {{ row.inspectionExpireAt || '-' }}</small>
        </template>
      </el-table-column>
      <el-table-column label="日租价" min-width="100">
        <template #default="{ row }">¥{{ row.dailyPrice }}</template>
      </el-table-column>
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'available' ? 'success' : 'warning'">{{ row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="摘要" min-width="210">
        <template #default="{ row }">
          锁定 {{ row.summary.activeLockCount }} / 订单 {{ row.summary.orderCount }} / 托管 {{ row.summary.hostingBindingCount }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="320" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="loadDetail(row)">详情</el-button>
          <el-button link type="primary" @click="openProfile(row)">资料</el-button>
          <el-button link type="warning" @click="openManualLock(row)">锁车</el-button>
          <el-button link type="primary" @click="openOperationRecord(row)">记录</el-button>
          <el-button link type="primary" @click="openTransfer(row)">调拨</el-button>
          <el-button link type="danger" @click="openRetire(row)">退役</el-button>
          <el-button link :loading="activeVehicleId === row.id" @click="handleStatus(row, row.status === 'available' ? 'maintenance' : 'available')">
            {{ row.status === 'available' ? '转维修' : '恢复可租' }}
          </el-button>
          <el-button link type="danger" :loading="activeVehicleId === row.id" @click="handleStatus(row, 'offline')">
            下线
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" size="620px" title="车辆详情">
      <div v-if="selectedVehicle" class="drawer-stack">
        <section>
          <h3>{{ selectedVehicle.name }}</h3>
          <p class="muted">{{ selectedVehicle.licensePlate || '-' }} / {{ selectedVehicle.vin || '-' }}</p>
        </section>
        <section>
          <h4>不可售日历</h4>
          <el-table :data="selectedVehicle.lockCalendar || []" row-key="id" border empty-text="暂无锁定">
            <el-table-column label="类型" prop="lockType" min-width="120" />
            <el-table-column label="开始" prop="startDate" min-width="170" />
            <el-table-column label="结束" prop="endDate" min-width="170" />
            <el-table-column label="原因" prop="reason" min-width="160" />
            <el-table-column label="操作" min-width="90">
              <template #default="{ row }">
                <el-button v-if="!row.releasedAt" link type="danger" :loading="activeVehicleId === selectedVehicle?.id" @click="handleReleaseLock(row.id)">
                  释放
                </el-button>
              </template>
            </el-table-column>
          </el-table>
        </section>
        <section>
          <h4>运营记录</h4>
          <el-table :data="selectedVehicle.operationRecords || []" row-key="id" border empty-text="暂无记录">
            <el-table-column label="类型" prop="recordType" min-width="100" />
            <el-table-column label="标题" prop="title" min-width="160" />
            <el-table-column label="状态" prop="status" min-width="100" />
            <el-table-column label="费用" min-width="90">
              <template #default="{ row }">¥{{ row.cost }}</template>
            </el-table-column>
            <el-table-column label="时间" prop="occurredAt" min-width="170" />
          </el-table>
        </section>
        <section>
          <h4>调拨记录</h4>
          <el-table :data="selectedVehicle.transferRecords || []" row-key="id" border empty-text="暂无调拨记录">
            <el-table-column label="原门店" min-width="130">
              <template #default="{ row }">{{ row.fromStoreName || row.fromStoreId }}</template>
            </el-table-column>
            <el-table-column label="目标门店" min-width="130">
              <template #default="{ row }">{{ row.toStoreName || row.toStoreId }}</template>
            </el-table-column>
            <el-table-column label="调拨后状态" prop="statusAfterTransfer" min-width="110" />
            <el-table-column label="原因" prop="reason" min-width="160" />
            <el-table-column label="调拨时间" prop="transferredAt" min-width="170" />
          </el-table>
        </section>
        <pre class="detail-json">{{ selectedVehicleDetail }}</pre>
      </div>
    </el-drawer>

    <el-drawer v-model="profileVisible" size="680px" title="车辆资料">
      <div class="form-grid">
        <label>门店 ID<el-input v-model="profileForm.storeId" /></label>
        <label>车辆名称<el-input v-model="profileForm.name" /></label>
        <label>品牌<el-input v-model="profileForm.brand" /></label>
        <label>型号<el-input v-model="profileForm.model" /></label>
        <label>类型<el-input v-model="profileForm.type" /></label>
        <label>日租价<el-input-number v-model="profileForm.dailyPrice" :min="0" /></label>
        <label>座位<el-input-number v-model="profileForm.seats" :min="0" /></label>
        <label>床位<el-input-number v-model="profileForm.beds" :min="0" /></label>
        <label>变速箱<el-input v-model="profileForm.transmission" /></label>
        <label>燃料<el-input v-model="profileForm.fuelType" /></label>
        <label>车牌<el-input v-model="profileForm.licensePlate" /></label>
        <label>VIN<el-input v-model="profileForm.vin" /></label>
        <label>来源<el-input v-model="profileForm.sourceType" /></label>
        <label>运营证号<el-input v-model="profileForm.operationCertificateNo" /></label>
        <label>保险状态<el-input v-model="profileForm.insuranceStatus" /></label>
        <label>保险到期<el-input v-model="profileForm.insuranceExpireAt" /></label>
        <label>年检到期<el-input v-model="profileForm.inspectionExpireAt" /></label>
        <label>下次维保<el-input v-model="profileForm.nextMaintenanceAt" /></label>
        <label>资产归属<el-input v-model="profileForm.assetOwner" /></label>
        <label>封面图<el-input v-model="profileForm.image" /></label>
        <label class="full">描述<el-input v-model="profileForm.description" type="textarea" :rows="3" /></label>
        <label class="full">图片<el-input v-model="profileForm.imagesText" type="textarea" :rows="3" /></label>
        <label class="full">配置<el-input v-model="profileForm.featuresText" type="textarea" :rows="3" /></label>
        <label class="full">标签<el-input v-model="profileForm.tagsText" type="textarea" :rows="3" /></label>
        <label class="full">后台备注<el-input v-model="profileForm.adminNotes" type="textarea" :rows="3" /></label>
        <label class="full">变更原因<el-input v-model="profileForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="profileVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleProfileSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="manualLockVisible" size="520px" title="手动不可售">
      <div class="form-grid single">
        <label>锁定类型
          <el-select v-model="manualLockForm.lockType">
            <el-option label="手动不可售" value="manual_unavailable" />
            <el-option label="维修预留" value="maintenance" />
            <el-option label="运营预留" value="reserved" />
          </el-select>
        </label>
        <label>开始时间<el-input v-model="manualLockForm.startDate" /></label>
        <label>结束时间<el-input v-model="manualLockForm.endDate" /></label>
        <label>原因<el-input v-model="manualLockForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="manualLockVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleManualLockSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="operationRecordVisible" size="560px" title="运营记录">
      <div class="form-grid single">
        <label>记录类型
          <el-select v-model="operationRecordForm.recordType">
            <el-option label="维保" value="maintenance" />
            <el-option label="清洁" value="cleaning" />
            <el-option label="事故" value="accident" />
            <el-option label="年检" value="inspection" />
          </el-select>
        </label>
        <label>标题<el-input v-model="operationRecordForm.title" /></label>
        <label>状态<el-input v-model="operationRecordForm.status" /></label>
        <label>发生时间<el-input v-model="operationRecordForm.occurredAt" /></label>
        <label>费用<el-input-number v-model="operationRecordForm.cost" :min="0" /></label>
        <label>里程<el-input-number v-model="operationRecordForm.mileage" :min="0" /></label>
        <label>处理人<el-input v-model="operationRecordForm.handlerName" /></label>
        <label>说明<el-input v-model="operationRecordForm.description" type="textarea" :rows="3" /></label>
        <label>附件<el-input v-model="operationRecordForm.attachmentsText" type="textarea" :rows="3" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="operationRecordVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleOperationRecordSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="transferVisible" size="520px" title="车辆调拨">
      <div class="form-grid single">
        <label>目标门店 ID<el-input v-model="transferForm.toStoreId" /></label>
        <label>计划时间<el-input v-model="transferForm.scheduledAt" /></label>
        <label>调拨后状态
          <el-select v-model="transferForm.statusAfterTransfer" clearable>
            <el-option label="不变" value="" />
            <el-option label="可租" value="available" />
            <el-option label="维修" value="maintenance" />
            <el-option label="清洁" value="cleaning" />
            <el-option label="下线" value="offline" />
          </el-select>
        </label>
        <label>调拨原因<el-input v-model="transferForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="transferVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleTransferSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="retireVisible" size="520px" title="车辆退役/下线">
      <div class="form-grid single">
        <label>处理类型
          <el-select v-model="retireForm.retireType">
            <el-option label="退役" value="retired" />
            <el-option label="下线" value="offline" />
          </el-select>
        </label>
        <label>发生时间<el-input v-model="retireForm.occurredAt" /></label>
        <label>原因<el-input v-model="retireForm.reason" /></label>
        <label>说明<el-input v-model="retireForm.description" type="textarea" :rows="3" /></label>
        <label>附件<el-input v-model="retireForm.attachmentsText" type="textarea" :rows="3" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="retireVisible = false">取消</el-button>
        <el-button type="danger" :loading="Boolean(activeVehicleId)" @click="handleRetireSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="modelVisible" size="620px" title="车型模板">
      <div class="form-grid">
        <label>编码<el-input v-model="modelForm.code" /></label>
        <label>名称<el-input v-model="modelForm.name" /></label>
        <label>品牌<el-input v-model="modelForm.brand" /></label>
        <label>型号<el-input v-model="modelForm.model" /></label>
        <label>类型<el-input v-model="modelForm.type" /></label>
        <label>默认日租价<el-input-number v-model="modelForm.defaultDailyPrice" :min="0" /></label>
        <label>座位<el-input-number v-model="modelForm.seats" :min="0" /></label>
        <label>床位<el-input-number v-model="modelForm.beds" :min="0" /></label>
        <label>变速箱<el-input v-model="modelForm.transmission" /></label>
        <label>燃料<el-input v-model="modelForm.fuelType" /></label>
        <label>状态
          <el-select v-model="modelForm.status">
            <el-option label="启用" value="active" />
            <el-option label="停用" value="disabled" />
          </el-select>
        </label>
        <label>封面图<el-input v-model="modelForm.image" /></label>
        <label class="full">描述<el-input v-model="modelForm.description" type="textarea" :rows="3" /></label>
        <label class="full">图片<el-input v-model="modelForm.imagesText" type="textarea" :rows="3" /></label>
        <label class="full">配置<el-input v-model="modelForm.featuresText" type="textarea" :rows="3" /></label>
        <label class="full">标签<el-input v-model="modelForm.tagsText" type="textarea" :rows="3" /></label>
        <label class="full">变更原因<el-input v-model="modelForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="modelVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleModelSubmit">保存</el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="vehicleCreateVisible" size="560px" title="新增车辆">
      <div class="form-grid single">
        <label>车辆 ID<el-input v-model="vehicleCreateForm.id" /></label>
        <label>车型模板
          <el-select v-model="vehicleCreateForm.modelCatalogId" filterable>
            <el-option v-for="model in vehicleModels" :key="model.id" :label="`${model.brand} ${model.name}`" :value="model.id" />
          </el-select>
        </label>
        <label>门店 ID<el-input v-model="vehicleCreateForm.storeId" /></label>
        <label>状态
          <el-select v-model="vehicleCreateForm.status">
            <el-option label="可租" value="available" />
            <el-option label="下线" value="offline" />
            <el-option label="维修" value="maintenance" />
          </el-select>
        </label>
        <label>车牌<el-input v-model="vehicleCreateForm.licensePlate" /></label>
        <label>VIN<el-input v-model="vehicleCreateForm.vin" /></label>
        <label>来源<el-input v-model="vehicleCreateForm.sourceType" /></label>
        <label>运营证号<el-input v-model="vehicleCreateForm.operationCertificateNo" /></label>
        <label>保险状态<el-input v-model="vehicleCreateForm.insuranceStatus" /></label>
        <label>保险到期<el-input v-model="vehicleCreateForm.insuranceExpireAt" /></label>
        <label>年检到期<el-input v-model="vehicleCreateForm.inspectionExpireAt" /></label>
        <label>资产归属<el-input v-model="vehicleCreateForm.assetOwner" /></label>
        <label>后台备注<el-input v-model="vehicleCreateForm.adminNotes" type="textarea" :rows="3" /></label>
        <label>入库原因<el-input v-model="vehicleCreateForm.reason" /></label>
      </div>
      <div class="drawer-actions">
        <el-button @click="vehicleCreateVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeVehicleId)" @click="handleVehicleCreateSubmit">保存</el-button>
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
  createAdminVehicle,
  createAdminVehicleModel,
  createAdminVehicleLock,
  createAdminVehicleOperationRecord,
  fetchAdminVehicleModels,
  fetchAdminVehicleDetail,
  fetchAdminVehicles,
  releaseAdminVehicleLock,
  retireAdminVehicle,
  transferAdminVehicle,
  updateAdminVehicleModel,
  updateAdminVehicleProfile,
  updateAdminVehicleStatus
} from '@/api/vehicles'
import type { AdminVehicleModelRecord, AdminVehicleRecord } from '@/api/types'
import {
  buildVehicleCreatePlan,
  buildVehicleManualLockPlan,
  buildVehicleModelForm,
  buildVehicleModelPlan,
  buildVehicleOperationRecordPlan,
  buildVehicleProfileForm,
  buildVehicleProfileUpdatePlan,
  buildVehicleRetirePlan,
  buildVehicleStatusPlan,
  buildVehicleTransferPlan,
  evaluateAdminVehicleLoad,
  normalizeAdminVehicleListPayload,
  normalizeAdminVehicleModelListPayload,
  normalizeAdminVehicleStatusFilter,
  type AdminVehicleCreateForm,
  type AdminVehicleManualLockForm,
  type AdminVehicleModelForm,
  type AdminVehicleOperationRecordForm,
  type AdminVehicleProfileForm,
  type AdminVehicleRetireForm,
  type AdminVehicleTransferForm
} from '../admin-vehicles-page-logic'

const vehicles = ref<AdminVehicleRecord[]>([])
const vehicleModels = ref<AdminVehicleModelRecord[]>([])
const keyword = ref('')
const modelKeyword = ref('')
const statusFilter = ref('all')
const modelStatusFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const activeVehicleId = ref('')
const detailVisible = ref(false)
const profileVisible = ref(false)
const manualLockVisible = ref(false)
const operationRecordVisible = ref(false)
const transferVisible = ref(false)
const retireVisible = ref(false)
const modelVisible = ref(false)
const vehicleCreateVisible = ref(false)
const selectedVehicle = ref<AdminVehicleRecord | null>(null)
const editingModelId = ref('')
const selectedVehicleDetail = ref('')
const profileForm = ref<AdminVehicleProfileForm>(buildVehicleProfileForm(undefined))
const modelForm = ref<AdminVehicleModelForm>(buildVehicleModelForm(undefined))
const vehicleCreateForm = ref<AdminVehicleCreateForm>({
  id: '',
  modelCatalogId: '',
  storeId: '',
  status: 'offline',
  licensePlate: '',
  vin: '',
  sourceType: 'self_operated',
  operationCertificateNo: '',
  insuranceStatus: '',
  insuranceExpireAt: '',
  inspectionExpireAt: '',
  nextMaintenanceAt: '',
  assetOwner: '',
  adminNotes: '',
  reason: ''
})
const manualLockForm = ref<AdminVehicleManualLockForm>({
  lockType: 'manual_unavailable',
  startDate: '',
  endDate: '',
  reason: ''
})
const operationRecordForm = ref<AdminVehicleOperationRecordForm>({
  recordType: 'maintenance',
  title: '',
  status: 'completed',
  occurredAt: '',
  cost: 0,
  mileage: undefined,
  handlerName: '',
  description: '',
  attachmentsText: ''
})
const transferForm = ref<AdminVehicleTransferForm>({
  toStoreId: '',
  scheduledAt: '',
  statusAfterTransfer: '',
  reason: ''
})
const retireForm = ref<AdminVehicleRetireForm>({
  retireType: 'retired',
  occurredAt: '',
  reason: '',
  description: '',
  attachmentsText: ''
})
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const modelPagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })

async function loadVehicles() {
  if (evaluateAdminVehicleLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminVehicles({
      keyword: keyword.value,
      status: normalizeAdminVehicleStatusFilter(statusFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminVehicleListPayload(payload, pagination.value)
    vehicles.value = normalized.vehicles
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆台账加载失败'
  } finally {
    loading.value = false
  }
}

async function loadVehicleModels() {
  try {
    const payload = await fetchAdminVehicleModels({
      keyword: modelKeyword.value,
      status: normalizeAdminVehicleStatusFilter(modelStatusFilter.value),
      page: 1,
      pageSize: modelPagination.value.pageSize
    })
    const normalized = normalizeAdminVehicleModelListPayload(payload, modelPagination.value)
    vehicleModels.value = normalized.models
    modelPagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车型库加载失败'
  }
}

async function refreshSelectedVehicle() {
  if (!selectedVehicle.value?.id) {
    return
  }

  const detail = await fetchAdminVehicleDetail(selectedVehicle.value.id)
  selectedVehicle.value = detail
  selectedVehicleDetail.value = JSON.stringify(detail, null, 2)
}

async function loadDetail(vehicle: AdminVehicleRecord) {
  try {
    selectedVehicle.value = await fetchAdminVehicleDetail(vehicle.id)
    selectedVehicleDetail.value = JSON.stringify(selectedVehicle.value, null, 2)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆详情加载失败'
  }
}

function openProfile(vehicle: AdminVehicleRecord) {
  selectedVehicle.value = vehicle
  profileForm.value = buildVehicleProfileForm(vehicle)
  profileVisible.value = true
}

function openManualLock(vehicle: AdminVehicleRecord) {
  selectedVehicle.value = vehicle
  manualLockForm.value = {
    lockType: 'manual_unavailable',
    startDate: '',
    endDate: '',
    reason: ''
  }
  manualLockVisible.value = true
}

function openOperationRecord(vehicle: AdminVehicleRecord) {
  selectedVehicle.value = vehicle
  operationRecordForm.value = {
    recordType: 'maintenance',
    title: '',
    status: 'completed',
    occurredAt: '',
    cost: 0,
    mileage: undefined,
    handlerName: '',
    description: '',
    attachmentsText: ''
  }
  operationRecordVisible.value = true
}

function openTransfer(vehicle: AdminVehicleRecord) {
  selectedVehicle.value = vehicle
  transferForm.value = {
    toStoreId: '',
    scheduledAt: '',
    statusAfterTransfer: '',
    reason: ''
  }
  transferVisible.value = true
}

function openRetire(vehicle: AdminVehicleRecord) {
  selectedVehicle.value = vehicle
  retireForm.value = {
    retireType: 'retired',
    occurredAt: '',
    reason: '',
    description: '',
    attachmentsText: ''
  }
  retireVisible.value = true
}

function openModelEditor(model?: AdminVehicleModelRecord) {
  editingModelId.value = model?.id ?? ''
  modelForm.value = buildVehicleModelForm(model)
  modelVisible.value = true
}

function openVehicleCreate() {
  vehicleCreateForm.value = {
    id: '',
    modelCatalogId: vehicleModels.value[0]?.id ?? '',
    storeId: '',
    status: 'offline',
    licensePlate: '',
    vin: '',
    sourceType: 'self_operated',
    operationCertificateNo: '',
    insuranceStatus: '',
    insuranceExpireAt: '',
    inspectionExpireAt: '',
    nextMaintenanceAt: '',
    assetOwner: '',
    adminNotes: '',
    reason: ''
  }
  vehicleCreateVisible.value = true
}

async function handleProfileSubmit() {
  const plan = buildVehicleProfileUpdatePlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: profileForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆资料表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    selectedVehicle.value = await updateAdminVehicleProfile({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('车辆资料已更新')
    profileVisible.value = false
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆资料更新失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleModelSubmit() {
  const plan = buildVehicleModelPlan({
    activeVehicleId: activeVehicleId.value,
    modelId: editingModelId.value,
    form: modelForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车型模板表单未完成')
    return
  }

  activeVehicleId.value = plan.modelId || 'vehicle-model'
  try {
    if (plan.modelId) {
      await updateAdminVehicleModel({ modelId: plan.modelId, ...plan.payload })
    } else {
      await createAdminVehicleModel(plan.payload)
    }
    ElMessage.success('车型模板已保存')
    modelVisible.value = false
    await loadVehicleModels()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车型模板保存失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleVehicleCreateSubmit() {
  const plan = buildVehicleCreatePlan({
    activeVehicleId: activeVehicleId.value,
    form: vehicleCreateForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆入库表单未完成')
    return
  }

  activeVehicleId.value = plan.payload.id || 'vehicle-create'
  try {
    await createAdminVehicle(plan.payload)
    ElMessage.success('车辆已入库')
    vehicleCreateVisible.value = false
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆入库失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleManualLockSubmit() {
  const plan = buildVehicleManualLockPlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: manualLockForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('不可售锁定表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await createAdminVehicleLock({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('不可售锁定已创建')
    manualLockVisible.value = false
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '不可售锁定创建失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleOperationRecordSubmit() {
  const plan = buildVehicleOperationRecordPlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: operationRecordForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('运营记录表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await createAdminVehicleOperationRecord({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('运营记录已创建')
    operationRecordVisible.value = false
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '运营记录创建失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleTransferSubmit() {
  const plan = buildVehicleTransferPlan({
    activeVehicleId: activeVehicleId.value,
    vehicle: selectedVehicle.value ?? undefined,
    form: transferForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆调拨表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await transferAdminVehicle({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('车辆调拨已记录')
    transferVisible.value = false
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆调拨失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleRetireSubmit() {
  const plan = buildVehicleRetirePlan({
    activeVehicleId: activeVehicleId.value,
    vehicleId: selectedVehicle.value?.id,
    form: retireForm.value
  })

  if (plan.status !== 'ready') {
    ElMessage.warning('车辆退役表单未完成')
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await retireAdminVehicle({ vehicleId: plan.vehicleId, ...plan.payload })
    ElMessage.success('车辆退役状态已更新')
    retireVisible.value = false
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆退役失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleReleaseLock(lockId: string) {
  if (!selectedVehicle.value?.id || activeVehicleId.value) {
    return
  }

  activeVehicleId.value = selectedVehicle.value.id
  try {
    await releaseAdminVehicleLock({
      vehicleId: selectedVehicle.value.id,
      lockId,
      reason: 'PC 管理端手动释放'
    })
    ElMessage.success('不可售锁定已释放')
    await refreshSelectedVehicle()
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '不可售锁定释放失败'
  } finally {
    activeVehicleId.value = ''
  }
}

async function handleStatus(
  vehicle: AdminVehicleRecord,
  status: 'available' | 'maintenance' | 'offline'
) {
  const plan = buildVehicleStatusPlan({ activeVehicleId: activeVehicleId.value, vehicle, status })
  if (plan.status !== 'ready') {
    return
  }

  activeVehicleId.value = plan.vehicleId
  try {
    await updateAdminVehicleStatus({
      vehicleId: plan.vehicleId,
      status: plan.nextStatus,
      reason: 'PC 管理端状态切换'
    })
    ElMessage.success('车辆状态已更新')
    await loadVehicles()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '车辆状态更新失败'
  } finally {
    activeVehicleId.value = ''
  }
}

onMounted(() => {
  void loadVehicles()
  void loadVehicleModels()
})
</script>

<style scoped>
.page,
.toolbar,
.drawer-stack {
  display: grid;
  gap: 16px;
}

.toolbar {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  grid-template-columns: 280px 140px repeat(3, auto);
  gap: 10px;
}

.model-panel,
.model-panel__header {
  display: grid;
  gap: 12px;
}

.model-panel__header {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}

.model-panel__filters {
  display: grid;
  grid-template-columns: 220px 120px auto;
  gap: 10px;
}

.eyebrow {
  margin: 0 0 6px;
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.toolbar h2,
.drawer-stack h3,
.drawer-stack h4 {
  margin: 0;
}

.muted {
  display: block;
  color: rgba(22, 33, 47, 0.6);
}

.detail-json {
  max-height: 280px;
  overflow: auto;
  white-space: pre-wrap;
  word-break: break-word;
  padding: 12px;
  background: rgba(22, 33, 47, 0.04);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.form-grid.single {
  grid-template-columns: 1fr;
}

.form-grid label {
  display: grid;
  gap: 6px;
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
}

.form-grid .full {
  grid-column: 1 / -1;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 18px;
}
</style>
