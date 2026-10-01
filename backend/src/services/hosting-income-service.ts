import type { Prisma } from '@prisma/client'
import { centsToYuan } from './hosting-service.js'
import { getWalletSummary } from './wallet-service.js'

const VEHICLE_STATUS_TEXT: Record<string, { status: string; statusText: string }> = {
  available: {
    status: 'idle',
    statusText: '\u7a7a\u95f2\u4e2d'
  },
  maintenance: {
    status: 'maintenance',
    statusText: '\u4fdd\u517b\u4e2d'
  }
}

const OPEN_LOCKABLE_ORDER_STATUSES = ['pending', 'paid', 'confirmed', 'ready', 'in_use'] as const
const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress'] as const
const HOSTING_INCOME_EXCLUDED_ORDER_STATUSES = ['pending_payment', 'cancelled', 'deleted'] as const

type HostingVehicleBindingRecord = Prisma.HostingVehicleBindingGetPayload<{
  include: {
    account: {
      select: {
        id: true
        nickname: true
        phone: true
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
    vehicleId: true
    totalAmount: true
    actualAmount: true
    pickupTime: true
    returnTime: true
    status: true
    remarks: true
    createdAt: true
    vehicle: {
      select: {
        name: true
      }
    }
  }
}>

type HostingReadClient = Pick<Prisma.TransactionClient, 'hostingVehicleBinding' | 'order' | 'walletWithdrawal'>

function generateNo(prefix: string, alphabet: () => string) {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `${prefix}${y}${m}${d}${alphabet()}`
}

function normalizeVehicleStatus(vehicleStatus: string) {
  if (vehicleStatus === 'available') {
    return {
      status: 'idle',
      statusText: '\u7a7a\u95f2\u4e2d'
    }
  }

  if (vehicleStatus === 'maintenance') {
    return {
      status: 'maintenance',
      statusText: '\u4fdd\u517b\u4e2d'
    }
  }

  return {
    status: 'renting',
    statusText: '\u4f7f\u7528\u4e2d'
  }
}

function formatDate(value: Date | null | undefined) {
  if (!value) {
    return ''
  }

  return value.toISOString().slice(0, 10)
}

function resolveVehicleDisplayStatus(vehicleStatus: string, hasActiveReservation: boolean) {
  if (hasActiveReservation) {
    return {
      status: 'renting',
      statusText: '\u4f7f\u7528\u4e2d'
    }
  }

  return VEHICLE_STATUS_TEXT[vehicleStatus] ?? normalizeVehicleStatus(vehicleStatus)
}

export function toHostingIncomeSummaryPayload(input: {
  totalIncome?: number
  todayPending?: number
  monthEstimate?: number
  availableBalance?: number
  frozenBalance?: number
}) {
  return {
    totalIncome: input.totalIncome ?? 0,
    todayPending: input.todayPending ?? 0,
    monthEstimate: input.monthEstimate ?? 0,
    availableBalance: input.availableBalance ?? 0,
    frozenBalance: input.frozenBalance ?? 0
  }
}

export function toHostingVehicleSummaryPayload(
  binding: HostingVehicleBindingRecord,
  options: {
    hasActiveReservation?: boolean
    todayIncome?: number
    monthIncome?: number
    totalIncome?: number
  } = {}
) {
  const displayStatus = resolveVehicleDisplayStatus(binding.vehicle.status, Boolean(options.hasActiveReservation))

  return {
    id: binding.vehicleId,
    name: binding.vehicle.name,
    thumbnail: binding.vehicle.image,
    plateNumber: binding.plateNumber,
    status: displayStatus.status,
    statusText: displayStatus.statusText,
    todayIncome: options.todayIncome ?? 0,
    monthIncome: options.monthIncome ?? 0,
    totalIncome: options.totalIncome ?? 0,
    location: binding.location ?? `${binding.vehicle.store.city.name} ${binding.vehicle.store.name}`,
    defaultStoreId: binding.vehicle.storeId
  }
}

export function toHostingVehicleDetailPayload(
  binding: HostingVehicleBindingRecord,
  input: {
    hasActiveReservation?: boolean
    todayIncome?: number
    monthIncome?: number
    totalIncome?: number
    blockedRanges?: Array<{ start: string; end: string }>
  } = {}
) {
  const displayStatus = resolveVehicleDisplayStatus(binding.vehicle.status, Boolean(input.hasActiveReservation))

  return {
    id: binding.vehicleId,
    name: binding.vehicle.name,
    plate: binding.plateNumber,
    image: binding.vehicle.image,
    status: displayStatus.status,
    statusText: displayStatus.statusText,
    todayIncome: input.todayIncome ?? 0,
    monthIncome: input.monthIncome ?? 0,
    totalIncome: input.totalIncome ?? 0,
    location: binding.location ?? `${binding.vehicle.store.city.name} ${binding.vehicle.store.name}`,
    insurance: binding.insuranceStatus ?? '\u6709\u6548',
    nextMaintenance: formatDate(binding.nextMaintenanceAt),
    defaultStoreId: binding.vehicle.storeId,
    blockedRanges: input.blockedRanges ?? []
  }
}

function formatDateRange(start: Date, end: Date) {
  return `${formatDate(start)} 至 ${formatDate(end)}`
}

function isCurrentMonth(value: Date, now: Date) {
  return value.getFullYear() === now.getFullYear() && value.getMonth() === now.getMonth()
}

function isTodayPendingOrder(order: Pick<HostingIncomeOrderRecord, 'pickupTime' | 'returnTime' | 'status'>, now: Date) {
  if (!OPEN_LOCKABLE_ORDER_STATUSES.includes(order.status as (typeof OPEN_LOCKABLE_ORDER_STATUSES)[number])) {
    return false
  }

  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  const dayEnd = new Date(now)
  dayEnd.setHours(23, 59, 59, 999)

  return order.pickupTime <= dayEnd && order.returnTime >= dayStart
}

function toHostingIncomeStatusText(status: string) {
  if (status === 'completed') {
    return '已结算'
  }

  if (OPEN_LOCKABLE_ORDER_STATUSES.includes(status as (typeof OPEN_LOCKABLE_ORDER_STATUSES)[number])) {
    return '待结算'
  }

  return '处理中'
}

function toHostingWithdrawStatusText(status: string) {
  if (status === 'approved') {
    return '已打款'
  }

  if (status === 'rejected') {
    return '已驳回'
  }

  return '审核中'
}

async function listActiveHostingVehicleIds(
  tx: HostingReadClient,
  input: {
    accountId: string
    vehicleId?: string
  }
) {
  const bindings = await tx.hostingVehicleBinding.findMany({
    where: {
      accountId: input.accountId,
      status: 'active',
      ...(input.vehicleId ? { vehicleId: input.vehicleId } : {})
    },
    select: {
      vehicleId: true
    }
  })

  return bindings.map((binding) => binding.vehicleId)
}

function buildHostingIncomeOrderWhere(input: {
  vehicleIds: string[]
  startDate?: Date
  endDate?: Date
}): Prisma.OrderWhereInput {
  const conditions: Prisma.OrderWhereInput[] = [
    {
      vehicleId: {
        in: input.vehicleIds
      }
    },
    {
      status: {
        notIn: HOSTING_INCOME_EXCLUDED_ORDER_STATUSES as unknown as string[]
      }
    },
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
  }
}

async function listHostingIncomeOrders(
  tx: HostingReadClient,
  input: {
    vehicleIds: string[]
    startDate?: Date
    endDate?: Date
  }
) {
  if (input.vehicleIds.length === 0) {
    return [] as HostingIncomeOrderRecord[]
  }

  return tx.order.findMany({
    where: buildHostingIncomeOrderWhere(input),
    select: {
      id: true,
      orderNo: true,
      vehicleId: true,
      totalAmount: true,
      actualAmount: true,
      pickupTime: true,
      returnTime: true,
      status: true,
      remarks: true,
      createdAt: true,
      vehicle: {
        select: {
          name: true
        }
      }
    },
    orderBy: [{ pickupTime: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]
  })
}

function buildHostingIncomeMetrics(orders: HostingIncomeOrderRecord[]) {
  const now = new Date()
  let totalIncome = 0
  let todayPending = 0
  let monthEstimate = 0
  const vehicleMap = new Map<string, { totalIncome: number; todayIncome: number; monthIncome: number }>()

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
      todayIncome: 0,
      monthIncome: 0
    }

    current.totalIncome += order.actualAmount

    if (isTodayPendingOrder(order, now)) {
      current.todayIncome += order.actualAmount
    }

    if (isCurrentMonth(order.pickupTime, now)) {
      current.monthIncome += order.actualAmount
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

export async function getHostingIncomeSummary(
  tx: HostingReadClient,
  input: {
    accountId: string
    vehicleId?: string
  }
) {
  const vehicleIds = await listActiveHostingVehicleIds(tx, input)
  const orders = await listHostingIncomeOrders(tx, {
    vehicleIds
  })
  const metrics = buildHostingIncomeMetrics(orders)
  const walletSummary = await getWalletSummary(input.accountId)

  return toHostingIncomeSummaryPayload({
    totalIncome: centsToYuan(metrics.totalIncome),
    todayPending: centsToYuan(metrics.todayPending),
    monthEstimate: centsToYuan(metrics.monthEstimate),
    availableBalance: walletSummary?.balance ?? 0,
    frozenBalance: walletSummary?.frozenAmount ?? 0
  })
}

export async function getHostingVehicleIncomeMap(
  tx: HostingReadClient,
  vehicleIds: string[]
) {
  const orders = await listHostingIncomeOrders(tx, {
    vehicleIds
  })
  const metrics = buildHostingIncomeMetrics(orders)

  return new Map(
    Array.from(metrics.vehicleMap.entries()).map(([vehicleId, value]) => [
      vehicleId,
      {
        todayIncome: centsToYuan(value.todayIncome),
        monthIncome: centsToYuan(value.monthIncome),
        totalIncome: centsToYuan(value.totalIncome)
      }
    ])
  )
}

export async function getHostingIncomeDetail(
  tx: HostingReadClient,
  input: {
    accountId: string
    vehicleId?: string
    startDate?: Date
    endDate?: Date
    page: number
    pageSize: number
  }
) {
  const vehicleIds = await listActiveHostingVehicleIds(tx, {
    accountId: input.accountId,
    vehicleId: input.vehicleId
  })
  const orders = await listHostingIncomeOrders(tx, {
    vehicleIds,
    startDate: input.startDate,
    endDate: input.endDate
  })
  const metrics = buildHostingIncomeMetrics(orders)
  const walletSummary = await getWalletSummary(input.accountId)
  const skip = (input.page - 1) * input.pageSize
  const pagedOrders = orders.slice(skip, skip + input.pageSize)

  const withdrawRecords = await tx.walletWithdrawal.findMany({
    where: {
      accountId: input.accountId
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: input.pageSize
  })

  return {
    summary: toHostingIncomeSummaryPayload({
      totalIncome: centsToYuan(metrics.totalIncome),
      todayPending: centsToYuan(metrics.todayPending),
      monthEstimate: centsToYuan(metrics.monthEstimate),
      availableBalance: walletSummary?.balance ?? 0,
      frozenBalance: walletSummary?.frozenAmount ?? 0
    }),
    incomeRecords: pagedOrders.map((order) => ({
      id: order.id,
      orderNo: order.orderNo,
      vehicleId: order.vehicleId,
      vehicleName: order.vehicle.name,
      orderAmount: centsToYuan(order.totalAmount),
      amount: centsToYuan(order.actualAmount),
      period: formatDateRange(order.pickupTime, order.returnTime),
      settleDate: formatDate(order.returnTime),
      status: order.status,
      statusText: toHostingIncomeStatusText(order.status)
    })),
    withdrawRecords: withdrawRecords.map((withdrawal) => ({
      id: withdrawal.id,
      withdrawalNo: withdrawal.withdrawalNo,
      amount: centsToYuan(withdrawal.amount),
      status: withdrawal.status,
      statusText: toHostingWithdrawStatusText(withdrawal.status),
      accountType: withdrawal.accountType,
      accountInfo: withdrawal.accountInfo,
      createdAt: withdrawal.createdAt.toISOString(),
      date: formatDate(withdrawal.createdAt)
    })),
    pagination: {
      current: input.page,
      pageSize: input.pageSize,
      total: orders.length,
      pages: orders.length === 0 ? 0 : Math.ceil(orders.length / input.pageSize)
    }
  }
}

async function ensureVehicleAvailable(
  tx: Prisma.TransactionClient,
  input: {
    vehicleId: string
    pickupTime: Date
    returnTime: Date
  }
) {
  const lock = await tx.vehicleLock.findFirst({
    where: {
      vehicleId: input.vehicleId,
      releasedAt: null,
      expiresAt: {
        gt: new Date()
      },
      startDate: {
        lte: input.returnTime
      },
      endDate: {
        gte: input.pickupTime
      }
    }
  })

  if (lock) {
    throw new Error('hosting vehicle window unavailable')
  }
}

export async function listHostingVehicleBlockedRanges(
  tx: Prisma.TransactionClient,
  vehicleId: string
) {
  const locks = await tx.vehicleLock.findMany({
    where: {
      vehicleId,
      releasedAt: null,
      expiresAt: {
        gt: new Date()
      }
    },
    orderBy: [
      {
        startDate: 'asc'
      }
    ],
    select: {
      startDate: true,
      endDate: true
    }
  })

  return locks.map((lock) => ({
    start: formatDate(lock.startDate),
    end: formatDate(lock.endDate)
  }))
}

export async function hasActiveHostingReservation(
  tx: Prisma.TransactionClient,
  vehicleId: string
) {
  const order = await tx.order.findFirst({
    where: {
      vehicleId,
      status: {
        in: OPEN_LOCKABLE_ORDER_STATUSES as unknown as string[]
      },
      returnTime: {
        gte: new Date()
      }
    },
    select: {
      id: true
    }
  })

  return Boolean(order)
}
