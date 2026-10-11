<template>
  <div class="page">
    <section class="page__hero">
      <div>
        <p class="eyebrow">众筹运营</p>
        <h2>众筹项目审核与资产台账</h2>
      </div>

      <div class="toolbar">
        <el-select v-model="statusFilter" placeholder="筛选状态" clearable @change="handleFilterChange">
          <el-option label="待审核" value="pending" />
          <el-option label="募集中" value="funding" />
          <el-option label="募集成功" value="success" />
          <el-option label="已驳回" value="rejected" />
        </el-select>
        <el-button @click="loadAll">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-tabs>
      <el-tab-pane label="项目审核">
        <el-table v-loading="loading" :data="projects" border empty-text="暂无众筹项目">
          <el-table-column prop="projectNo" label="项目编号" min-width="180" />
          <el-table-column label="项目信息" min-width="240">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.title }}</strong>
                <span>{{ row.model?.brand || '--' }} / {{ row.model?.name || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="发起人" min-width="180">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.initiator?.name || '--' }}</strong>
                <span>{{ row.createdAt ? formatDateTime(row.createdAt) : '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="募集目标" min-width="160">
            <template #default="{ row }">
              <div class="metric">
                <strong>{{ formatTargetAmount(row) }}</strong>
                <span>{{ row.totalShares }} 份 / {{ formatUnitPrice(row.pricePerShare) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="募集进度" min-width="160">
            <template #default="{ row }">
              <div class="metric">
                <strong>{{ formatProgress(row.progress) }}</strong>
                <span>{{ row.soldShares }} / {{ row.totalShares }} 份</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="参与人数" min-width="110" align="center">
            <template #default="{ row }">
              {{ row.participantCount }}
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="120">
            <template #default="{ row }">
              <el-tag :type="getStatusTagType(row.status)">
                {{ getStatusLabel(row.status, row.statusText) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="审核备注" min-width="220">
            <template #default="{ row }">
              {{ row.reviewRemark || '--' }}
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="180" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="row.status === 'pending'"
                link
                type="success"
                :loading="activeProjectId === row.id && activeAction === 'approve'"
                @click="handleReview(row, 'approve')"
              >
                审核通过
              </el-button>
              <el-button
                v-if="row.status === 'pending'"
                link
                type="danger"
                :loading="activeProjectId === row.id && activeAction === 'reject'"
                @click="handleReview(row, 'reject')"
              >
                驳回
              </el-button>
              <span v-else class="action-placeholder">已处理</span>
            </template>
          </el-table-column>
        </el-table>

        <div class="pagination">
          <el-pagination
            background
            layout="total, prev, pager, next"
            :current-page="pagination.current"
            :page-size="pagination.pageSize"
            :total="pagination.total"
            @current-change="handlePageChange"
          />
        </div>
      </el-tab-pane>

      <el-tab-pane label="车型维护">
        <section class="form-grid">
          <el-input v-model="modelForm.id" placeholder="车型 ID，可留空自动生成" />
          <el-input v-model="modelForm.name" placeholder="车型名称" />
          <el-input v-model="modelForm.brand" placeholder="品牌" />
          <label class="asset-upload">
            <span>封面图片</span>
            <input
              type="file"
              accept="image/*"
              :disabled="!modelForm.id || modelUploading"
              @change="handleModelAssetUpload($event, 'cover')"
            />
          </label>
          <label class="asset-upload">
            <span>相册图片</span>
            <input
              type="file"
              accept="image/*"
              multiple
              :disabled="!modelForm.id || modelUploading"
              @change="handleModelAssetUpload($event, 'gallery')"
            />
          </label>
          <span v-if="!modelForm.id" class="asset-hint">请先保存车型，再上传媒体</span>
          <el-input-number v-model="modelForm.purchasePrice" :min="0" placeholder="采购价" />
          <el-input-number v-model="modelForm.suggestedShares" :min="1" placeholder="建议份数" />
          <el-input-number v-model="modelForm.suggestedPricePerShare" :min="0" placeholder="每份金额" />
          <el-input-number v-model="modelForm.estimatedMonthlyIncome" :min="0" placeholder="预计月收益" />
          <el-input-number v-model="modelForm.estimatedAnnualReturn" :min="0" placeholder="预计年化" />
          <el-select v-model="modelForm.status" placeholder="状态">
            <el-option label="上架" value="active" />
            <el-option label="下架" value="inactive" />
          </el-select>
          <el-switch v-model="modelForm.isRecommended" active-text="推荐" inactive-text="普通" />
          <div class="form-actions">
            <el-button type="primary" :loading="Boolean(activeModelId)" @click="handleSaveModel">保存车型</el-button>
            <el-button @click="resetModelForm">清空</el-button>
          </div>
        </section>

        <el-table v-loading="operationsLoading" :data="models" border empty-text="暂无众筹车型">
          <el-table-column prop="id" label="车型 ID" min-width="170" />
          <el-table-column label="车型" min-width="200">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.name }}</strong>
                <span>{{ row.brand }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="采购价" min-width="120">
            <template #default="{ row }">{{ formatAmount(row.purchasePrice) }}</template>
          </el-table-column>
          <el-table-column label="份额建议" min-width="160">
            <template #default="{ row }">{{ row.suggestedShares }} 份 / {{ formatAmount(row.suggestedPricePerShare) }}</template>
          </el-table-column>
          <el-table-column label="预计收益" min-width="160">
            <template #default="{ row }">{{ formatAmount(row.estimatedMonthlyIncome) }} / 月</template>
          </el-table-column>
          <el-table-column label="状态" min-width="100">
            <template #default="{ row }">
              <el-tag :type="row.status === 'active' ? 'success' : 'info'">{{ getModelStatusLabel(row.status) }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" min-width="120" fixed="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="editModel(row)">编辑</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="认购订单">
        <el-table v-loading="operationsLoading" :data="subscriptions" border empty-text="暂无认购订单">
          <el-table-column prop="subscriptionNo" label="认购单" min-width="170" />
          <el-table-column label="项目" min-width="220">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.projectTitle }}</strong>
                <span>{{ row.projectNo }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="认购人" min-width="180">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.account?.nickname || row.contactName || '--' }}</strong>
                <span>{{ row.account?.phone || row.contactPhone || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="shareCount" label="份数" min-width="90" />
          <el-table-column label="金额" min-width="120">
            <template #default="{ row }">{{ formatAmount(row.amount) }}</template>
          </el-table-column>
          <el-table-column label="时间" min-width="180">
            <template #default="{ row }">{{ row.createdAt ? formatDateTime(row.createdAt) : '--' }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="份额台账">
        <el-table v-loading="operationsLoading" :data="shareLedgers" border empty-text="暂无份额台账">
          <el-table-column label="项目" min-width="220">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.projectTitle }}</strong>
                <span>{{ row.projectNo }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="持有人" min-width="180">
            <template #default="{ row }">
              <div class="summary">
                <strong>{{ row.account?.nickname || '--' }}</strong>
                <span>{{ row.account?.phone || '--' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="shareCount" label="持有份数" min-width="110" />
          <el-table-column label="投资金额" min-width="120">
            <template #default="{ row }">{{ formatAmount(row.investmentAmount) }}</template>
          </el-table-column>
          <el-table-column label="预计月收益" min-width="130">
            <template #default="{ row }">{{ formatAmount(row.estimatedMonthlyIncome) }}</template>
          </el-table-column>
          <el-table-column prop="subscriptionCount" label="认购次数" min-width="110" />
          <el-table-column label="最近认购" min-width="180">
            <template #default="{ row }">{{ row.latestSubscribedAt ? formatDateTime(row.latestSubscribedAt) : '--' }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElInput,
  ElInputNumber,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElPagination,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTable,
  ElTableColumn,
  ElTabs,
  ElTag
} from 'element-plus'
import {
  createCrowdfundingModel,
  fetchCrowdfundingModels,
  fetchCrowdfundingProjects,
  fetchCrowdfundingShareLedger,
  fetchCrowdfundingSubscriptions,
  reviewCrowdfundingProject,
  uploadCrowdfundingModelAsset,
  updateCrowdfundingModel
} from '@/api/crowdfunding'
import type { CrowdfundingModelRecord, CrowdfundingProjectRecord, CrowdfundingProjectStatus, CrowdfundingShareLedgerRecord, CrowdfundingSubscriptionRecord, SubmitCrowdfundingModelParams } from '@/api/types/crowdfunding'
import { formatAmount, formatDateTime } from '@/modules/orders/order-utils'
import {
  buildCrowdfundingModelSubmitPlan,
  buildCrowdfundingProjectReviewPlan,
  evaluateCrowdfundingProjectLoad,
  normalizeCrowdfundingModelListPayload,
  normalizeCrowdfundingProjectListPayload,
  normalizeCrowdfundingShareLedgerListPayload,
  normalizeCrowdfundingStatusFilter,
  normalizeCrowdfundingSubscriptionListPayload
} from '../crowdfunding-project-page-logic'

const projects = ref<CrowdfundingProjectRecord[]>([])
const models = ref<CrowdfundingModelRecord[]>([])
const subscriptions = ref<CrowdfundingSubscriptionRecord[]>([])
const shareLedgers = ref<CrowdfundingShareLedgerRecord[]>([])
const loading = ref(false)
const operationsLoading = ref(false)
const errorMessage = ref('')
const statusFilter = ref<CrowdfundingProjectStatus | ''>('pending')
const activeProjectId = ref('')
const activeAction = ref<'approve' | 'reject' | ''>('')
const activeModelId = ref('')
const pagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})
const operationsPagination = ref({
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
})
const modelForm = ref<SubmitCrowdfundingModelParams>({
  status: 'active',
  isRecommended: false,
  purchasePrice: 300000,
  suggestedShares: 12,
  suggestedPricePerShare: 25000,
  estimatedMonthlyIncome: 6000,
  estimatedAnnualReturn: 8,
  description: '适合家庭出游和长途旅行的众筹车型',
  specifications: {}
})
const modelUploading = ref(false)

function formatUnitPrice(value?: number | null) {
  return typeof value === 'number' ? `${formatAmount(value)} / 份` : '--'
}

function formatTargetAmount(project: CrowdfundingProjectRecord) {
  const targetAmount =
    typeof project.targetAmount === 'number' ? project.targetAmount : project.totalShares * project.pricePerShare

  return formatAmount(targetAmount)
}

function formatProgress(value?: number | null) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '--'
  }

  return `${Math.max(0, Math.min(100, value))}%`
}

function getStatusLabel(status?: string | null, statusText?: string | null) {
  if (statusText) {
    return statusText
  }

  return (
    {
      pending: '待审核',
      funding: '募集中',
      success: '募集成功',
      rejected: '已驳回'
    }[status || ''] || '--'
  )
}

function getStatusTagType(status?: string | null) {
  return (
    {
      pending: 'warning',
      funding: 'primary',
      success: 'success',
      rejected: 'danger'
    }[status || ''] || 'info'
  ) as 'success' | 'warning' | 'danger' | 'info' | 'primary'
}

function getModelStatusLabel(status?: string | null) {
  return status === 'active' ? '上架' : '下架'
}

async function loadProjects() {
  const loadPlan = evaluateCrowdfundingProjectLoad({
    loading: loading.value
  })

  if (loadPlan.status === 'busy') {
    return 'busy'
  }

  loading.value = true
  errorMessage.value = ''

  try {
    const payload = await fetchCrowdfundingProjects({
      status: normalizeCrowdfundingStatusFilter(statusFilter.value),
      page: pagination.value.current,
      pageSize: pagination.value.pageSize
    })
    const nextState = normalizeCrowdfundingProjectListPayload(payload, pagination.value)

    projects.value = nextState.projects
    pagination.value = nextState.pagination
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '众筹项目加载失败'
    return 'error'
  } finally {
    loading.value = false
  }
}

async function loadOperations() {
  if (operationsLoading.value) {
    return 'busy'
  }

  operationsLoading.value = true
  try {
    const [modelPayload, subscriptionPayload, ledgerPayload] = await Promise.all([
      fetchCrowdfundingModels({ page: 1, pageSize: 50 }),
      fetchCrowdfundingSubscriptions({ page: 1, pageSize: 50 }),
      fetchCrowdfundingShareLedger({ page: 1, pageSize: 50 })
    ])

    models.value = normalizeCrowdfundingModelListPayload(modelPayload, operationsPagination.value).models
    subscriptions.value = normalizeCrowdfundingSubscriptionListPayload(
      subscriptionPayload,
      operationsPagination.value
    ).subscriptions
    shareLedgers.value = normalizeCrowdfundingShareLedgerListPayload(ledgerPayload, operationsPagination.value).ledgers
    return 'loaded'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '众筹运营台账加载失败'
    return 'error'
  } finally {
    operationsLoading.value = false
  }
}

async function loadAll() {
  await Promise.all([loadProjects(), loadOperations()])
}

function handleFilterChange() {
  pagination.value.current = 1
  void loadProjects()
}

function handlePageChange(page: number) {
  pagination.value.current = page
  void loadProjects()
}

async function handleReview(project: CrowdfundingProjectRecord, action: 'approve' | 'reject') {
  const actionPlan = buildCrowdfundingProjectReviewPlan({
    activeProjectId: activeProjectId.value,
    activeAction: activeAction.value,
    project,
    action
  })

  if (actionPlan.status === 'busy') {
    return 'busy'
  }

  if (actionPlan.status === 'invalid' || actionPlan.status === 'not_reviewable') {
    errorMessage.value = actionPlan.message
    return actionPlan.status
  }

  let remark = ''

  if (action === 'approve') {
    const confirmed = await ElMessageBox.confirm(
      `确认通过项目 ${actionPlan.projectNo} 的审核，并将其推进到募集中吗？`,
      '众筹项目审核通过',
      {
        type: 'warning'
      }
    ).catch(() => false)

    if (!confirmed) {
      return 'cancelled'
    }
  } else {
    const promptResult = await ElMessageBox.prompt(
      `请填写项目 ${actionPlan.projectNo} 的驳回原因，发起人会看到这条审核备注。`,
      '驳回众筹项目',
      {
        inputPlaceholder: '例如：项目资料不完整',
        inputPattern: /\S+/,
        inputErrorMessage: '请填写驳回原因'
      }
    ).catch(() => null)

    if (!promptResult) {
      return 'cancelled'
    }

    remark = promptResult.value.trim()
  }

  activeProjectId.value = actionPlan.projectId
  activeAction.value = actionPlan.action
  errorMessage.value = ''

  try {
    const payload = await reviewCrowdfundingProject({
      id: actionPlan.projectId,
      action: actionPlan.action,
      remark: remark || undefined
    })

    ElMessage.success(
      actionPlan.action === 'approve'
        ? `项目 ${payload.projectNo} 已审核通过`
        : `项目 ${payload.projectNo} 已驳回`
    )
    await loadProjects()
    return 'reviewed'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '众筹项目审核失败'
    return 'error'
  } finally {
    activeProjectId.value = ''
    activeAction.value = ''
  }
}

function editModel(model: CrowdfundingModelRecord) {
  modelForm.value = {
    id: model.id,
    name: model.name,
    brand: model.brand,
    thumbnailAssetId: '',
    purchasePrice: model.purchasePrice,
    suggestedShares: model.suggestedShares,
    suggestedPricePerShare: model.suggestedPricePerShare,
    estimatedMonthlyIncome: model.estimatedMonthlyIncome,
    estimatedAnnualReturn: model.estimatedAnnualReturn,
    description: model.description || '',
    specifications: model.specifications || {},
    isRecommended: model.isRecommended,
    sort: model.sort,
    status: model.status === 'inactive' ? 'inactive' : 'active',
  }
}

function resetModelForm() {
  modelForm.value = {
    status: 'active',
    isRecommended: false,
    purchasePrice: 300000,
    suggestedShares: 12,
    suggestedPricePerShare: 25000,
    estimatedMonthlyIncome: 6000,
    estimatedAnnualReturn: 8,
    description: '适合家庭出游和长途旅行的众筹车型',
    specifications: {},
    thumbnailAssetId: '',
    imageAssetIds: []
  }
}

async function handleModelAssetUpload(event: Event, purpose: 'cover' | 'gallery') {
  const input = event.target as HTMLInputElement
  const modelId = modelForm.value.id?.trim()
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (!modelId || files.length === 0) {
    return
  }

  modelUploading.value = true
  errorMessage.value = ''
  try {
    for (const file of purpose === 'cover' ? files.slice(0, 1) : files) {
      const uploaded = await uploadCrowdfundingModelAsset(modelId, file, purpose)
      const assetId = uploaded.assetId?.trim()
      if (!assetId) {
        throw new Error('媒体上传未返回资产 ID')
      }
      if (purpose === 'cover') {
        modelForm.value.thumbnailAssetId = assetId
      } else {
        modelForm.value.imageAssetIds = Array.from(new Set([...(modelForm.value.imageAssetIds ?? []), assetId]))
      }
    }
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '众筹车型媒体上传失败'
  } finally {
    modelUploading.value = false
  }
}

async function handleSaveModel() {
  const plan = buildCrowdfundingModelSubmitPlan({
    activeModelId: activeModelId.value,
    form: modelForm.value
  })

  if (plan.status !== 'ready') {
    if ('message' in plan) {
      errorMessage.value = plan.message || '众筹车型表单不完整'
    }
    return plan.status
  }

  const existing = plan.modelId ? models.value.some((model) => model.id === plan.modelId) : false
  activeModelId.value = plan.modelId || 'new'
  errorMessage.value = ''

  try {
    if (existing && plan.modelId) {
      await updateCrowdfundingModel({ ...plan.payload, id: plan.modelId })
      ElMessage.success('众筹车型已更新')
    } else {
      const created = await createCrowdfundingModel(plan.payload)
      modelForm.value.id = created.id
      ElMessage.success('众筹车型已创建')
    }
    await loadOperations()
    return 'saved'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '众筹车型保存失败'
    return 'error'
  } finally {
    activeModelId.value = ''
  }
}

onMounted(() => {
  void loadAll()
})
</script>

<style scoped>
.page {
  display: grid;
  gap: 20px;
}

.page__hero {
  display: flex;
  align-items: end;
  justify-content: space-between;
  gap: 16px;
  padding: 24px;
  border: 1px solid var(--dd-line);
  border-radius: 24px;
  background: var(--dd-card);
}

.page__hero h2,
.eyebrow {
  margin: 0;
}

.eyebrow {
  margin-bottom: 8px;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  font-size: 12px;
  color: rgba(22, 33, 47, 0.56);
}

.toolbar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(160px, 1fr));
  gap: 12px;
  align-items: center;
  margin-bottom: 16px;
}

.form-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.asset-upload {
  display: grid;
  gap: 6px;
  padding: 10px 12px;
  border: 1px dashed var(--dd-line);
  border-radius: 8px;
  color: rgba(22, 33, 47, 0.72);
  font-size: 13px;
}

.asset-upload input {
  width: 100%;
}

.asset-hint {
  color: rgba(22, 33, 47, 0.56);
  font-size: 12px;
}

.summary,
.metric {
  display: grid;
  gap: 4px;
}

.summary strong,
.metric strong {
  font-size: 14px;
}

.summary span,
.metric span,
.action-placeholder {
  color: rgba(22, 33, 47, 0.64);
}

.pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: 16px;
}

@media (max-width: 960px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
