import type {
  PaginationPayload,
  BulkReviewSystemAccountApplicationsParams,
  InviteSystemAccountParams,
  ResetSystemAccountPasswordParams,
  ReviewSystemAccountApplicationParams,
  SystemAccountApplicationListPayload,
  SystemAccountApplicationRecord,
  SystemAccountListPayload,
  SystemAccountMenuVisibilityItem,
  SystemAccountPermissionExplanationPayload,
  SystemAccountPermissionItem,
  SystemAccountPermissionSource,
  SystemApprovalConsensusType,
  SystemApprovalFlowInstanceApprovalRecord,
  SystemApprovalFlowInstanceListPayload,
  SystemApprovalFlowInstanceNodeRecord,
  SystemApprovalFlowInstanceRecord,
  SystemApprovalFlowListPayload,
  SystemApprovalFlowRecord,
  SystemApprovalFlowStep,
  SystemAccountRecord,
  UpdateSystemApprovalFlowParams,
  UserRole
} from '@/api/types'

export type SystemAccountStatusPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_account' | 'same_status' | 'missing_reason' }
  | { status: 'ready'; payload: { accountId: string; status: 'active' | 'disabled' | 'frozen'; reason: string } }

export type SystemAccountRolePlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_account' | 'missing_roles' | 'missing_reason' }
  | { status: 'ready'; payload: { accountId: string; roles: UserRole[]; reason: string } }

export type SystemAccountApplicationReviewPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_application' | 'already_reviewed' | 'invalid_action' | 'missing_remark' }
  | { status: 'ready'; payload: ReviewSystemAccountApplicationParams }

export type SystemApprovalFlowUpdatePlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_role' | 'missing_steps' | 'missing_reason' | 'invalid_quorum' }
  | { status: 'ready'; payload: UpdateSystemApprovalFlowParams }

export type SystemApprovalFlowInstanceReviewPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_instance' | 'missing_node' | 'invalid_action' | 'missing_remark' }
  | { status: 'ready'; payload: { instanceId: string; nodeId: string; action: 'approve' | 'reject'; remark: string } }

export type SystemAccountInvitationPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_phone' | 'missing_nickname' | 'missing_target_user_type' | 'missing_role' | 'missing_password' | 'missing_reason' }
  | { status: 'ready'; payload: InviteSystemAccountParams }

export type SystemAccountPasswordResetPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_account' | 'missing_password' | 'missing_reason' }
  | { status: 'ready'; payload: ResetSystemAccountPasswordParams }

export type SystemAccountApplicationBulkReviewPlan =
  | { status: 'busy' }
  | { status: 'invalid'; reason: 'missing_applications' | 'invalid_action' | 'missing_remark' }
  | { status: 'ready'; payload: BulkReviewSystemAccountApplicationsParams }
function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function numberValue(value: unknown, fallback = 0) {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function positiveIntegerValue(value: unknown, fallback: number | null = null) {
  const parsed = numberValue(value, NaN)
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : fallback
}

function normalizeConsensusType(value: unknown): SystemApprovalConsensusType {
  const normalized = text(value)
  return normalized === 'any' || normalized === 'quorum' ? normalized : 'all'
}

function normalizeStringList(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const items: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const normalized = text(item)
    if (!normalized || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    items.push(normalized)
  }
  return items
}

function normalizePagination(value: unknown, fallback: PaginationPayload): PaginationPayload {
  const input = value && typeof value === 'object' ? value as Partial<PaginationPayload> : {}
  return {
    current: Math.max(1, numberValue(input.current, fallback.current)),
    pageSize: Math.max(1, numberValue(input.pageSize, fallback.pageSize)),
    total: Math.max(0, numberValue(input.total, fallback.total)),
    pages: Math.max(0, numberValue(input.pages, fallback.pages))
  }
}

function normalizeSystemApprovalFlowSteps(value: unknown): SystemApprovalFlowStep[] {
  if (!Array.isArray(value)) {
    return []
  }

  const steps: SystemApprovalFlowStep[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item && typeof item === 'object' ? item as Partial<SystemApprovalFlowStep> : {}
    const id = text(input.id)
    const stepCode = text(input.stepCode)
    const stepName = text(input.stepName)
    const approverRoleCodes = normalizeStringList([input.approverRoleCode, ...(input.approverRoleCodes ?? [])])

    if (!stepCode || !stepName || approverRoleCodes.length === 0 || seen.has(stepCode)) {
      continue
    }

    const consensusType = normalizeConsensusType(input.consensusType)
    const requiredApprovals = positiveIntegerValue(input.requiredApprovals, consensusType === 'all' ? approverRoleCodes.length : 1) ?? 1

    seen.add(stepCode)
    const step: SystemApprovalFlowStep = {
      stepCode,
      stepName,
      approverRoleCode: approverRoleCodes[0],
      approverRoleCodes,
      required: input.required !== false,
      requiredApprovals,
      consensusType,
      slaHours: positiveIntegerValue(input.slaHours, null),
      sequence: positiveIntegerValue(input.sequence, steps.length + 1) ?? steps.length + 1
    }
    if (id) {
      step.id = id
    }
    steps.push(step)
  }

  return steps.sort((left, right) => (left.sequence ?? 0) - (right.sequence ?? 0))
}

export function formatApprovalConsensusType(value: SystemApprovalConsensusType) {
  if (value === 'all') {
    return '全部会签'
  }
  if (value === 'any') {
    return '任一通过'
  }
  if (value === 'quorum') {
    return '指定人数通过'
  }
  return '未知会签规则'
}

export function formatApprovalInstanceStatus(value: string) {
  if (value === 'pending') {
    return '审批中'
  }
  if (value === 'approved') {
    return '已通过'
  }
  if (value === 'rejected') {
    return '已驳回'
  }
  if (value === 'cancelled') {
    return '已取消'
  }
  return '未知状态'
}

function normalizePendingApplicationIds(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  const ids: string[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item && typeof item === 'object' ? item as Partial<SystemAccountApplicationRecord> : {}
    const id = text(input.id)
    const status = text(input.status) || 'pending'

    if (!id || status !== 'pending' || seen.has(id)) {
      continue
    }

    seen.add(id)
    ids.push(id)
  }

  return ids
}
export function normalizeSystemRoleRecords(value: unknown): UserRole[] {
  if (!Array.isArray(value)) {
    return []
  }

  const roles: UserRole[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const input = item && typeof item === 'object' ? item as Partial<UserRole> : {}
    const id = numberValue(input.id)
    const code = text(input.code)
    const name = text(input.name)
    const type = text(input.type)

    if (!id || !code || !name || seen.has(code)) {
      continue
    }

    seen.add(code)
    roles.push({
      id,
      code,
      name,
      type: type === 'customer' ? 'customer' : 'admin'
    })
  }

  return roles
}

function normalizePermissionSourceList(value: unknown): SystemAccountPermissionSource[] {
  if (!Array.isArray(value)) {
    return []
  }

  const sources: SystemAccountPermissionSource[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const input = item && typeof item === 'object' ? item as Partial<SystemAccountPermissionSource> : {}
    const roleCode = text(input.roleCode)
    const roleName = text(input.roleName)
    const roleType = text(input.roleType)
    const source = text(input.source)
    const key = `${roleCode}:${source}`
    if (!roleCode || seen.has(key)) {
      continue
    }
    seen.add(key)
    sources.push({
      roleCode,
      roleName,
      roleType,
      source: source || 'default_role_definition'
    })
  }
  return sources
}

function normalizePermissionCatalogItem(input: unknown) {
  const item = input && typeof input === 'object' ? input as Record<string, unknown> : {}
  return {
    actionCode: text(item.actionCode),
    moduleCode: text(item.moduleCode),
    label: text(item.label),
    dataScopeType: text(item.dataScopeType),
    riskLevel: text(item.riskLevel) === 'high' ? 'high' as const : 'normal' as const,
    requiresSecondConfirm: item.requiresSecondConfirm === true
  }
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }
  const items: string[] = []
  const seen = new Set<string>()
  for (const item of value) {
    const normalized = text(item)
    if (!normalized || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    items.push(normalized)
  }
  return items
}

export function normalizeSystemAccountPermissionExplanationPayload(payload: unknown): SystemAccountPermissionExplanationPayload {
  const input = payload && typeof payload === 'object' ? payload as Partial<SystemAccountPermissionExplanationPayload> : {}
  const accountPayload = normalizeSystemAccountListPayload(
    { accounts: [input.account], pagination: { current: 1, pageSize: 1, total: 1, pages: 1 } },
    { current: 1, pageSize: 1, total: 0, pages: 0 }
  ).accounts[0]
  const permissions = (Array.isArray(input.permissions) ? input.permissions : []).map((permission) => {
    const item = permission && typeof permission === 'object' ? permission as Partial<SystemAccountPermissionItem> : {}
    return {
      ...normalizePermissionCatalogItem(item),
      sourceRoles: normalizeSystemRoleRecords(item.sourceRoles),
      sources: normalizePermissionSourceList(item.sources)
    }
  }).filter((permission) => permission.actionCode)
  const permissionCatalog = (Array.isArray(input.permissionCatalog) ? input.permissionCatalog : [])
    .map(normalizePermissionCatalogItem)
    .filter((item) => item.actionCode)
  const menuVisibility = (Array.isArray(input.menuVisibility) ? input.menuVisibility : []).map((menuItem) => {
    const item = menuItem && typeof menuItem === 'object' ? menuItem as Partial<SystemAccountMenuVisibilityItem> : {}
    return {
      ...normalizePermissionCatalogItem(item),
      visible: item.visible === true,
      sourceRoleCodes: normalizeStringArray(item.sourceRoleCodes)
    }
  }).filter((item) => item.actionCode)
  const dataScope = input.dataScope && typeof input.dataScope === 'object' ? input.dataScope as Record<string, unknown> : {}

  return {
    account: accountPayload ?? {
      id: '',
      phone: '',
      nickname: '',
      userType: '',
      status: 'active',
      roles: [],
      sessionSummary: { activeSessionCount: 0, lastLoginAt: '' },
      createdAt: ''
    },
    roles: normalizeSystemRoleRecords(input.roles),
    permissions,
    permissionCatalog,
    menuVisibility,
    dataScope: {
      type: text(dataScope.type),
      storeId: text(dataScope.storeId) || null,
      organizationId: text(dataScope.organizationId) || null
    },
    highRiskMissingPermissions: (Array.isArray(input.highRiskMissingPermissions) ? input.highRiskMissingPermissions : [])
      .map(normalizePermissionCatalogItem)
      .filter((item) => item.actionCode)
  }
}

export function evaluateSystemAccountsLoad(input: { loading: boolean }) {
  return input.loading ? { status: 'busy' as const } : { status: 'ready' as const }
}

export function normalizeSystemApprovalFlowListPayload(payload: unknown) {
  const inputPayload = payload && typeof payload === 'object' ? payload as Partial<SystemApprovalFlowListPayload> : {}
  const flows = Array.isArray(inputPayload.flows) ? inputPayload.flows : []

  return {
    flows: flows.map((flow) => {
      const input = flow && typeof flow === 'object' ? flow as Partial<SystemApprovalFlowRecord> : {}
      return {
        id: text(input.id) || null,
        roleCode: text(input.roleCode),
        roleName: text(input.roleName),
        targetUserType: text(input.targetUserType),
        enabled: input.enabled !== false,
        version: positiveIntegerValue(input.version, 0) ?? 0,
        consensusType: normalizeConsensusType(input.consensusType),
        slaHours: positiveIntegerValue(input.slaHours, null),
        escalationRoleCode: text(input.escalationRoleCode) || null,
        steps: normalizeSystemApprovalFlowSteps(input.steps),
        updatedAt: text(input.updatedAt)
      }
    }).filter((flow) => flow.roleCode && flow.steps.length > 0)
  }
}

function normalizeApprovalRecord(value: unknown): SystemApprovalFlowInstanceApprovalRecord | null {
  const input = value && typeof value === 'object' ? value as Partial<SystemApprovalFlowInstanceApprovalRecord> : {}
  const id = text(input.id)
  const action = text(input.action)
  if (!id || (action !== 'approve' && action !== 'reject')) {
    return null
  }
  return {
    id,
    action,
    actorId: text(input.actorId) || null,
    actorPhone: text(input.actorPhone) || null,
    actorName: text(input.actorName) || null,
    remark: text(input.remark) || null,
    reviewedAt: text(input.reviewedAt) || null
  }
}

function normalizeApprovalInstanceNode(value: unknown): SystemApprovalFlowInstanceNodeRecord | null {
  const input = value && typeof value === 'object' ? value as Partial<SystemApprovalFlowInstanceNodeRecord> : {}
  const id = text(input.id)
  const stepCode = text(input.stepCode)
  const stepName = text(input.stepName)
  const approverRoleCodes = normalizeStringList([input.approverRoleCode, ...(input.approverRoleCodes ?? [])])
  if (!id || !stepCode || !stepName || approverRoleCodes.length === 0) {
    return null
  }
  return {
    id,
    flowNodeId: text(input.flowNodeId) || null,
    stepCode,
    stepName,
    sequence: positiveIntegerValue(input.sequence, 1) ?? 1,
    approverRoleCode: approverRoleCodes[0],
    approverRoleCodes,
    required: input.required !== false,
    requiredApprovals: positiveIntegerValue(input.requiredApprovals, 1) ?? 1,
    consensusType: normalizeConsensusType(input.consensusType),
    slaHours: positiveIntegerValue(input.slaHours, null),
    status: text(input.status) || 'pending',
    approvalCount: numberValue(input.approvalCount),
    rejectedCount: numberValue(input.rejectedCount),
    dueAt: text(input.dueAt) || null,
    completedAt: text(input.completedAt) || null,
    approvals: (Array.isArray(input.approvals) ? input.approvals : []).map(normalizeApprovalRecord).filter(Boolean) as SystemApprovalFlowInstanceApprovalRecord[]
  }
}

export function normalizeSystemApprovalFlowInstanceListPayload(payload: unknown, fallbackPagination: PaginationPayload) {
  const inputPayload = payload && typeof payload === 'object' ? payload as Partial<SystemApprovalFlowInstanceListPayload> : {}
  const instances = Array.isArray(inputPayload.instances) ? inputPayload.instances : []
  return {
    instances: instances.map((instance) => {
      const input = instance && typeof instance === 'object' ? instance as Partial<SystemApprovalFlowInstanceRecord> : {}
      return {
        id: text(input.id),
        flowId: text(input.flowId) || null,
        roleCode: text(input.roleCode),
        roleName: text(input.roleName),
        targetUserType: text(input.targetUserType),
        flowVersion: positiveIntegerValue(input.flowVersion, 0) ?? 0,
        businessType: text(input.businessType),
        businessId: text(input.businessId),
        status: text(input.status) || 'pending',
        slaDueAt: text(input.slaDueAt) || null,
        completedAt: text(input.completedAt) || null,
        metadata: input.metadata && typeof input.metadata === 'object' ? input.metadata : null,
        createdAt: text(input.createdAt),
        updatedAt: text(input.updatedAt),
        nodes: (Array.isArray(input.nodes) ? input.nodes : []).map(normalizeApprovalInstanceNode).filter(Boolean) as SystemApprovalFlowInstanceNodeRecord[]
      }
    }).filter((instance) => instance.id && instance.roleCode),
    pagination: normalizePagination(inputPayload.pagination, fallbackPagination)
  }
}
export function normalizeSystemAccountListPayload(
  payload: unknown,
  fallbackPagination: PaginationPayload
) {
  const inputPayload = payload && typeof payload === 'object' ? payload as Partial<SystemAccountListPayload> : {}
  const accounts = Array.isArray(inputPayload.accounts) ? inputPayload.accounts : []

  return {
    accounts: accounts.map((account) => {
      const input = account as Partial<SystemAccountRecord>
      return {
        id: text(input.id),
        phone: text(input.phone),
        nickname: text(input.nickname),
        avatar: text(input.avatar),
        userType: text(input.userType),
        status: text(input.status) || 'active',
        roles: normalizeSystemRoleRecords(input.roles),
        sessionSummary: {
          activeSessionCount: numberValue(input.sessionSummary?.activeSessionCount),
          lastLoginAt: text(input.sessionSummary?.lastLoginAt)
        },
        createdAt: text(input.createdAt),
        updatedAt: text(input.updatedAt)
      }
    }),
    pagination: normalizePagination(inputPayload.pagination, fallbackPagination)
  }
}

export function normalizeSystemAccountApplicationListPayload(
  payload: unknown,
  fallbackPagination: PaginationPayload
) {
  const inputPayload = payload && typeof payload === 'object' ? payload as Partial<SystemAccountApplicationListPayload> : {}
  const applications = Array.isArray(inputPayload.applications) ? inputPayload.applications : []

  return {
    applications: applications.map((application) => {
      const input = application && typeof application === 'object' ? application as Partial<SystemAccountApplicationRecord> : {}
      const applicant = input.applicant && typeof input.applicant === 'object' ? input.applicant : null
      const reviewer = input.reviewer && typeof input.reviewer === 'object' ? input.reviewer : null

      return {
        id: text(input.id),
        applicationNo: text(input.applicationNo),
        accountId: text(input.accountId),
        targetUserType: text(input.targetUserType),
        roleCode: text(input.roleCode),
        applicantName: text(input.applicantName),
        applicantPhone: text(input.applicantPhone),
        storeId: text(input.storeId),
        identityDocumentNo: text(input.identityDocumentNo),
        identityDocumentFront: text(input.identityDocumentFront),
        identityDocumentBack: text(input.identityDocumentBack),
        businessLicenseImage: text(input.businessLicenseImage),
        reason: text(input.reason),
        status: text(input.status) || 'pending',
        reviewRemark: text(input.reviewRemark),
        reviewedAt: text(input.reviewedAt),
        reviewedById: text(input.reviewedById),
        applicant: applicant
          ? {
              id: text(applicant.id),
              phone: text(applicant.phone),
              nickname: text(applicant.nickname),
              avatar: text(applicant.avatar),
              userType: text(applicant.userType),
              status: text(applicant.status) || 'active',
              roles: normalizeSystemRoleRecords(applicant.roles)
            }
          : null,
        reviewer: reviewer
          ? {
              id: text(reviewer.id),
              phone: text(reviewer.phone),
              nickname: text(reviewer.nickname)
            }
          : null,
        createdAt: text(input.createdAt),
        updatedAt: text(input.updatedAt)
      }
    }).filter((application) => application.id),
    pagination: normalizePagination(inputPayload.pagination, fallbackPagination)
  }
}

export function buildSystemAccountStatusUpdatePlan(input: {
  activeAccountId: string
  account?: Pick<SystemAccountRecord, 'id' | 'status'> | null
  status: string
  reason: string
}): SystemAccountStatusPlan {
  const accountId = text(input.account?.id)
  const status = text(input.status) as 'active' | 'disabled' | 'frozen'
  const reason = text(input.reason)

  if (text(input.activeAccountId)) {
    return { status: 'busy' }
  }
  if (!accountId || !status) {
    return { status: 'invalid', reason: 'missing_account' }
  }
  if (text(input.account?.status) === status) {
    return { status: 'invalid', reason: 'same_status' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: { accountId, status, reason }
  }
}

export function buildSystemAccountRoleUpdatePlan(input: {
  activeAccountId: string
  account?: Pick<SystemAccountRecord, 'id'> | null
  roles: unknown
  reason: string
}): SystemAccountRolePlan {
  const accountId = text(input.account?.id)
  const roles = normalizeSystemRoleRecords(input.roles)
  const reason = text(input.reason)

  if (text(input.activeAccountId)) {
    return { status: 'busy' }
  }
  if (!accountId) {
    return { status: 'invalid', reason: 'missing_account' }
  }
  if (roles.length === 0) {
    return { status: 'invalid', reason: 'missing_roles' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: { accountId, roles, reason }
  }
}

export function buildSystemAccountApplicationReviewPlan(input: {
  activeApplicationId: string
  application?: Pick<SystemAccountApplicationRecord, 'id' | 'status'> | null
  action: string
  remark: string
}): SystemAccountApplicationReviewPlan {
  const applicationId = text(input.application?.id)
  const status = text(input.application?.status)
  const action = text(input.action) as 'approve' | 'reject'
  const remark = text(input.remark)

  if (text(input.activeApplicationId)) {
    return { status: 'busy' }
  }
  if (!applicationId) {
    return { status: 'invalid', reason: 'missing_application' }
  }
  if (status && status !== 'pending') {
    return { status: 'invalid', reason: 'already_reviewed' }
  }
  if (action !== 'approve' && action !== 'reject') {
    return { status: 'invalid', reason: 'invalid_action' }
  }
  if (!remark) {
    return { status: 'invalid', reason: 'missing_remark' }
  }

  return {
    status: 'ready',
    payload: { applicationId, action, remark }
  }
}

export function buildSystemApprovalFlowUpdatePlan(input: {
  activeOperation: string
  roleCode: string
  enabled: boolean
  consensusType?: SystemApprovalConsensusType
  slaHours?: number | string | null
  escalationRoleCode?: string | null
  steps: unknown
  reason: string
}): SystemApprovalFlowUpdatePlan {
  const roleCode = text(input.roleCode)
  const steps = normalizeSystemApprovalFlowSteps(input.steps)
  const reason = text(input.reason)

  if (text(input.activeOperation)) {
    return { status: 'busy' }
  }
  if (!roleCode) {
    return { status: 'invalid', reason: 'missing_role' }
  }
  if (steps.length === 0) {
    return { status: 'invalid', reason: 'missing_steps' }
  }
  if (steps.some((step) => step.consensusType === 'quorum' && (step.requiredApprovals ?? 1) > (step.approverRoleCodes ?? []).length)) {
    return { status: 'invalid', reason: 'invalid_quorum' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: {
      roleCode,
      enabled: input.enabled !== false,
      consensusType: normalizeConsensusType(input.consensusType),
      slaHours: positiveIntegerValue(input.slaHours, null),
      escalationRoleCode: text(input.escalationRoleCode) || null,
      steps,
      reason
    }
  }
}

export function buildSystemApprovalFlowInstanceReviewPlan(input: {
  activeOperation: string
  instanceId: string
  nodeId: string
  action: string
  remark: string
}): SystemApprovalFlowInstanceReviewPlan {
  const instanceId = text(input.instanceId)
  const nodeId = text(input.nodeId)
  const action = text(input.action) as 'approve' | 'reject'
  const remark = text(input.remark)

  if (text(input.activeOperation)) {
    return { status: 'busy' }
  }
  if (!instanceId) {
    return { status: 'invalid', reason: 'missing_instance' }
  }
  if (!nodeId) {
    return { status: 'invalid', reason: 'missing_node' }
  }
  if (action !== 'approve' && action !== 'reject') {
    return { status: 'invalid', reason: 'invalid_action' }
  }
  if (!remark) {
    return { status: 'invalid', reason: 'missing_remark' }
  }

  return { status: 'ready', payload: { instanceId, nodeId, action, remark } }
}

export function buildSystemAccountInvitationPlan(input: {
  activeOperation: string
  phone: string
  nickname: string
  targetUserType: string
  roleCode: string
  storeId?: string | null
  password: string
  reason: string
}): SystemAccountInvitationPlan {
  const phone = text(input.phone)
  const nickname = text(input.nickname)
  const targetUserType = text(input.targetUserType)
  const roleCode = text(input.roleCode)
  const storeId = text(input.storeId)
  const password = text(input.password)
  const reason = text(input.reason)

  if (text(input.activeOperation)) {
    return { status: 'busy' }
  }
  if (!phone) {
    return { status: 'invalid', reason: 'missing_phone' }
  }
  if (!nickname) {
    return { status: 'invalid', reason: 'missing_nickname' }
  }
  if (!targetUserType) {
    return { status: 'invalid', reason: 'missing_target_user_type' }
  }
  if (!roleCode) {
    return { status: 'invalid', reason: 'missing_role' }
  }
  if (!password) {
    return { status: 'invalid', reason: 'missing_password' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: { phone, nickname, targetUserType, roleCode, storeId, password, reason }
  }
}

export function buildSystemAccountPasswordResetPlan(input: {
  activeOperation: string
  account?: Pick<SystemAccountRecord, 'id'> | null
  password: string
  reason: string
}): SystemAccountPasswordResetPlan {
  const accountId = text(input.account?.id)
  const password = text(input.password)
  const reason = text(input.reason)

  if (text(input.activeOperation)) {
    return { status: 'busy' }
  }
  if (!accountId) {
    return { status: 'invalid', reason: 'missing_account' }
  }
  if (!password) {
    return { status: 'invalid', reason: 'missing_password' }
  }
  if (!reason) {
    return { status: 'invalid', reason: 'missing_reason' }
  }

  return {
    status: 'ready',
    payload: { accountId, password, reason }
  }
}

export function buildSystemAccountApplicationBulkReviewPlan(input: {
  activeOperation: string
  applications: unknown
  action: string
  remark: string
}): SystemAccountApplicationBulkReviewPlan {
  const applicationIds = normalizePendingApplicationIds(input.applications)
  const action = text(input.action) as 'approve' | 'reject'
  const remark = text(input.remark)

  if (text(input.activeOperation)) {
    return { status: 'busy' }
  }
  if (applicationIds.length === 0) {
    return { status: 'invalid', reason: 'missing_applications' }
  }
  if (action !== 'approve' && action !== 'reject') {
    return { status: 'invalid', reason: 'invalid_action' }
  }
  if (!remark) {
    return { status: 'invalid', reason: 'missing_remark' }
  }

  return {
    status: 'ready',
    payload: { applicationIds, action, remark }
  }
}

export function evaluateSystemApprovalFlowSlaState(input: { status: string; dueAt?: string | null; now?: Date }) {
  const status = text(input.status)
  const dueAt = text(input.dueAt)
  if (status !== 'pending') {
    return { status: 'done' as const, text: '已完成' }
  }
  if (!dueAt) {
    return { status: 'none' as const, text: '未设置 SLA' }
  }

  const dueTime = new Date(dueAt).getTime()
  if (!Number.isFinite(dueTime)) {
    return { status: 'none' as const, text: 'SLA 时间无效' }
  }

  const nowTime = input.now instanceof Date ? input.now.getTime() : Date.now()
  const diffHours = Math.max(1, Math.ceil(Math.abs(dueTime - nowTime) / 3_600_000))
  if (dueTime <= nowTime) {
    return { status: 'overdue' as const, text: `已超时 ${diffHours} 小时` }
  }
  if (diffHours <= 4) {
    return { status: 'warning' as const, text: `即将超时：剩余 ${diffHours} 小时` }
  }
  return { status: 'normal' as const, text: `剩余 ${diffHours} 小时` }
}
