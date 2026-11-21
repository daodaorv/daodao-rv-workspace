import { createBusinessHttpError } from '../lib/http-error.js'
import { vehicleTypeSchema } from '../lib/vehicle-type-schema.js'
import type { FastifyInstance } from 'fastify'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { success } from '../lib/response.js'
import { centsToYuan } from '../services/hosting-service.js'
import { parkingStaffScope } from './static-parking-custody.js'
import { reviewUnifiedBusinessRefund } from '../services/unified-business-payment-service.js'
import { createWalletTransaction } from '../services/wallet-service.js'
import { getWalletAvailability } from '../services/wallet-service.js'
import { consumeWalletFunds, creditWalletFunding } from '../services/wallet-funding-service.js'
import { verifyPaymentPassword } from '../services/payment-password-service.js'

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
  revenueSharePercent: z.coerce.number().int().min(0).max(100).optional(),
  reason: z.string().trim().max(200).optional()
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

function ensurePcAdminUser(request: { user: { userType: string } }) {
  if (request.user.userType !== 'pc_admin') {
    throw new Error('pc admin permission required')
  }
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
  incomeSummary?: { totalIncome: number; todayPending: number; monthEstimate: number }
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
    contractFileUrl: binding.contractFileUrl,
    signatureAssetUrl: binding.signatureAssetUrl,
    revenueSharePercent: binding.revenueSharePercent,
    createdAt: binding.createdAt.toISOString(),
    updatedAt: binding.updatedAt.toISOString(),
    account: {
      id: binding.account.id,
      nickname: binding.account.nickname,
      phone: binding.account.phone,
      avatar: binding.account.avatarAsset?.url ?? ''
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

async function buildBindingWhere(app: FastifyInstance, query: z.infer<typeof listBindingsQuerySchema>) {
  const where: Prisma.HostingVehicleBindingWhereInput = {}

  if (query.status && query.status !== 'all') {
    where.status = query.status
  }

  if (query.keyword) {
    where.OR = [
      await insensitiveWhere(app.prisma, 'HostingVehicleBinding', ['plateNumber', 'contractNo'], query.keyword),
      { account: await insensitiveWhere(app.prisma, 'Account', ['phone', 'nickname'], query.keyword) },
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
  accountId?: string
  vehicleIds: string[]
  startDate?: Date
  endDate?: Date
}) {
  const conditions: Prisma.OrderWhereInput[] = [
    {
      vehicleId: {
        in: input.vehicleIds
      }
    },
    {
      status: {
        notIn: EXCLUDED_HOSTING_INCOME_ORDER_STATUSES as unknown as string[]
      }
    }
  ]

  if (input.accountId) {
    conditions.push({
      accountId: input.accountId
    })
  }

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
    accountId?: string
    vehicleIds: string[]
    startDate?: Date
    endDate?: Date
  }
) {
  if (input.vehicleIds.length === 0) {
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

async function validateBindingRefs(app: FastifyInstance, input: { accountId: string; vehicleId: string }) {
  const [account, vehicle] = await Promise.all([
    app.prisma.account.findUnique({
      where: {
        id: input.accountId
      },
      select: {
        id: true
      }
    }),
    app.prisma.vehicle.findUnique({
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

export async function registerAdminHostingOperationsRoutes(app: FastifyInstance) {
  app.get('/v1/hosting/static-parking/refunds', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    const rows = await app.prisma.businessOnlineRefund.findMany({ where: { businessType: { in: ['static_parking', 'static_parking_renewal'] } }, orderBy: { createdAt: 'desc' }, take: 200 })
    return success(rows)
  })
  app.patch('/v1/hosting/static-parking/refunds/:refundNo/review', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { refundNo } = z.object({ refundNo: z.string().trim().min(1) }).parse(request.params)
      const body = z.object({ decision: z.enum(['APPROVED', 'REJECTED']), remark: z.string().trim().max(200).optional() }).parse(request.body)
      return success(await reviewUnifiedBusinessRefund({ refundNo, approved: body.decision === 'APPROVED', reviewerId: request.user.sub, remark: body.remark }))
    } catch (error) {
      return sendError(reply, 409, error instanceof Error ? error.message : '静态停放退款审核失败')
    }
  })
  app.get('/v1/hosting/static-parking/applications', { preHandler: [app.authenticate] }, async request => success(
    await app.prisma.staticParkingApplication.findMany({ where: await parkingStaffScope(app, request), include: { plan: true, store: true, vehicle: true }, orderBy: { createdAt: 'desc' }, take: 200 })))
  app.post('/v1/hosting/static-parking/:id/review', { preHandler: [app.authenticate] }, async (request) => {
    const { id } = z.object({ id: z.string() }).parse(request.params)
    const body = z.object({ decision: z.enum(['APPROVED', 'REJECTED']) }).parse(request.body)
    const scope = await parkingStaffScope(app, request)
    const existing = await app.prisma.staticParkingApplication.findFirst({ where: { AND: [{ id }, scope] }, include: { store: true } })
    if (!existing) throw createBusinessHttpError(404, '申请不存在或无权审核')
    if (body.decision === 'APPROVED' && (!existing.storeId || !existing.licensePlate || existing.store?.status !== 'active')) throw createBusinessHttpError(409, '请先完善车辆和有效交付门店信息')
    return success(await app.prisma.$transaction(async (tx) => {
      const updated = await tx.staticParkingApplication.updateMany({ where: { id, status: 'PENDING_REVIEW' }, data: { status: body.decision } })
      if (!updated.count) throw createBusinessHttpError(409, '申请已处理或不存在')
      await tx.staticParkingReview.create({ data: { applicationId: id, reviewerId: request.user.sub, decision: body.decision } })
      return tx.staticParkingApplication.findUniqueOrThrow({ where: { id } })
    }))
  })
  app.get('/v1/hosting/static-parking/plans', { preHandler: [app.authenticate] }, async () =>
    success(await app.prisma.staticParkingPlan.findMany({ orderBy: { createdAt: 'desc' } })))
  app.post('/v1/hosting/static-parking/plans', { preHandler: [app.authenticate] }, async (request) => {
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
  app.get('/v1/hosting/vehicle-bindings', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const query = listBindingsQuerySchema.parse(request.query)
      const skip = (query.page - 1) * query.pageSize
      const where = await buildBindingWhere(app, query)
      const summaryWhere = await buildBindingWhere(app, {
        ...query,
        status: 'all'
      })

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
        bindings: bindings.map((binding) => toBindingPayload(binding, incomeMap.get(binding.vehicleId))),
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

  app.post('/v1/hosting/vehicle-bindings', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const body = bindingBodySchema.required({
        accountId: true,
        vehicleId: true,
        sourceType: true,
        plateNumber: true
      }).parse(request.body)

      await validateBindingRefs(app, {
        accountId: body.accountId,
        vehicleId: body.vehicleId
      })

      const data = buildBindingData({
        ...body,
        status: body.status ?? 'active',
        contractStatus: body.contractStatus ?? 'active'
      })

      const binding = await app.prisma.$transaction(async (tx) => {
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

      return success(toBindingPayload(fullBinding))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to create hosting vehicle binding'
      return sendError(reply, mapBindingErrorStatus(message), message)
    }
  })

  app.patch('/v1/hosting/vehicle-bindings/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const { id } = request.params as { id: string }
      const body = bindingBodySchema.parse(request.body)
      const before = await app.prisma.hostingVehicleBinding.findUnique({
        where: {
          id
        }
      })

      if (!before) {
        return sendError(reply, 404, 'hosting binding not found')
      }

      if (body.accountId || body.vehicleId) {
        await validateBindingRefs(app, {
          accountId: body.accountId ?? before.accountId,
          vehicleId: body.vehicleId ?? before.vehicleId
        })
      }

      const data = buildBindingData(body)
      const updated = await app.prisma.$transaction(async (tx) => {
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
          before,
          after: next
        })
        return next
      })

      const fullBinding = await readBinding(app, updated.id)
      if (!fullBinding) {
        return sendError(reply, 500, 'failed to read hosting binding')
      }

      return success(toBindingPayload(fullBinding))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to update hosting vehicle binding'
      return sendError(reply, mapBindingErrorStatus(message), message)
    }
  })

  app.get('/v1/hosting/income-ledger', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      ensurePcAdminUser(request)
      const query = incomeLedgerQuerySchema.parse(request.query)
      const startDate = parseDateBoundary(query.startDate, 'start')
      const endDate = parseDateBoundary(query.endDate, 'end')
      const bindingWhere: Prisma.HostingVehicleBindingWhereInput = {
        status: 'active',
        ...(query.accountId ? { accountId: query.accountId } : {}),
        ...(query.vehicleId ? { vehicleId: query.vehicleId } : {})
      }
      const bindings = await app.prisma.hostingVehicleBinding.findMany({
        where: bindingWhere,
        select: {
          vehicleId: true
        }
      })
      const vehicleIds = Array.from(new Set(bindings.map((binding) => binding.vehicleId)))
      const orders = await listIncomeOrders(app, {
        accountId: query.accountId,
        vehicleIds,
        startDate,
        endDate
      })
      const metrics = buildIncomeMetrics(orders)
      const skip = (query.page - 1) * query.pageSize
      const pagedOrders = orders.slice(skip, skip + query.pageSize)

      return success({
        summary: toIncomeSummary(metrics),
        incomeRecords: pagedOrders.map((order) => ({
          id: order.id,
          orderNo: order.orderNo,
          accountId: order.accountId,
          account: order.account,
          vehicleId: order.vehicleId,
          vehicleName: order.vehicle.name,
          plateNumber: order.vehicle.licensePlate,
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
          total: orders.length,
          pages: orders.length === 0 ? 0 : Math.ceil(orders.length / query.pageSize)
        }
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to load hosting income ledger'
      return sendError(reply, mapBindingErrorStatus(message), message)
    }
  })

  app.post('/v1/hosting/income-ledger/:orderId/settle', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { orderId } = z.object({ orderId: z.string().trim().min(1) }).parse(request.params)
    const result = await app.prisma.$transaction(async tx => {
      const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, orderNo: true, actualAmount: true, commissionFeeSnapshot: true, vehicleId: true, status: true } })
      if (!order || !['completed', 'settled', 'settled_pending_payment'].includes(order.status)) throw createBusinessHttpError(404, '可结算的租赁订单不存在')
      const binding = await tx.hostingVehicleBinding.findFirst({ where: { vehicleId: order.vehicleId, status: 'active' }, select: { accountId: true, incomePayoutPaused: true } })
      if (!binding) throw createBusinessHttpError(409, '车辆当前没有有效托管关系')
      if (binding.incomePayoutPaused) throw createBusinessHttpError(409, '该托管车辆收益付款已暂停')
      const existing = await tx.walletTransaction.findFirst({ where: { relatedType: 'hosting_order_income', relatedId: order.id }, select: { id: true, amount: true, accountId: true } })
      if (existing) return existing
      const snapshot: unknown = order.commissionFeeSnapshot
      const excluded = Array.isArray(snapshot) ? snapshot.reduce<number>((sum, item) => {
        if (!item || typeof item !== 'object') return sum
        const row = item as { amountCents?: unknown; participatesInCommission?: unknown }
        return row.participatesInCommission === false && typeof row.amountCents === 'number' ? sum + row.amountCents : sum
      }, 0) : 0
      const amount = Math.max(0, order.actualAmount - excluded)
      await creditWalletFunding(tx, { accountId: binding.accountId, fundingType: 'commission', amount, sourceType: 'hosting_order_income', sourceId: order.id, refundable: false, withdrawable: true, description: `托管订单 ${order.orderNo} 逐单收益结算`, relatedType: 'hosting_order_income', relatedId: order.id })
      const summary = await getWalletAvailability(tx, binding.accountId)
      await createWalletTransaction(tx, { accountId: binding.accountId, type: 'INCOME', source: 'COMMISSION', status: 'success', amount, balanceAfter: summary?.balance ?? amount, description: `托管订单 ${order.orderNo} 逐单收益结算`, relatedType: 'hosting_order_income', relatedId: order.id })
      return { id: order.id, amount, accountId: binding.accountId }
    })
    return reply.send(success({ ...result, amount: centsToYuan(result.amount) }))
  })

  app.post('/v1/hosting/bindings/:id/income-payout-pause', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ paused: z.boolean(), reason: z.string().trim().min(1).max(500) }).strict().parse(request.body)
    const binding = await app.prisma.hostingVehicleBinding.update({ where: { id }, data: { incomePayoutPaused: body.paused } })
    return reply.send(success({ id: binding.id, incomePayoutPaused: binding.incomePayoutPaused, reason: body.reason }))
  })

  app.post('/v1/hosting/bindings/:id/terminate', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ reason: z.string().trim().min(1).max(1000) }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const binding = await tx.hostingVehicleBinding.findUnique({ where: { id } })
      if (!binding) throw createBusinessHttpError(404, '托管车辆绑定不存在')
      const openOrder = await tx.order.findFirst({ where: { vehicleId: binding.vehicleId, status: { notIn: ['completed', 'cancelled', 'refunded', 'deleted'] }, returnTime: { gt: new Date() } }, select: { id: true, orderNo: true } })
      if (openOrder) throw createBusinessHttpError(409, `存在未结束租赁订单 ${openOrder.orderNo}`)
      const unpaidCost = await tx.hostingCostCharge.findFirst({ where: { bindingId: id, status: { not: 'paid' } }, select: { chargeNo: true } })
      if (unpaidCost) throw createBusinessHttpError(409, `存在未结清托管成本单 ${unpaidCost.chargeNo}`)
      return tx.hostingVehicleBinding.update({ where: { id }, data: { status: 'terminated', contractStatus: 'terminated', incomePayoutPaused: true, location: body.reason } })
    })
    return reply.send(success({ id: result.id, status: result.status, contractStatus: result.contractStatus, reason: body.reason }))
  })

  app.post('/v1/hosting/bindings/:id/cost-charges', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ costType: z.string().trim().min(1).max(80), amount: z.number().positive(), reason: z.string().trim().min(1).max(1000), orderId: z.string().trim().optional() }).strict().parse(request.body)
    const result = await app.prisma.$transaction(async tx => {
      const binding = await tx.hostingVehicleBinding.findUnique({ where: { id }, select: { id: true, accountId: true, vehicleId: true } })
      if (!binding) throw createBusinessHttpError(404, '托管车辆绑定不存在')
      return tx.hostingCostCharge.create({ data: { chargeNo: `HC${Date.now()}${Math.random().toString(36).slice(2, 10).toUpperCase()}`, bindingId: binding.id, ownerId: binding.accountId, vehicleId: binding.vehicleId, orderId: body.orderId, costType: body.costType, amount: Math.round(body.amount * 100), reason: body.reason } })
    })
    return reply.send(success({ id: result.id, chargeNo: result.chargeNo, status: result.status, amount: centsToYuan(result.amount), reason: result.reason }))
  })

  app.get('/v1/hosting/cost-charges', { preHandler: [app.authenticate] }, async (request, reply) => {
    const query = z.object({ ownerId: z.string().trim().optional(), status: z.string().trim().optional() }).parse(request.query)
    const items = await app.prisma.hostingCostCharge.findMany({ where: { ...(query.ownerId ? { ownerId: query.ownerId } : {}), ...(query.status ? { status: query.status } : {}) }, orderBy: { createdAt: 'desc' } })
    return reply.send(success({ items: items.map(item => ({ ...item, amount: centsToYuan(item.amount) })) }))
  })

  app.post('/v1/hosting/cost-charges/:id/pay-wallet', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const body = z.object({ paymentPassword: z.string() }).strict().parse(request.body)
    await verifyPaymentPassword(app.prisma, request.user.sub, body.paymentPassword)
    const result = await app.prisma.$transaction(async tx => {
      const charge = await tx.hostingCostCharge.findUnique({ where: { id } })
      if (!charge) throw createBusinessHttpError(404, '托管成本收款单不存在')
      if (charge.status === 'paid') return charge
      if (charge.status !== 'pending') throw createBusinessHttpError(409, '托管成本收款单当前不可支付')
      const availability = await getWalletAvailability(tx, charge.ownerId)
      if (!availability || availability.availableBalance < charge.amount) throw createBusinessHttpError(409, '车主余额不足')
      const updated = await tx.hostingCostCharge.update({ where: { id }, data: { status: 'paid', paidAt: new Date() } })
      const consumed = await consumeWalletFunds(tx, { accountId: charge.ownerId, amount: charge.amount, relatedType: 'hosting_cost_charge', relatedId: charge.id, description: `托管成本 ${charge.chargeNo}` })
      await createWalletTransaction(tx, { accountId: charge.ownerId, type: 'EXPENSE', source: 'HOSTING_COST', status: 'success', amount: charge.amount, balanceAfter: consumed.balanceAfter, description: `托管成本 ${charge.chargeNo}`, relatedType: 'hosting_cost_charge', relatedId: charge.id })
      return updated
    })
    return reply.send(success({ chargeNo: result.chargeNo, status: result.status, amount: centsToYuan(result.amount), paidAt: result.paidAt?.toISOString() ?? null }))
  })
}

