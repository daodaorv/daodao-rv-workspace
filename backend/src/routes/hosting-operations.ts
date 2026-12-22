import { ownerShareSchema, invalidOwnerPlan } from '../services/hosting-owner-plans.js'
import { reviewSegmentedHostingPayout } from '../services/hosting-segment-payout.js'
import { reviewHostingPickupEvidence } from '../services/hosting-pickup-review.js'
import { postRentalCommissionAtCompletion } from '../services/rental-commission.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { vehicleTypeSchema } from '../lib/vehicle-type-schema.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { centsToYuan } from '../services/hosting-service.js'
import { hostingOrderSettlementBasis } from '../services/hosting-order-settlement.js'
import { ensureAdminActionPermission, ensurePlatformStaffPermission } from './admin-helpers.js'
import { parkingStaffScope } from './static-parking-custody.js'
import { reviewUnifiedBusinessRefund } from '../services/unified-business-payment-service.js'
import { createWalletTransaction } from '../services/wallet-service.js'
import { getWalletAvailability } from '../services/wallet-service.js'
import { creditWalletFunding } from '../services/wallet-funding-service.js'


const EXCLUDED_HOSTING_INCOME_ORDER_STATUSES = ['pending_payment', 'cancelled', 'deleted'] as const
const OPEN_HOSTING_ORDER_STATUSES = ['pending', 'paid', 'confirmed', 'ready', 'in_use'] as const
const HOSTING_ASSET_RISK_LOOKAHEAD_DAYS = 30
const HOSTING_ASSET_RISK_RECORD_LIMIT = 8

const listBindingsQuerySchema = z.object({
  status: z.string().trim().min(1).optional(),
  keyword: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const incomeLedgerQuerySchema = z.object({
  accountId: z.string().trim().min(1).optional(),
  vehicleId: z.string().trim().min(1).optional(),
  startDate: z.string().trim().min(1).optional(),
  endDate: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const bindingStatusSchema = z.enum(['active', 'paused', 'terminated', 'pending'])
const contractStatusSchema = z.enum(['active', 'draft', 'paused', 'terminated', 'expired'])

const bindingBodySchema = z.object({
  accountId: z.string().trim().min(1).optional(),
  vehicleId: z.string().trim().min(1).optional(),
  status: bindingStatusSchema.optional(),
  sourceType: z.string().trim().min(1).max(40).optional(),
  plateNumber: z.string().trim().min(1).max(40).optional(),
  location: z.string().trim().max(120).optional(),
  insuranceStatus: z.string().trim().max(120).optional(),
  nextMaintenanceAt: z.string().trim().min(1).optional(),
  contractNo: z.string().trim().max(80).optional(),
  contractStatus: contractStatusSchema.optional(),
  contractSignedAt: z.string().trim().min(1).optional(),
  contractStartDate: z.string().trim().min(1).optional(),
  contractEndDate: z.string().trim().min(1).optional(),
  contractFileUrl: z.string().trim().url().optional(),
  signatureAssetUrl: z.string().trim().url().optional(),
  revenueSharePercent: z.number().int().min(0).max(100).optional(),
  reason: z.string().trim().max(200).optional(),
  expectedUpdatedAt: z.string().datetime().optional()
})

type HostingBindingRecord = Prisma.HostingVehicleBindingGetPayload<{
  include: {
    account: {
      select: {
        id: true
        nickname: true
        phone: true
        avatarAsset: { select: { url: true } }
      }
    }
    vehicle: {
      include: {
        store: {
          include: {
            city: true
          }
        }
      }
    }
  }
}>

type HostingIncomeOrderRecord = Prisma.OrderGetPayload<{
  select: {
    id: true
    orderNo: true
    accountId: true
    vehicleId: true
    totalAmount: true
    actualAmount: true
    pickupTime: true
    returnTime: true
    status: true
    remarks: true
    attributionSnapshot: true
    createdAt: true
    account: {
      select: {
        id: true
        nickname: true
        phone: true
      }
    }
    vehicle: {
      select: {
        id: true
        name: true
        licensePlate: true
      }
    }
  }
}>

type HostingAssetRiskLevel = 'warning' | 'danger'

type HostingAssetRiskRecord = {
  bindingId: string
  vehicleId: string
  vehicleName: string
  plateNumber: string
  riskType: string
  riskLevel: HostingAssetRiskLevel
  message: string
  dueAt: string | null
}

function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, statusCode: number, message: string) {
  return reply.status(statusCode).send({
    code: statusCode,
    message,
    data: null
  })
}

function parseOptionalDate(value: string | undefined, fieldName: string) {
  if (!value) {
    return undefined
  }

  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00.000Z` : value.replace(' ', 'T')
  const date = new Date(normalized)

  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} is invalid`)
  }

  return date
}

function parseDateBoundary(value: string | undefined, boundary: 'start' | 'end') {
  if (!value) {
    return undefined
  }

  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? boundary === 'end'
      ? `${value}T23:59:59.999Z`
      : `${value}T00:00:00.000Z`
    : value.replace(' ', 'T')
  const date = new Date(normalized)

  if (Number.isNaN(date.getTime())) {
    throw new Error('invalid hosting income ledger date range')
  }

  return date
}

function formatDate(value: Date | null | undefined) {
  return value ? value.toISOString().slice(0, 10) : ''
}

function formatDateTime(value: Date | null | undefined) {
  return value ? value.toISOString() : null
}

function formatDateRange(start: Date, end: Date) {
  return `${formatDate(start)} 至 ${formatDate(end)}`
}

function isTodayPendingOrder(order: Pick<HostingIncomeOrderRecord, 'pickupTime' | 'returnTime' | 'status'>, now: Date) {
  if (!OPEN_HOSTING_ORDER_STATUSES.includes(order.status as (typeof OPEN_HOSTING_ORDER_STATUSES)[number])) {
    return false
  }

  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  const dayEnd = new Date(now)
  dayEnd.setHours(23, 59, 59, 999)

  return order.pickupTime <= dayEnd && order.returnTime >= dayStart
}

function isCurrentMonth(value: Date, now: Date) {
  return value.getFullYear() === now.getFullYear() && value.getMonth() === now.getMonth()
}

function toHostingIncomeStatusText(status: string) {
  if (status === 'completed') {
    return '已结算'
  }

  if (OPEN_HOSTING_ORDER_STATUSES.includes(status as (typeof OPEN_HOSTING_ORDER_STATUSES)[number])) {
    return '待结算'
  }

  return '处理中'
}

function buildIncomeMetrics(orders: HostingIncomeOrderRecord[]) {
  const now = new Date()
  let totalIncome = 0
  let todayPending = 0
  let monthEstimate = 0
  const vehicleMap = new Map<string, { totalIncome: number; todayPending: number; monthEstimate: number }>()

  for (const order of orders) {
    totalIncome += order.actualAmount

    if (isTodayPendingOrder(order, now)) {
      todayPending += order.actualAmount
    }

    if (isCurrentMonth(order.pickupTime, now)) {
      monthEstimate += order.actualAmount
    }

    const current = vehicleMap.get(order.vehicleId) ?? {
      totalIncome: 0,
      todayPending: 0,
      monthEstimate: 0
    }

    current.totalIncome += order.actualAmount
    if (isTodayPendingOrder(order, now)) {
      current.todayPending += order.actualAmount
    }
    if (isCurrentMonth(order.pickupTime, now)) {
      current.monthEstimate += order.actualAmount
    }
    vehicleMap.set(order.vehicleId, current)
  }

  return {
    totalIncome,
    todayPending,
    monthEstimate,
    vehicleMap
  }
}

function toIncomeSummary(input?: { totalIncome: number; todayPending: number; monthEstimate: number }) {
  return {
    totalIncome: centsToYuan(input?.totalIncome ?? 0),
    todayPending: centsToYuan(input?.todayPending ?? 0),
    monthEstimate: centsToYuan(input?.monthEstimate ?? 0)
  }
}

function isMissingText(value: string | null | undefined) {
  return !value || value.trim().length === 0
}

function addDays(value: Date, days: number) {
  const next = new Date(value)
  next.setDate(next.getDate() + days)
  return next
}

function getRiskSortWeight(level: HostingAssetRiskLevel) {
  return level === 'danger' ? 0 : 1
}

function addAssetRiskRecord(records: HostingAssetRiskRecord[], binding: HostingBindingRecord, input: {
  riskType: string
  riskLevel: HostingAssetRiskLevel
  message: string
  dueAt?: Date | null
}) {
  records.push({
    bindingId: binding.id,
    vehicleId: binding.vehicleId,
    vehicleName: binding.vehicle.name,
    plateNumber: binding.plateNumber || binding.vehicle.licensePlate || '',
    riskType: input.riskType,
    riskLevel: input.riskLevel,
    message: input.message,
    dueAt: formatDateTime(input.dueAt)
  })
}

function collectAssetRiskRecords(binding: HostingBindingRecord, now: Date, soonBoundary: Date) {
  const records: HostingAssetRiskRecord[] = []

  if (binding.status === 'terminated') {
    return records
  }

  if (
    isMissingText(binding.contractNo)
    || isMissingText(binding.contractFileUrl)
    || isMissingText(binding.signatureAssetUrl)
  ) {
    addAssetRiskRecord(records, binding, {
      riskType: 'contract_missing',
      riskLevel: 'warning',
      message: '合同编号、合同文件或签名资产未完整归档'
    })
  }

  if (binding.contractEndDate) {
    if (binding.contractEndDate < now) {
      addAssetRiskRecord(records, binding, {
        riskType: 'contract_expired',
        riskLevel: 'danger',
        message: '托管合同已到期，需先续签或终止',
        dueAt: binding.contractEndDate
      })
    } else if (binding.contractEndDate <= soonBoundary) {
      addAssetRiskRecord(records, binding, {
        riskType: 'contract_expiring_soon',
        riskLevel: 'warning',
        message: `托管合同将在 ${HOSTING_ASSET_RISK_LOOKAHEAD_DAYS} 天内到期`,
        dueAt: binding.contractEndDate
      })
    }
  }

  const maintenanceAt = binding.nextMaintenanceAt ?? binding.vehicle.nextMaintenanceAt
  if (maintenanceAt) {
    if (maintenanceAt < now) {
      addAssetRiskRecord(records, binding, {
        riskType: 'maintenance_overdue',
        riskLevel: 'danger',
        message: '车辆维保日期已过期，需补充整备记录',
        dueAt: maintenanceAt
      })
    } else if (maintenanceAt <= soonBoundary) {
      addAssetRiskRecord(records, binding, {
        riskType: 'maintenance_due_soon',
        riskLevel: 'warning',
        message: `车辆将在 ${HOSTING_ASSET_RISK_LOOKAHEAD_DAYS} 天内到达维保日期`,
        dueAt: maintenanceAt
      })
    }
  }

  if (isMissingText(binding.insuranceStatus) && !binding.vehicle.insuranceExpireAt) {
    addAssetRiskRecord(records, binding, {
      riskType: 'insurance_missing',
      riskLevel: 'warning',
      message: '保险状态或到期日未归档'
    })
  }

  if (binding.vehicle.insuranceExpireAt) {
    if (binding.vehicle.insuranceExpireAt < now) {
      addAssetRiskRecord(records, binding, {
        riskType: 'insurance_expired',
        riskLevel: 'danger',
        message: '车辆保险已到期，需更新后再运营',
        dueAt: binding.vehicle.insuranceExpireAt
      })
    } else if (binding.vehicle.insuranceExpireAt <= soonBoundary) {
      addAssetRiskRecord(records, binding, {
        riskType: 'insurance_expiring_soon',
        riskLevel: 'warning',
        message: `车辆保险将在 ${HOSTING_ASSET_RISK_LOOKAHEAD_DAYS} 天内到期`,
        dueAt: binding.vehicle.insuranceExpireAt
      })
    }
  }

  return records
}

function buildAssetOperationSummary(
  bindings: HostingBindingRecord[],
  incomeMetrics: { totalIncome: number; todayPending: number; monthEstimate: number }
) {
  const now = new Date()
  const soonBoundary = addDays(now, HOSTING_ASSET_RISK_LOOKAHEAD_DAYS)
  const statusCounts = new Map<string, number>()
  const riskRecords = bindings
    .flatMap((binding) => collectAssetRiskRecords(binding, now, soonBoundary))
    .sort((left, right) => {
      const levelDiff = getRiskSortWeight(left.riskLevel) - getRiskSortWeight(right.riskLevel)
      if (levelDiff !== 0) {
        return levelDiff
      }

      const leftTime = left.dueAt ? new Date(left.dueAt).getTime() : Number.MAX_SAFE_INTEGER
      const rightTime = right.dueAt ? new Date(right.dueAt).getTime() : Number.MAX_SAFE_INTEGER
      return leftTime - rightTime
    })

  for (const binding of bindings) {
    statusCounts.set(binding.status, (statusCounts.get(binding.status) ?? 0) + 1)
  }

  const activeBindingCount = statusCounts.get('active') ?? 0
  const contractActiveCount = bindings.filter((binding) => (
    binding.contractStatus === 'active'
    && (!binding.contractEndDate || binding.contractEndDate >= now)
  )).length
  const contractExpiringSoonCount = bindings.filter((binding) => (
    binding.status !== 'terminated'
    && binding.contractEndDate
    && binding.contractEndDate >= now
    && binding.contractEndDate <= soonBoundary
  )).length
  const contractMissingCount = bindings.filter((binding) => (
    binding.status !== 'terminated'
    && (
      isMissingText(binding.contractNo)
      || isMissingText(binding.contractFileUrl)
      || isMissingText(binding.signatureAssetUrl)
    )
  )).length
  const riskBindingIds = new Set(riskRecords.map((record) => record.bindingId))

  return {
    totalBindingCount: bindings.length,
    activeBindingCount,
    pausedBindingCount: statusCounts.get('paused') ?? 0,
    terminatedBindingCount: statusCounts.get('terminated') ?? 0,
    pendingBindingCount: statusCounts.get('pending') ?? 0,
    contractActiveCount,
    contractExpiringSoonCount,
    contractMissingCount,
    assetReadyCount: bindings.filter((binding) => binding.status === 'active' && !riskBindingIds.has(binding.id)).length,
    assetRiskCount: riskBindingIds.size,
    totalIncome: centsToYuan(incomeMetrics.totalIncome),
    todayPending: centsToYuan(incomeMetrics.todayPending),
    monthEstimate: centsToYuan(incomeMetrics.monthEstimate),
    averageIncomePerActiveVehicle: activeBindingCount > 0
      ? centsToYuan(incomeMetrics.totalIncome / activeBindingCount)
      : 0,
    assetRiskRecords: riskRecords.slice(0, HOSTING_ASSET_RISK_RECORD_LIMIT)
  }
}

function toBindingPayload(
  binding: HostingBindingRecord,
  incomeSummary?: { totalIncome: number; todayPending: number; monthEstimate: number },
  mobile = false
) {
  return {
    id: binding.id,
    accountId: binding.accountId,
    vehicleId: binding.vehicleId,
    status: binding.status,
    sourceType: binding.sourceType,
    plateNumber: binding.plateNumber,
    location: binding.location,
    insuranceStatus: binding.insuranceStatus,
    nextMaintenanceAt: binding.nextMaintenanceAt?.toISOString() ?? null,
    contractNo: binding.contractNo,
    contractStatus: binding.contractStatus,
    contractSignedAt: binding.contractSignedAt?.toISOString() ?? null,
    contractStartDate: binding.contractStartDate?.toISOString() ?? null,
    contractEndDate: binding.contractEndDate?.toISOString() ?? null,
    ...(!mobile ? { contractFileUrl: binding.contractFileUrl, signatureAssetUrl: binding.signatureAssetUrl } : {}),
    revenueSharePercent: binding.revenueSharePercent,
    incomePayoutPaused: binding.incomePayoutPaused,
    createdAt: binding.createdAt.toISOString(),
    updatedAt: binding.updatedAt.toISOString(),
    account: {
      id: binding.account.id,
      nickname: binding.account.nickname,
      ...(!mobile ? { phone: binding.account.phone, avatar: binding.account.avatarAsset?.url ?? '' } : {})
    },
    vehicle: {
      id: binding.vehicle.id,
      name: binding.vehicle.name,
      brand: binding.vehicle.brand,
      model: binding.vehicle.model,
      storeId: binding.vehicle.storeId,
      storeName: binding.vehicle.store.name,
      cityId: binding.vehicle.store.cityId,
      cityName: binding.vehicle.store.city.name,
      status: binding.vehicle.status,
      licensePlate: binding.vehicle.licensePlate,
      image: binding.vehicle.image
    },
    incomeSummary: toIncomeSummary(incomeSummary)
  }
}

async function buildBindingWhere(app: FastifyInstance, query: z.infer<typeof listBindingsQuerySchema>, allowPhoneSearch: boolean) {
  const where: Prisma.HostingVehicleBindingWhereInput = {}

  if (query.status && query.status !== 'all') {
    where.status = query.status
  }

  if (query.keyword) {
    where.OR = [
      await insensitiveWhere(app.prisma, 'HostingVehicleBinding', ['plateNumber', 'contractNo'], query.keyword),
      { account: await insensitiveWhere(app.prisma, 'Account', allowPhoneSearch ? ['phone', 'nickname'] : ['nickname'], query.keyword) },
      { vehicle: await insensitiveWhere(app.prisma, 'Vehicle', ['name', 'licensePlate'], query.keyword) },
    ]
  }

  return where
}

async function readBinding(app: FastifyInstance, id: string) {
  return app.prisma.hostingVehicleBinding.findUnique({
    where: {
      id
    },
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true,
          avatarAsset: { select: { url: true } }
        }
      },
      vehicle: {
        include: {
          store: {
            include: {
              city: true
            }
          }
        }
      }
    }
  })
}

function buildOrderWhere(input: {
  scope?: Prisma.OrderWhereInput
  vehicleIds: string[]
  startDate?: Date
  endDate?: Date
}) {
  const conditions: Prisma.OrderWhereInput[] = [
    input.scope ?? { vehicleId: { in: input.vehicleIds } },
    {
      status: {
        notIn: EXCLUDED_HOSTING_INCOME_ORDER_STATUSES as unknown as string[]
      }
    }
  ]


  if (input.startDate) {
    conditions.push({
      returnTime: {
        gte: input.startDate
      }
    })
  }

  if (input.endDate) {
    conditions.push({
      pickupTime: {
        lte: input.endDate
      }
    })
  }

  return {
    AND: conditions
  } satisfies Prisma.OrderWhereInput
}

async function listIncomeOrders(
  app: FastifyInstance,
  input: {
    scope?: Prisma.OrderWhereInput
    vehicleIds: string[]
    startDate?: Date
    endDate?: Date
  }
) {
  if (!input.scope && input.vehicleIds.length === 0) {
    return [] as HostingIncomeOrderRecord[]
  }

  return app.prisma.order.findMany({
    where: buildOrderWhere(input),
    select: {
      id: true,
      orderNo: true,
      accountId: true,
      vehicleId: true,
      totalAmount: true,
      actualAmount: true,
      pickupTime: true,
      returnTime: true,
      status: true,
      remarks: true,
      attributionSnapshot: true,
      createdAt: true,
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      vehicle: {
        select: {
          id: true,
          name: true,
          licensePlate: true
        }
      }
    },
    orderBy: [{ pickupTime: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]
  })
}

async function getIncomeMap(app: FastifyInstance, vehicleIds: string[]) {
  const orders = await listIncomeOrders(app, {
    vehicleIds
  })
  return buildIncomeMetrics(orders).vehicleMap
}

async function validateBindingRefs(tx: Prisma.TransactionClient, input: { accountId: string; vehicleId: string }) {
  const [account, vehicle] = await Promise.all([
    tx.account.findFirst({
      where: {
        id: input.accountId, userType: 'customer', status: 'active'
      },
      select: {
        id: true
      }
    }),
    tx.vehicle.findUnique({
      where: {
        id: input.vehicleId
      },
      select: {
        id: true
      }
    })
  ])

  if (!account) {
    throw new Error('hosting owner account not found')
  }

  if (!vehicle) {
    throw new Error('hosting vehicle not found')
  }
}

async function ensureUniqueOpenBinding(tx: Prisma.TransactionClient, vehicleId: string, exceptId?: string) {
  const competing = await tx.hostingVehicleBinding.findFirst({
    where: { vehicleId, status: { not: 'terminated' }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true }
  })
  if (competing) throw createBusinessHttpError(409, '该车辆已有未终止的托管绑定')
}

async function ensureNoEndedBinding(tx: Prisma.TransactionClient, vehicleId: string, accountId: string) {
  const history = await tx.hostingVehicleBinding.findFirst({
    where: { vehicleId, accountId, status: 'terminated' },
    select: { id: true }
  })
  if (history) throw createBusinessHttpError(409, '原托管已终止，请重新提交自有车托管申请并验车签约')
}

function buildBindingData(body: z.infer<typeof bindingBodySchema>) {
  const data: Record<string, unknown> = {}

  for (const key of ['accountId', 'vehicleId', 'status', 'sourceType', 'plateNumber', 'location', 'insuranceStatus', 'contractNo', 'contractStatus', 'contractFileUrl', 'signatureAssetUrl', 'revenueSharePercent'] as const) {
    if (body[key] !== undefined) {
      data[key] = body[key]
    }
  }

  for (const [key, fieldName] of [
    ['nextMaintenanceAt', 'nextMaintenanceAt'],
    ['contractSignedAt', 'contractSignedAt'],
    ['contractStartDate', 'contractStartDate'],
    ['contractEndDate', 'contractEndDate']
  ] as const) {
    if (body[key] !== undefined) {
      data[key] = parseOptionalDate(body[key], fieldName)
    }
  }

  const startDate = data.contractStartDate as Date | undefined
  const endDate = data.contractEndDate as Date | undefined
  if (startDate && endDate && endDate <= startDate) {
    throw new Error('contract end date must be after start date')
  }

  return data
}

async function writeHostingBindingAudit(
  tx: Prisma.TransactionClient,
  input: {
    action: string
    actorId: string
    targetId: string
    reason?: string
    before?: unknown
    after?: unknown
  }
) {
  await tx.adminAuditLog.create({
    data: {
      module: 'hosting',
      action: input.action,
      actorId: input.actorId,
      targetType: 'hosting_vehicle_binding',
      targetId: input.targetId,
      reason: input.reason,
      before: input.before as Prisma.InputJsonValue,
      after: input.after as Prisma.InputJsonValue
    }
  })
}

function mapBindingErrorStatus(message: string) {
  if (message === 'pc admin permission required') {
    return 403
  }
  if (message === 'hosting owner account not found' || message === 'hosting vehicle not found' || message === 'hosting binding not found') {
    return 404
  }
  if (message.includes('Unique constraint') || message.includes('unique constraint')) {
    return 409
  }
  return 400
}

async function registerStaticParkingManagement(app: FastifyInstance, mobile: boolean) {
  const authorize = async (request: FastifyRequest) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.operations.manage')
    else await ensureAdminActionPermission(app, request, 'hosting.operations.manage')
  }
  const scope = (request: FastifyRequest) => mobile ? {} : parkingStaffScope(app, request)
  const authorizeRefund = async (request: FastifyRequest) => {
    await authorize(request)
    if (mobile) await ensurePlatformStaffPermission(app, request, 'finance.refunds.review')
  }
  app.get('/v1/hosting/static-parking/refunds', { preHandler: [app.authenticate, authorizeRefund] }, async () => {
    const rows = await app.prisma.businessOnlineRefund.findMany({ where: { businessType: { in: ['static_parking', 'static_parking_renewal'] } }, orderBy: { createdAt: 'desc' }, take: 200 })
    return success(rows)
  })
  app.patch('/v1/hosting/static-parking/refunds/:refundNo/review', { preHandler: [app.authenticate, authorizeRefund] }, async (request, reply) => {
    const { refundNo } = z.object({ refundNo: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), remark: z.string().trim().max(200).optional(), secondConfirmText: z.string().trim().max(80).optional() }).parse(request.body)
    const expectedText = body.decision === 'APPROVED' ? '确认通过退款审核' : '确认驳回退款审核'
    if (mobile && body.secondConfirmText !== expectedText) throw createBusinessHttpError(400, '请输入退款审核的二次确认文字')
    try {
      return success(await reviewUnifiedBusinessRefund({ refundNo, expectedBusinessTypes: ['static_parking', 'static_parking_renewal'], approved: body.decision === 'APPROVED', reviewerId: request.user.sub, remark: body.remark }))
    } catch (error) {
      return sendError(reply, 409, error instanceof Error ? error.message : '静态停放退款审核失败')
    }
  })
  app.get('/v1/hosting/static-parking/applications', { preHandler: [app.authenticate, authorize] }, async request => success(
    await app.prisma.staticParkingApplication.findMany({ where: await scope(request), include: { plan: true, store: true, vehicle: true }, orderBy: { createdAt: 'desc' }, take: 200 })))
  app.post('/v1/hosting/static-parking/:id/review', { preHandler: [app.authenticate, authorize] }, async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params)
    const body = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), expectedUpdatedAt: z.string().datetime().optional() }).parse(request.body)
    if (mobile && !body.expectedUpdatedAt) throw createBusinessHttpError(400, '请刷新申请后重试')
    const dataScope = await scope(request)
    return success(await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM StaticParkingApplication WHERE id = ${id} FOR UPDATE`
      const existing = await tx.staticParkingApplication.findFirst({ where: { AND: [{ id }, dataScope] }, include: { plan: true } })
      if (!existing) throw createBusinessHttpError(404, '申请不存在或无权审核')
      if (existing.status !== 'PENDING_REVIEW' || (body.expectedUpdatedAt && existing.updatedAt.toISOString() !== body.expectedUpdatedAt)) {
        throw createBusinessHttpError(409, '申请已变化，请刷新后重试')
      }
      if (body.decision === 'APPROVED') {
        const parkingType = existing.parkingType || existing.plan.parkingType
        const stores = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM Store WHERE id = ${existing.storeId} AND status = 'active' AND IF(${parkingType} = 'indoor', staticParkingIndoor, staticParkingOutdoor) FOR UPDATE`
        if (!stores.length || !existing.licensePlate) throw createBusinessHttpError(409, '请先完善车辆和有效交付门店信息')
      }
      const updated = await tx.staticParkingApplication.update({ where: { id }, data: { status: body.decision } })
      await tx.staticParkingReview.create({ data: { applicationId: id, reviewerId: request.user.sub, decision: body.decision } })
      return updated
    }))
  })
  app.get('/v1/hosting/static-parking/plans', { preHandler: [app.authenticate, authorize] }, async () =>
    success(await app.prisma.staticParkingPlan.findMany({ orderBy: { createdAt: 'desc' } })))
  app.post('/v1/hosting/static-parking/plans', { preHandler: [app.authenticate, authorize] }, async (request) => {
    const body = z.object({
      id: z.string().optional(), name: z.string().trim().min(1).max(80),
      parkingType: z.enum(['outdoor', 'indoor']), vehicleType: vehicleTypeSchema,
      months: z.union([z.literal(1), z.literal(3), z.literal(12)]),
      packageFee: z.number().int().positive().max(100000000), active: z.boolean(),
      benefits: z.array(z.string().trim().min(1).max(100)).max(20)
    }).strict().parse(request.body)
    const { id, ...data } = body
    try {
      if (id) {
        const original = await app.prisma.staticParkingPlan.findUnique({ where: { id } })
        if (!original) throw createBusinessHttpError(404, '套餐不存在')
        if (original.parkingType !== data.parkingType || original.vehicleType !== data.vehicleType || original.months !== data.months) {
          throw createBusinessHttpError(409, '已有套餐的场地、车型和周期不可修改，请新建套餐')
        }
      }
      return success(id
        ? await app.prisma.staticParkingPlan.update({ where: { id }, data })
        : await app.prisma.staticParkingPlan.create({ data: { ...data, id: crypto.randomUUID(), code: crypto.randomUUID() } }))
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') throw createBusinessHttpError(409, '该场地、车型和周期套餐已存在')
      throw error
    }
  })
}

export const registerOpsStaticParkingManagement = (app: FastifyInstance) => registerStaticParkingManagement(app, true)

async function registerHostingLedgerReads(app: FastifyInstance, mobile: boolean) {
  const authorize = async (request: FastifyRequest) => {
    await ensurePlatformStaffPermission(app, request, 'hosting.operations.manage')
  }
  app.get('/v1/hosting/vehicle-bindings', { preHandler: [app.authenticate, authorize] }, async (request, reply) => {
    try {
      const query = listBindingsQuerySchema.parse(request.query)
      const skip = (query.page - 1) * query.pageSize
      const where = await buildBindingWhere(app, query, !mobile)
      const summaryWhere = await buildBindingWhere(app, {
        ...query,
        status: 'all'
      }, !mobile)

      const [total, bindings, summaryBindings] = await Promise.all([
        app.prisma.hostingVehicleBinding.count({ where }),
        app.prisma.hostingVehicleBinding.findMany({
          where,
          include: {
            account: {
              select: {
                id: true,
                nickname: true,
                phone: true,
                avatarAsset: { select: { url: true } }
              }
            },
            vehicle: {
              include: {
                store: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
          skip,
          take: query.pageSize
        }),
        app.prisma.hostingVehicleBinding.findMany({
          where: summaryWhere,
          include: {
            account: {
              select: {
                id: true,
                nickname: true,
                phone: true,
                avatarAsset: { select: { url: true } }
              }
            },
            vehicle: {
              include: {
                store: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]
        })
      ])
      const summaryVehicleIds = Array.from(new Set(summaryBindings.map((binding) => binding.vehicleId)))
      const [incomeMap, summaryOrders] = await Promise.all([
        getIncomeMap(app, bindings.map((binding) => binding.vehicleId)),
        listIncomeOrders(app, {
          vehicleIds: summaryVehicleIds
        })
      ])
      const summaryIncomeMetrics = buildIncomeMetrics(summaryOrders)

      return success({
        bindings: bindings.map(binding => toBindingPayload(binding, incomeMap.get(binding.vehicleId), mobile)),
        assetOperationSummary: buildAssetOperationSummary(summaryBindings, summaryIncomeMetrics),
        pagination: {
          current: query.page,
          pageSize: query.pageSize,
          total,
          pages: total === 0 ? 0 : Math.ceil(total / query.pageSize)
        }
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to load hosting vehicle bindings'
      return sendError(reply, mapBindingErrorStatus(message), message)
    }
  })

  app.get('/v1/hosting/income-ledger', { preHandler: [app.authenticate, authorize] }, async (request, reply) => {
    try {
      const query = incomeLedgerQuerySchema.parse(request.query)
      const startDate = parseDateBoundary(query.startDate, 'start')
      const endDate = parseDateBoundary(query.endDate, 'end')
      // Owner filters are not renter filters. Use historical posting first, then completion evidence.
      const vehicleFilter = query.vehicleId ? { vehicleId: query.vehicleId } : {}
      const [bindings, postedRows, ownerRows] = await Promise.all([
        app.prisma.hostingVehicleBinding.findMany({ where: vehicleFilter, select: { id: true, status: true, vehicleId: true, accountId: true } }),
        app.prisma.walletTransaction.findMany({ where: { relatedType: 'hosting_order_income' }, select: { relatedId: true, accountId: true } }),
        app.prisma.commissionAllocation.findMany({ where: { partyRole: 'hosting_owner' }, select: { partyId: true, orderId: true } })
      ])
      const postedOwners = new Map(postedRows.flatMap(row => row.relatedId ? [[row.relatedId, row.accountId] as const] : []))
      const postedIds = [...postedOwners.keys()]
      const active = bindings.filter(b => b.status === 'active')
      const currentOwner = new Map<string,string | null>()
      for (const b of active) currentOwner.set(b.vehicleId, currentOwner.has(b.vehicleId) ? null : b.accountId)
      const orders = await listIncomeOrders(app, { vehicleIds: [], startDate, endDate, scope: { ...(query.vehicleId ? { AND: [{ OR: [{ vehicleId: query.vehicleId }, { attributionSnapshot: { path: '$.rentalFulfillmentSegments', array_contains: { vehicleId: query.vehicleId } } }] }] } : {}), OR: [
        { id: { in: [...new Set([...postedIds, ...ownerRows.map(row => row.orderId)])] } },
        { hostingCompletionSnapshot: { is: { bindingId: { not: null } } } },
        { attributionSnapshot: { path: '$.rentalFulfillmentSegments', array_contains: { role: 'hosting_owner', ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}) } } },
        { vehicleId: { in: [...new Set(bindings.map(b => b.vehicleId))] } }
      ] } })
      const snapshots = await app.prisma.hostingOrderCompletionSnapshot.findMany({ where: { orderId: { in: orders.map(o => o.id) } }, select: { orderId: true, ownerAccountId: true } })
      const captured = new Map(snapshots.map(row => [row.orderId, row.ownerAccountId]))
      const ownerFor = (row: typeof orders[number]) => postedOwners.get(row.id) ?? (captured.has(row.id) ? captured.get(row.id) : ['completed','settled'].includes(row.status) ? null : currentOwner.get(row.vehicleId)) ?? null
      const beneficiaries = new Map<string, string[]>()
      for (const row of ownerRows) {
        const ids = beneficiaries.get(row.orderId) ?? []
        ids.push(row.partyId)
        beneficiaries.set(row.orderId, ids)
      }
      const segmentsFor = (order: typeof orders[number]) => {
        const snapshot = order.attributionSnapshot as Prisma.JsonObject | null
        return Array.isArray(snapshot?.rentalFulfillmentSegments) ? snapshot.rentalFulfillmentSegments : []
      }
      const ownersFor = (order: typeof orders[number]) => {
        const segments = segmentsFor(order)
        const segmentOwners = segments.flatMap(segment => segment && typeof segment === 'object' && !Array.isArray(segment) &&
          segment.role === 'hosting_owner' && typeof segment.partyId === 'string' && (!query.vehicleId || segment.vehicleId === query.vehicleId)
          ? [segment.partyId] : [])
        if (query.vehicleId && segments.length) return [...new Set(segmentOwners)]
        return beneficiaries.get(order.id) ?? (segments.length ? [...new Set(segmentOwners)] : [ownerFor(order)].filter((id): id is string => id !== null))
      }
      const filtered = orders.filter(row => {
        const ids = ownersFor(row)
        return query.accountId ? ids.includes(query.accountId) : !query.vehicleId || !segmentsFor(row).length || ids.length > 0
      })
      const selectedVehicle = query.vehicleId && filtered.length
        ? await app.prisma.vehicle.findUniqueOrThrow({ where: { id: query.vehicleId }, select: { id: true, name: true, licensePlate: true } })
        : null
      const metrics = buildIncomeMetrics(filtered)
      const skip = (query.page - 1) * query.pageSize
      const pagedOrders = filtered.slice(skip, skip + query.pageSize)
      const ownerIds = pagedOrders.flatMap(ownersFor)
      const accounts = await app.prisma.account.findMany({ where: { id: { in: [...new Set(ownerIds)] } }, select: { id: true, nickname: true, phone: !mobile } })
      const owners = new Map(accounts.map(row => [row.id, row]))

      return success({
        summary: toIncomeSummary(metrics),
        incomeRecords: pagedOrders.map((order) => ({
          id: order.id,
          orderNo: order.orderNo,
          accountId: ownersFor(order).length === 1 ? ownersFor(order)[0] : null,
          account: ownersFor(order).length === 1 ? owners.get(ownersFor(order)[0]) ?? null : null,
          ownerNames: ownersFor(order).map(id => owners.get(id)?.nickname || id),
          vehicleId: selectedVehicle?.id ?? order.vehicleId,
          vehicleName: selectedVehicle ? selectedVehicle.name : order.vehicle.name,
          plateNumber: selectedVehicle ? selectedVehicle.licensePlate : order.vehicle.licensePlate,
          orderAmount: centsToYuan(order.totalAmount),
          amount: centsToYuan(order.actualAmount),
          period: formatDateRange(order.pickupTime, order.returnTime),
          settleDate: formatDate(order.returnTime),
          status: order.status,
          statusText: toHostingIncomeStatusText(order.status)
        })),
        withdrawRecords: [],
        pagination: {
          current: query.page,
          pageSize: query.pageSize,
          total: filtered.length,
          pages: Math.ceil(filtered.length / query.pageSize)
        }
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to load hosting income ledger'
      return sendError(reply, mapBindingErrorStatus(message), message)
    }
  })

}

function registerHostingPayoutPause(app: FastifyInstance, mobile: boolean) {
  const authorize = async (request: FastifyRequest) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.operations.manage')
    else await ensureAdminActionPermission(app, request, 'hosting.operations.manage')
  }
  app.post('/v1/hosting/bindings/:id/income-payout-pause', { preHandler: [app.authenticate, authorize] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ paused: z.boolean(), reason: z.string().trim().min(1).max(500), expectedUpdatedAt: z.string().datetime().optional() }).strict().parse(request.body)
    if (mobile && !body.expectedUpdatedAt) throw createBusinessHttpError(400, '请刷新托管绑定后重试')
    const binding = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM HostingVehicleBinding WHERE id = ${id} FOR UPDATE`
      const before = await tx.hostingVehicleBinding.findUnique({ where: { id } })
      if (!before) throw createBusinessHttpError(404, '托管车辆绑定不存在')
      if (!['active', 'paused'].includes(before.status) || before.contractStatus === 'terminated' || before.terminatedAt) throw createBusinessHttpError(409, '仅有效托管绑定可调整收益付款')
      if (body.expectedUpdatedAt && before.updatedAt.getTime() !== Date.parse(body.expectedUpdatedAt)) throw createBusinessHttpError(409, '托管绑定已变化，请刷新后重试')
      if (before.incomePayoutPaused === body.paused) return before
      const after = await tx.hostingVehicleBinding.update({ where: { id }, data: { incomePayoutPaused: body.paused } })
      await writeHostingBindingAudit(tx, {
        action: body.paused ? 'income_payout.pause' : 'income_payout.resume',
        actorId: request.user.sub,
        targetId: id,
        reason: body.reason,
        before: { incomePayoutPaused: before.incomePayoutPaused },
        after: { incomePayoutPaused: after.incomePayoutPaused }
      })
      return after
    })
    return success({ id: binding.id, incomePayoutPaused: binding.incomePayoutPaused, updatedAt: binding.updatedAt, reason: body.reason })
  })
}

function registerHostingBindingTermination(app: FastifyInstance, mobile: boolean) {
  const authorize = async (request: FastifyRequest) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.operations.manage')
    else await ensureAdminActionPermission(app, request, 'hosting.operations.manage')
  }
  app.post('/v1/hosting/bindings/:id/terminate', { preHandler: [app.authenticate, authorize] }, async request => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ reason: z.string().trim().min(1).max(1000), expectedUpdatedAt: z.string().datetime().optional() }).strict().parse(request.body)
    if (mobile && !body.expectedUpdatedAt) throw createBusinessHttpError(400, '请刷新托管绑定后重试')
    const initial = await app.prisma.hostingVehicleBinding.findUnique({ where: { id }, select: { vehicleId: true } })
    if (!initial) throw createBusinessHttpError(404, '托管车辆绑定不存在')
    const binding = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${initial.vehicleId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM HostingVehicleBinding WHERE id = ${id} FOR UPDATE`
      const before = await tx.hostingVehicleBinding.findUnique({ where: { id } })
      if (!before) throw createBusinessHttpError(404, '托管车辆绑定不存在')
      if (before.vehicleId !== initial.vehicleId) throw createBusinessHttpError(409, '托管绑定已变化，请刷新后重试')
      if (body.expectedUpdatedAt && before.updatedAt.getTime() !== Date.parse(body.expectedUpdatedAt)) throw createBusinessHttpError(409, '托管绑定已变化，请刷新后重试')
      if (before.status === 'terminated') throw createBusinessHttpError(409, '托管绑定已终止')
      const openOrder = await tx.order.findFirst({ where: { vehicleId: before.vehicleId, status: { notIn: ['completed', 'settled', 'cancelled', 'refunded', 'deleted'] } }, select: { orderNo: true } })
      if (openOrder) throw createBusinessHttpError(409, `存在未结束租赁订单 ${openOrder.orderNo}`)
      const unpaidCost = await tx.hostingCostCharge.findFirst({ where: { bindingId: id, status: { not: 'paid' } }, select: { chargeNo: true } })
      if (unpaidCost) throw createBusinessHttpError(409, `存在未结清托管成本单 ${unpaidCost.chargeNo}`)
      const terminatedAt = new Date()
      const after = await tx.hostingVehicleBinding.update({ where: { id }, data: { status: 'terminated', contractStatus: 'terminated', incomePayoutPaused: true, terminatedAt } })
      await writeHostingBindingAudit(tx, {
        action: 'terminate', actorId: request.user.sub, targetId: id, reason: body.reason,
        before: { status: before.status, contractStatus: before.contractStatus, incomePayoutPaused: before.incomePayoutPaused },
        after: { status: after.status, contractStatus: after.contractStatus, incomePayoutPaused: after.incomePayoutPaused, terminatedAt: after.terminatedAt }
      })
      return after
    })
    return success({ id: binding.id, status: binding.status, contractStatus: binding.contractStatus, incomePayoutPaused: binding.incomePayoutPaused, terminatedAt: binding.terminatedAt, updatedAt: binding.updatedAt, reason: body.reason })
  })
}

function registerHostingBindingWrites(app: FastifyInstance, mobile: boolean) {
  const authorize = async (request: FastifyRequest) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.operations.manage')
    else await ensureAdminActionPermission(app, request, 'hosting.operations.manage')
  }
  const privateFields = { contractFileUrl: true, signatureAssetUrl: true } as const
  const schema = mobile ? bindingBodySchema.omit(privateFields).strict() : bindingBodySchema
  const createSchema = bindingBodySchema.required({ accountId: true, vehicleId: true, sourceType: true, plateNumber: true })
  const createBody = mobile ? createSchema.omit(privateFields).strict() : createSchema
  if (mobile) {
    app.post('/v1/hosting/vehicle-bindings/owner-lookup', { preHandler: [app.authenticate, authorize] }, async request => {
      const { phone } = z.object({ phone: z.string().trim().regex(/^1[3-9]\d{9}$/) }).parse(request.body)
      const owner = await app.prisma.account.findFirst({ where: { phone, status: 'active', userType: 'customer' }, select: { id: true, nickname: true } })
      if (!owner) throw createBusinessHttpError(404, '未找到可用车主账号')
      return success(owner)
    })
    app.get('/v1/hosting/vehicle-bindings/vehicle-options', { preHandler: [app.authenticate, authorize] }, async request => {
      const { keyword } = z.object({ keyword: z.string().trim().min(1).max(80) }).parse(request.query)
      const rows = await app.prisma.vehicle.findMany({ where: await insensitiveWhere(app.prisma, 'Vehicle', ['name', 'licensePlate'], keyword),
        select: { id: true, name: true, licensePlate: true, store: { select: { name: true } } }, orderBy: [{ name: 'asc' }, { id: 'asc' }], take: 30 })
      return success(rows)
    })
  }
  app.post('/v1/hosting/vehicle-bindings', { preHandler: [app.authenticate, authorize] }, async (request, reply) => {
    try {
      const body = createBody.parse(request.body)
      if (!ownerShareSchema.safeParse(body.revenueSharePercent).success) return sendError(reply, 400, invalidOwnerPlan)

      if (body.status === 'terminated' || body.contractStatus === 'terminated') throw createBusinessHttpError(409, '请通过终止托管操作办理')
      if (mobile && !body.reason) throw createBusinessHttpError(400, '请填写新建原因')

      const data = buildBindingData({
        ...body,
        status: body.status ?? 'active',
        contractStatus: body.contractStatus ?? 'active'
      })

      const binding = await app.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${body.vehicleId} FOR UPDATE`
        await validateBindingRefs(tx, { accountId: body.accountId, vehicleId: body.vehicleId })
        await ensureUniqueOpenBinding(tx, body.vehicleId)
        await ensureNoEndedBinding(tx, body.vehicleId, body.accountId)
        const created = await tx.hostingVehicleBinding.create({
          data: data as Prisma.HostingVehicleBindingUncheckedCreateInput
        })
        await writeHostingBindingAudit(tx, {
          action: 'create',
          actorId: request.user.sub,
          targetId: created.id,
          reason: body.reason,
          after: created
        })
        return created
      })

      const fullBinding = await readBinding(app, binding.id)
      if (!fullBinding) {
        return sendError(reply, 500, 'failed to read hosting binding')
      }

      return success(toBindingPayload(fullBinding, undefined, mobile))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to create hosting vehicle binding'
      if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 409) return sendError(reply, 409, message)
      return sendError(reply, mapBindingErrorStatus(message), message)
    }
  })

  app.patch('/v1/hosting/vehicle-bindings/:id', { preHandler: [app.authenticate, authorize] }, async (request, reply) => {
    try {
      const { id } = request.params as { id: string }
      const body = schema.parse(request.body)
      if (mobile && (!body.reason || !body.expectedUpdatedAt)) throw createBusinessHttpError(400, '请填写修改原因，并使用最新绑定资料')
      const before = await app.prisma.hostingVehicleBinding.findUnique({
        where: {
          id
        }
      })

      if (!before) {
        return sendError(reply, 404, 'hosting binding not found')
      }

      const data = buildBindingData(body)
      const updated = await app.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM Vehicle WHERE id IN (${before.vehicleId}, ${body.vehicleId ?? before.vehicleId}) ORDER BY id FOR UPDATE`
        await tx.$queryRaw`SELECT id FROM HostingVehicleBinding WHERE id = ${id} FOR UPDATE`
        const current = await tx.hostingVehicleBinding.findUniqueOrThrow({ where: { id } })
        if (body.revenueSharePercent !== undefined && body.revenueSharePercent !== current.revenueSharePercent) {
          if (!ownerShareSchema.safeParse(body.revenueSharePercent).success) throw createBusinessHttpError(400, invalidOwnerPlan)
          throw createBusinessHttpError(409, '不能修改原托管合同分成，请重新签约')
        }
        if (current.vehicleId !== before.vehicleId || (body.expectedUpdatedAt && current.updatedAt.getTime() !== Date.parse(body.expectedUpdatedAt))) {
          throw createBusinessHttpError(409, '托管绑定已变化，请刷新后重试')
        }
        if (current.status === 'terminated' || current.contractStatus === 'terminated' || current.terminatedAt) {
          throw createBusinessHttpError(409, '已终止托管不能恢复或修改，请重新签约')
        }
        if (body.status === 'terminated' || body.contractStatus === 'terminated') throw createBusinessHttpError(409, '请通过终止托管操作办理')
        if (current.status !== 'active' && body.status === 'active' && (body.contractStatus ?? current.contractStatus) !== 'active') {
          throw createBusinessHttpError(409, '托管合同须生效后才能上架')
        }
        const suspendsBinding = (current.status === 'active' && body.status && body.status !== 'active')
          || (current.contractStatus === 'active' && body.contractStatus && body.contractStatus !== 'active')
        if (suspendsBinding) {
          const openOrder = await tx.order.findFirst({
            where: { vehicleId: current.vehicleId, status: { notIn: ['completed', 'settled', 'cancelled', 'refunded', 'deleted'] } },
            select: { id: true }
          })
          if (openOrder) throw createBusinessHttpError(409, '车辆存在未结束租赁订单，不能停用托管绑定或合同')
        }
        const contractStart = (data.contractStartDate as Date | undefined) ?? current.contractStartDate
        const contractEnd = (data.contractEndDate as Date | undefined) ?? current.contractEndDate
        if ((data.contractStartDate || data.contractEndDate) && contractStart && contractEnd && contractEnd <= contractStart) {
          throw createBusinessHttpError(409, '合同结束日期应晚于开始日期')
        }
        const accountId = body.accountId ?? current.accountId
        const vehicleId = body.vehicleId ?? current.vehicleId
        if (accountId !== current.accountId || vehicleId !== current.vehicleId) {
          await validateBindingRefs(tx, { accountId, vehicleId })
          await ensureNoEndedBinding(tx, vehicleId, accountId)
          const [charge, authorization] = await Promise.all([
            tx.hostingCostCharge.findFirst({ where: { bindingId: id }, select: { id: true } }),
            tx.hostingChargeAuthorization.findFirst({ where: { bindingId: id }, select: { id: true } })
          ])
          if (charge || authorization) throw createBusinessHttpError(409, '绑定已有成本记录或授权，不能变更车主或车辆')
          const settledIncome = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT w.id FROM WalletTransaction w JOIN \`Order\` o ON o.id = w.relatedId
            WHERE w.relatedType = 'hosting_order_income' AND w.accountId = ${current.accountId} AND o.vehicleId = ${current.vehicleId}
            LIMIT 1
          `
          if (settledIncome.length) throw createBusinessHttpError(409, '绑定已有结算记录，不能变更车主或车辆')
          const openOrder = await tx.order.findFirst({
            where: { vehicleId: current.vehicleId, status: { notIn: ['completed', 'settled', 'cancelled', 'refunded', 'deleted'] } }, select: { id: true }
          })
          if (openOrder) throw createBusinessHttpError(409, '车辆存在未结束租赁订单，不能变更托管归属')
        }
        if ((body.status ?? current.status) === 'active' || vehicleId !== current.vehicleId || accountId !== current.accountId) {
          await ensureUniqueOpenBinding(tx, vehicleId, id)
        }
        const next = await tx.hostingVehicleBinding.update({
          where: {
            id
          },
          data: data as Prisma.HostingVehicleBindingUncheckedUpdateInput
        })
        await writeHostingBindingAudit(tx, {
          action: 'update',
          actorId: request.user.sub,
          targetId: id,
          reason: body.reason,
          before: current,
          after: next
        })
        return next
      })

      const fullBinding = await readBinding(app, updated.id)
      if (!fullBinding) {
        return sendError(reply, 500, 'failed to read hosting binding')
      }

      return success(toBindingPayload(fullBinding, undefined, mobile))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to update hosting vehicle binding'
      if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 409) return sendError(reply, 409, message)
      return sendError(reply, mapBindingErrorStatus(message), message)
    }
  })

}

function registerHostingSettlementReview(app: FastifyInstance, mobile: boolean) {
  const authorize = async (request: FastifyRequest) => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'hosting.operations.manage')
    else await ensureAdminActionPermission(app, request, 'hosting.operations.manage')
  }
  app.get('/v1/hosting/income-ledger/:orderId/settlement-review', { preHandler: [app.authenticate, authorize] }, async request => {
    const { orderId } = z.object({ orderId: z.string().trim().min(1) }).parse(request.params)
    const result = await app.prisma.$transaction(async tx => await reviewSegmentedHostingPayout(tx, orderId) ?? await hostingOrderSettlementBasis(tx, orderId, false))
    return success(result.review)
  })
  if (!mobile) app.post('/v1/hosting/income-ledger/:orderId/review-contract', { preHandler: [app.authenticate, authorize] }, async request => {
    const { orderId } = z.object({ orderId: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ applicationNo: z.string().trim().min(1).max(100), reason: z.string().trim().min(5).max(300) }).strict().parse(request.body)
    await app.prisma.$transaction(async tx => {
      await reviewHostingPickupEvidence(tx, orderId, body.applicationNo, request.user.sub, body.reason)
      await postRentalCommissionAtCompletion(tx, orderId)
    })
    return success({ orderId })
  })
  app.post('/v1/hosting/income-ledger/:orderId/settle', { preHandler: [app.authenticate, authorize] }, async (request, reply) => {
    const { orderId } = z.object({ orderId: z.string().trim().min(1) }).parse(request.params)
    const result = await app.prisma.$transaction(async tx => {
      const segmented = await reviewSegmentedHostingPayout(tx, orderId, request.user.sub)
      if (segmented) return { id: orderId, amount: segmented.amount, accountId: null }
      const { order, snapshot, posted, feeBase, amount, allocationId, review } = await hostingOrderSettlementBasis(tx, orderId, true)
      if (posted) return { id: orderId, amount: posted.amount, accountId: posted.accountId }
      if (!review.canSettle || amount == null || !snapshot?.bindingId || !snapshot.ownerAccountId) throw createBusinessHttpError(409, review.blockers.join('、') || '缺少有效的履约合同依据')
      await creditWalletFunding(tx, { accountId: snapshot.ownerAccountId, fundingType: 'commission', amount, sourceType: 'hosting_order_income', sourceId: order.id, refundable: false, withdrawable: true, description: `托管订单 ${order.orderNo} 逐单收益结算`, relatedType: 'hosting_order_income', relatedId: order.id })
      if (allocationId) await tx.commissionAllocation.update({ where: { id: allocationId }, data: { status: 'settled', settledAt: new Date() } })
      const summary = await getWalletAvailability(tx, snapshot.ownerAccountId)
      await createWalletTransaction(tx, { accountId: snapshot.ownerAccountId, type: 'INCOME', source: 'COMMISSION', status: 'success', amount, balanceAfter: summary?.balance ?? amount, description: `托管订单 ${order.orderNo} 逐单收益结算`, relatedType: 'hosting_order_income', relatedId: order.id })
      await writeHostingBindingAudit(tx, { action: 'income_payout.settle', actorId: request.user.sub, targetId: snapshot.bindingId, after: { orderId: order.id, accountId: snapshot.ownerAccountId, amountCents: amount, feeBaseCents: feeBase, revenueSharePercent: snapshot.revenueSharePercent, contractCapturedAt: snapshot.capturedAt.toISOString(), contractNo: snapshot.contractNo } })
      return { id: order.id, amount, accountId: snapshot.ownerAccountId }
    })
    return reply.send(success({ id: result.id, ...(mobile ? {} : { accountId: result.accountId }), amount: centsToYuan(result.amount) }))
  })

}

export async function registerOpsHostingOperations(app: FastifyInstance) {
  await registerHostingLedgerReads(app, true)
  registerHostingPayoutPause(app, true)
  registerHostingBindingTermination(app, true)
  registerHostingBindingWrites(app, true)
  registerHostingSettlementReview(app, true)
}

export async function registerAdminHostingOperationsRoutes(app: FastifyInstance) {
  await registerStaticParkingManagement(app, false)
  await registerHostingLedgerReads(app, false)
  registerHostingPayoutPause(app, false)
  registerHostingBindingTermination(app, false)
  registerHostingBindingWrites(app, false)
  registerHostingSettlementReview(app, false)
}
