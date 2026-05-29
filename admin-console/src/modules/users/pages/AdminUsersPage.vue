<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">用户中心</p>
        <h2>账号与驾驶证审核</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="手机号 / 昵称" @keyup.enter="loadUsers" />
        <el-select v-model="statusFilter" placeholder="状态" @change="loadUsers">
          <el-option label="全部状态" value="all" />
          <el-option label="正常" value="active" />
          <el-option label="冻结" value="frozen" />
          <el-option label="停用" value="disabled" />
        </el-select>
        <el-select v-model="riskLevelFilter" placeholder="风险" @change="loadUsers">
          <el-option label="全部风险" value="all" />
          <el-option label="正常" value="normal" />
          <el-option label="关注" value="watch" />
          <el-option label="限制" value="restricted" />
          <el-option label="阻断" value="blocked" />
        </el-select>
        <el-button :loading="exporting" @click="handleExport">导出</el-button>
        <el-button type="primary" @click="loadUsers">刷新</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <el-table v-loading="loading" :data="users" row-key="id" border empty-text="暂无用户数据">
      <el-table-column label="账号" min-width="190">
        <template #default="{ row }">
          <strong>{{ row.nickname || row.phone }}</strong>
          <small class="muted">{{ row.phone }}</small>
        </template>
      </el-table-column>
      <el-table-column prop="userType" label="类型" min-width="110" />
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'warning'">{{ row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="风险" min-width="190">
        <template #default="{ row }">
          <div class="risk-cell">
            <el-tag :type="getRiskTagType(row.riskLevel)">{{ getRiskLabel(row.riskLevel) }}</el-tag>
            <div v-if="row.riskTags?.length" class="risk-cell__tags">
              <el-tag v-for="tag in row.riskTags" :key="tag" size="small" type="info">{{ tag }}</el-tag>
            </div>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="驾驶证" min-width="120">
        <template #default="{ row }">
          <el-tag :type="row.driverLicense?.status === 'approved' ? 'success' : 'warning'">
            {{ row.driverLicense?.status || 'missing' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="业务摘要" min-width="220">
        <template #default="{ row }">
          订单 {{ row.summary.orderCount }} / 券 {{ row.summary.couponCount }} / 流水 {{ row.summary.walletTransactionCount }}
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="240">
        <template #default="{ row }">
          <el-button link type="primary" @click="showDetail(row)">详情</el-button>
          <el-button link type="success" :loading="activeUserId === row.id" @click="handleDriverLicense(row, 'approve')">
            通过驾照
          </el-button>
          <el-button link type="danger" :loading="activeUserId === row.id" @click="handleDriverLicense(row, 'reject')">
            驳回驾照
          </el-button>
          <el-button link :loading="activeUserId === row.id" @click="handleStatus(row, row.status === 'active' ? 'frozen' : 'active')">
            {{ row.status === 'active' ? '冻结' : '恢复' }}
          </el-button>
          <el-button link type="warning" :loading="activeUserId === row.id" @click="openRiskDialog(row)">
            风险标记
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="detailVisible" size="560px" title="用户详情">
      <div v-if="selectedUserDetail" class="detail-panel">
        <section class="detail-section detail-section--header">
          <div class="detail-header">
            <div>
              <h3>{{ selectedUserDetail.nickname || selectedUserDetail.phone }}</h3>
              <p>{{ selectedUserDetail.phone }} / {{ selectedUserDetail.status }} / {{ getRiskLabel(selectedUserDetail.riskLevel) }}</p>
            </div>
            <div class="detail-header__actions">
              <el-button type="warning" :disabled="Boolean(activeUserId)" @click="openFreezeDialog">新增冻结</el-button>
            </div>
          </div>
        </section>
        <section v-for="section in detailSections" :key="section.key" class="detail-section">
          <h4>{{ section.title }}</h4>
          <div v-if="section.key === 'overview'" class="overview-grid">
            <span v-for="row in section.rows" :key="String(row)">{{ row }}</span>
          </div>
          <div v-else-if="section.key === 'walletFreezes'" class="freeze-list">
            <article v-for="freeze in section.rows" :key="String(freeze.id || freeze.freezeNo || freeze.relatedId)" class="freeze-card">
              <div class="freeze-card__header">
                <strong>{{ freeze.freezeNo || freeze.id }}</strong>
                <el-tag :type="freeze.status === 'active' ? 'warning' : 'info'">{{ freeze.status }}</el-tag>
              </div>
              <p>{{ freeze.freezeType }} / {{ freeze.reason || '无原因' }}</p>
              <p>金额 {{ freeze.amount }}，剩余 {{ freeze.remainingAmount }}，已扣减 {{ freeze.deductedAmount || 0 }}，已释放 {{ freeze.releasedAmount || 0 }}</p>
              <p v-if="freeze.relatedType || freeze.relatedId" class="muted">关联 {{ freeze.relatedType || '-' }} / {{ freeze.relatedId || '-' }}</p>
              <div class="freeze-card__actions">
                <el-button
                  v-if="freeze.status === 'active'"
                  size="small"
                  type="warning"
                  :loading="activeUserId === selectedUserDetail.id"
                  @click="openFreezeActionDialog(freeze, 'release')"
                >
                  释放
                </el-button>
                <el-button
                  v-if="freeze.status === 'active'"
                  size="small"
                  type="danger"
                  :loading="activeUserId === selectedUserDetail.id"
                  @click="openFreezeActionDialog(freeze, 'deduct')"
                >
                  扣减
                </el-button>
              </div>
            </article>
          </div>
          <div v-else-if="section.key === 'invite'" class="invite-governance">
            <div class="invite-governance__status">
              <div>
                <span class="muted">Relation status</span>
                <el-tag :type="getInviteRelationTagType(selectedUserDetail.invite.relation?.status)">
                  {{ selectedUserDetail.invite.relation?.status || 'unknown' }}
                </el-tag>
              </div>
              <div>
                <span class="muted">Referrer</span>
                <strong>{{ selectedUserDetail.invite.referrer?.nickname || selectedUserDetail.invite.referrer?.phone || '-' }}</strong>
              </div>
              <div>
                <span class="muted">Recent invitees</span>
                <strong>{{ selectedUserDetail.invite.invitedAccounts.length }}</strong>
              </div>
            </div>
            <p v-if="selectedUserDetail.invite.relation?.remark" class="muted">
              {{ selectedUserDetail.invite.relation.remark }}
            </p>
            <div class="invite-governance__actions">
              <el-button size="small" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('freeze')">Freeze</el-button>
              <el-button size="small" type="warning" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('clear')">Clear</el-button>
              <el-button size="small" type="success" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('restore')">Restore</el-button>
              <el-button size="small" type="primary" :loading="activeUserId === selectedUserDetail.id" @click="openInviteRelationDialog('rebind')">Rebind</el-button>
            </div>
            <div v-if="selectedUserDetail.invite.invitedAccounts.length" class="invite-governance__invited">
              <pre v-for="account in selectedUserDetail.invite.invitedAccounts" :key="String(account.id)">{{ formatDetailRow(account) }}</pre>
            </div>
          </div>
          <div v-else-if="section.rows.length" class="detail-list">
            <pre v-for="(row, index) in section.rows" :key="index">{{ formatDetailRow(row) }}</pre>
          </div>
          <p v-else class="muted">暂无数据</p>
        </section>
      </div>
    </el-drawer>

    <el-dialog v-model="riskVisible" width="520px" title="用户风险标记">
      <el-form label-width="88px">
        <el-form-item label="风险等级">
          <el-radio-group v-model="riskForm.riskLevel">
            <el-radio-button label="normal">正常</el-radio-button>
            <el-radio-button label="watch">关注</el-radio-button>
            <el-radio-button label="restricted">限制</el-radio-button>
            <el-radio-button label="blocked">阻断</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="风险标签">
          <el-input v-model="riskForm.riskTags" placeholder="多个标签用逗号分隔" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="riskForm.riskRemark" type="textarea" :rows="3" maxlength="300" show-word-limit />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="riskForm.reason" type="textarea" :rows="2" maxlength="200" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="riskVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeUserId)" @click="submitRiskUpdate">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="freezeVisible" width="560px" title="钱包冻结">
      <el-form label-width="100px">
        <el-form-item label="冻结金额">
          <el-input v-model="freezeForm.amount" placeholder="例如 120.5" />
        </el-form-item>
        <el-form-item label="冻结类型">
          <el-input v-model="freezeForm.freezeType" placeholder="risk_review / incident_compensation" />
        </el-form-item>
        <el-form-item label="关联类型">
          <el-input v-model="freezeForm.relatedType" placeholder="order / order_incident" />
        </el-form-item>
        <el-form-item label="关联ID">
          <el-input v-model="freezeForm.relatedId" placeholder="可选" />
        </el-form-item>
        <el-form-item label="原因">
          <el-input v-model="freezeForm.reason" type="textarea" :rows="3" maxlength="300" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="freezeVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeUserId)" @click="submitFreezeCreate">创建冻结</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="freezeActionVisible" width="520px" :title="freezeActionMode === 'release' ? '释放冻结' : '扣减冻结'">
      <el-form label-width="88px">
        <el-form-item label="冻结记录">
          <el-input :model-value="freezeActionTarget?.freezeNo || freezeActionTarget?.id || ''" disabled />
        </el-form-item>
        <el-form-item label="操作原因">
          <el-input v-model="freezeActionReason" type="textarea" :rows="3" maxlength="300" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="freezeActionVisible = false">取消</el-button>
        <el-button type="primary" :loading="Boolean(activeUserId)" @click="submitFreezeAction">
          {{ freezeActionMode === 'release' ? '确认释放' : '确认扣减' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="inviteRelationVisible" width="540px" :title="getInviteRelationActionLabel(inviteRelationForm.action)">
      <el-form label-width="96px">
        <el-form-item label="Action">
          <el-radio-group v-model="inviteRelationForm.action">
            <el-radio-button label="freeze">Freeze</el-radio-button>
            <el-radio-button label="clear">Clear</el-radio-button>
            <el-radio-button label="restore">Restore</el-radio-button>
            <el-radio-button label="rebind">Rebind</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <template v-if="inviteRelationForm.action === 'rebind'">
          <el-form-item label="Referrer ID">
            <el-input v-model="inviteRelationForm.referrerAccountId" placeholder="referrer account id" />
          </el-form-item>
          <el-form-item label="Invite code">
            <el-input v-model="inviteRelationForm.inviteCode" placeholder="DDCOMM01" />
          </el-form-item>
        </template>
        <el-form-item label="Reason">
          <el-input v-model="inviteRelationForm.reason" type="textarea" :rows="3" maxlength="300" show-word-limit />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="inviteRelationVisible = false">Cancel</el-button>
        <el-button type="primary" :loading="Boolean(activeUserId)" @click="submitInviteRelationUpdate">Confirm</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElAlert, ElButton, ElDialog, ElDrawer, ElForm, ElFormItem, ElInput, ElMessage, ElMessageBox, ElOption, ElRadioButton, ElRadioGroup, ElSelect, ElTable, ElTableColumn, ElTag } from 'element-plus'
import { createAdminUserWalletFreeze, deductAdminUserWalletFreeze, exportAdminUsers, fetchAdminUserDetail, fetchAdminUsers, releaseAdminUserWalletFreeze, reviewAdminUserDriverLicense, updateAdminUserInviteRelation, updateAdminUserRisk, updateAdminUserStatus } from '@/api/users'
import type { AdminInviteRelationAction, AdminUserRecord, AdminUserRiskLevel, AdminUserWalletFreezeLedgerRecord } from '@/api/types'
import {
  buildAdminUserExportPlan,
  buildAdminUserInviteRelationPlan,
  buildAdminUserRiskUpdatePlan,
  buildAdminUserStatusPlan,
  buildAdminUserWalletFreezeCreatePlan,
  buildAdminUserWalletFreezeDeductPlan,
  buildAdminUserWalletFreezeReleasePlan,
  buildUserDetailSections,
  buildDriverLicenseReviewPlan,
  evaluateAdminUserLoad,
  normalizeAdminUserDetailPayload,
  normalizeAdminUserListPayload,
  normalizeAdminUserStatusFilter,
  USER_RISK_BLOCK_SECOND_CONFIRM_TEXT
} from '../admin-users-page-logic'

const users = ref<AdminUserRecord[]>([])
const keyword = ref('')
const statusFilter = ref('all')
const riskLevelFilter = ref('all')
const loading = ref(false)
const exporting = ref(false)
const errorMessage = ref('')
const activeUserId = ref('')
const detailVisible = ref(false)
const selectedUserDetail = ref<ReturnType<typeof normalizeAdminUserDetailPayload> | null>(null)
const detailSections = computed(() => selectedUserDetail.value ? buildUserDetailSections(selectedUserDetail.value) : [])
const freezeVisible = ref(false)
const freezeForm = ref({
  amount: '',
  freezeType: 'risk_review',
  relatedType: '',
  relatedId: '',
  reason: ''
})
const freezeActionVisible = ref(false)
const freezeActionMode = ref<'release' | 'deduct'>('release')
const freezeActionTarget = ref<AdminUserWalletFreezeLedgerRecord | null>(null)
const freezeActionReason = ref('')
const riskVisible = ref(false)
const riskUser = ref<AdminUserRecord>()
const riskForm = ref({
  riskLevel: 'normal' as AdminUserRiskLevel,
  riskTags: '',
  riskRemark: '',
  reason: '',
  secondConfirmText: ''
})
const inviteRelationVisible = ref(false)
const inviteRelationForm = ref({
  action: 'freeze' as AdminInviteRelationAction,
  referrerAccountId: '',
  inviteCode: '',
  reason: ''
})
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })

const riskLabels: Record<AdminUserRiskLevel, string> = {
  normal: '正常',
  watch: '关注',
  restricted: '限制',
  blocked: '阻断'
}

function getRiskLabel(level: AdminUserRiskLevel) {
  return riskLabels[level] ?? level
}

function getRiskTagType(level: AdminUserRiskLevel) {
  if (level === 'normal') {
    return 'success'
  }
  if (level === 'watch') {
    return 'warning'
  }
  return 'danger'
}

function getInviteRelationTagType(status: unknown) {
  if (status === 'active') {
    return 'success'
  }
  if (status === 'frozen') {
    return 'warning'
  }
  if (status === 'cleared') {
    return 'info'
  }
  return 'danger'
}

function getInviteRelationActionLabel(action: AdminInviteRelationAction) {
  const labels: Record<AdminInviteRelationAction, string> = {
    freeze: 'Freeze invite relation',
    clear: 'Clear invite relation',
    restore: 'Restore invite relation',
    rebind: 'Rebind invite relation'
  }

  return labels[action] ?? 'Invite relation action'
}

async function loadUsers() {
  if (evaluateAdminUserLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchAdminUsers({
      keyword: keyword.value,
      userType: 'customer',
      status: normalizeAdminUserStatusFilter(statusFilter.value),
      riskLevel: riskLevelFilter.value,
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeAdminUserListPayload(payload, pagination.value)
    users.value = normalized.users
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '用户数据加载失败'
  } finally {
    loading.value = false
  }
}

function downloadTextFile(filename: string, text: string) {
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

async function handleExport() {
  const plan = buildAdminUserExportPlan({
    exporting: exporting.value,
    filters: {
      keyword: keyword.value,
      userType: 'customer',
      status: statusFilter.value,
      riskLevel: riskLevelFilter.value,
      pageSize: 500
    }
  })

  if (plan.status !== 'ready') {
    return
  }

  exporting.value = true
  errorMessage.value = ''
  try {
    const payload = await exportAdminUsers(plan.query)
    downloadTextFile(`${payload.exportBatchNo}.csv`, payload.csvText)
    ElMessage.success(`已导出 ${payload.summary.total} 条用户数据`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '用户导出失败'
  } finally {
    exporting.value = false
  }
}

async function showDetail(user: AdminUserRecord) {
  try {
    const detail = await fetchAdminUserDetail(user.id)
    selectedUserDetail.value = normalizeAdminUserDetailPayload(detail)
    detailVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '用户详情加载失败'
  }
}

async function refreshSelectedUserDetail() {
  if (!selectedUserDetail.value?.id) {
    return
  }

  const detail = await fetchAdminUserDetail(selectedUserDetail.value.id)
  selectedUserDetail.value = normalizeAdminUserDetailPayload(detail)
}

function formatDetailRow(row: unknown) {
  if (typeof row === 'string') {
    return row
  }

  return JSON.stringify(row, null, 2)
}

async function handleDriverLicense(user: AdminUserRecord, action: 'approve' | 'reject') {
  const plan = buildDriverLicenseReviewPlan({ activeUserId: activeUserId.value, user, action })
  if (plan.status !== 'ready') {
    errorMessage.value = '驾驶证当前不可审核'
    return
  }

  activeUserId.value = plan.accountId
  try {
    await reviewAdminUserDriverLicense({ accountId: plan.accountId, action: plan.action })
    ElMessage.success('驾驶证审核已提交')
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '驾驶证审核失败'
  } finally {
    activeUserId.value = ''
  }
}

async function handleStatus(user: AdminUserRecord, status: 'active' | 'frozen') {
  const plan = buildAdminUserStatusPlan({ activeUserId: activeUserId.value, user, status })
  if (plan.status !== 'ready') {
    return
  }

  activeUserId.value = plan.accountId
  try {
    await updateAdminUserStatus({ accountId: plan.accountId, status: plan.nextStatus })
    ElMessage.success('账号状态已更新')
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '账号状态更新失败'
  } finally {
    activeUserId.value = ''
  }
}

function openFreezeDialog() {
  freezeForm.value = {
    amount: '',
    freezeType: 'risk_review',
    relatedType: '',
    relatedId: '',
    reason: ''
  }
  freezeVisible.value = true
}

function openFreezeActionDialog(freeze: AdminUserWalletFreezeLedgerRecord, mode: 'release' | 'deduct') {
  freezeActionTarget.value = freeze
  freezeActionMode.value = mode
  freezeActionReason.value = ''
  freezeActionVisible.value = true
}

async function submitFreezeAction() {
  if (!freezeActionTarget.value) {
    errorMessage.value = '请选择冻结记录'
    return
  }

  const plan =
    freezeActionMode.value === 'release'
      ? buildAdminUserWalletFreezeReleasePlan({
          activeUserId: activeUserId.value,
          accountId: selectedUserDetail.value?.id ?? '',
          freeze: freezeActionTarget.value,
          reason: freezeActionReason.value
        })
      : buildAdminUserWalletFreezeDeductPlan({
          activeUserId: activeUserId.value,
          accountId: selectedUserDetail.value?.id ?? '',
          freeze: freezeActionTarget.value,
          reason: freezeActionReason.value
        })

  if (plan.status !== 'ready') {
    errorMessage.value =
      plan.status === 'busy'
        ? '当前已有用户操作执行中'
        : plan.reason === 'freeze_not_active'
          ? '冻结记录已失效，无法操作'
          : '请补全操作原因'
    return
  }

  activeUserId.value = plan.payload.accountId
  try {
    if (freezeActionMode.value === 'release') {
      await releaseAdminUserWalletFreeze(plan.payload)
      ElMessage.success('钱包冻结已释放')
    } else {
      await deductAdminUserWalletFreeze(plan.payload)
      ElMessage.success('钱包冻结已扣减')
    }
    freezeActionVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '钱包冻结操作失败'
  } finally {
    activeUserId.value = ''
  }
}

async function submitFreezeCreate() {
  const plan = buildAdminUserWalletFreezeCreatePlan({
    activeUserId: activeUserId.value,
    detail: selectedUserDetail.value ?? undefined,
    form: freezeForm.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value =
      plan.status === 'busy'
        ? '当前已有用户操作执行中'
        : plan.reason === 'amount_exceeds_available_balance'
          ? '冻结金额不能超过可用余额'
          : '请补全冻结信息'
    return
  }

  activeUserId.value = plan.payload.accountId
  try {
    await createAdminUserWalletFreeze(plan.payload)
    ElMessage.success('钱包冻结已创建')
    freezeVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '钱包冻结创建失败'
  } finally {
    activeUserId.value = ''
  }
}

function openRiskDialog(user: AdminUserRecord) {
  riskUser.value = user
  riskForm.value = {
    riskLevel: user.riskLevel || 'normal',
    riskTags: user.riskTags?.join(', ') ?? '',
    riskRemark: user.riskRemark ?? '',
    reason: '',
    secondConfirmText: ''
  }
  riskVisible.value = true
}

function openInviteRelationDialog(action: AdminInviteRelationAction) {
  inviteRelationForm.value = {
    action,
    referrerAccountId: '',
    inviteCode: '',
    reason: ''
  }
  inviteRelationVisible.value = true
}

async function submitInviteRelationUpdate() {
  const plan = buildAdminUserInviteRelationPlan({
    activeUserId: activeUserId.value,
    detail: selectedUserDetail.value ?? undefined,
    form: inviteRelationForm.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value =
      plan.status === 'busy'
        ? 'Invite relation action is already running'
        : plan.reason === 'missing_referrer'
          ? 'Rebind requires a referrer account id or invite code'
          : plan.reason === 'missing_reason'
            ? 'Reason is required'
            : 'Invite relation action is invalid'
    return
  }

  activeUserId.value = plan.payload.accountId
  try {
    await updateAdminUserInviteRelation(plan.payload)
    ElMessage.success('Invite relation updated')
    inviteRelationVisible.value = false
    await refreshSelectedUserDetail()
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Invite relation update failed'
  } finally {
    activeUserId.value = ''
  }
}

async function submitRiskUpdate() {
  if (riskForm.value.riskLevel === 'blocked' && riskUser.value?.riskLevel !== 'blocked') {
    const confirmed = await ElMessageBox.confirm(
      '阻断后用户将无法创建普通租赁、特惠套餐、营地和旅游订单/预订。请确认是否继续。',
      '高风险操作确认',
      {
        confirmButtonText: '确认阻断',
        cancelButtonText: '取消',
        type: 'warning'
      }
    ).then(() => true).catch(() => false)
    riskForm.value.secondConfirmText = confirmed ? USER_RISK_BLOCK_SECOND_CONFIRM_TEXT : ''
  } else {
    riskForm.value.secondConfirmText = ''
  }

  const plan = buildAdminUserRiskUpdatePlan({
    activeUserId: activeUserId.value,
    user: riskUser.value,
    form: riskForm.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value =
      plan.status === 'busy'
        ? '当前已有用户操作执行中'
        : plan.reason === 'missing_second_confirm'
          ? '阻断用户下单二次确认未完成'
          : '请补全风险等级和调整原因'
    return
  }

  activeUserId.value = plan.payload.accountId
  try {
    await updateAdminUserRisk(plan.payload)
    ElMessage.success('风险标记已更新')
    riskVisible.value = false
    await loadUsers()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '风险标记更新失败'
  } finally {
    activeUserId.value = ''
  }
}

onMounted(loadUsers)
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
  grid-template-columns: 220px 140px 140px auto auto;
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

.risk-cell {
  display: grid;
  gap: 6px;
  justify-items: start;
}

.risk-cell__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.detail-panel,
.detail-section {
  display: grid;
  gap: 10px;
}

.detail-section--header {
  padding-top: 0;
}

.detail-header {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  align-items: flex-start;
}

.detail-header h3,
.detail-header p {
  margin: 0;
}

.detail-header__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.detail-section {
  padding: 12px 0;
  border-bottom: 1px solid rgba(22, 33, 47, 0.08);
}

.detail-section h3,
.detail-section h4,
.detail-section p {
  margin: 0;
}

.overview-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.detail-list {
  display: grid;
  gap: 8px;
}

.detail-list pre {
  margin: 0;
  padding: 8px;
  border-radius: 6px;
  background: rgba(22, 33, 47, 0.04);
  white-space: pre-wrap;
  word-break: break-word;
}

.freeze-list {
  display: grid;
  gap: 10px;
}

.freeze-card {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid rgba(22, 33, 47, 0.08);
  border-radius: 8px;
  background: rgba(22, 33, 47, 0.02);
}

.freeze-card__header {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  align-items: center;
}

.freeze-card__header strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.freeze-card__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.invite-governance {
  display: grid;
  gap: 10px;
}

.invite-governance__status {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.invite-governance__status > div {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.invite-governance__actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.invite-governance__invited {
  display: grid;
  gap: 8px;
}

.invite-governance__invited pre {
  margin: 0;
  padding: 8px;
  border-radius: 6px;
  background: rgba(22, 33, 47, 0.04);
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
