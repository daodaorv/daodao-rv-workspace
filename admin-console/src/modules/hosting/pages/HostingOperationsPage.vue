<template>
  <div v-if="isStaticParking" class="page">
    <header class="page__hero"><h2>静态停放托管</h2></header>
    <StaticParkingConsole />
  </div>
  <div v-else-if="canManageCosts && !canManageOperations" class="page">
    <h2>托管运营台账</h2>
    <el-tabs v-model="activeTab" class="hosting-tabs">
      <el-tab-pane label="车辆绑定" name="bindings"><HostingCostOperations mode="bindings" /></el-tab-pane>
      <el-tab-pane label="待安排的成本服务" name="cost-services" lazy><HostingCostOperations mode="services" /></el-tab-pane>
    </el-tabs>
  </div>
  <div v-else class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">托管运营</p>
        <h2>托管运营台账</h2>
      </div>

      <div class="toolbar">
        <el-select v-model="statusFilter" placeholder="状态" clearable @change="handleFilterChange">
          <el-option label="全部" value="" />
          <el-option label="运营中" value="active" />
          <el-option label="已下架，不接新租赁" value="paused" />
          <el-option label="已终止" value="terminated" />
          <el-option label="待完善" value="pending" />
        </el-select>
        <el-input
          v-model="keyword"
          clearable
          placeholder="车牌 / 合同 / 车主"
          @keyup.enter="handleFilterChange"
        />
        <el-button type="primary" plain @click="loadBindings">刷新</el-button>
        <el-button type="primary" :plain="activeTab !== 'bindings'" @click="openCreateDrawer">新增绑定</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="summary-row">
      <div class="metric">
        <span>托管车辆</span>
        <strong>{{ assetOperationSummary.activeBindingCount }} / {{ assetOperationSummary.totalBindingCount }}</strong>
        <small>运营中 / 全部绑定</small>
      </div>
      <div class="metric">
        <span>合同归档</span>
        <strong>{{ assetOperationSummary.contractActiveCount }}</strong>
        <small>缺失 {{ assetOperationSummary.contractMissingCount }}，临期 {{ assetOperationSummary.contractExpiringSoonCount }}</small>
      </div>
      <div class="metric">
        <span>本月预估</span>
        <strong>{{ formatMoney(assetOperationSummary.monthEstimate) }}</strong>
        <small>累计 {{ formatMoney(assetOperationSummary.totalIncome) }}</small>
      </div>
      <div class="metric">
        <span>单车均收</span>
        <strong>{{ formatMoney(assetOperationSummary.averageIncomePerActiveVehicle) }}</strong>
        <small>按运营中车辆计算</small>
      </div>
      <div class="metric">
        <span>资产就绪</span>
        <strong>{{ assetOperationSummary.assetReadyCount }}</strong>
        <small>无合同、保险、维保提示</small>
      </div>
      <div class="metric metric--risk">
        <span>风险提示</span>
        <strong>{{ assetOperationSummary.assetRiskCount }}</strong>
        <small>只读提示，不改变车辆状态</small>
      </div>
    </section>

    <section v-if="assetOperationSummary.assetRiskRecords.length" class="risk-strip">
      <div
        v-for="record in assetOperationSummary.assetRiskRecords"
        :key="`${record.bindingId}:${record.riskType}`"
        class="risk-strip__item"
      >
        <el-tag :type="getAssetRiskTag(record.riskLevel)">
          {{ getAssetRiskLabel(record.riskLevel) }}
        </el-tag>
        <div class="summary">
          <strong>{{ record.plateNumber || record.vehicleName || record.vehicleId }}</strong>
          <span>{{ record.message }}{{ record.dueAt ? ` · ${formatDate(record.dueAt)}` : '' }}</span>
        </div>
      </div>
    </section>

    <el-tabs v-model="activeTab" class="hosting-tabs">
      <el-tab-pane label="车辆绑定" name="bindings">
        <el-table v-loading="loading" :data="bindings" border empty-text="暂无托管车辆绑定">
          <el-table-column prop="plateNumber" label="车牌" min-width="130" />
          <el-table-column label="车主" min-width="190">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.account?.nickname || row.accountId }}</strong>
                <span>{{ row.account?.phone || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="车辆 / 门店" min-width="230">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.vehicle?.name || row.vehicleId }}</strong>
                <span>{{ row.vehicle?.cityName || '--' }} / {{ row.vehicle?.storeName || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="200">
            <template #default="{ row }">
              <el-tag :type="getBindingStatusTag(row.status)">
                {{ getBindingStatusLabel(row.status) }}
              </el-tag>
              <small v-if="row.status === 'paused'">已有订单仍按原协议结算</small>
            </template>
          </el-table-column>
          <el-table-column label="合同" min-width="210">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.contractNo || '--' }}</strong>
                <span>{{ getContractStatusLabel(row.contractStatus) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="收益" min-width="170">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ formatMoney(row.incomeSummary.totalIncome) }}</strong>
                <span>本月 {{ formatMoney(row.incomeSummary.monthEstimate) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="维保 / 保险" min-width="200">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.insuranceStatus || '--' }}</strong>
                <span>{{ formatDate(row.nextMaintenanceAt) || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="110" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openEditDrawer(row)">编辑</el-button>
              <el-button v-if="canManageCosts && ['active', 'paused'].includes(row.status)" link type="primary" @click="costBinding = row">
                绑定详情 · 开成本单
              </el-button>
              <el-button v-if="row.status === 'active' || row.status === 'paused'" link type="warning" :disabled="!canManageOperations || Boolean(activeBindingId)" @click="changePayoutPause(row)">
                {{ row.incomePayoutPaused ? '恢复收益付款' : '暂停收益付款' }}
              </el-button>
              <el-button
                v-if="row.status === 'paused' || row.status === 'pending'"
                link
                type="success"
                :loading="activeBindingId === `${row.id}:active`"
                :disabled="!canManageOperations"
                @click="changeBindingStatus(row, 'active')"
              >
                上架
              </el-button>
              <el-button
                v-if="row.status === 'active'"
                link
                type="warning"
                :loading="activeBindingId === `${row.id}:paused`"
                :disabled="!canManageOperations"
                @click="changeBindingStatus(row, 'paused')"
              >
                下架
              </el-button>
              <el-button
                v-if="row.status !== 'terminated'"
                link
                type="danger"
                :loading="activeBindingId === `${row.id}:terminated`"
                :disabled="!canManageOperations"
                @click="changeBindingStatus(row, 'terminated')"
              >
                终止
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination">
          <el-pagination
            background
            layout="total, prev, pager, next"
            :current-page="bindingPagination.current"
            :page-size="bindingPagination.pageSize"
            :total="bindingPagination.total"
            @current-change="handleBindingPageChange"
          />
        </div>
      </el-tab-pane>

      <el-tab-pane label="收益台账" name="income">
        <div class="toolbar toolbar--inline">
          <el-input v-model="incomeFilters.accountId" clearable placeholder="车主 accountId" />
          <VehicleLibrarySelect v-model="incomeFilters.vehicleId" />
          <el-date-picker v-model="incomeFilters.startDate" type="date" value-format="YYYY-MM-DD" placeholder="开始日期" />
          <el-date-picker v-model="incomeFilters.endDate" type="date" value-format="YYYY-MM-DD" placeholder="结束日期" />
          <el-button type="primary" plain @click="loadIncomeLedger">查询</el-button>
        </div>

        <el-table v-loading="incomeLoading" :data="incomeLedger.incomeRecords" border empty-text="暂无收益记录">
          <el-table-column prop="orderNo" label="订单号" min-width="170" />
          <el-table-column label="车辆" min-width="210">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.vehicleName || row.vehicleId }}</strong>
                <span>{{ row.plateNumber || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="车主" min-width="180">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.ownerNames?.join('、') || row.account?.nickname || row.accountId || '--' }}</strong>
                <span>{{ row.account?.phone || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="period" label="租期" min-width="170" />
          <el-table-column label="实收" min-width="120">
            <template #default="{ row }">
              {{ formatMoney(row.amount) }}
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="120">
            <template #default="{ row }">
              <el-tag>{{ row.statusText || row.status }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="结算" width="112" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" :disabled="settlementReviewBusy" @click="openSettlementReview(row.id)">核对收益</el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination">
          <el-pagination
            background
            layout="total, prev, pager, next"
            :current-page="incomePagination.current"
            :page-size="incomePagination.pageSize"
            :total="incomePagination.total"
            @current-change="handleIncomePageChange"
          />
        </div>
      </el-tab-pane>
      <el-tab-pane v-if="canManageCosts" label="待安排的成本服务" name="cost-services" lazy>
        <HostingCostOperations mode="services" />
      </el-tab-pane>
    </el-tabs>

    <el-dialog :model-value="Boolean(costBinding)" title="托管绑定详情 · 开成本单" @close="costBinding = null">
      <HostingCostChargeForm v-if="costBinding" :key="costBinding.id" :binding-id="costBinding.id" :vehicle="costBinding.vehicle?.name || costBinding.plateNumber" :store="costBinding.vehicle?.storeName || '门店待完善'" @saved="costBinding = null" />
    </el-dialog>

    <el-drawer v-model="drawerVisible" :title="editingBindingId ? '编辑托管绑定' : '新增托管绑定'" size="520px">
      <el-form label-position="top">
        <el-form-item label="车主 accountId">
          <el-input v-model="form.accountId" :disabled="Boolean(editingBindingId)" />
        </el-form-item>
        <el-form-item label="车辆库">
          <VehicleLibrarySelect v-model="form.vehicleId" :disabled="Boolean(editingBindingId)" @change="vehicle => { if (vehicle) form.plateNumber = vehicle.licensePlate || '' }" />
        </el-form-item>
        <el-form-item label="车牌">
          <el-input v-model="form.plateNumber" />
        </el-form-item>
        <el-form-item label="来源">
          <el-input v-model="form.sourceType" />
        </el-form-item>
        <el-form-item label="运营状态">
          <el-select v-model="form.status">
            <el-option label="运营中" value="active" />
            <el-option label="已下架，不接新租赁" value="paused" />
            <el-option v-if="form.status === 'terminated'" label="已终止" value="terminated" disabled />
            <el-option label="待完善" value="pending" />
          </el-select>
        </el-form-item>
        <el-form-item label="所在位置">
          <el-input v-model="form.location" />
        </el-form-item>
        <el-form-item label="保险状态">
          <el-input v-model="form.insuranceStatus" />
        </el-form-item>
        <el-form-item label="下次维保">
          <el-date-picker v-model="form.nextMaintenanceAt" type="date" value-format="YYYY-MM-DD" />
        </el-form-item>
        <el-form-item label="合同编号">
          <el-input v-model="form.contractNo" />
        </el-form-item>
        <el-form-item label="合同状态">
          <el-select v-model="form.contractStatus">
            <el-option label="草稿" value="draft" />
            <el-option label="有效" value="active" />
            <el-option label="暂停" value="paused" />
            <el-option label="终止" value="terminated" />
            <el-option label="到期" value="expired" />
          </el-select>
        </el-form-item>
        <el-form-item label="合同起止">
          <div class="date-pair">
            <el-date-picker v-model="form.contractStartDate" type="date" value-format="YYYY-MM-DD" />
            <el-date-picker v-model="form.contractEndDate" type="date" value-format="YYYY-MM-DD" />
          </div>
        </el-form-item>
        <el-form-item label="合同文件 URL">
          <el-input v-model="form.contractFileUrl" />
        </el-form-item>
        <el-form-item label="签名资产 URL">
          <el-input v-model="form.signatureAssetUrl" />
        </el-form-item>
        <el-form-item label="车主分成比例（60% 或 70%）">
          <el-input-number v-model="form.revenueSharePercent" :min="0" :max="100" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="form.reason" type="textarea" :rows="3" />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="drawerVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeBindingId)" @click="submitBinding">保存</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<script setup lang="ts">
import VehicleLibrarySelect from '@/modules/vehicles/components/VehicleLibrarySelect.vue'
import StaticParkingConsole from './StaticParkingConsole.vue'
import HostingCostChargeForm from '../components/HostingCostChargeForm.vue'
import HostingCostOperations from '../components/HostingCostOperations.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  ElAlert,
  ElButton,
  ElDatePicker,
  ElDialog,
  ElDrawer,
  ElForm,
  ElFormItem,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag
} from 'element-plus'
import {
  createHostingVehicleBinding,
  fetchHostingIncomeLedger,
  fetchHostingSettlementReview,
  reviewHostingPickupContract,
  postHostingOrderIncome,
  fetchHostingVehicleBindings,
  setHostingPayoutPause,
  terminateHostingBinding,
  updateHostingVehicleBinding
} from '@/api/hosting'
import type { HostingAssetOperationSummary, HostingIncomeLedgerPayload, HostingVehicleBindingRecord, SubmitHostingVehicleBindingParams } from '@/api/types/hosting'
import { useAuthStore } from '@/stores/auth'
import {
  buildHostingBindingOperationStatusPlan,
  buildHostingBindingSubmitPlan,
  evaluateHostingOperationsLoad,
  normalizeHostingBindingListPayload,
  normalizeHostingIncomeLedgerPayload
} from '../hosting-operations-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}
const authStore = useAuthStore()
const settlementReviewBusy = ref(false)
let settlementPageOpen = true
onBeforeUnmount(() => { settlementPageOpen = false })
async function openSettlementReview(id: string) {
  if (settlementReviewBusy.value) return
  settlementReviewBusy.value = true
  const actor = authStore.profile?.id
  const stillCurrent = () => settlementPageOpen && !!actor && actor === authStore.profile?.id
  errorMessage.value = ''
  try {
    const result = await fetchHostingSettlementReview(id)
    const owner = result.ownerName || '待核查'
    const details = result.posted
      ? `车主 ${owner}，已入账 ${formatMoney(result.posted.amount)}。`
      : `参加分成的订单费用 ${formatMoney(result.rentalFeeBase)}。${result.ownerShareAmount == null ? '待核实合同快照及车主分成金额。' : `合同快照车主 ${owner}，分成比例 ${result.registeredSharePercent ?? '待核查'}%，车主应得 ${formatMoney(result.ownerShareAmount)}。`}${result.blockers.join('、')}`
    if (!stillCurrent()) return
    if (actor && !result.posted && result.canSettle === true && result.ownerShareAmount != null && !result.blockers.length) {
      const confirmed = await ElMessageBox.confirm(details, `确认向车主钱包入账 · ${result.orderNo}`, { confirmButtonText: '确认入账', cancelButtonText: '暂不入账' }).then(() => true, () => false)
      if (!confirmed || !stillCurrent()) return
      const posted = await postHostingOrderIncome(id)
      if (stillCurrent()) ElMessage.success(`已入账 ${formatMoney(posted.amount)}`)
    } else if (result.canReviewContract) {
      const application = await ElMessageBox.prompt(details + '。请输入原车主签约申请编号，系统将与双方签署的交车凭证核对。', '复核托管合同归档', { confirmButtonText: '继续核对', cancelButtonText: '关闭', inputPattern: /\S/, inputErrorMessage: '请填写签约申请编号' }).catch(() => null)
      if (!application || !stillCurrent()) return
      const reason = await ElMessageBox.prompt('请记录签约归档与交车凭证的核对依据。', '确认复核记录', { confirmButtonText: '保存复核并重算', cancelButtonText: '取消', inputPattern: /^.{5,300}$/, inputErrorMessage: '请填写 5 至 300 字复核依据' }).catch(() => null)
      if (!reason || !stillCurrent()) return
      await reviewHostingPickupContract(id, application.value.trim(), reason.value.trim())
      if (stillCurrent()) ElMessage.success('已保存复核记录，请重新查看订单分账结果')
    } else await ElMessageBox.alert(details, `结算核对 ${result.orderNo}`, { confirmButtonText: '关闭' }).catch(() => undefined)
  } catch (error) {
    if (stillCurrent()) errorMessage.value = error instanceof Error ? error.message : '收益结算核对失败，请重新核对流水'
  } finally {
    settlementReviewBusy.value = false
  }
}
const route = useRoute()
const isStaticParking = computed(() => route.name === 'hosting-static-parking' || String(route.query.mode || '') === 'static-parking')
const canManageOperations = computed(() => authStore.hasPermission('hosting.operations.manage'))
const canManageCosts = computed(() => authStore.hasPermission('hosting.cost.manage'))
const costBinding = ref<HostingVehicleBindingRecord | null>(null)
const emptyIncomeLedger: HostingIncomeLedgerPayload = {
  summary: {
    totalIncome: 0,
    todayPending: 0,
    monthEstimate: 0
  },
  incomeRecords: [],
  withdrawRecords: [],
  pagination: fallbackPagination
}
const emptyAssetOperationSummary: HostingAssetOperationSummary = {
  totalBindingCount: 0,
  activeBindingCount: 0,
  pausedBindingCount: 0,
  terminatedBindingCount: 0,
  pendingBindingCount: 0,
  contractActiveCount: 0,
  contractExpiringSoonCount: 0,
  contractMissingCount: 0,
  assetReadyCount: 0,
  assetRiskCount: 0,
  totalIncome: 0,
  todayPending: 0,
  monthEstimate: 0,
  averageIncomePerActiveVehicle: 0,
  assetRiskRecords: []
}

const activeTab = ref('bindings')
const bindings = ref<HostingVehicleBindingRecord[]>([])
const assetOperationSummary = ref<HostingAssetOperationSummary>({ ...emptyAssetOperationSummary })
const loading = ref(false)
const incomeLoading = ref(false)
const errorMessage = ref('')
const statusFilter = ref('active')
const keyword = ref('')
const bindingPagination = ref({ ...fallbackPagination })
const incomePagination = ref({ ...fallbackPagination })
const incomeLedger = ref(normalizeHostingIncomeLedgerPayload(emptyIncomeLedger, fallbackPagination))
const incomeFilters = ref({
  accountId: '',
  vehicleId: '',
  startDate: '',
  endDate: ''
})
const drawerVisible = ref(false)
const editingBindingId = ref('')
const originalSharePercent = ref<number | null | undefined>()
const activeBindingId = ref('')
const form = ref<SubmitHostingVehicleBindingParams>({
  status: 'active',
  sourceType: 'owner_car',
  contractStatus: 'active'
})

function formatMoney(value: number) {
  return `¥${Number(value || 0).toFixed(2)}`
}

function formatDate(value?: string | null) {
  return value ? value.slice(0, 10) : ''
}

function getBindingStatusLabel(status?: string | null) {
  return (
    {
      active: '运营中',
      paused: '已下架，不接新租赁',
      terminated: '已终止',
      pending: '待完善'
    }[status || ''] || status || '--'
  )
}

function getBindingStatusTag(status?: string | null) {
  return (
    {
      active: 'success',
      paused: 'warning',
      terminated: 'danger',
      pending: 'info'
    }[status || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info'
}

function getContractStatusLabel(status?: string | null) {
  return (
    {
      draft: '草稿',
      active: '有效',
      paused: '暂停',
      terminated: '终止',
      expired: '到期'
    }[status || ''] || status || '--'
  )
}

function getAssetRiskLabel(level?: string | null) {
  return level === 'danger' ? '高风险' : '提醒'
}

function getAssetRiskTag(level?: string | null) {
  return level === 'danger' ? 'danger' : 'warning'
}

async function loadBindings() {
  const loadPlan = evaluateHostingOperationsLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchHostingVehicleBindings({
      status: statusFilter.value || undefined,
      keyword: keyword.value || undefined,
      page: bindingPagination.value.current,
      pageSize: bindingPagination.value.pageSize
    })
    const nextState = normalizeHostingBindingListPayload(payload, bindingPagination.value)

    bindings.value = nextState.bindings
    assetOperationSummary.value = nextState.assetOperationSummary
    bindingPagination.value = nextState.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '托管绑定加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

async function loadIncomeLedger() {
  const loadPlan = evaluateHostingOperationsLoad({
    loading: incomeLoading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  incomeLoading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchHostingIncomeLedger({
      accountId: incomeFilters.value.accountId || undefined,
      vehicleId: incomeFilters.value.vehicleId || undefined,
      startDate: incomeFilters.value.startDate || undefined,
      endDate: incomeFilters.value.endDate || undefined,
      page: incomePagination.value.current,
      pageSize: incomePagination.value.pageSize
    })
    const nextState = normalizeHostingIncomeLedgerPayload(payload, incomePagination.value)

    incomeLedger.value = nextState
    incomePagination.value = nextState.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '收益台账加载失败'
    return 'error'
  } finally {
    incomeLoading.value = false
  }
}

function handleFilterChange() {
  bindingPagination.value.current = 1
  void loadBindings()
}

function handleBindingPageChange(page: number) {
  bindingPagination.value.current = page
  void loadBindings()
}

function handleIncomePageChange(page: number) {
  incomePagination.value.current = page
  void loadIncomeLedger()
}

function openCreateDrawer() {
  editingBindingId.value = ''
  originalSharePercent.value = undefined
  form.value = {
    status: 'active',
    sourceType: 'owner_car',
    contractStatus: 'active'
  }
  drawerVisible.value = true
}

function openEditDrawer(binding: HostingVehicleBindingRecord) {
  editingBindingId.value = binding.id
  originalSharePercent.value = binding.revenueSharePercent
  form.value = {
    id: binding.id,
    accountId: binding.accountId,
    vehicleId: binding.vehicleId,
    status: binding.status,
    sourceType: binding.sourceType,
    plateNumber: binding.plateNumber,
    location: binding.location ?? undefined,
    insuranceStatus: binding.insuranceStatus ?? undefined,
    nextMaintenanceAt: formatDate(binding.nextMaintenanceAt),
    contractNo: binding.contractNo ?? undefined,
    contractStatus: binding.contractStatus ?? undefined,
    contractSignedAt: formatDate(binding.contractSignedAt),
    contractStartDate: formatDate(binding.contractStartDate),
    contractEndDate: formatDate(binding.contractEndDate),
    contractFileUrl: binding.contractFileUrl ?? undefined,
    signatureAssetUrl: binding.signatureAssetUrl ?? undefined,
    revenueSharePercent: binding.revenueSharePercent ?? undefined
  }
  drawerVisible.value = true
}

function getOperationStatusTitle(status: string) {
  return (
    {
      active: '上架托管车辆',
      paused: '下架托管车辆',
      terminated: '终止托管运营'
    }[status] || '变更托管运营状态'
  )
}

function getOperationStatusPlaceholder(status: string) {
  return (
    {
      active: '例如：合同归档完成，车辆可对外运营',
      paused: '例如：车辆保养，暂时下架',
      terminated: '例如：合同终止，退出托管运营'
    }[status] || '请填写本次状态变更原因'
  )
}

async function changePayoutPause(binding: HostingVehicleBindingRecord) {
  if (!canManageOperations.value || activeBindingId.value) return
  const paused = !binding.incomePayoutPaused
  let reason: string
  try {
    const result = await ElMessageBox.prompt('请输入原因，变更将写入审计日志。', paused ? '暂停收益付款' : '恢复收益付款', {
      inputPattern: /^(?=.*\S)[\s\S]{1,500}$/,
      inputErrorMessage: '请填写变更原因，最多 500 字'
    })
    reason = String(result.value ?? '').trim()
  } catch {
    return
  }
  if (!reason || activeBindingId.value) return
  activeBindingId.value = `${binding.id}:payout`
  errorMessage.value = ''
  try {
    const result = await setHostingPayoutPause(binding.id, { paused, reason, expectedUpdatedAt: binding.updatedAt })
    binding.incomePayoutPaused = result.incomePayoutPaused
    binding.updatedAt = result.updatedAt
    ElMessage.success('收益付款状态已更新')
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '收益付款状态更新失败'
  } finally {
    activeBindingId.value = ''
  }
}

async function changeBindingStatus(binding: HostingVehicleBindingRecord, status: string) {
  let reason = ''

  try {
    const result = await ElMessageBox.prompt('请输入状态变更原因，原因将写入后端审计日志。', getOperationStatusTitle(status), {
      inputPlaceholder: getOperationStatusPlaceholder(status),
      inputPattern: /\S+/,
      inputErrorMessage: '请填写状态变更原因'
    })
    reason = String(result.value ?? '')
  } catch {
    return 'cancelled'
  }

  const plan = buildHostingBindingOperationStatusPlan({
    activeBindingId: activeBindingId.value,
    binding,
    status,
    reason,
    permissionSet: authStore.permissionSet
  })

  if (plan.status === 'busy') {
    return 'busy'
  }

  if (plan.status === 'forbidden' || plan.status === 'invalid' || plan.status === 'noop') {
    errorMessage.value = plan.message
    return plan.status
  }

  activeBindingId.value = `${plan.bindingId}:${plan.payload.status}`
  errorMessage.value = ''

  try {
    if (status === 'terminated') {
      await terminateHostingBinding(binding.id, { reason, expectedUpdatedAt: binding.updatedAt })
    } else {
      await updateHostingVehicleBinding(plan.payload)
    }
    ElMessage.success('托管运营状态已更新')
    await Promise.all([loadBindings(), loadIncomeLedger()])
    return 'updated'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '托管运营状态更新失败'
    return 'error'
  } finally {
    activeBindingId.value = ''
  }
}

async function submitBinding() {
  const submitPlan = buildHostingBindingSubmitPlan({
    activeBindingId: activeBindingId.value,
    form: form.value
  })

  if (submitPlan.status === 'busy') {
    return 'busy'
  }

  if (submitPlan.status === 'invalid') {
    errorMessage.value = submitPlan.message
    return 'invalid'
  }

  const percent = submitPlan.payload.revenueSharePercent
  if (percent === originalSharePercent.value) delete submitPlan.payload.revenueSharePercent
  else if (percent !== undefined && percent !== 60 && percent !== 70) {
    errorMessage.value = '车主收益分成比例仅支持 60% 或 70%'
    return 'invalid'
  }

  activeBindingId.value = submitPlan.bindingId || 'creating'
  errorMessage.value = ''

  try {
    if (submitPlan.bindingId) {
      await updateHostingVehicleBinding({
        ...submitPlan.payload,
        id: submitPlan.bindingId
      })
    } else {
      await createHostingVehicleBinding(submitPlan.payload)
    }

    ElMessage.success('托管绑定已保存')
    drawerVisible.value = false
    await Promise.all([loadBindings(), loadIncomeLedger()])
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '托管绑定保存失败'
    return 'error'
  } finally {
    activeBindingId.value = ''
  }
}

onMounted(() => {
  if (canManageCosts.value && !canManageOperations.value) return
  void Promise.all([loadBindings(), loadIncomeLedger()])
})
</script>

<style scoped>
.page {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
}

.page__hero {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: var(--dd-radius-lg);
  background: var(--dd-surface);
}

.page__hero h2,
.eyebrow {
  margin: 0;
}

.eyebrow {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--dd-nav);
}

.toolbar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.toolbar :deep(.el-input),
.toolbar :deep(.el-select) {
  width: 180px;
}

.toolbar--inline {
  justify-content: flex-start;
  margin-bottom: 14px;
}

.summary-row {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
}

.metric {
  display: grid;
  gap: 6px;
  padding: 16px;
  border: 1px solid var(--dd-line);
  border-radius: 16px;
  background: var(--dd-surface);
}

.metric span,
.metric small,
.summary span {
  color: var(--dd-text-secondary);
}

.metric strong {
  font-size: 24px;
}

.metric small {
  min-height: 18px;
  font-size: 12px;
  line-height: 1.5;
}

.metric--risk {
  border-color: var(--dd-danger-soft);
  background: var(--dd-danger-soft);
}

.risk-strip {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.risk-strip__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 14px;
  border: 1px solid var(--dd-line);
  border-radius: 8px;
  background: var(--dd-surface);
}

.summary {
  display: grid;
  gap: 4px;
}

.date-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

@media (max-width: 980px) {
  .page__hero,
  .toolbar {
    align-items: stretch;
    flex-direction: column;
  }

  .toolbar :deep(.el-input),
  .toolbar :deep(.el-select) {
    width: 100%;
  }

  .summary-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .risk-strip {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .summary-row {
    grid-template-columns: 1fr;
  }
}
.hosting-tabs :deep(.el-tabs__item:hover),
.hosting-tabs :deep(.el-tabs__item.is-active) {
  color: var(--dd-nav);
}

.hosting-tabs :deep(.el-tabs__active-bar) {
  background-color: var(--dd-nav);
}
</style>
