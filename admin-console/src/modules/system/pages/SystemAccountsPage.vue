<template>
  <div class="page">
    <section class="toolbar">
      <div>
        <p class="eyebrow">系统账号</p>
        <h2>账号状态与角色绑定</h2>
      </div>
      <div class="toolbar__actions">
        <el-input v-model="keyword" clearable placeholder="手机号 / 昵称" @keyup.enter="loadAccounts" />
        <el-select v-model="userTypeFilter" placeholder="账号类型" @change="loadAccounts">
          <el-option label="全部类型" value="all" />
          <el-option label="PC 管理员" value="pc_admin" />
          <el-option label="移动管理员" value="mobile_admin" />
          <el-option label="用户" value="customer" />
        </el-select>
        <el-select v-model="statusFilter" placeholder="状态" @change="loadAccounts">
          <el-option label="全部状态" value="all" />
          <el-option label="正常" value="active" />
          <el-option label="停用" value="disabled" />
          <el-option label="冻结" value="frozen" />
        </el-select>
        <el-button type="primary" @click="loadAccounts">刷新</el-button>
        <el-button type="success" @click="openInviteDrawer">邀请未注册手机号</el-button>
      </div>
    </section>

    <el-alert v-if="errorMessage" type="error" :closable="false" :title="errorMessage" />

    <section class="operation-panel">
      <div class="operation-panel__header">
        <div>
          <p class="eyebrow">多级审批</p>
          <h3>审批流配置与展示</h3>
        </div>
        <el-button :loading="approvalFlowsLoading" @click="loadApprovalFlows">刷新审批流</el-button>
      </div>
      <el-table v-loading="approvalFlowsLoading" :data="approvalFlows" row-key="roleCode" border empty-text="暂无审批流配置">
        <el-table-column label="角色" min-width="150">
          <template #default="{ row }">
            <strong>{{ row.roleName }}</strong>
            <small class="muted">{{ row.roleCode }} · {{ formatTargetUserType(row.targetUserType) }}</small>
          </template>
        </el-table-column>
        <el-table-column label="审批节点" min-width="280">
          <template #default="{ row }">
            <el-tag v-for="step in row.steps" :key="step.stepCode" class="role-tag" type="info">
              {{ step.stepName }} / {{ step.approverRoleCode }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag :type="row.enabled ? 'success' : 'warning'">{{ row.enabled ? '启用' : '停用' }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="150">
          <template #default="{ row }">
            <el-button link type="primary" :loading="activeOperation === `approval:${row.roleCode}`" @click="handleApprovalFlowUpdate(row)">
              配置双节点审批
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <div class="operation-panel__header sub-panel">
        <div>
          <p class="eyebrow">审批实例</p>
          <h3>节点会签与 SLA 看板</h3>
        </div>
        <el-button :loading="approvalInstancesLoading" @click="loadApprovalInstances">刷新实例</el-button>
      </div>
      <el-table
        v-loading="approvalInstancesLoading"
        :data="approvalInstances"
        row-key="id"
        border
        empty-text="暂无审批实例，员工账号申请提交后会自动生成真实审批链路"
      >
        <el-table-column label="业务对象" min-width="180">
          <template #default="{ row }">
            <strong>{{ row.businessType }}</strong>
            <small class="muted">{{ row.businessId }} · v{{ row.flowVersion }}</small>
          </template>
        </el-table-column>
        <el-table-column label="实例状态 / SLA" min-width="180">
          <template #default="{ row }">
            <el-tag :type="row.status === 'approved' ? 'success' : row.status === 'rejected' ? 'danger' : 'warning'">
              {{ formatApprovalInstanceStatus(row.status) }}
            </el-tag>
            <small class="muted">{{ evaluateSystemApprovalFlowSlaState({ status: row.status, dueAt: row.slaDueAt }).text }}</small>
          </template>
        </el-table-column>
        <el-table-column label="节点会签" min-width="420">
          <template #default="{ row }">
            <div v-for="node in row.nodes" :key="node.id" class="approval-node">
              <strong>{{ node.stepName }}</strong>
              <span>{{ formatApprovalConsensusType(node.consensusType) }}：{{ node.approvalCount }}/{{ node.requiredApprovals }}</span>
              <el-tag :type="evaluateSystemApprovalFlowSlaState({ status: node.status, dueAt: node.dueAt }).status === 'overdue' ? 'danger' : evaluateSystemApprovalFlowSlaState({ status: node.status, dueAt: node.dueAt }).status === 'warning' ? 'warning' : 'info'">
                {{ evaluateSystemApprovalFlowSlaState({ status: node.status, dueAt: node.dueAt }).text }}
              </el-tag>
              <small class="muted">审批角色：{{ node.approverRoleCodes.join('、') }}</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="170">
          <template #default="{ row }">
            <el-button
              v-for="node in row.nodes.filter((item: SystemApprovalFlowInstanceNodeRecord) => item.status === 'pending')"
              :key="node.id"
              link
              type="primary"
              :loading="activeOperation === `instance:${row.id}:${node.id}`"
              @click="handleApprovalInstanceReview(row.id, node.id, 'approve')"
            >
              通过 {{ node.stepName }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>
    <section class="review-panel">
      <div class="review-panel__header">
        <div>
          <p class="eyebrow">账号申请</p>
          <h3>移动管理端注册审核与岗位分配</h3>
        </div>
        <div class="review-panel__filters">
          <el-input v-model="applicationKeyword" clearable placeholder="申请单 / 手机号" @keyup.enter="loadApplications" />
          <el-select v-model="applicationStatusFilter" placeholder="审核状态" @change="loadApplications">
            <el-option label="全部状态" value="all" />
            <el-option label="待审核" value="pending" />
            <el-option label="已通过" value="approved" />
            <el-option label="已驳回" value="rejected" />
          </el-select>
          <el-select v-model="applicationTargetFilter" placeholder="目标端" @change="loadApplications">
            <el-option label="全部端" value="all" />
            <el-option label="PC 管理端" value="pc_admin" />
            <el-option label="移动管理端" value="mobile_admin" />
          </el-select>
          <el-button @click="loadApplications">刷新申请</el-button>
          <el-button type="primary" :disabled="selectedApplications.length === 0" :loading="activeOperation === 'bulk:approve'" @click="handleBulkApplicationReview('approve')">批量通过</el-button>
          <el-button type="danger" :disabled="selectedApplications.length === 0" :loading="activeOperation === 'bulk:reject'" @click="handleBulkApplicationReview('reject')">批量驳回</el-button>
        </div>
      </div>

      <el-table
        v-loading="applicationsLoading"
        :data="applications"
        row-key="id"
        border
        empty-text="暂无移动管理端注册申请"
        @selection-change="handleApplicationSelectionChange"
      >
        <el-table-column type="selection" width="48" />
        <el-table-column label="申请人" min-width="180">
          <template #default="{ row }">
            <strong>{{ row.applicantName || row.applicant?.nickname || row.applicantPhone }}</strong>
            <small class="muted">{{ row.applicantPhone }}</small>
          </template>
        </el-table-column>
        <el-table-column label="申请身份 / 目标端" min-width="190">
          <template #default="{ row }">
            {{ formatTargetUserType(row.targetUserType) }}
            <small class="muted">{{ row.roleCode }}</small>
          </template>
        </el-table-column>
        <el-table-column label="申请原因" min-width="220">
          <template #default="{ row }">
            {{ row.reason || '-' }}
            <small v-if="row.storeId" class="muted">{{ row.storeId }}</small>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="110">
          <template #default="{ row }">
            <el-tag :type="row.status === 'approved' ? 'success' : row.status === 'rejected' ? 'danger' : 'warning'">
              {{ formatApplicationStatus(row.status) }}
            </el-tag>
            <small v-if="row.reviewRemark" class="muted">{{ row.reviewRemark }}</small>
          </template>
        </el-table-column>
        <el-table-column label="操作" min-width="180">
          <template #default="{ row }">
            <el-button
              link
              type="primary"
              :disabled="row.status !== 'pending'"
              :loading="activeApplicationId === row.id"
              @click="handleApplicationReview(row, 'approve')"
            >
              通过
            </el-button>
            <el-button
              link
              type="danger"
              :disabled="row.status !== 'pending'"
              :loading="activeApplicationId === row.id"
              @click="handleApplicationReview(row, 'reject')"
            >
              驳回
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-table v-loading="loading" :data="accounts" row-key="id" border empty-text="暂无系统账号">
      <el-table-column label="账号" min-width="200">
        <template #default="{ row }">
          <strong>{{ row.nickname || row.phone }}</strong>
          <small class="muted">{{ row.phone }}</small>
        </template>
      </el-table-column>
      <el-table-column prop="userType" label="类型" min-width="120" />
      <el-table-column label="状态" min-width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'warning'">{{ row.status }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="角色" min-width="220">
        <template #default="{ row }">
          <el-tag v-for="role in row.roles" :key="role.code" class="role-tag">{{ role.name }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="会话" min-width="160">
        <template #default="{ row }">
          活跃 {{ row.sessionSummary.activeSessionCount }}
          <small class="muted">{{ row.sessionSummary.lastLoginAt || '暂无登录记录' }}</small>
        </template>
      </el-table-column>
      <el-table-column label="操作" min-width="320">
        <template #default="{ row }">
          <el-button link type="primary" @click="openRoleDrawer(row)">角色</el-button>
          <el-button link type="primary" :loading="activeOperation === `permission:${row.id}`" @click="openPermissionExplanation(row)">权限解释</el-button>
          <el-button link type="primary" :loading="activeOperation === `password:${row.id}`" @click="handlePasswordReset(row)">重置密码</el-button>
          <el-button
            link
            type="warning"
            :loading="activeAccountId === row.id"
            @click="handleStatus(row, row.status === 'disabled' ? 'active' : 'disabled')"
          >
            {{ row.status === 'disabled' ? '启用' : '停用' }}
          </el-button>
          <el-button
            link
            :loading="activeAccountId === row.id"
            @click="handleStatus(row, row.status === 'frozen' ? 'active' : 'frozen')"
          >
            {{ row.status === 'frozen' ? '解冻' : '冻结' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-drawer v-model="roleDrawerVisible" size="460px" title="角色绑定">
      <div class="drawer-form">
        <el-select v-model="selectedRoleCodes" multiple placeholder="选择角色">
          <el-option v-for="role in roles" :key="role.code" :label="role.name" :value="role.code" />
        </el-select>
        <el-input v-model="roleReason" type="textarea" :rows="3" placeholder="变更原因" />
        <el-button type="primary" :loading="activeAccountId === selectedAccount?.id" @click="saveRoles">
          保存角色
        </el-button>
      </div>
    </el-drawer>

    <el-drawer v-model="permissionDrawerVisible" size="680px" title="权限解释">
      <div class="drawer-form">
        <el-alert
          v-if="permissionExplanation"
          type="info"
          :closable="false"
          :title="`${permissionExplanation.account.nickname || permissionExplanation.account.phone} 当前拥有 ${permissionExplanation.permissions.length} 个动作权限，数据范围：${permissionExplanation.dataScope.type || 'platform'}`"
        />
        <section v-if="permissionExplanation" class="permission-summary">
          <div>
            <p class="eyebrow">角色来源</p>
            <el-tag v-for="role in permissionExplanation.roles" :key="role.code" class="role-tag">
              {{ role.name }} · {{ role.code }}
            </el-tag>
          </div>
          <div>
            <p class="eyebrow">缺少的高风险权限</p>
            <el-tag v-if="permissionExplanation.highRiskMissingPermissions.length === 0" type="success">无缺口</el-tag>
            <el-tag v-for="item in permissionExplanation.highRiskMissingPermissions" :key="item.actionCode" class="role-tag" type="danger">
              {{ item.label || item.actionCode }}
            </el-tag>
          </div>
        </section>
        <el-table v-if="permissionExplanation" :data="permissionExplanation.permissions" row-key="actionCode" border max-height="320" empty-text="暂无动作权限">
          <el-table-column label="actionCode" min-width="210" prop="actionCode" />
          <el-table-column label="说明" min-width="160">
            <template #default="{ row }">
              <div class="cell-meta">
                <strong>{{ row.label || row.actionCode }}</strong>
                <small class="muted">{{ row.moduleCode }} · {{ row.dataScopeType }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="来源角色" min-width="180">
            <template #default="{ row }">
              <el-tag v-for="source in row.sources" :key="`${row.actionCode}:${source.roleCode}`" class="role-tag" :type="source.source === 'stored_role_permission' ? 'success' : 'info'">
                {{ source.roleName || source.roleCode }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="风险" min-width="120">
            <template #default="{ row }">
              <el-tag :type="row.riskLevel === 'high' ? 'danger' : 'info'">
                {{ row.riskLevel === 'high' ? '高风险' : '普通' }}
              </el-tag>
              <small v-if="row.requiresSecondConfirm" class="muted">需二次确认</small>
            </template>
          </el-table-column>
        </el-table>
        <el-table v-if="permissionExplanation" :data="permissionExplanation.menuVisibility" row-key="actionCode" border max-height="260" empty-text="暂无菜单配置">
          <el-table-column label="菜单 / 动作" min-width="220">
            <template #default="{ row }">
              <div class="cell-inline">
                <strong>{{ row.label || row.actionCode }}</strong>
                <small class="muted">{{ row.actionCode }}</small>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="可见" min-width="90">
            <template #default="{ row }">
              <el-tag :type="row.visible ? 'success' : 'info'">{{ row.visible ? '可见' : '隐藏' }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="角色来源" min-width="180">
            <template #default="{ row }">{{ row.sourceRoleCodes.join('、') || '未授予' }}</template>
          </el-table-column>
        </el-table>
      </div>
    </el-drawer>

    <el-drawer v-model="inviteDrawerVisible" size="460px" title="邀请未注册手机号">
      <div class="drawer-form">
        <el-input v-model="invitationForm.phone" placeholder="手机号" />
        <el-input v-model="invitationForm.nickname" placeholder="姓名 / 昵称" />
        <el-select v-model="invitationForm.targetUserType" placeholder="目标端">
          <el-option label="PC 管理端" value="pc_admin" />
          <el-option label="移动管理端" value="mobile_admin" />
        </el-select>
        <el-select v-model="invitationForm.roleCode" placeholder="角色">
          <el-option v-for="role in roles.filter((item) => item.type === 'admin')" :key="role.code" :label="role.name" :value="role.code" />
        </el-select>
        <el-input v-model="invitationForm.storeId" placeholder="门店 ID（门店运营必填）" />
        <el-input v-model="invitationForm.password" placeholder="初始密码" show-password />
        <el-input v-model="invitationForm.reason" type="textarea" :rows="3" placeholder="邀请原因" />
        <el-alert v-if="invitationIssuedPassword" type="success" :closable="false" :title="`初始密码：${invitationIssuedPassword}`" />
        <el-button type="primary" :loading="activeOperation === 'invite'" @click="submitInvitation">
          发送邀请并发放密码
        </el-button>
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
  ElMessage,
  ElMessageBox,
  ElOption,
  ElSelect,
  ElTable,
  ElTableColumn,
  ElTag
} from 'element-plus'
import {
  bulkReviewSystemAccountApplications,
  fetchSystemAccountApplications,
  fetchSystemAccounts,
  fetchSystemAccountPermissions,
  fetchSystemApprovalFlowInstances,
  fetchSystemApprovalFlows,
  fetchSystemRoles,
  inviteSystemAccount,
  resetSystemAccountPassword,
  reviewSystemApprovalFlowInstanceNode,
  reviewSystemAccountApplication,
  updateSystemAccountRoles,
  updateSystemAccountStatus,
  updateSystemApprovalFlow
} from '@/api/system'
import type {
  SystemAccountApplicationRecord,
  SystemAccountApplicationReviewAction,
  SystemAccountRecord,
  SystemAccountPermissionExplanationPayload,
  SystemApprovalFlowInstanceRecord,
  SystemApprovalFlowInstanceNodeRecord,
  SystemApprovalFlowRecord,
  SystemRoleRecord
} from '@/api/types'
import {
  buildSystemAccountApplicationBulkReviewPlan,
  buildSystemAccountApplicationReviewPlan,
  buildSystemAccountInvitationPlan,
  buildSystemAccountPasswordResetPlan,
  buildSystemAccountRoleUpdatePlan,
  buildSystemAccountStatusUpdatePlan,
  buildSystemApprovalFlowInstanceReviewPlan,
  buildSystemApprovalFlowUpdatePlan,
  evaluateSystemAccountsLoad,
  evaluateSystemApprovalFlowSlaState,
  formatApprovalConsensusType,
  formatApprovalInstanceStatus,
  normalizeSystemAccountApplicationListPayload,
  normalizeSystemAccountPermissionExplanationPayload,
  normalizeSystemAccountListPayload,
  normalizeSystemApprovalFlowInstanceListPayload,
  normalizeSystemApprovalFlowListPayload
} from '../system-accounts-page-logic'
import { normalizeSystemRoleListPayload } from '../system-roles-page-logic'

const accounts = ref<SystemAccountRecord[]>([])
const applications = ref<SystemAccountApplicationRecord[]>([])
const roles = ref<SystemRoleRecord[]>([])
const approvalFlows = ref<SystemApprovalFlowRecord[]>([])
const approvalInstances = ref<SystemApprovalFlowInstanceRecord[]>([])
const selectedApplications = ref<SystemAccountApplicationRecord[]>([])
const keyword = ref('')
const userTypeFilter = ref('all')
const statusFilter = ref('all')
const applicationKeyword = ref('')
const applicationStatusFilter = ref('pending')
const applicationTargetFilter = ref('all')
const loading = ref(false)
const applicationsLoading = ref(false)
const approvalFlowsLoading = ref(false)
const approvalInstancesLoading = ref(false)
const errorMessage = ref('')
const activeAccountId = ref('')
const activeApplicationId = ref('')
const activeOperation = ref('')
const pagination = ref({ current: 1, pageSize: 20, total: 0, pages: 0 })
const applicationPagination = ref({ current: 1, pageSize: 10, total: 0, pages: 0 })
const approvalInstancePagination = ref({ current: 1, pageSize: 10, total: 0, pages: 0 })
const roleDrawerVisible = ref(false)
const permissionDrawerVisible = ref(false)
const selectedAccount = ref<SystemAccountRecord | null>(null)
const permissionExplanation = ref<SystemAccountPermissionExplanationPayload | null>(null)
const selectedRoleCodes = ref<string[]>([])
const roleReason = ref('')
const inviteDrawerVisible = ref(false)
const invitationIssuedPassword = ref('')
const invitationForm = ref({
  phone: '',
  nickname: '',
  targetUserType: 'pc_admin',
  roleCode: 'store_operator',
  storeId: '',
  password: '',
  reason: ''
})

function cleanFilter(value: string) {
  const normalized = value.trim()
  return normalized && normalized !== 'all' ? normalized : undefined
}

async function loadRoles() {
  const payload = await fetchSystemRoles()
  roles.value = normalizeSystemRoleListPayload(payload).roles
}

async function loadAccounts() {
  if (evaluateSystemAccountsLoad({ loading: loading.value }).status === 'busy') {
    return
  }

  loading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchSystemAccounts({
      keyword: keyword.value,
      userType: cleanFilter(userTypeFilter.value),
      status: cleanFilter(statusFilter.value),
      page: 1,
      pageSize: pagination.value.pageSize
    })
    const normalized = normalizeSystemAccountListPayload(payload, pagination.value)
    accounts.value = normalized.accounts
    pagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '系统账号加载失败'
  } finally {
    loading.value = false
  }
}

async function loadApplications() {
  if (applicationsLoading.value) {
    return
  }

  applicationsLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchSystemAccountApplications({
      keyword: applicationKeyword.value,
      status: cleanFilter(applicationStatusFilter.value),
      targetUserType: cleanFilter(applicationTargetFilter.value),
      page: 1,
      pageSize: applicationPagination.value.pageSize
    })
    const normalized = normalizeSystemAccountApplicationListPayload(payload, applicationPagination.value)
    applications.value = normalized.applications
    applicationPagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '员工账号申请加载失败'
  } finally {
    applicationsLoading.value = false
  }
}


async function loadApprovalFlows() {
  if (approvalFlowsLoading.value) {
    return
  }

  approvalFlowsLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchSystemApprovalFlows()
    approvalFlows.value = normalizeSystemApprovalFlowListPayload(payload).flows
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '审批流配置加载失败'
  } finally {
    approvalFlowsLoading.value = false
  }
}

async function loadApprovalInstances() {
  if (approvalInstancesLoading.value) {
    return
  }

  const roleCode = approvalFlows.value[0]?.roleCode || 'store_operator'
  approvalInstancesLoading.value = true
  errorMessage.value = ''
  try {
    const payload = await fetchSystemApprovalFlowInstances(roleCode, {
      status: 'pending',
      page: 1,
      pageSize: approvalInstancePagination.value.pageSize
    })
    const normalized = normalizeSystemApprovalFlowInstanceListPayload(payload, approvalInstancePagination.value)
    approvalInstances.value = normalized.instances
    approvalInstancePagination.value = normalized.pagination
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '审批实例加载失败'
  } finally {
    approvalInstancesLoading.value = false
  }
}

function formatApplicationStatus(status: string) {
  const map: Record<string, string> = {
    pending: '待审核',
    approved: '已通过',
    rejected: '已驳回'
  }
  return map[status] ?? status
}

function formatTargetUserType(userType: string) {
  const map: Record<string, string> = {
    pc_admin: 'PC 管理端',
    mobile_admin: '移动管理端'
  }
  return map[userType] ?? userType
}

async function handleApplicationReview(
  application: SystemAccountApplicationRecord,
  action: SystemAccountApplicationReviewAction
) {
  const prompt = await ElMessageBox.prompt(action === 'approve' ? '请输入分配岗位及通过说明' : '请输入驳回原因', '移动管理端注册审核', {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
    inputType: 'textarea'
  }).catch(() => null)
  if (!prompt) {
    return
  }

  const plan = buildSystemAccountApplicationReviewPlan({
    activeApplicationId: activeApplicationId.value,
    application,
    action,
    remark: prompt.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '注册审核参数不完整；通过时请填写分配岗位'
    return
  }

  activeApplicationId.value = plan.payload.applicationId
  try {
    await reviewSystemAccountApplication(plan.payload)
    ElMessage.success(action === 'approve' ? '员工账号申请已通过' : '员工账号申请已驳回')
    await Promise.all([loadApplications(), loadAccounts()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '员工账号申请审核失败'
  } finally {
    activeApplicationId.value = ''
  }
}

async function handleStatus(account: SystemAccountRecord, status: 'active' | 'disabled' | 'frozen') {
  const prompt = await ElMessageBox.prompt('请输入变更原因', '账号状态变更', {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
    inputType: 'textarea'
  }).catch(() => null)
  if (!prompt) {
    return
  }

  const plan = buildSystemAccountStatusUpdatePlan({
    activeAccountId: activeAccountId.value,
    account,
    status,
    reason: prompt.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '账号状态变更参数不完整'
    return
  }

  activeAccountId.value = plan.payload.accountId
  try {
    await updateSystemAccountStatus(plan.payload)
    ElMessage.success('账号状态已更新')
    await loadAccounts()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '账号状态更新失败'
  } finally {
    activeAccountId.value = ''
  }
}

async function openRoleDrawer(account: SystemAccountRecord) {
  if (roles.value.length === 0) {
    await loadRoles()
  }
  selectedAccount.value = account
  selectedRoleCodes.value = account.roles.map((role) => role.code)
  roleReason.value = ''
  roleDrawerVisible.value = true
}

async function saveRoles() {
  const selectedRoles = roles.value.filter((role) => selectedRoleCodes.value.includes(role.code))
  const plan = buildSystemAccountRoleUpdatePlan({
    activeAccountId: activeAccountId.value,
    account: selectedAccount.value,
    roles: selectedRoles,
    reason: roleReason.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '角色绑定参数不完整'
    return
  }

  activeAccountId.value = plan.payload.accountId
  try {
    await updateSystemAccountRoles(plan.payload)
    ElMessage.success('角色绑定已更新')
    roleDrawerVisible.value = false
    await loadAccounts()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '角色绑定更新失败'
  } finally {
    activeAccountId.value = ''
  }
}

async function openPermissionExplanation(account: SystemAccountRecord) {
  const operationKey = `permission:${account.id}`
  if (activeOperation.value) {
    return
  }

  activeOperation.value = operationKey
  try {
    const payload = await fetchSystemAccountPermissions(account.id)
    permissionExplanation.value = normalizeSystemAccountPermissionExplanationPayload(payload)
    permissionDrawerVisible.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '权限解释加载失败'
  } finally {
    activeOperation.value = ''
  }
}


function handleApplicationSelectionChange(rows: SystemAccountApplicationRecord[]) {
  selectedApplications.value = rows.filter((application) => application.status === 'pending')
}

function buildRecommendedApprovalSteps(flow: SystemApprovalFlowRecord) {
  const steps = [...flow.steps]
  if (!steps.some((step) => step.stepCode === 'permission_review')) {
    steps.push({
      stepCode: 'permission_review',
      stepName: '权限模板复核',
      approverRoleCode: 'pc_admin',
      required: true
    })
  }
  return steps
}

async function handleApprovalFlowUpdate(flow: SystemApprovalFlowRecord) {
  const prompt = await ElMessageBox.prompt('请输入审批流调整原因', '审批流配置', {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
    inputType: 'textarea'
  }).catch(() => null)
  if (!prompt) {
    return
  }

  const operationKey = `approval:${flow.roleCode}`
  const plan = buildSystemApprovalFlowUpdatePlan({
    activeOperation: activeOperation.value,
    roleCode: flow.roleCode,
    enabled: true,
    steps: buildRecommendedApprovalSteps(flow),
    reason: prompt.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '审批流配置参数不完整'
    return
  }

  activeOperation.value = operationKey
  try {
    await updateSystemApprovalFlow(plan.payload)
    ElMessage.success('审批流配置已更新')
    await Promise.all([loadApprovalFlows(), loadApprovalInstances()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '审批流配置更新失败'
  } finally {
    activeOperation.value = ''
  }
}

async function handleApprovalInstanceReview(instanceId: string, nodeId: string, action: 'approve' | 'reject') {
  const prompt = await ElMessageBox.prompt(action === 'approve' ? '请输入节点通过说明' : '请输入节点驳回原因', '审批节点处理', {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
    inputType: 'textarea'
  }).catch(() => null)
  if (!prompt) {
    return
  }

  const operationKey = `instance:${instanceId}:${nodeId}`
  const plan = buildSystemApprovalFlowInstanceReviewPlan({
    activeOperation: activeOperation.value,
    instanceId,
    nodeId,
    action,
    remark: prompt.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '审批节点处理参数不完整'
    return
  }

  activeOperation.value = operationKey
  try {
    await reviewSystemApprovalFlowInstanceNode(plan.payload)
    ElMessage.success(action === 'approve' ? '审批节点已通过' : '审批节点已驳回')
    await loadApprovalInstances()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '审批节点处理失败'
  } finally {
    activeOperation.value = ''
  }
}

async function handleBulkApplicationReview(action: SystemAccountApplicationReviewAction) {
  const prompt = await ElMessageBox.prompt(action === 'approve' ? '请输入批量通过说明' : '请输入批量驳回原因', '批量申请审核', {
    confirmButtonText: '确认',
    cancelButtonText: '取消',
    inputType: 'textarea'
  }).catch(() => null)
  if (!prompt) {
    return
  }

  const operationKey = `bulk:${action}`
  const plan = buildSystemAccountApplicationBulkReviewPlan({
    activeOperation: activeOperation.value,
    applications: selectedApplications.value,
    action,
    remark: prompt.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '批量审核参数不完整'
    return
  }

  activeOperation.value = operationKey
  try {
    const result = await bulkReviewSystemAccountApplications(plan.payload)
    ElMessage.success(`批量审核完成：成功 ${result.reviewed.length} 条，失败 ${result.failed.length} 条`)
    selectedApplications.value = []
    await Promise.all([loadApplications(), loadAccounts()])
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '批量审核失败'
  } finally {
    activeOperation.value = ''
  }
}

async function openInviteDrawer() {
  if (roles.value.length === 0) {
    await loadRoles()
  }
  invitationIssuedPassword.value = ''
  inviteDrawerVisible.value = true
}

async function submitInvitation() {
  const plan = buildSystemAccountInvitationPlan({
    activeOperation: activeOperation.value,
    ...invitationForm.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '邀请账号参数不完整'
    return
  }

  activeOperation.value = 'invite'
  try {
    const result = await inviteSystemAccount(plan.payload)
    invitationIssuedPassword.value = result.issuedPassword
    ElMessage.success('账号邀请已创建，初始密码已发放')
    await loadAccounts()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '账号邀请失败'
  } finally {
    activeOperation.value = ''
  }
}

async function handlePasswordReset(account: SystemAccountRecord) {
  const passwordPrompt = await ElMessageBox.prompt('请输入新密码', '密码发放 / 重置', {
    confirmButtonText: '继续',
    cancelButtonText: '取消',
    inputType: 'password'
  }).catch(() => null)
  if (!passwordPrompt) {
    return
  }

  const reasonPrompt = await ElMessageBox.prompt('请输入重置原因', '密码发放 / 重置', {
    confirmButtonText: '确认重置',
    cancelButtonText: '取消',
    inputType: 'textarea'
  }).catch(() => null)
  if (!reasonPrompt) {
    return
  }

  const operationKey = `password:${account.id}`
  const plan = buildSystemAccountPasswordResetPlan({
    activeOperation: activeOperation.value,
    account,
    password: passwordPrompt.value,
    reason: reasonPrompt.value
  })

  if (plan.status !== 'ready') {
    errorMessage.value = '密码重置参数不完整'
    return
  }

  activeOperation.value = operationKey
  try {
    const result = await resetSystemAccountPassword(plan.payload)
    ElMessage.success(`密码已重置，新密码：${result.issuedPassword}`)
    await loadAccounts()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '密码重置失败'
  } finally {
    activeOperation.value = ''
  }
}

onMounted(async () => {
  await Promise.all([loadRoles(), loadAccounts(), loadApplications(), loadApprovalFlows()])
  await loadApprovalInstances()
})
</script>

<style scoped>
.page,
.toolbar,
.review-panel,
.operation-panel,
.operation-panel__header,
.review-panel__header,
.drawer-form {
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

.review-panel,
.operation-panel {
  padding: 16px;
  border: 1px solid rgba(22, 33, 47, 0.12);
  border-radius: 8px;
  background: #fff;
}

.review-panel__header,
.operation-panel__header {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
}

.review-panel__header h3,
.operation-panel__header h3 {
  margin: 0;
}

.review-panel__filters {
  display: grid;
  grid-template-columns: 200px 120px 140px auto auto auto;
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

.cell-meta {
  display: grid;
  gap: 4px;
}

.cell-inline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.role-tag {
  margin: 2px 4px 2px 0;
}

@media (max-width: 920px) {
  .toolbar {
    grid-template-columns: 1fr;
  }

  .toolbar__actions {
    grid-template-columns: 1fr;
  }

  .review-panel__header,
  .operation-panel__header,
  .review-panel__filters {
    grid-template-columns: 1fr;
  }
}
</style>
