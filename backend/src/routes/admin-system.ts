import type { FastifyInstance, FastifyRequest } from 'fastify'
import type {
  ApprovalFlow,
  ApprovalFlowInstance,
  ApprovalFlowInstanceApproval,
  ApprovalFlowInstanceNode,
  ApprovalFlowNode,
  Prisma
} from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { hashPassword } from '../lib/auth.js'
import { buildPagination, createHttpError, ensurePcAdminUser, toIsoString } from './admin-helpers.js'
import {
  findSystemRoleDefinition,
  isStaffApplicationRoleAllowed,
  normalizePermissionValues,
  permissionCatalog,
  resolveAccountUserTypeForRole,
  resolveRolePermissionSources,
  roleDefinitions,
  toPermissionCatalogPayload,
  toSystemRoleRecord
} from '../services/system-role-service.js'
import {
  getSystemSettingPayload,
  isSystemSettingsCategory,
  listSystemSettingPayloads,
  redactSystemSettingConfig,
  upsertSystemSetting
} from '../services/system-settings-service.js'
import {
  clearManualVerificationData,
  seedManualVerificationTestData
} from '../services/test-data-service.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'

const auditExportAlphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const AUDIT_EXPORT_LIMIT = 1000
const AUDIT_REDACTED_TEXT = '[REDACTED]'
const SENSITIVE_AUDIT_KEY_NAMES = new Set([
  'accesscredential',
  'accesssecret',
  'accesstoken',
  'accountinfo',
  'accountno',
  'accountnumber',
  'authorization',
  'bankaccount',
  'bankaccountname',
  'bankaccountno',
  'bankaccountnumber',
  'bankcardno',
  'bankname',
  'businesslicense',
  'businesslicenseno',
  'cardno',
  'credential',
  'driverlicense',
  'driverlicenseback',
  'driverlicensebackurl',
  'driverlicensefront',
  'driverlicensefronturl',
  'driverlicenseno',
  'idcard',
  'idcardno',
  'identitycard',
  'identitycardno',
  'identitydocument',
  'identitydocumentno',
  'invoiceattachment',
  'invoiceattachments',
  'password',
  'paymentproof',
  'paymentproofattachment',
  'paymentproofattachments',
  'paymentreferenceno',
  'proofattachment',
  'proofattachments',
  'refreshtoken',
  'secret',
  'supplieraccount',
  'supplieraccountname',
  'supplieraccountno',
  'supplierbankaccount',
  'supplierbankaccountno',
  'supplierbankname',
  'taxvalidationattachment',
  'taxvalidationattachments',
  'token'
])
const SENSITIVE_AUDIT_KEY_PARTS = ['password', 'token', 'secret']

const roleSchema = z.object({
  id: z.coerce.number().int().positive(),
  code: z.string().trim().min(1).max(64),
  name: z.string().trim().min(1).max(64),
  type: z.string().trim().min(1).max(32)
})

const listAccountsQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  userType: z.string().trim().optional(),
  status: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const listAccountApplicationsQuerySchema = z.object({
  keyword: z.string().trim().optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  targetUserType: z.enum(['pc_admin', 'mobile_admin']).optional(),
  roleCode: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewAccountApplicationSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().min(1).max(300)
})

const approvalConsensusTypeSchema = z.enum(['all', 'any', 'quorum'])

const approvalFlowStepSchema = z.object({
  stepCode: z.string().trim().min(1).max(64),
  stepName: z.string().trim().min(1).max(80),
  approverRoleCode: z.string().trim().min(1).max(64).optional(),
  approverRoleCodes: z.array(z.string().trim().min(1).max(64)).min(1).max(8).optional(),
  required: z.boolean().default(true),
  requiredApprovals: z.coerce.number().int().min(1).max(8).optional(),
  consensusType: approvalConsensusTypeSchema.default('all'),
  slaHours: z.coerce.number().int().min(1).max(720).nullable().optional(),
  sequence: z.coerce.number().int().min(1).max(100).optional()
}).superRefine((value, context) => {
  const approverRoleCodes = uniqueStrings([
    value.approverRoleCode ?? '',
    ...(value.approverRoleCodes ?? [])
  ])

  if (approverRoleCodes.length === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'approval flow step approver role required',
      path: ['approverRoleCode']
    })
  }

  if (value.requiredApprovals && value.requiredApprovals > approverRoleCodes.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'approval flow step required approvals exceed approver roles',
      path: ['requiredApprovals']
    })
  }
})

const updateApprovalFlowSchema = z.object({
  enabled: z.boolean().default(true),
  consensusType: approvalConsensusTypeSchema.default('all'),
  slaHours: z.coerce.number().int().min(1).max(720).nullable().optional(),
  escalationRoleCode: z.string().trim().min(1).max(64).nullable().optional(),
  steps: z.array(approvalFlowStepSchema).min(1).max(8),
  reason: z.string().trim().min(1).max(200)
})

const createApprovalFlowInstanceSchema = z.object({
  businessType: z.string().trim().min(1).max(80),
  businessId: z.string().trim().min(1).max(120),
  reason: z.string().trim().min(1).max(200),
  metadata: z.record(z.unknown()).optional()
})

const listApprovalFlowInstancesQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  businessType: z.string().trim().optional(),
  businessId: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const reviewApprovalFlowNodeSchema = z.object({
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().min(1).max(300)
})

const accountPasswordSchema = z.string().trim().min(8).max(64)

const createAccountInvitationSchema = z.object({
  phone: z.string().trim().min(6).max(20),
  nickname: z.string().trim().min(1).max(64),
  targetUserType: z.enum(['pc_admin', 'mobile_admin']),
  roleCode: z.string().trim().min(1).max(64),
  storeId: z.string().trim().optional(),
  password: accountPasswordSchema,
  reason: z.string().trim().min(1).max(200)
})

const resetAccountPasswordSchema = z.object({
  password: accountPasswordSchema,
  reason: z.string().trim().min(1).max(200)
})

const bulkReviewAccountApplicationsSchema = z.object({
  applicationIds: z.array(z.string().trim().min(1)).min(1).max(50),
  action: z.enum(['approve', 'reject']),
  remark: z.string().trim().min(1).max(300)
})

const updateAccountStatusSchema = z.object({
  status: z.enum(['active', 'disabled', 'frozen']),
  reason: z.string().trim().min(1).max(200)
})

const updateAccountRolesSchema = z.object({
  roles: z.array(roleSchema).min(1).max(10),
  reason: z.string().trim().min(1).max(200)
})

const updateRolePermissionsSchema = z.object({
  permissions: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
  reason: z.string().trim().min(1).max(200)
})

const listAuditLogsQuerySchema = z.object({
  module: z.string().trim().optional(),
  action: z.string().trim().optional(),
  actorId: z.string().trim().optional(),
  targetType: z.string().trim().optional(),
  targetId: z.string().trim().optional(),
  from: z.string().trim().optional(),
  to: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const exportAuditLogsQuerySchema = listAuditLogsQuerySchema.extend({
  pageSize: z.coerce.number().int().min(1).max(AUDIT_EXPORT_LIMIT).default(AUDIT_EXPORT_LIMIT)
})

const updateSystemSettingSchema = z.object({
  config: z.record(z.unknown()),
  reason: z.string().trim().min(1).max(200)
})

const testDataActionSchema = z.object({
  reason: z.string().trim().min(1).max(200)
})

type RoleRecord = z.infer<typeof roleSchema>
type ApprovalConsensusType = z.infer<typeof approvalConsensusTypeSchema>

interface ApprovalFlowStepPayload {
  id?: string | null
  stepCode: string
  stepName: string
  approverRoleCode: string
  approverRoleCodes: string[]
  required: boolean
  requiredApprovals: number
  consensusType: ApprovalConsensusType
  slaHours: number | null
  sequence: number
}

function uniqueStrings(values: string[]) {
  const result: string[] = []
  const seen = new Set<string>()

  for (const value of values) {
    const normalized = value.trim()
    if (!normalized || seen.has(normalized)) {
      continue
    }
    seen.add(normalized)
    result.push(normalized)
  }

  return result
}

function parseDateBound(value?: string) {
  if (!value) {
    return undefined
  }

  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function generateAuditExportBatchNo() {
  const now = new Date()
  const date = [
    now.getFullYear(),
    `${now.getMonth() + 1}`.padStart(2, '0'),
    `${now.getDate()}`.padStart(2, '0')
  ].join('')
  let suffix = ''
  for (let index = 0; index < 6; index += 1) {
    suffix += auditExportAlphabet[Math.floor(Math.random() * auditExportAlphabet.length)]
  }
  return `ALX${date}${suffix}`
}

function stringifyAuditJson(value: Prisma.JsonValue | null) {
  if (value === null || value === undefined) {
    return ''
  }
  return JSON.stringify(value)
}

function normalizeAuditKey(key: string) {
  return key.replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
}

function isSensitiveAuditKey(key: string) {
  const normalized = normalizeAuditKey(key)
  return SENSITIVE_AUDIT_KEY_NAMES.has(normalized) || SENSITIVE_AUDIT_KEY_PARTS.some((part) => normalized.includes(part))
}

function redactAuditPayload(value: unknown): Prisma.JsonValue | null {
  if (value === null || value === undefined) {
    return null
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactAuditPayload(item)) as Prisma.JsonArray
  }

  if (typeof value === 'object') {
    const result: Record<string, Prisma.JsonValue | null | string> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      result[key] = isSensitiveAuditKey(key) ? AUDIT_REDACTED_TEXT : redactAuditPayload(item)
    }
    return result as Prisma.JsonObject
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }

  return String(value)
}

function csvEscape(value: unknown) {
  const textValue = String(value ?? '')
  return /[",\n\r]/.test(textValue) ? `"${textValue.replace(/"/g, '""')}"` : textValue
}

function buildAuditCsv(rows: Array<Record<string, unknown>>) {
  const headers = [
    'id',
    'module',
    'action',
    'actorId',
    'actorPhone',
    'targetType',
    'targetId',
    'reason',
    'createdAt',
    'beforeText',
    'afterText',
    'metadataText'
  ]

  return [
    headers.join(','),
    ...rows.map((row) => headers.map((header) => csvEscape(row[header])).join(','))
  ].join('\n')
}

function buildAuditWhere(query: z.infer<typeof listAuditLogsQuerySchema>) {
  const createdAt: Prisma.DateTimeFilter = {}
  const from = parseDateBound(query.from)
  const to = parseDateBound(query.to)

  if (from) {
    createdAt.gte = from
  }
  if (to) {
    createdAt.lte = to
  }

  const where: Prisma.AdminAuditLogWhereInput = {
    module: query.module,
    action: query.action,
    actorId: query.actorId,
    targetType: query.targetType,
    targetId: query.targetId,
    createdAt: Object.keys(createdAt).length > 0 ? createdAt : undefined
  }

  return {
    where,
    from,
    to
  }
}

function normalizeRoles(value: unknown): RoleRecord[] {
  if (!Array.isArray(value)) {
    return []
  }

  const roles: RoleRecord[] = []
  const seen = new Set<string>()

  for (const item of value) {
    const parsed = roleSchema.safeParse(item)
    if (!parsed.success || seen.has(parsed.data.code)) {
      continue
    }
    seen.add(parsed.data.code)
    roles.push(parsed.data)
  }

  return roles
}

function buildAccountWhere(query: z.infer<typeof listAccountsQuerySchema>) {
  const where: Prisma.AccountWhereInput = {}

  if (query.userType) {
    where.userType = query.userType
  }

  if (query.status) {
    where.status = query.status
  }

  if (query.keyword) {
    where.OR = [
      { phone: { contains: query.keyword } },
      { nickname: { contains: query.keyword } },
      { id: { contains: query.keyword } }
    ]
  }

  return where
}

function buildAccountApplicationWhere(query: z.infer<typeof listAccountApplicationsQuerySchema>) {
  const where: Prisma.StaffAccountApplicationWhereInput = {
    status: query.status,
    targetUserType: query.targetUserType,
    roleCode: query.roleCode
  }

  if (query.keyword) {
    where.OR = [
      { applicationNo: { contains: query.keyword } },
      { applicantName: { contains: query.keyword } },
      { applicantPhone: { contains: query.keyword } },
      { account: { phone: { contains: query.keyword } } },
      { account: { nickname: { contains: query.keyword } } }
    ]
  }

  return where
}

async function toSystemAccountPayload(app: FastifyInstance, account: {
  id: string
  phone: string
  nickname: string
  avatar: string
  userType: string
  status: string
  roles: Prisma.JsonValue
  adminStoreId: string | null
  adminOrganizationId: string | null
  createdAt: Date
  updatedAt: Date
}) {
  const now = new Date()
  const [activeSessionCount, lastSession] = await Promise.all([
    app.prisma.session.count({
      where: {
        accountId: account.id,
        revokedAt: null,
        expiresAt: {
          gt: now
        }
      }
    }),
    app.prisma.session.findFirst({
      where: { accountId: account.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    })
  ])

  return {
    id: account.id,
    phone: account.phone,
    nickname: account.nickname,
    avatar: account.avatar,
    userType: account.userType,
    status: account.status,
    roles: normalizeRoles(account.roles),
    adminStoreId: account.adminStoreId,
    adminOrganizationId: account.adminOrganizationId,
    sessionSummary: {
      activeSessionCount,
      lastLoginAt: toIsoString(lastSession?.createdAt)
    },
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString()
  }
}

async function toSystemAccountPermissionExplanationPayload(app: FastifyInstance, account: {
  id: string
  phone: string
  nickname: string
  avatar: string
  userType: string
  status: string
  roles: Prisma.JsonValue
  adminStoreId: string | null
  adminOrganizationId: string | null
}) {
  const roles = normalizeRoles(account.roles)
  const permissionSources = await resolveRolePermissionSources(app.prisma, roles)
  const sourceByActionCode = new Map<string, typeof permissionSources>()

  for (const source of permissionSources) {
    const list = sourceByActionCode.get(source.actionCode) ?? []
    list.push(source)
    sourceByActionCode.set(source.actionCode, list)
  }

  const permissions = Array.from(sourceByActionCode.entries()).map(([actionCode, sources]) => {
    const firstSource = sources[0]
    return {
      actionCode,
      moduleCode: firstSource?.moduleCode ?? '',
      label: firstSource?.label ?? actionCode,
      dataScopeType: firstSource?.dataScopeType ?? 'platform',
      riskLevel: firstSource?.riskLevel ?? 'normal',
      requiresSecondConfirm: firstSource?.requiresSecondConfirm === true,
      sourceRoles: sources.map((source) => source.role),
      sources: sources.map((source) => ({
        roleCode: source.role.code,
        roleName: source.role.name,
        roleType: source.role.type,
        source: source.source
      }))
    }
  })

  return {
    account: {
      id: account.id,
      phone: account.phone,
      nickname: account.nickname,
      avatar: account.avatar,
      userType: account.userType,
      status: account.status,
      roles,
      adminStoreId: account.adminStoreId,
      adminOrganizationId: account.adminOrganizationId
    },
    roles,
    permissions,
    permissionCatalog: permissionCatalog.map(toPermissionCatalogPayload),
    menuVisibility: permissionCatalog.map((item) => ({
      ...toPermissionCatalogPayload(item),
      visible: sourceByActionCode.has(item.actionCode),
      sourceRoleCodes: (sourceByActionCode.get(item.actionCode) ?? []).map((source) => source.role.code)
    })),
    dataScope: roles.some((role) => role.code === 'pc_admin')
      ? { type: 'platform', storeId: null, organizationId: null }
      : roles.some((role) => role.code === 'store_operator') || account.adminStoreId
        ? { type: 'store', storeId: account.adminStoreId, organizationId: account.adminOrganizationId }
        : { type: 'platform', storeId: null, organizationId: null },
    highRiskMissingPermissions: permissionCatalog
      .filter((item) => item.riskLevel === 'high' && !sourceByActionCode.has(item.actionCode))
      .map(toPermissionCatalogPayload)
  }
}

async function findAccountOrThrow(app: FastifyInstance, id: string) {
  const account = await app.prisma.account.findUnique({
    where: { id }
  })

  if (!account) {
    throw createHttpError(404, 'account not found')
  }

  return account
}

async function findStaffAccountApplicationOrThrow(app: FastifyInstance, id: string) {
  const application = await app.prisma.staffAccountApplication.findUnique({
    where: { id },
    include: {
      account: true,
      reviewer: {
        select: {
          id: true,
          phone: true,
          nickname: true
        }
      }
    }
  })

  if (!application) {
    throw createHttpError(404, 'staff account application not found')
  }

  return application
}

function toStaffAccountApplicationPayload(application: {
  id: string
  applicationNo: string
  accountId: string
  targetUserType: string
  roleCode: string
  applicantName: string
  applicantPhone: string
  storeId: string | null
  identityDocumentNo: string | null
  identityDocumentFront: string | null
  identityDocumentBack: string | null
  businessLicenseImage: string | null
  reason: string
  status: string
  reviewRemark: string | null
  reviewedAt: Date | null
  reviewedById: string | null
  createdAt: Date
  updatedAt: Date
  account?: {
    id: string
    phone: string
    nickname: string
    avatar: string
    userType: string
    status: string
    roles: Prisma.JsonValue
    adminStoreId: string | null
    adminOrganizationId: string | null
  } | null
  reviewer?: {
    id: string
    phone: string
    nickname: string
  } | null
}) {
  return {
    id: application.id,
    applicationNo: application.applicationNo,
    accountId: application.accountId,
    targetUserType: application.targetUserType,
    roleCode: application.roleCode,
    applicantName: application.applicantName,
    applicantPhone: application.applicantPhone,
    storeId: application.storeId,
    identityDocumentNo: application.identityDocumentNo,
    identityDocumentFront: application.identityDocumentFront,
    identityDocumentBack: application.identityDocumentBack,
    businessLicenseImage: application.businessLicenseImage,
    reason: application.reason,
    status: application.status,
    reviewRemark: application.reviewRemark,
    reviewedAt: toIsoString(application.reviewedAt),
    reviewedById: application.reviewedById,
    applicant: application.account
      ? {
          id: application.account.id,
          phone: application.account.phone,
          nickname: application.account.nickname,
          avatar: application.account.avatar,
          userType: application.account.userType,
          status: application.account.status,
          roles: normalizeRoles(application.account.roles),
          adminStoreId: application.account.adminStoreId,
          adminOrganizationId: application.account.adminOrganizationId
        }
      : null,
    reviewer: application.reviewer ?? null,
    createdAt: application.createdAt.toISOString(),
    updatedAt: application.updatedAt.toISOString()
  }
}

async function resolveAdminAccountBinding(
  client: Pick<Prisma.TransactionClient, 'store'>,
  roleCode: string,
  storeId: string | null
) {
  if (roleCode !== 'store_operator') {
    return { adminStoreId: null, adminOrganizationId: null }
  }

  if (!storeId) {
    throw createHttpError(400, 'staff account application store binding required')
  }

  const store = await client.store.findUnique({
    where: { id: storeId },
    select: { id: true, cityId: true }
  })

  if (!store) {
    throw createHttpError(404, 'store not found')
  }

  return {
    adminStoreId: store.id,
    adminOrganizationId: store.cityId
  }
}

function getActor(request: FastifyRequest) {
  return {
    actorId: request.user.sub,
    actorPhone: request.user.phone,
    actorName: request.user.phone
  }
}

export async function createAdminAuditLog(
  app: FastifyInstance,
  input: {
    module: string
    action: string
    actorId?: string | null
    actorPhone?: string | null
    actorName?: string | null
    targetType: string
    targetId?: string | null
    reason?: string | null
    before?: Prisma.InputJsonValue
    after?: Prisma.InputJsonValue
    metadata?: Prisma.InputJsonValue
  }
) {
  return app.prisma.adminAuditLog.create({
    data: {
      module: input.module,
      action: input.action,
      actorId: input.actorId ?? undefined,
      actorPhone: input.actorPhone ?? undefined,
      actorName: input.actorName ?? undefined,
      targetType: input.targetType,
      targetId: input.targetId ?? undefined,
      reason: input.reason ?? undefined,
      before: input.before,
      after: input.after,
      metadata: input.metadata
    }
  })

}


interface SystemApprovalFlowPayload {
  id?: string | null
  roleCode: string
  roleName: string
  targetUserType: string
  enabled: boolean
  version: number
  consensusType: ApprovalConsensusType
  slaHours: number | null
  escalationRoleCode: string | null
  steps: ApprovalFlowStepPayload[]
  updatedAt: string | null
}

function normalizeJsonStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  return uniqueStrings(value.filter((item): item is string => typeof item === 'string'))
}

function normalizeApprovalConsensusType(value: string): ApprovalConsensusType {
  return value === 'any' || value === 'quorum' ? value : 'all'
}

function normalizeApprovalFlowStepPayload(
  value: z.infer<typeof approvalFlowStepSchema>,
  sequence: number
): ApprovalFlowStepPayload {
  const approverRoleCodes = uniqueStrings([
    value.approverRoleCode ?? '',
    ...(value.approverRoleCodes ?? [])
  ])

  return {
    stepCode: value.stepCode,
    stepName: value.stepName,
    approverRoleCode: value.approverRoleCode ?? approverRoleCodes[0] ?? '',
    approverRoleCodes,
    required: value.required,
    requiredApprovals: value.requiredApprovals ?? (value.consensusType === 'all' ? approverRoleCodes.length : 1),
    consensusType: value.consensusType,
    slaHours: value.slaHours ?? null,
    sequence: value.sequence ?? sequence
  }
}

function normalizeApprovalFlowSteps(value: unknown): ApprovalFlowStepPayload[] {
  if (!Array.isArray(value)) {
    return []
  }

  const steps: ApprovalFlowStepPayload[] = []
  const seen = new Set<string>()

  for (const [index, item] of value.entries()) {
    const parsed = approvalFlowStepSchema.safeParse(item)
    if (!parsed.success || seen.has(parsed.data.stepCode)) {
      continue
    }
    seen.add(parsed.data.stepCode)
    steps.push(normalizeApprovalFlowStepPayload(parsed.data, index + 1))
  }

  return steps.sort((left, right) => left.sequence - right.sequence)
}

function getDefaultApprovalFlowSteps(roleCode: string): ApprovalFlowStepPayload[] {
  if (roleCode === 'store_operator') {
    return [
      {
        stepCode: 'store_binding_review',
        stepName: '门店绑定复核',
        approverRoleCode: 'pc_admin',
        approverRoleCodes: ['pc_admin'],
        required: true,
        requiredApprovals: 1,
        consensusType: 'all',
        slaHours: null,
        sequence: 1
      }
    ]
  }

  if (roleCode === 'mobile_admin') {
    return [
      {
        stepCode: 'identity_review',
        stepName: '身份资料复核',
        approverRoleCode: 'pc_admin',
        approverRoleCodes: ['pc_admin'],
        required: true,
        requiredApprovals: 1,
        consensusType: 'all',
        slaHours: null,
        sequence: 1
      }
    ]
  }

  return [
    {
      stepCode: 'admin_role_review',
      stepName: '后台角色复核',
      approverRoleCode: 'pc_admin',
      approverRoleCodes: ['pc_admin'],
      required: true,
      requiredApprovals: 1,
      consensusType: 'all',
      slaHours: null,
      sequence: 1
    }
  ]
}

function buildDefaultApprovalFlow(role: NonNullable<ReturnType<typeof findSystemRoleDefinition>>): SystemApprovalFlowPayload {
  return {
    roleCode: role.code,
    roleName: role.name,
    targetUserType: resolveAccountUserTypeForRole(role.code),
    enabled: true,
    version: 0,
    consensusType: 'all',
    slaHours: null,
    escalationRoleCode: null,
    steps: getDefaultApprovalFlowSteps(role.code),
    updatedAt: null
  }
}

function toSystemApprovalFlowPayload(
  flow: ApprovalFlow & { nodes: ApprovalFlowNode[] }
): SystemApprovalFlowPayload {
  return {
    id: flow.id,
    roleCode: flow.roleCode,
    roleName: flow.roleName,
    targetUserType: flow.targetUserType,
    enabled: flow.enabled,
    version: flow.version,
    consensusType: normalizeApprovalConsensusType(flow.consensusType),
    slaHours: flow.slaHours,
    escalationRoleCode: flow.escalationRoleCode,
    steps: flow.nodes
      .map((node) => ({
        id: node.id,
        stepCode: node.stepCode,
        stepName: node.stepName,
        approverRoleCode: node.approverRoleCode,
        approverRoleCodes: normalizeJsonStringArray(node.approverRoleCodes),
        required: node.required,
        requiredApprovals: node.requiredApprovals,
        consensusType: normalizeApprovalConsensusType(node.consensusType),
        slaHours: node.slaHours,
        sequence: node.sequence
      }))
      .sort((left, right) => left.sequence - right.sequence),
    updatedAt: flow.updatedAt.toISOString()
  }
}

async function listSystemApprovalFlows(app: FastifyInstance) {
  const defaults = roleDefinitions
    .filter((role) => role.type === 'admin')
    .map((role) => buildDefaultApprovalFlow(role))

  const records = await app.prisma.approvalFlow.findMany({
    include: {
      nodes: {
        orderBy: [{ sequence: 'asc' }, { id: 'asc' }]
      }
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }]
  })

  const overrides = new Map(records.map((record) => [record.roleCode, toSystemApprovalFlowPayload(record)]))

  return defaults.map((flow) => overrides.get(flow.roleCode) ?? flow)
}

async function findSystemApprovalFlowOrThrow(app: FastifyInstance, roleCode: string) {
  const flow = await app.prisma.approvalFlow.findUnique({
    where: { roleCode },
    include: {
      nodes: {
        orderBy: [{ sequence: 'asc' }, { id: 'asc' }]
      }
    }
  })

  if (!flow || !flow.enabled) {
    throw createHttpError(404, 'approval flow not found')
  }

  return flow
}

function addHours(date: Date, hours?: number | null) {
  return hours ? new Date(date.getTime() + hours * 60 * 60 * 1000) : null
}

function normalizeApprovalRecord(approval: ApprovalFlowInstanceApproval) {
  return {
    id: approval.id,
    action: approval.action,
    actorId: approval.actorId,
    actorPhone: approval.actorPhone,
    actorName: approval.actorName,
    remark: approval.remark,
    reviewedAt: approval.createdAt.toISOString()
  }
}

function toApprovalFlowInstancePayload(
  instance: ApprovalFlowInstance & {
    nodes: Array<ApprovalFlowInstanceNode & { approvals: ApprovalFlowInstanceApproval[] }>
  }
) {
  return {
    id: instance.id,
    flowId: instance.flowId,
    roleCode: instance.roleCode,
    roleName: instance.roleName,
    targetUserType: instance.targetUserType,
    flowVersion: instance.flowVersion,
    businessType: instance.businessType,
    businessId: instance.businessId,
    status: instance.status,
    slaDueAt: toIsoString(instance.slaDueAt),
    completedAt: toIsoString(instance.completedAt),
    metadata: instance.metadata,
    createdAt: instance.createdAt.toISOString(),
    updatedAt: instance.updatedAt.toISOString(),
    nodes: instance.nodes
      .map((node) => ({
        id: node.id,
        flowNodeId: node.flowNodeId,
        stepCode: node.stepCode,
        stepName: node.stepName,
        sequence: node.sequence,
        approverRoleCode: node.approverRoleCode,
        approverRoleCodes: normalizeJsonStringArray(node.approverRoleCodes),
        required: node.required,
        requiredApprovals: node.requiredApprovals,
        consensusType: node.consensusType,
        slaHours: node.slaHours,
        status: node.status,
        approvalCount: node.approvalCount,
        rejectedCount: node.rejectedCount,
        dueAt: toIsoString(node.dueAt),
        completedAt: toIsoString(node.completedAt),
        approvals: node.approvals.map(normalizeApprovalRecord)
      }))
      .sort((left, right) => left.sequence - right.sequence)
  }
}

async function findApprovalFlowInstancePayload(app: FastifyInstance, instanceId: string) {
  const instance = await app.prisma.approvalFlowInstance.findUnique({
    where: { id: instanceId },
    include: {
      nodes: {
        orderBy: [{ sequence: 'asc' }, { id: 'asc' }],
        include: {
          approvals: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
          }
        }
      }
    }
  })

  if (!instance) {
    throw createHttpError(404, 'approval flow instance not found')
  }

  return toApprovalFlowInstancePayload(instance)
}

async function reviewStaffAccountApplication(
  app: FastifyInstance,
  request: FastifyRequest,
  input: { applicationId: string; action: 'approve' | 'reject'; remark: string }
) {
  const actor = getActor(request)

  return app.prisma.$transaction(async (tx) => {
    const application = await tx.staffAccountApplication.findUnique({
      where: { id: input.applicationId },
      include: { account: true }
    })

    if (!application) {
      throw createHttpError(404, 'staff account application not found')
    }
    if (application.status !== 'pending') {
      throw createHttpError(409, 'staff account application already reviewed')
    }

    const role = findSystemRoleDefinition(application.roleCode)
    if (!role || !isStaffApplicationRoleAllowed(application.targetUserType, application.roleCode)) {
      throw createHttpError(400, 'staff account application role invalid')
    }

    let updatedAccount = application.account
    if (input.action === 'approve') {
      const approvedRoles = [toSystemRoleRecord(role)] as unknown as Prisma.InputJsonValue
      const binding = await resolveAdminAccountBinding(tx, role.code, application.storeId)
      updatedAccount = await tx.account.update({
        where: { id: application.accountId },
        data: {
          status: 'active',
          userType: resolveAccountUserTypeForRole(role.code),
          roles: approvedRoles,
          adminStoreId: binding.adminStoreId,
          adminOrganizationId: binding.adminOrganizationId
        }
      })
    }

    const reviewedApplication = await tx.staffAccountApplication.update({
      where: { id: input.applicationId },
      data: {
        status: input.action === 'approve' ? 'approved' : 'rejected',
        reviewRemark: input.remark,
        reviewedAt: new Date(),
        reviewedById: request.user.sub
      },
      include: {
        account: true,
        reviewer: {
          select: {
            id: true,
            phone: true,
            nickname: true
          }
        }
      }
    })

    await tx.adminAuditLog.create({
      data: {
        ...actor,
        module: 'system',
        action: 'system.account_application.review',
        targetType: 'staff_account_application',
        targetId: reviewedApplication.id,
        reason: input.remark,
        before: {
          application: {
            status: application.status,
            reviewRemark: application.reviewRemark,
            reviewedAt: application.reviewedAt?.toISOString() ?? null,
            reviewedById: application.reviewedById
          },
          account: {
            userType: application.account.userType,
            roles: normalizeRoles(application.account.roles),
            adminStoreId: application.account.adminStoreId,
            adminOrganizationId: application.account.adminOrganizationId
          }
        },
        after: {
          application: {
            status: reviewedApplication.status,
            reviewRemark: reviewedApplication.reviewRemark,
            reviewedAt: reviewedApplication.reviewedAt?.toISOString() ?? null,
            reviewedById: reviewedApplication.reviewedById
          },
          account: {
            userType: updatedAccount.userType,
            roles: normalizeRoles(updatedAccount.roles),
            adminStoreId: updatedAccount.adminStoreId,
            adminOrganizationId: updatedAccount.adminOrganizationId
          }
        },
        metadata: {
          action: input.action,
          targetUserType: application.targetUserType,
          roleCode: application.roleCode
        }
      }
    })

    return reviewedApplication
  })
}

export async function registerAdminSystemRoutes(app: FastifyInstance) {
  app.get('/v1/system/contract-templates', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const row = await app.prisma.systemConfig.findUnique({ where: { category: 'contract_templates' } })
    return success(row?.value ?? { templates: [] })
  })

  app.post('/v1/system/contract-templates/upload', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = request.query as { id?: string; title?: string; businessType?: string; version?: string }
    const uploaded = await persistMultipartUpload(app, request, 'contract-templates')
    const asset = await app.prisma.fileAsset.findUnique({ where: { id: uploaded.id } })
    if (asset?.mimeType !== 'application/pdf') throw createHttpError(400, '合同模板必须为PDF文件')
    const template = { id: String(query.id ?? ''), title: String(query.title ?? ''), businessType: String(query.businessType ?? ''), version: Number(query.version ?? 1), fileAssetId: uploaded.id, url: uploaded.url, status: 'draft', updatedAt: new Date().toISOString() }
    if (!template.id || !template.title || !template.businessType) throw createHttpError(400, '模板编号、名称和业务类型不能为空')
    const current = await app.prisma.systemConfig.findUnique({ where: { category: 'contract_templates' } })
    const list = current?.value && typeof current.value === 'object' && Array.isArray((current.value as any).templates) ? (current.value as any).templates : []
    await app.prisma.systemConfig.upsert({ where: { category: 'contract_templates' }, create: { category: 'contract_templates', value: { templates: [...list.filter((x: any) => x.id !== template.id), template] }, updatedById: request.user.sub }, update: { value: { templates: [...list.filter((x: any) => x.id !== template.id), template] }, updatedById: request.user.sub } })
    return success(template)
  })

  app.get('/v1/system/approval-flows', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const flows = await listSystemApprovalFlows(app)

    return success({ flows })
  })

  app.put('/v1/system/approval-flows/:roleCode', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { roleCode } = request.params as { roleCode: string }
    const role = findSystemRoleDefinition(roleCode)
    const body = updateApprovalFlowSchema.parse(request.body)

    if (!role || role.type !== 'admin') {
      throw createHttpError(404, 'system role not found')
    }

    const normalizedSteps = normalizeApprovalFlowSteps(body.steps)
    for (const step of normalizedSteps) {
      for (const approverRoleCode of step.approverRoleCodes) {
        const approverRole = findSystemRoleDefinition(approverRoleCode)
        if (!approverRole || approverRole.type !== 'admin') {
          throw createHttpError(400, 'approval flow approver role invalid')
        }
      }
    }

    const escalationRoleCode = body.escalationRoleCode ?? null
    if (escalationRoleCode) {
      const escalationRole = findSystemRoleDefinition(escalationRoleCode)
      if (!escalationRole || escalationRole.type !== 'admin') {
        throw createHttpError(400, 'approval flow escalation role invalid')
      }
    }

    const flows = await listSystemApprovalFlows(app)
    const before = flows.find((flow) => flow.roleCode === role.code) ?? buildDefaultApprovalFlow(role)
    const saved = await app.prisma.$transaction(async (tx) => {
      const existing = await tx.approvalFlow.findUnique({
        where: { roleCode: role.code },
        include: { nodes: true }
      })
      const flow = await tx.approvalFlow.upsert({
        where: { roleCode: role.code },
        create: {
          roleCode: role.code,
          roleName: role.name,
          targetUserType: resolveAccountUserTypeForRole(role.code),
          enabled: body.enabled,
          version: 1,
          consensusType: body.consensusType,
          slaHours: body.slaHours ?? null,
          escalationRoleCode,
          createdById: request.user.sub,
          updatedById: request.user.sub
        },
        update: {
          roleName: role.name,
          targetUserType: resolveAccountUserTypeForRole(role.code),
          enabled: body.enabled,
          version: (existing?.version ?? 0) + 1,
          consensusType: body.consensusType,
          slaHours: body.slaHours ?? null,
          escalationRoleCode,
          updatedById: request.user.sub
        }
      })

      await tx.approvalFlowNode.deleteMany({ where: { flowId: flow.id } })
      await tx.approvalFlowNode.createMany({
        data: normalizedSteps.map((step, index) => ({
          flowId: flow.id,
          stepCode: step.stepCode,
          stepName: step.stepName,
          sequence: index + 1,
          approverRoleCode: step.approverRoleCode,
          approverRoleCodes: step.approverRoleCodes as unknown as Prisma.InputJsonValue,
          required: step.required,
          requiredApprovals: step.requiredApprovals,
          consensusType: step.consensusType,
          slaHours: step.slaHours
        }))
      })

      return tx.approvalFlow.findUniqueOrThrow({
        where: { id: flow.id },
        include: {
          nodes: {
            orderBy: [{ sequence: 'asc' }, { id: 'asc' }]
          }
        }
      })
    })
    const after = toSystemApprovalFlowPayload(saved)

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.approval_flow.update',
      targetType: 'system_approval_flow',
      targetId: role.code,
      reason: body.reason,
      before: before as unknown as Prisma.InputJsonValue,
      after: after as unknown as Prisma.InputJsonValue
    })

    return success(after)
  })

  app.post('/v1/system/approval-flows/:roleCode/instances', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { roleCode } = request.params as { roleCode: string }
    const body = createApprovalFlowInstanceSchema.parse(request.body)
    const flow = await findSystemApprovalFlowOrThrow(app, roleCode)
    const now = new Date()
    const actor = getActor(request)

    const created = await app.prisma.$transaction(async (tx) => {
      const instance = await tx.approvalFlowInstance.create({
        data: {
          flowId: flow.id,
          roleCode: flow.roleCode,
          roleName: flow.roleName,
          targetUserType: flow.targetUserType,
          flowVersion: flow.version,
          businessType: body.businessType,
          businessId: body.businessId,
          status: 'pending',
          startedById: request.user.sub,
          slaDueAt: addHours(now, flow.slaHours),
          metadata: body.metadata as Prisma.InputJsonValue | undefined
        }
      })

      await tx.approvalFlowInstanceNode.createMany({
        data: flow.nodes.map((node) => ({
          instanceId: instance.id,
          flowNodeId: node.id,
          stepCode: node.stepCode,
          stepName: node.stepName,
          sequence: node.sequence,
          approverRoleCode: node.approverRoleCode,
          approverRoleCodes: node.approverRoleCodes as Prisma.InputJsonValue,
          required: node.required,
          requiredApprovals: node.requiredApprovals,
          consensusType: node.consensusType,
          slaHours: node.slaHours,
          status: 'pending',
          dueAt: addHours(now, node.slaHours)
        }))
      })

      await tx.adminAuditLog.create({
        data: {
          ...actor,
          module: 'system',
          action: 'system.approval_flow_instance.create',
          targetType: 'system_approval_flow_instance',
          targetId: instance.id,
          reason: body.reason,
          after: {
            flowId: flow.id,
            roleCode: flow.roleCode,
            flowVersion: flow.version,
            businessType: body.businessType,
            businessId: body.businessId,
            nodeCount: flow.nodes.length
          }
        }
      })

      return instance
    })

    return success(await findApprovalFlowInstancePayload(app, created.id))
  })

  app.get('/v1/system/approval-flows/:roleCode/instances', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { roleCode } = request.params as { roleCode: string }
    const query = listApprovalFlowInstancesQuerySchema.parse(request.query)
    const role = findSystemRoleDefinition(roleCode)
    if (!role || role.type !== 'admin') {
      throw createHttpError(404, 'system role not found')
    }
    const where: Prisma.ApprovalFlowInstanceWhereInput = {
      roleCode,
      status: query.status,
      businessType: query.businessType,
      businessId: query.businessId
    }
    const skip = (query.page - 1) * query.pageSize
    const [total, instances] = await Promise.all([
      app.prisma.approvalFlowInstance.count({ where }),
      app.prisma.approvalFlowInstance.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize,
        include: {
          nodes: {
            orderBy: [{ sequence: 'asc' }, { id: 'asc' }],
            include: {
              approvals: {
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
              }
            }
          }
        }
      })
    ])

    return success({
      instances: instances.map(toApprovalFlowInstancePayload),
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })

  app.post('/v1/system/approval-flows/instances/:instanceId/nodes/:nodeId/approvals', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { instanceId, nodeId } = request.params as { instanceId: string; nodeId: string }
    const body = reviewApprovalFlowNodeSchema.parse(request.body)
    const actor = getActor(request)

    await app.prisma.$transaction(async (tx) => {
      const node = await tx.approvalFlowInstanceNode.findUnique({
        where: { id: nodeId },
        include: {
          instance: true,
          approvals: true
        }
      })

      if (!node || node.instanceId !== instanceId) {
        throw createHttpError(404, 'approval flow instance node not found')
      }
      if (node.instance.status !== 'pending' || node.status !== 'pending') {
        throw createHttpError(409, 'approval flow node already completed')
      }
      if (node.approvals.some((approval) => approval.actorId === request.user.sub)) {
        throw createHttpError(409, 'approval flow node already reviewed by actor')
      }

      await tx.approvalFlowInstanceApproval.create({
        data: {
          instanceId,
          instanceNodeId: node.id,
          action: body.action,
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          actorName: request.user.phone,
          remark: body.remark
        }
      })

      const approvalCount = node.approvalCount + (body.action === 'approve' ? 1 : 0)
      const rejectedCount = node.rejectedCount + (body.action === 'reject' ? 1 : 0)
      const nodeStatus = body.action === 'reject'
        ? 'rejected'
        : approvalCount >= node.requiredApprovals
          ? 'approved'
          : 'pending'
      await tx.approvalFlowInstanceNode.update({
        where: { id: node.id },
        data: {
          approvalCount,
          rejectedCount,
          status: nodeStatus,
          completedAt: nodeStatus === 'pending' ? null : new Date()
        }
      })

      if (nodeStatus === 'rejected') {
        await tx.approvalFlowInstance.update({
          where: { id: instanceId },
          data: {
            status: 'rejected',
            completedAt: new Date()
          }
        })
      } else if (nodeStatus === 'approved') {
        const pendingNodeCount = await tx.approvalFlowInstanceNode.count({
          where: {
            instanceId,
            id: { not: node.id },
            status: 'pending'
          }
        })
        const rejectedNodeCount = await tx.approvalFlowInstanceNode.count({
          where: {
            instanceId,
            id: { not: node.id },
            status: 'rejected'
          }
        })
        if (pendingNodeCount === 0 && rejectedNodeCount === 0) {
          await tx.approvalFlowInstance.update({
            where: { id: instanceId },
            data: {
              status: 'approved',
              completedAt: new Date()
            }
          })
        }
      }

      await tx.adminAuditLog.create({
        data: {
          ...actor,
          module: 'system',
          action: 'system.approval_flow_node.review',
          targetType: 'system_approval_flow_instance_node',
          targetId: node.id,
          reason: body.remark,
          before: {
            instanceStatus: node.instance.status,
            nodeStatus: node.status,
            approvalCount: node.approvalCount,
            rejectedCount: node.rejectedCount
          },
          after: {
            action: body.action,
            instanceId,
            nodeStatus,
            approvalCount,
            rejectedCount,
            requiredApprovals: node.requiredApprovals
          }
        }
      })
    })

    return success(await findApprovalFlowInstancePayload(app, instanceId))
  })

  app.post('/v1/system/account-invitations', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = createAccountInvitationSchema.parse(request.body)
    const role = findSystemRoleDefinition(body.roleCode)

    if (!role || !isStaffApplicationRoleAllowed(body.targetUserType, body.roleCode)) {
      throw createHttpError(400, 'staff account invitation role invalid')
    }

    const existing = await app.prisma.account.findUnique({ where: { phone: body.phone } })
    if (existing) {
      throw createHttpError(409, 'account already exists')
    }

    const binding = await resolveAdminAccountBinding(app.prisma, role.code, body.storeId ?? null)
    const roleRecord = toSystemRoleRecord(role)
    const account = await app.prisma.account.create({
      data: {
        phone: body.phone,
        passwordHash: await hashPassword(body.password),
        nickname: body.nickname,
        avatar: '',
        userType: resolveAccountUserTypeForRole(role.code),
        status: 'active',
        roles: [roleRecord] as unknown as Prisma.InputJsonValue,
        adminStoreId: binding.adminStoreId,
        adminOrganizationId: binding.adminOrganizationId
      }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.account_invitation.create',
      targetType: 'account',
      targetId: account.id,
      reason: body.reason,
      after: {
        accountId: account.id,
        phone: account.phone,
        userType: account.userType,
        roles: [roleRecord],
        adminStoreId: account.adminStoreId,
        adminOrganizationId: account.adminOrganizationId
      } as unknown as Prisma.InputJsonValue,
      metadata: {
        targetUserType: body.targetUserType,
        roleCode: body.roleCode,
        issuedPassword: AUDIT_REDACTED_TEXT
      }
    })

    return success({
      account: await toSystemAccountPayload(app, account),
      issuedPassword: body.password
    })
  })

  app.post('/v1/system/accounts/:id/password-reset', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = resetAccountPasswordSchema.parse(request.body)
    const account = await findAccountOrThrow(app, id)
    const now = new Date()

    await app.prisma.account.update({
      where: { id },
      data: {
        passwordHash: await hashPassword(body.password)
      }
    })
    const invalidated = await app.prisma.session.updateMany({
      where: {
        accountId: id,
        revokedAt: null
      },
      data: {
        revokedAt: now
      }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.account.password.reset',
      targetType: 'account',
      targetId: id,
      reason: body.reason,
      before: {
        phone: account.phone,
        userType: account.userType
      },
      after: {
        password: AUDIT_REDACTED_TEXT,
        sessionInvalidatedCount: invalidated.count
      }
    })

    return success({
      accountId: id,
      phone: account.phone,
      issuedPassword: body.password,
      sessionInvalidatedCount: invalidated.count,
      updatedAt: now.toISOString()
    })
  })

  app.get('/v1/system/accounts', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listAccountsQuerySchema.parse(request.query)
    const where = buildAccountWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, accounts] = await Promise.all([
      app.prisma.account.count({ where }),
      app.prisma.account.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      accounts: await Promise.all(accounts.map((account) => toSystemAccountPayload(app, account))),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/system/accounts/:id/permissions', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const account = await findAccountOrThrow(app, id)

    return success(await toSystemAccountPermissionExplanationPayload(app, account))
  })

  app.patch('/v1/system/accounts/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateAccountStatusSchema.parse(request.body)
    const account = await findAccountOrThrow(app, id)
    const before = { status: account.status }

    const updated = await app.prisma.account.update({
      where: { id },
      data: { status: body.status }
    })

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.account.status.update',
      targetType: 'account',
      targetId: id,
      reason: body.reason,
      before,
      after: { status: updated.status }
    })

    return success({
      id: updated.id,
      phone: updated.phone,
      userType: updated.userType,
      status: updated.status,
      reason: body.reason,
      updatedAt: updated.updatedAt.toISOString()
    })
  })

  app.patch('/v1/system/accounts/:id/roles', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = updateAccountRolesSchema.parse(request.body)
    const account = await findAccountOrThrow(app, id)
    const beforeRoles = normalizeRoles(account.roles)

    const updated = await app.prisma.account.update({
      where: { id },
      data: { roles: body.roles }
    })

    const afterRoles = normalizeRoles(updated.roles)
    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.account.roles.update',
      targetType: 'account',
      targetId: id,
      reason: body.reason,
      before: { roles: beforeRoles },
      after: { roles: afterRoles }
    })

    return success({
      id: updated.id,
      phone: updated.phone,
      userType: updated.userType,
      roles: afterRoles,
      reason: body.reason,
      updatedAt: updated.updatedAt.toISOString()
    })
  })

  app.get('/v1/system/roles', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const records = await app.prisma.adminRolePermission.findMany()
    const recordByCode = new Map(records.map((record) => [record.roleCode, record]))

    return success({
      permissionCatalog: permissionCatalog.map(toPermissionCatalogPayload),
      roles: roleDefinitions.map((definition) => {
        const record = recordByCode.get(definition.code)
        const permissions = record
          ? normalizePermissionValues(record.permissions)
          : definition.defaultPermissions

        return {
          id: definition.id,
          code: definition.code,
          name: definition.name,
          type: definition.type,
          description: definition.description,
          permissions,
          updatedAt: toIsoString(record?.updatedAt)
        }
      })
    })
  })

  app.patch('/v1/system/roles/:code/permissions', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { code } = request.params as { code: string }
    const roleCode = code.trim()
    const definition = roleDefinitions.find((role) => role.code === roleCode)
    if (!definition) {
      throw createHttpError(404, 'role not found')
    }

    const body = updateRolePermissionsSchema.parse(request.body)
    const permissions = uniqueStrings(body.permissions)
    if (permissions.length === 0) {
      throw createHttpError(400, 'permissions are required')
    }

    const existing = await app.prisma.adminRolePermission.findUnique({
      where: { roleCode }
    })
    const beforePermissions = Array.isArray(existing?.permissions)
      ? uniqueStrings(existing.permissions.filter((value): value is string => typeof value === 'string'))
      : definition.defaultPermissions

    const updated = await app.prisma.adminRolePermission.upsert({
      where: { roleCode },
      update: {
        roleName: definition.name,
        roleType: definition.type,
        permissions
      },
      create: {
        roleCode,
        roleName: definition.name,
        roleType: definition.type,
        permissions
      }
    })
    const updatedPermissions = Array.isArray(updated.permissions)
      ? uniqueStrings(updated.permissions.filter((value): value is string => typeof value === 'string'))
      : []

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.role.permissions.update',
      targetType: 'role',
      targetId: roleCode,
      reason: body.reason,
      before: { permissions: beforePermissions },
      after: { permissions }
    })

    return success({
      id: definition.id,
      code: roleCode,
      name: definition.name,
      type: definition.type,
      description: definition.description,
      permissions: updatedPermissions,
      reason: body.reason,
      updatedAt: updated.updatedAt.toISOString()
    })
  })

  app.get('/v1/system/account-applications', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listAccountApplicationsQuerySchema.parse(request.query)
    const where = buildAccountApplicationWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, applications] = await Promise.all([
      app.prisma.staffAccountApplication.count({ where }),
      app.prisma.staffAccountApplication.findMany({
        where,
        include: {
          account: true,
          reviewer: {
            select: {
              id: true,
              phone: true,
              nickname: true
            }
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      applications: applications.map(toStaffAccountApplicationPayload),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.post('/v1/system/account-applications/bulk-review', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = bulkReviewAccountApplicationsSchema.parse(request.body)
    const uniqueApplicationIds = Array.from(new Set(body.applicationIds))
    const reviewed = []
    const failed = []

    for (const applicationId of uniqueApplicationIds) {
      try {
        const result = await reviewStaffAccountApplication(app, request, {
          applicationId,
          action: body.action,
          remark: body.remark
        })
        reviewed.push(toStaffAccountApplicationPayload(result))
      } catch (error) {
        failed.push({
          applicationId,
          message: error instanceof Error ? error.message : 'review failed'
        })
      }
    }

    return success({ reviewed, failed })
  })

  app.post('/v1/system/account-applications/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = request.params as { id: string }
    const body = reviewAccountApplicationSchema.parse(request.body)
    const result = await reviewStaffAccountApplication(app, request, {
      applicationId: id,
      action: body.action,
      remark: body.remark
    })

    return success({
      ...toStaffAccountApplicationPayload(result),
      account: result.account
        ? {
            id: result.account.id,
            phone: result.account.phone,
            nickname: result.account.nickname,
            avatar: result.account.avatar,
            userType: result.account.userType,
            status: result.account.status,
            roles: normalizeRoles(result.account.roles),
            adminStoreId: result.account.adminStoreId,
            adminOrganizationId: result.account.adminOrganizationId
          }
        : null
    })
  })

  app.get('/v1/system/settings', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)

    return success({
      settings: await listSystemSettingPayloads(app.prisma)
    })
  })

  app.post('/v1/system/test-data/seed', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = testDataActionSchema.parse(request.body)
    const summary = await seedManualVerificationTestData(app.prisma)

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.test_data.seed',
      targetType: 'manual_verification_test_data',
      targetId: 'manual_verification_seed',
      reason: body.reason,
      after: summary as unknown as Prisma.InputJsonValue,
      metadata: {
        source: 'pc_admin_system_management'
      }
    })

    return success({
      status: 'seeded',
      summary
    })
  })

  app.post('/v1/system/test-data/clear', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = testDataActionSchema.parse(request.body)
    const summary = await clearManualVerificationData(app.prisma)

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.test_data.clear',
      targetType: 'manual_verification_test_data',
      targetId: 'manual_verification_seed',
      reason: body.reason,
      after: summary as unknown as Prisma.InputJsonValue,
      metadata: {
        source: 'pc_admin_system_management'
      }
    })

    return success({
      status: 'cleared',
      summary
    })
  })

  app.get('/v1/system/settings/:category', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { category: rawCategory } = request.params as { category: string }
    const category = rawCategory.trim()

    if (!isSystemSettingsCategory(category)) {
      throw createHttpError(404, 'system setting category not found')
    }

    return success(await getSystemSettingPayload(app.prisma, category))
  })

  app.put('/v1/system/settings/:category', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { category: rawCategory } = request.params as { category: string }
    const category = rawCategory.trim()
    const body = updateSystemSettingSchema.parse(request.body)

    if (!isSystemSettingsCategory(category)) {
      throw createHttpError(404, 'system setting category not found')
    }

    const before = await getSystemSettingPayload(app.prisma, category)
    const after = await upsertSystemSetting(app.prisma, category, body.config, request.user.sub)

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.settings.update',
      targetType: 'system_setting',
      targetId: category,
      reason: body.reason,
      before: {
        ...before,
        config: redactSystemSettingConfig(category, before.config)
      } as unknown as Prisma.InputJsonValue,
      after: {
        ...after,
        config: redactSystemSettingConfig(category, after.config)
      } as unknown as Prisma.InputJsonValue
    })

    return success(after)
  })

  app.get('/v1/system/audit-logs', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listAuditLogsQuerySchema.parse(request.query)
    const skip = (query.page - 1) * query.pageSize
    const { where } = buildAuditWhere(query)

    const [total, logs] = await Promise.all([
      app.prisma.adminAuditLog.count({ where }),
      app.prisma.adminAuditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])

    return success({
      logs: logs.map((log) => ({
        id: log.id,
        module: log.module,
        action: log.action,
        actorId: log.actorId,
        actorPhone: log.actorPhone,
        actorName: log.actorName,
        targetType: log.targetType,
        targetId: log.targetId,
        reason: log.reason,
        before: redactAuditPayload(log.before),
        after: redactAuditPayload(log.after),
        metadata: redactAuditPayload(log.metadata),
        createdAt: log.createdAt.toISOString()
      })),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })

  app.get('/v1/system/audit-logs/export', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = exportAuditLogsQuerySchema.parse(request.query)
    const { where, from, to } = buildAuditWhere(query)
    const exportBatchNo = generateAuditExportBatchNo()

    const logs = await app.prisma.adminAuditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.pageSize
    })
    const rows = logs.map((log) => ({
      id: log.id,
      module: log.module,
      action: log.action,
      actorId: log.actorId ?? '',
      actorPhone: log.actorPhone ?? '',
      targetType: log.targetType,
      targetId: log.targetId ?? '',
      reason: log.reason ?? '',
      createdAt: log.createdAt.toISOString(),
      beforeText: stringifyAuditJson(redactAuditPayload(log.before)),
      afterText: stringifyAuditJson(redactAuditPayload(log.after)),
      metadataText: stringifyAuditJson(redactAuditPayload(log.metadata))
    }))
    const modules = rows.reduce<Record<string, number>>((counts, row) => {
      counts[row.module] = (counts[row.module] ?? 0) + 1
      return counts
    }, {})
    const actions = rows.reduce<Record<string, number>>((counts, row) => {
      counts[row.action] = (counts[row.action] ?? 0) + 1
      return counts
    }, {})

    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.audit_logs.export',
      targetType: 'admin_audit_log_export',
      targetId: exportBatchNo,
      reason: 'audit log export',
      metadata: {
        filters: {
          module: query.module,
          action: query.action,
          actorId: query.actorId,
          targetType: query.targetType,
          targetId: query.targetId,
          from: query.from,
          to: query.to
        },
        total: rows.length
      }
    })

    return success({
      exportBatchNo,
      generatedAt: new Date().toISOString(),
      range: {
        from: toIsoString(from),
        to: toIsoString(to)
      },
      summary: {
        total: rows.length,
        modules,
        actions
      },
      rows,
      csvText: buildAuditCsv(rows)
    })
  })
}
