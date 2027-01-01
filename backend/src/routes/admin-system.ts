import { sealSystemConfig } from '../services/system-settings-service.js'
import { csvEscape } from '../lib/csv.js'
import { mainlandMobilePattern } from '../lib/business-phone.js'
import { registerContractTemplateRoutes } from './contract-template-management.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { hashPassword } from '../lib/auth.js'
import { lockSessionAccount, updateAccountStatus } from '../services/session-service.js'
import { buildPagination, createHttpError, ensurePlatformStaffPermission, toIsoString } from './admin-helpers.js'
import {
  findSystemRoleDefinition,
  allowsStaffRoleScope,
  normalizePermissionValues,
  permissionCatalog,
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
import { healthyMapKeys, maskedMapKey, recordMapKeyFailure, recordMapKeySuccess, testMapKey, type MapErrorType } from '../services/map-key-pool.js'
import { deleteWechatPem, merchantKeyMatchesCertificate, parseMerchantCertificate, saveWechatPem, validateWechatPublicKeyPem } from '../services/wechat-key-material.js'
import { BusinessHttpError } from '../lib/http-error.js'
import { checkAlipayConnection, checkWechatConnection, wechatConfig } from '../services/online-payment-gateway.js'
import {
  clearManualVerificationData,
  seedManualVerificationTestData
} from '../services/test-data-service.js'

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


const accountPasswordSchema = z.string().trim().min(8).max(64)

const codeSchema = z.string().trim().min(1).max(64)
const assignmentsSchema = z.object({
  headquartersRoleCodes: z.array(codeSchema).max(64),
  stores: z.array(z.object({storeId: z.string().trim().min(1), roleCodes: z.array(codeSchema).min(1).max(64)}).strict()).max(500)
}).strict().refine(v => v.headquartersRoleCodes.length || v.stores.length, '至少配置一个工作范围').refine(v => new Set(v.stores.map(s => s.storeId)).size === v.stores.length, '不能重复配置同一门店')
const invitationIdentity = z.object({
  phone: z.string().trim().regex(mainlandMobilePattern, '请输入11位有效手机号'),
  nickname: z.string().trim().min(1).max(64),
  password: accountPasswordSchema,
  reason: z.string().trim().min(1).max(200)
})
const createAccountInvitationSchema = z.union([invitationIdentity.extend({ assignments: assignmentsSchema }).strict(), invitationIdentity.extend({
  staffScope: z.enum(['headquarters', 'store']),
  storeIds: z.array(z.string().trim().min(1)),
  roleCode: codeSchema
}).strict()])

const resetAccountPasswordSchema = z.object({
  password: accountPasswordSchema,
  reason: z.string().trim().min(1).max(200)
})


const updateAccountStatusSchema = z.object({
  status: z.enum(['active', 'disabled', 'frozen']),
  reason: z.string().trim().min(1).max(200)
})

const updateAccountRolesSchema = z.union([z.object({ assignments: assignmentsSchema, reason: z.string().trim().min(1).max(200) }).strict(), z.object({
  staffScope: z.enum(['headquarters','store']),
  storeIds: z.array(z.string().trim().min(1)),
  roles: z.array(roleSchema).min(1).max(10),
  reason: z.string().trim().min(1).max(200)
}).strict()])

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
  config: z.record(z.string(), z.unknown()),
  reason: z.string().trim().min(1).max(200)
})

const testDataActionSchema = z.object({
  reason: z.string().trim().min(1).max(200)
})

type RoleRecord = z.infer<typeof roleSchema>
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

export function buildAuditCsv(rows: Array<Record<string, unknown>>) {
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

async function toSystemAccountPayload(app: FastifyInstance, account: {
  id: string
  phone: string
  nickname: string
  avatarAsset?: { url: string } | null
  userType: string
  status: string
  roles: Prisma.JsonValue
  staffScope: string | null
  staffStores?: { store: { id: string; name: string }; roleGrants?: {roleCode:string}[] }[]
  headquartersRoleGrants?: {roleCode:string}[]
  usesScopedRoleGrants?: boolean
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
    avatar: account.avatarAsset?.url ?? '',
    userType: account.userType,
    status: account.status,
    roles: normalizeRoles(account.roles),
    assignments: readStaffAssignments(account),
    staffScope: account.staffScope,
    stores: (account.staffStores ?? []).map(binding => binding.store),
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
  avatarAsset?: { url: string } | null
  userType: string
  status: string
  roles: Prisma.JsonValue
  staffScope: string | null
  staffStores?: { store: { id: string; name: string } }[]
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
      avatar: account.avatarAsset?.url ?? '',
      userType: account.userType,
      status: account.status,
      roles,
      staffScope: account.staffScope,
    stores: (account.staffStores ?? []).map(binding => binding.store),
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
    dataScope: { type: account.staffScope === 'headquarters' ? 'platform' : 'store', storeIds: (account.staffStores ?? []).map(binding => binding.store.id) },
    highRiskMissingPermissions: permissionCatalog
      .filter((item) => item.riskLevel === 'high' && !sourceByActionCode.has(item.actionCode))
      .map(toPermissionCatalogPayload)
  }
}

async function findAccountOrThrow(app: FastifyInstance, id: string) {
  const account = await app.prisma.account.findUnique({
    where: { id },
    include: accountRelations
  })

  if (!account) {
    throw createHttpError(404, 'account not found')
  }

  return account
}

const accountRelations = { avatarAsset: true, headquartersRoleGrants: { select: { roleCode: true } }, staffStores: { select: { roleGrants: {select: {roleCode:true}}, store: { select: { id: true, name: true } } } } } as const

function readStaffAssignments(account: { usesScopedRoleGrants?: boolean; roles: Prisma.JsonValue; staffScope: string|null; headquartersRoleGrants?: {roleCode:string}[]; staffStores?: {store:{id:string};roleGrants?:{roleCode:string}[]}[] }) {
  const legacy = normalizeRoles(account.roles).filter(role => role.type === 'admin').map(role => role.code)
  return {headquartersRoleCodes: account.usesScopedRoleGrants ? (account.headquartersRoleGrants ?? []).map(r => r.roleCode) : account.staffScope === 'headquarters' ? legacy : [], stores: (account.staffStores ?? []).map(s => ({storeId:s.store.id, roleCodes:account.usesScopedRoleGrants ? (s.roleGrants ?? []).map(r => r.roleCode) : legacy}))}
}

async function validateStaffStores(client: Pick<Prisma.TransactionClient, 'store'>, scope: string, ids: string[]) {
  const storeIds = [...new Set(ids)]
  if ((scope === 'store') !== (storeIds.length > 0)) throw createHttpError(400, '门店员工须绑定门店，总部员工无需绑定门店')
  if (await client.store.count({ where: { id: { in: storeIds } } }) !== storeIds.length) throw createHttpError(400, '所选门店不存在')
  return storeIds
}

function getActor(request: FastifyRequest) {
  return {
    actorId: request.user.sub,
    actorPhone: request.user.phone,
    actorName: request.user.phone
  }
}

export async function createAdminAuditLog(
  app: { prisma: Pick<Prisma.TransactionClient, 'adminAuditLog'> },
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


export async function registerAdminSystemRoutes(app: FastifyInstance) {
  await registerContractTemplateRoutes(app)

  registerSystemIdentityRoutes(app, (request, action) => ensurePlatformStaffPermission(app, request, action))
  registerSettingsRoutes(app, request => ensurePlatformStaffPermission(app, request, 'system.settings.manage'), false)
  registerAuditLogRoutes(app, request => ensurePlatformStaffPermission(app, request, 'system.audit.view'))
}

const mobilePem = z.object({ name: z.string().max(200).regex(/\.pem$/i), content: z.string().min(1).max(65536) })
function registerSettingsRoutes(app: FastifyInstance, authorize: (request: FastifyRequest) => void | Promise<void>, mobile: boolean) {
  app.get('/v1/system/settings', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const settings = await listSystemSettingPayloads(app.prisma)
    for (const setting of settings) Object.assign(setting.config, redactSystemSettingConfig(setting.category, setting.config as never))
    return success({
      settings
    })
  })

  if (!mobile) app.get('/v1/system/settings/map/client-config', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const keys = await healthyMapKeys(app.prisma)
    return success({ keys: keys.map((row) => ({ id: row.id, key: row.key })) })
  })

  app.get('/v1/system/settings/map/health', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const keys = await app.prisma.mapKey.findMany({ orderBy: { createdAt: 'asc' } })
    return success({ availableCount: keys.filter((row) => row.enabled && row.status === 'healthy').length,
      keys: keys.map((row) => ({ id: row.id, name: row.name, maskedKey: maskedMapKey(row), enabled: row.enabled,
        status: row.status, consecutiveFailures: row.consecutiveFailures, lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null, errorType: row.errorType })) })
  })

  if (!mobile) app.post('/v1/system/settings/map/client-failure', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const body = z.object({ keyId: z.string().min(1), errorType: z.enum(['invalid', 'permission', 'rate_limit', 'network', 'upstream']) }).parse(request.body)
    await recordMapKeyFailure(app.prisma, body.keyId, body.errorType as MapErrorType)
    return success({ recorded: true })
  })

  if (!mobile) app.post('/v1/system/settings/map/client-success', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const body = z.object({ keyId: z.string().min(1) }).parse(request.body)
    await recordMapKeySuccess(app.prisma, body.keyId)
    return success({ recorded: true })
  })

  app.post('/v1/system/test-data/seed', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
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
        source: mobile ? 'mobile_admin_system_management' : 'pc_admin_system_management'
      }
    })

    return success({
      status: 'seeded',
      summary
    })
  })

  app.post('/v1/system/test-data/clear', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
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
        source: mobile ? 'mobile_admin_system_management' : 'pc_admin_system_management'
      }
    })

    return success({
      status: 'cleared',
      summary
    })
  })

  app.get('/v1/system/settings/:category', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const { category: rawCategory } = request.params as { category: string }
    const category = rawCategory.trim()

    if (!isSystemSettingsCategory(category)) {
      throw createHttpError(404, 'system setting category not found')
    }

    const payload = await getSystemSettingPayload(app.prisma, category)
    Object.assign(payload.config, redactSystemSettingConfig(category, payload.config as never))
    return success(payload)
  })

  app.post('/v1/system/settings/wechat/connection', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const values: Record<string, string> = {}
    const files: Record<string, { fileName: string; content: Buffer }> = {}
    if (mobile) {
      const body = z.object({ fields: z.record(z.string(), z.string().max(400)), files: z.object({
        merchantCert: mobilePem.optional(), merchantKey: mobilePem.optional(), wechatPublicKey: mobilePem.optional()
      }).strict() }).strict().parse(request.body)
      Object.assign(values, body.fields)
      for (const [name, file] of Object.entries(body.files)) if (file) files[name] = { fileName: file.name, content: Buffer.from(file.content, 'utf8') }
    } else for await (const part of request.parts({ limits: { files: 3, fileSize: 64 * 1024, fields: 10 } })) {
      if (part.type === 'file') {
        if (!['merchantCert', 'merchantKey', 'wechatPublicKey'].includes(part.fieldname) ||
            !part.filename.toLowerCase().endsWith('.pem') || files[part.fieldname]) throw createHttpError(400, '微信支付 PEM 文件无效')
        const content = await part.toBuffer()
        if (part.file.truncated || !content.length) throw createHttpError(400, 'PEM 文件为空或超过 64 KB')
        files[part.fieldname] = { fileName: part.filename, content }
      } else {
        values[part.fieldname] = String(part.value ?? '').trim()
      }
    }
    const reason = values.reason
    if (!reason || reason.length > 200) throw createHttpError(400, '请填写变更原因')
    const previous = (await getSystemSettingPayload(app.prisma, 'wechat')).config
    const merchantCertFile = files.merchantCert
    const merchantKeyFile = files.merchantKey
    const publicKeyFile = files.wechatPublicKey
    if (Boolean(merchantCertFile) !== Boolean(merchantKeyFile)) throw createHttpError(400, '商户 API 证书和私钥必须成对上传')
    if ((!previous.merchantCert || !previous.merchantKey) && !merchantCertFile) throw createHttpError(400, '请上传商户 API 证书和私钥')
    if (!previous.wechatPublicKey && !publicKeyFile) throw createHttpError(400, '请上传微信支付公钥')
    const appId = values.appId
    const mchId = values.mchId
    const appSecret = values.appSecret === '[REDACTED]' ? previous.appSecret : values.appSecret
    const apiV3Key = values.apiV3Key === '[REDACTED]' ? previous.apiV3Key : values.apiV3Key
    const callbackOrigin = values.callbackOrigin
    const publicKeyId = values.publicKeyId
    const enabled = values.enabled === 'true'
    if (!/^wx[0-9a-fA-F]{16}$/.test(appId) || !/^\d{8,15}$/.test(mchId) ||
        !appSecret || !/^[A-Za-z0-9]{32}$/.test(apiV3Key) ||
        !/^PUB_KEY_ID_[A-Za-z0-9]+$/.test(publicKeyId)) throw createHttpError(400, '微信支付参数格式不正确')
    let origin: URL
    try { origin = new URL(callbackOrigin) }
    catch { throw createHttpError(400, '请填写公网 HTTPS 回调域名') }
    if (origin.protocol !== 'https:' || origin.pathname !== '/' || origin.search || origin.hash ||
        origin.username || origin.password) throw createHttpError(400, '请填写不带路径的 HTTPS 回调域名')
    if (!publicKeyFile && publicKeyId !== previous.publicKeyId) throw createHttpError(400, '更换公钥 ID 时必须同时上传公钥文件')
    let serialNo = previous.merchantCert?.serialNo
    if (merchantCertFile && merchantKeyFile) {
      try {
        const cert = parseMerchantCertificate(merchantCertFile.content.toString('utf8'))
        if (!merchantKeyMatchesCertificate(merchantKeyFile.content.toString('utf8'), merchantCertFile.content.toString('utf8'))) throw new Error('key mismatch')
        serialNo = cert.serialNo
      } catch { throw createHttpError(400, '商户 API 证书和私钥无效或不匹配') }
    }
    if (publicKeyFile) {
      try { validateWechatPublicKeyPem(publicKeyFile.content.toString('utf8')) }
      catch { throw createHttpError(400, '微信支付公钥 PEM 或公钥 ID 无效') }
    }
    const uploadedAt = new Date().toISOString()
    const savedIds: string[] = []
    let committed = false
    const save = async (file: { fileName: string; content: Buffer } | undefined) => {
      if (!file) return null
      const id = randomUUID()
      await saveWechatPem(id, file.content)
      savedIds.push(id)
      return { id, fileName: file.fileName, uploadedAt }
    }
    try {
      const merchantCert = await save(merchantCertFile)
      const merchantKey = await save(merchantKeyFile)
      const wechatPublicKey = await save(publicKeyFile)
      const config = {
        enabled, appId, appSecret, mchId, apiV3Key, callbackOrigin: origin.origin, publicKeyId,
        merchantCert: merchantCert ? { ...merchantCert, serialNo: serialNo! } : previous.merchantCert,
        merchantKey: merchantKey ?? previous.merchantKey,
        wechatPublicKey: wechatPublicKey ?? previous.wechatPublicKey
      }
      await app.prisma.systemConfig.upsert({
        where: { category: 'wechat' },
        create: { category: 'wechat', value: sealSystemConfig('wechat', config), updatedById: request.user.sub },
        update: { value: sealSystemConfig('wechat', config), updatedById: request.user.sub }
      })
      committed = true
      const oldIds = [merchantCert && previous.merchantCert?.id, merchantKey && previous.merchantKey?.id,
        wechatPublicKey && previous.wechatPublicKey?.id].filter((id): id is string => Boolean(id))
      for (const id of oldIds) await deleteWechatPem(id).catch(() => undefined)
      await createAdminAuditLog(app, {
        ...getActor(request), module: 'system', action: 'system.wechat.connection.update',
        targetType: 'wechat_connection', targetId: 'wechat', reason,
        before: { enabled: previous.enabled, appId: previous.appId, mchId: previous.mchId, callbackOrigin: previous.callbackOrigin,
          publicKeyId: previous.publicKeyId, merchantCert: previous.merchantCert, merchantKey: previous.merchantKey, wechatPublicKey: previous.wechatPublicKey },
        after: { enabled, appId, mchId, callbackOrigin: origin.origin, publicKeyId,
          merchantCert: config.merchantCert, merchantKey: config.merchantKey, wechatPublicKey: config.wechatPublicKey }
      })
      return success(redactSystemSettingConfig('wechat', config))
    } catch (error) {
      if (!committed) for (const id of savedIds) await deleteWechatPem(id).catch(() => undefined)
      throw error
    }
  })

  app.post('/v1/system/settings/wechat/connection/check', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const checkedAt = new Date().toISOString()
    try {
      const config = await wechatConfig()
      const result = await checkWechatConnection(config)
      return success(result)
    } catch {
      return success({ available: false, checkedAt, message: '微信支付连接测试失败，请核对商户凭证、公钥 ID 和网络连接' })
    }
  })

  app.post('/v1/system/settings/alipay/connection/check', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    try {
      return success(await checkAlipayConnection())
    } catch (error) {
      const message = error instanceof BusinessHttpError ? error.message : '支付宝连接测试失败，请检查配置和网络连接'
      return success({ available: false, checkedAt: new Date().toISOString(), message })
    }
  })

  app.put('/v1/system/settings/:category', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request)
    const { category: rawCategory } = request.params as { category: string }
    const category = rawCategory.trim()
    if (!isSystemSettingsCategory(category) || category === 'wechat') {
      throw createHttpError(404, 'system setting category not found')
    }
    const body = updateSystemSettingSchema.parse(request.body)

    const before = await getSystemSettingPayload(app.prisma, category)
    if (category === 'telematics' && body.config.apiBaseUrl !== (before.config as Record<string, unknown>).apiBaseUrl && body.config.apiAccessSecret === '[REDACTED]') {
      throw createHttpError(400, '更换接入地址时请重新填写接入密钥')
    }
    const oldMapKeys = category === 'map' ? new Map((await app.prisma.mapKey.findMany()).map((row) => [row.id, { key: row.key, enabled: row.enabled }])) : null
    const after = await upsertSystemSetting(app.prisma, category, body.config, request.user.sub)
    if (category === 'map') {
      const rows = await app.prisma.mapKey.findMany({ where: { enabled: true } })
      for (const row of rows) {
        const old = oldMapKeys?.get(row.id)
        if (!old || old.key !== row.key || !old.enabled) await testMapKey(app.prisma, row)
      }
    }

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

    return success({ ...after, config: redactSystemSettingConfig(category, after.config) })
  })

}

function customDefinition(row: {id: number; code: string; name: string; description: string}) {
  return { ...row, type: 'admin' as const, defaultPermissions: [] as string[] }
}
async function staffRoleDefinition(app: FastifyInstance, code: string) {
  if (!code.startsWith('custom_')) return findSystemRoleDefinition(code)
  const row = await app.prisma.customStaffRole.findUnique({ where: { code } })
  return row ? customDefinition(row) : undefined
}
function registerSystemIdentityRoutes(app: FastifyInstance, authorize: (request: FastifyRequest, action: string) => void | Promise<void>) {
  async function resolveAssignments(input: z.infer<typeof assignmentsSchema>) {
    const headquartersRoleCodes = uniqueStrings(input.headquartersRoleCodes)
    const stores = input.stores.map(s => ({ storeId: s.storeId, roleCodes: uniqueStrings(s.roleCodes) }))
    const codes = uniqueStrings([...headquartersRoleCodes, ...stores.flatMap(s => s.roleCodes)])
    const roles = await Promise.all(codes.map(async code => {
      const role = await staffRoleDefinition(app, code)
      if (!role || role.type !== 'admin' || (headquartersRoleCodes.includes(code) && !allowsStaffRoleScope(code, 'headquarters')) || (stores.some(s => s.roleCodes.includes(code)) && !allowsStaffRoleScope(code, 'store'))) throw createHttpError(400, '员工岗位与工作范围不匹配')
      return toSystemRoleRecord(role)
    }))
    const storeIds = stores.map(s => s.storeId)
    if (storeIds.length) await validateStaffStores(app.prisma, 'store', storeIds)
    return { roles, staffScope: headquartersRoleCodes.length ? 'headquarters' : 'store', storeIds, assignments: {headquartersRoleCodes, stores},
      headquarters: headquartersRoleCodes.map(roleCode => ({roleCode})), bindings: stores.map(s => ({storeId: s.storeId, roleGrants: {create: s.roleCodes.map(roleCode => ({roleCode}))}})) }
  }
  async function legacyAssignments(scope: string, storeIds: string[], roleCodes: string[]) {
    const ids = await validateStaffStores(app.prisma, scope, storeIds)
    return {headquartersRoleCodes:scope === 'headquarters' ? roleCodes : [], stores:ids.map(storeId => ({storeId, roleCodes}))}
  }
  app.post('/v1/system/roles', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'system.roles.manage')
    const body = updateRolePermissionsSchema.extend({ name: z.string().trim().min(1).max(80), description: z.string().trim().max(191).default('') }).strict().parse(request.body)
    const permissions = uniqueStrings(body.permissions)
    if (permissions.some(code => !permissionCatalog.some(item => item.actionCode === code))) throw createHttpError(400, '包含未知权限')
    const code = `custom_${randomUUID()}`
    const role = await app.prisma.$transaction(async tx => {
      const row = await tx.customStaffRole.create({ data: { code, name: body.name, description: body.description } })
      await tx.adminRolePermission.create({ data: { roleCode: code, roleName: row.name, roleType: 'admin', permissions } })
      await tx.adminAuditLog.create({ data: { ...getActor(request), module: 'system', action: 'system.role.create', targetType: 'role', targetId: code, reason: body.reason, after: { name: row.name, permissions } } })
      return row
    })
    return success({ ...customDefinition(role), permissions })
  })
  app.post('/v1/system/account-invitations', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request, 'system.accounts.manage')
    const phone = (request.body as { phone?: unknown } | null)?.phone
    if (!invitationIdentity.shape.phone.safeParse(phone).success) throw createHttpError(400, '请输入11位有效手机号')
    const body = createAccountInvitationSchema.parse(request.body)
    const assignment = await resolveAssignments('assignments' in body ? body.assignments : await legacyAssignments(body.staffScope, body.storeIds, [body.roleCode]))

    const account = await app.prisma.account.create({
      data: {
        phone: body.phone,
        passwordHash: await hashPassword(body.password),
        nickname: body.nickname,
        userType: 'staff',
        status: 'active',
        roles: assignment.roles as unknown as Prisma.InputJsonValue,
        staffScope: assignment.staffScope,
        usesScopedRoleGrants: true,
        headquartersRoleGrants: {create: assignment.headquarters},
        staffStores: { create: assignment.bindings }
      },
      include: accountRelations
    }).catch((error: unknown) => {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
        throw createHttpError(409, '该手机号已注册账号')
      }
      throw error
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
        roles: assignment.roles,
        staffScope: assignment.staffScope,
        storeIds: assignment.storeIds,
        assignments: assignment.assignments
      } as unknown as Prisma.InputJsonValue,
      metadata: {
        targetUserType: 'staff',
        roleCodes: assignment.roles.map(r => r.code),
        issuedPassword: AUDIT_REDACTED_TEXT
      }
    })

    return success({
      account: await toSystemAccountPayload(app, account),
      issuedPassword: body.password
    })
  })

  app.post('/v1/system/accounts/:id/password-reset', { preHandler: [app.authenticate] }, async (request, reply) => {
    reply.header('Cache-Control', 'private, no-store')
    await authorize(request, 'system.accounts.manage')
    const { id } = request.params as { id: string }
    const body = resetAccountPasswordSchema.parse(request.body)
    const account = await findAccountOrThrow(app, id)
    const now = new Date()

    const passwordHash = await hashPassword(body.password)
    const invalidated = await app.prisma.$transaction(async tx => {
      await tx.account.update({
        where: { id },
        data: {
          passwordHash
        }
      })
      const invalidated = await tx.session.updateMany({
        where: {
          accountId: id,
          revokedAt: null
        },
        data: {
          revokedAt: now
        }
      })

      await createAdminAuditLog({ prisma: tx }, {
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
      return invalidated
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
    await authorize(request, 'system.accounts.manage')
    const query = listAccountsQuerySchema.parse(request.query)
    const where = buildAccountWhere(query)
    const skip = (query.page - 1) * query.pageSize

    const [total, accounts] = await Promise.all([
      app.prisma.account.count({ where }),
      app.prisma.account.findMany({
        where,
        include: accountRelations,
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
    await authorize(request, 'system.accounts.manage')
    const { id } = request.params as { id: string }
    const account = await findAccountOrThrow(app, id)

    return success(await toSystemAccountPermissionExplanationPayload(app, account))
  })

  app.patch('/v1/system/accounts/:id/status', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'system.accounts.manage')
    const { id } = request.params as { id: string }
    const body = updateAccountStatusSchema.parse(request.body)
    const updated = await app.prisma.$transaction(async tx => {
      const account = await lockSessionAccount(tx, id)
      if (!account) throw createHttpError(404, '账号不存在')
      const updated = await updateAccountStatus(tx, id, account.status, body.status)
      await createAdminAuditLog({ prisma: tx }, {
        ...getActor(request),
        module: 'system',
        action: 'system.account.status.update',
        targetType: 'account',
        targetId: id,
        reason: body.reason,
        before: { status: account.status },
        after: { status: updated.status }
      })
      return updated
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
    await authorize(request, 'system.accounts.manage')
    const { id } = request.params as { id: string }
    const body = updateAccountRolesSchema.parse(request.body)
    const account = await findAccountOrThrow(app, id)
    const beforeRoles = normalizeRoles(account.roles)

    if (account.userType !== 'staff') throw createHttpError(400, '请选择员工账号')
    if (!('assignments' in body) && account.usesScopedRoleGrants) throw createHttpError(409, '请按工作范围分别编辑岗位')
    const assignment = await resolveAssignments('assignments' in body ? body.assignments : await legacyAssignments(body.staffScope, body.storeIds, body.roles.map(r => r.code)))
    const updated = await app.prisma.account.update({
      where: { id },
      data: { roles: assignment.roles as unknown as Prisma.InputJsonValue, staffScope: assignment.staffScope, usesScopedRoleGrants:true,
        headquartersRoleGrants: { deleteMany: {}, create: assignment.headquarters },
        staffStores: { deleteMany: {}, create: assignment.bindings } },
      include: accountRelations
    })

    const afterRoles = normalizeRoles(updated.roles)
    await createAdminAuditLog(app, {
      ...getActor(request),
      module: 'system',
      action: 'system.account.roles.update',
      targetType: 'account',
      targetId: id,
      reason: body.reason,
      before: { roles: beforeRoles, staffScope: account.staffScope, storeIds: account.staffStores.map(binding => binding.store.id), assignments: readStaffAssignments(account) },
      after: { roles: afterRoles, staffScope: updated.staffScope, storeIds:assignment.storeIds, assignments: assignment.assignments }
    })

    return success({
      id: updated.id,
      phone: updated.phone,
      userType: updated.userType,
      roles: afterRoles,
      assignments: assignment.assignments,
      reason: body.reason,
      updatedAt: updated.updatedAt.toISOString()
    })
  })

  app.get('/v1/system/roles', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'system.roles.manage')
    const records = await app.prisma.adminRolePermission.findMany()
    const recordByCode = new Map(records.map((record) => [record.roleCode, record]))

    return success({
      permissionCatalog: permissionCatalog.map(toPermissionCatalogPayload),
      roles: [...roleDefinitions, ...(await app.prisma.customStaffRole.findMany()).map(customDefinition)].map((definition) => {
        const record = recordByCode.get(definition.code)
        const permissions = record
          ? normalizePermissionValues(record.permissions)
          : definition.defaultPermissions

        return {
          id: definition.id,
          code: definition.code,
          name: definition.name,
          type: definition.type,
          assignmentScopes: definition.type === 'admin' ? ['headquarters', 'store'].filter(scope => allowsStaffRoleScope(definition.code, scope)) : [],
          description: definition.description,
          permissions,
          updatedAt: toIsoString(record?.updatedAt)
        }
      })
    })
  })

  app.patch('/v1/system/roles/:code/permissions', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, 'system.roles.manage')
    const { code } = request.params as { code: string }
    const roleCode = code.trim()
    const definition = await staffRoleDefinition(app, roleCode)
    if (!definition) {
      throw createHttpError(404, 'role not found')
    }

    const body = updateRolePermissionsSchema.parse(request.body)
    const permissions = uniqueStrings(body.permissions)
    if (permissions.some(code => !permissionCatalog.some(item => item.actionCode === code))) throw createHttpError(400, '包含未知权限')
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

}

export function registerOpsSystemRoutes(app: FastifyInstance) {
  async function authorize(request: FastifyRequest, action: string) {
    await ensurePlatformStaffPermission(app, request, action)
  }
  registerSettingsRoutes(app, request => authorize(request, 'system.settings.manage'), true)
  registerSystemIdentityRoutes(app, authorize)
  registerAuditLogRoutes(app, request => authorize(request, 'system.audit.view'))
  app.get('/v1/system/account-role-options', { preHandler: [app.authenticate] }, async request => {
    await authorize(request, 'system.accounts.manage')
    const definitions = [...roleDefinitions, ...(await app.prisma.customStaffRole.findMany()).map(customDefinition)]
    return success({ roles: definitions.filter(role => role.type === 'admin').map(role => ({ ...toSystemRoleRecord(role), userTypes: ['staff'] })) })
  })
}

function registerAuditLogRoutes(app: FastifyInstance, authorize: (request: FastifyRequest) => void | Promise<void>) {
  app.get('/v1/system/audit-logs', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request)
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
    await authorize(request)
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
