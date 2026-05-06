<template>
  <div class="page">
    <section class="section">
      <div class="toolbar">
        <div>
          <p class="eyebrow">会员中心</p>
          <h2>会员套餐与权益配置</h2>
        </div>
        <div class="toolbar__actions toolbar__actions--packages">
          <el-input v-model="packageKeyword" clearable placeholder="套餐名称 / 编号" @keyup.enter="loadMembershipData" />
          <el-select v-model="packageStatusFilter" placeholder="套餐状态" @change="loadMembershipData">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="inactive" />
          </el-select>
          <el-button type="primary" @click="loadMembershipData">刷新</el-button>
        </div>
      </div>

      <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

      <el-table v-loading="loading" :data="packages" row-key="id" border empty-text="暂无会员套餐数据">
        <el-table-column label="套餐" min-width="220">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.id }}</small>
          </template>
        </el-table-column>
        <el-table-column label="价格" min-width="130">
          <template #default="{ row }">
            {{ formatPrice(row.price) }}
            <small class="muted">原价 {{ formatPrice(row.originalPrice) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="时长" min-width="90">
          <template #default="{ row }">{{ row.durationMonths }} 个月</template>
        </el-table-column>
        <el-table-column label="权益组合" min-width="260">
          <template #default="{ row }">
            <span class="tag-list">
              <el-tag v-for="benefit in row.benefits" :key="benefit.id" effect="plain">
                {{ benefit.name }}
              </el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="策略" min-width="180">
          <template #default="{ row }">
            <el-tag :type="row.autoRenewEnabled ? 'success' : 'info'" effect="plain">
              {{ row.autoRenewEnabled ? '支持自动续费' : '不支持自动续费' }}
            </el-tag>
            <small class="muted">{{ row.autoRenewDescription }}</small>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="130">
          <template #default="{ row }">
            <span class="tag-list">
              <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
              <el-tag v-if="row.isRecommended" type="warning" effect="plain">推荐</el-tag>
            </span>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="120">
          <template #default="{ row }">
            <el-button link type="primary" @click="openPackageEditor(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section class="section">
      <div class="toolbar">
        <div>
          <p class="eyebrow">权益模板</p>
          <h2>会员权益</h2>
        </div>
        <div class="toolbar__actions toolbar__actions--benefits">
          <el-input v-model="benefitKeyword" clearable placeholder="权益名称 / 说明" @keyup.enter="loadMembershipData" />
          <el-select v-model="benefitTypeFilter" placeholder="类型" @change="loadMembershipData">
            <el-option label="全部类型" value="all" />
            <el-option label="折扣" value="DISCOUNT" />
            <el-option label="服务" value="SERVICE" />
            <el-option label="特权" value="PRIVILEGE" />
          </el-select>
          <el-select v-model="benefitStatusFilter" placeholder="状态" @change="loadMembershipData">
            <el-option label="全部状态" value="all" />
            <el-option label="启用" value="active" />
            <el-option label="停用" value="inactive" />
          </el-select>
          <el-button @click="loadMembershipData">刷新</el-button>
        </div>
      </div>

      <el-table v-loading="loading" :data="benefits" row-key="id" border empty-text="暂无会员权益数据">
        <el-table-column label="权益" min-width="200">
          <template #default="{ row }">
            <strong>{{ row.name }}</strong>
            <small class="muted">{{ row.id }}</small>
          </template>
        </el-table-column>
        <el-table-column label="类型" min-width="120">
          <template #default="{ row }">
            <el-tag effect="plain">{{ benefitTypeLabel(row.type) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="说明" min-width="240">
          <template #default="{ row }">
            {{ row.description }}
            <small v-if="row.value" class="muted">{{ row.value }}</small>
          </template>
        </el-table-column>
        <el-table-column label="关联" min-width="100">
          <template #default="{ row }">{{ row.packageCount }} 个套餐</template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag :type="row.active ? 'success' : 'info'">{{ row.active ? '启用' : '停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="120">
          <template #default="{ row }">
            <el-button link type="primary" @click="openBenefitEditor(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-drawer v-model="packageDrawerVisible" size="520px" title="编辑会员套餐">
      <el-form label-width="110px" class="editor-form">
        <el-form-item label="套餐编号">
          <strong>{{ editingPackageId }}</strong>
        </el-form-item>
        <el-form-item label="套餐名称">
          <el-input v-model="packageDraft.name" />
        </el-form-item>
        <el-form-item label="价格">
          <el-input-number v-model="packageDraft.price" :min="0" />
        </el-form-item>
        <el-form-item label="原价">
          <el-input-number v-model="packageDraft.originalPrice" :min="0" />
        </el-form-item>
        <el-form-item label="时长">
          <el-input-number v-model="packageDraft.durationMonths" :min="1" />
        </el-form-item>
        <el-form-item label="权益组合">
          <el-select v-model="packageDraft.benefitIds" multiple collapse-tags collapse-tags-tooltip placeholder="选择权益">
            <el-option
              v-for="benefit in benefitCatalog"
              :key="benefit.id"
              :label="`${benefit.name} · ${benefitTypeLabel(benefit.type)}`"
              :value="benefit.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="自动续费">
          <el-switch v-model="packageDraft.autoRenewEnabled" />
        </el-form-item>
        <el-form-item label="续费说明">
          <el-input v-model="packageDraft.autoRenewDescription" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="推荐">
          <el-switch v-model="packageDraft.isRecommended" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="packageDraft.active" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="packageDraft.sort" :min="0" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="packageDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="activePackageId === editingPackageId" @click="savePackage">
            保存套餐
          </el-button>
        </div>
      </el-form>
    </el-drawer>

    <el-drawer v-model="benefitDrawerVisible" size="520px" title="编辑会员权益">
      <el-form label-width="110px" class="editor-form">
        <el-form-item label="权益编号">
          <strong>{{ editingBenefitId }}</strong>
        </el-form-item>
        <el-form-item label="权益名称">
          <el-input v-model="benefitDraft.name" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="benefitDraft.description" type="textarea" :rows="3" />
        </el-form-item>
        <el-form-item label="图标">
          <el-input v-model="benefitDraft.icon" />
        </el-form-item>
        <el-form-item label="类型">
          <el-select v-model="benefitDraft.type">
            <el-option label="折扣" value="DISCOUNT" />
            <el-option label="服务" value="SERVICE" />
            <el-option label="特权" value="PRIVILEGE" />
          </el-select>
        </el-form-item>
        <el-form-item label="值">
          <el-input v-model="benefitDraft.value" />
        </el-form-item>
        <el-form-item label="启用">
          <el-switch v-model="benefitDraft.active" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="benefitDraft.sort" :min="0" />
        </el-form-item>
        <div class="drawer-actions">
          <el-button @click="benefitDrawerVisible = false">取消</el-button>
          <el-button type="primary" :loading="activeBenefitId === editingBenefitId" @click="saveBenefit">
            保存权益
          </el-button>
        </div>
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
  fetchAdminMembershipBenefits,
  fetchAdminMembershipPackages,
  updateAdminMembershipBenefit,
  updateAdminMembershipPackage
} from '@/api/membership'
import type {
  AdminMembershipBenefitRecord,
  AdminMembershipPackageRecord
} from '@/api/types'
import {
  buildAdminMembershipBenefitUpdatePlan,
  buildAdminMembershipPackageUpdatePlan,
  createEditableAdminMembershipBenefitDraft,
  createEditableAdminMembershipPackageDraft,
  evaluateAdminMembershipLoad,
  normalizeAdminMembershipBenefitListPayload,
  normalizeAdminMembershipBenefitTypeFilter,
  normalizeAdminMembershipPackageListPayload,
  normalizeAdminMembershipStatusFilter,
  type EditableAdminMembershipBenefitDraft,
  type EditableAdminMembershipPackageDraft
} from '../membership-page-logic'

const packages = ref<AdminMembershipPackageRecord[]>([])
const benefits = ref<AdminMembershipBenefitRecord[]>([])
const benefitCatalog = ref<AdminMembershipBenefitRecord[]>([])
const packageKeyword = ref('')
const packageStatusFilter = ref('all')
const benefitKeyword = ref('')
const benefitStatusFilter = ref('all')
const benefitTypeFilter = ref('all')
const loading = ref(false)
const errorMessage = ref('')
const packageDrawerVisible = ref(false)
const benefitDrawerVisible = ref(false)
const activePackageId = ref('')
const activeBenefitId = ref('')
const editingPackageId = ref('')
const editingBenefitId = ref('')

function createEmptyPackageDraft(): EditableAdminMembershipPackageDraft {
  return {
    name: '',
    price: 0,
    originalPrice: 0,
    durationMonths: 1,
    isRecommended: false,
    active: true,
    autoRenewEnabled: true,
    autoRenewDescription: '',
    sort: 0,
    benefitIds: []
  }
}

function createEmptyBenefitDraft(): EditableAdminMembershipBenefitDraft {
  return {
    name: '',
    description: '',
    icon: '',
    type: 'DISCOUNT',
    value: '',
    active: true,
    sort: 0
  }
}

const packageDraft = ref<EditableAdminMembershipPackageDraft>(createEmptyPackageDraft())
const benefitDraft = ref<EditableAdminMembershipBenefitDraft>(createEmptyBenefitDraft())

const benefitTypeMap: Record<string, string> = {
  DISCOUNT: '折扣',
  SERVICE: '服务',
  PRIVILEGE: '特权'
}

function benefitTypeLabel(type: string) {
  return benefitTypeMap[type] ?? type
}

function formatPrice(value: number) {
  return `¥${value}`
}

async function loadMembershipData() {
  if (evaluateAdminMembershipLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const [packagePayload, benefitPayload, catalogPayload] = await Promise.all([
      fetchAdminMembershipPackages({
        keyword: packageKeyword.value,
        status: normalizeAdminMembershipStatusFilter(packageStatusFilter.value)
      }),
      fetchAdminMembershipBenefits({
        keyword: benefitKeyword.value,
        status: normalizeAdminMembershipStatusFilter(benefitStatusFilter.value),
        type: normalizeAdminMembershipBenefitTypeFilter(benefitTypeFilter.value)
      }),
      fetchAdminMembershipBenefits()
    ])

    packages.value = normalizeAdminMembershipPackageListPayload(packagePayload).packages
    benefits.value = normalizeAdminMembershipBenefitListPayload(benefitPayload).benefits
    benefitCatalog.value = normalizeAdminMembershipBenefitListPayload(catalogPayload).benefits
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '会员数据加载失败'
  } finally {
    loading.value = false
  }
}

function openPackageEditor(packageRecord: AdminMembershipPackageRecord) {
  editingPackageId.value = packageRecord.id
  packageDraft.value = createEditableAdminMembershipPackageDraft(packageRecord)
  packageDrawerVisible.value = true
}

function openBenefitEditor(benefitRecord: AdminMembershipBenefitRecord) {
  editingBenefitId.value = benefitRecord.id
  benefitDraft.value = createEditableAdminMembershipBenefitDraft(benefitRecord)
  benefitDrawerVisible.value = true
}

async function savePackage() {
  const plan = buildAdminMembershipPackageUpdatePlan({
    activePackageId: activePackageId.value,
    packageId: editingPackageId.value,
    ...packageDraft.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activePackageId.value = plan.packageId
  try {
    await updateAdminMembershipPackage(plan.packageId, plan.payload)
    ElMessage.success('会员套餐已更新')
    packageDrawerVisible.value = false
    await loadMembershipData()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '会员套餐更新失败'
  } finally {
    activePackageId.value = ''
  }
}

async function saveBenefit() {
  const plan = buildAdminMembershipBenefitUpdatePlan({
    activeBenefitId: activeBenefitId.value,
    benefitId: editingBenefitId.value,
    ...benefitDraft.value
  })

  if (plan.status !== 'ready') {
    if (plan.status === 'invalid') ElMessage.warning(plan.message)
    return
  }

  activeBenefitId.value = plan.benefitId
  try {
    await updateAdminMembershipBenefit(plan.benefitId, plan.payload)
    ElMessage.success('会员权益已更新')
    benefitDrawerVisible.value = false
    await loadMembershipData()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '会员权益更新失败'
  } finally {
    activeBenefitId.value = ''
  }
}

onMounted(loadMembershipData)
</script>

<style scoped>
.page,
.section {
  display: grid;
  gap: 16px;
}

.section + .section {
  border-top: 1px solid var(--dd-line);
  padding-top: 20px;
}

.toolbar {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 16px;
  align-items: end;
}

.toolbar__actions {
  display: grid;
  gap: 10px;
}

.toolbar__actions--packages {
  grid-template-columns: 220px 130px auto;
}

.toolbar__actions--benefits {
  grid-template-columns: 220px 120px 130px auto;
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
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.editor-form {
  display: grid;
  gap: 4px;
}

.drawer-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding-top: 8px;
}

@media (max-width: 900px) {
  .toolbar {
    grid-template-columns: 1fr;
  }

  .toolbar__actions,
  .toolbar__actions--packages,
  .toolbar__actions--benefits {
    grid-template-columns: 1fr;
  }
}
</style>
