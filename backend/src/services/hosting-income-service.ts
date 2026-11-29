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
    commissionFeeSnapshot: true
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

type HostingReadClient = Pick<Prisma.TransactionClient, 'order' | 'walletWithdrawal' | 'walletTransaction'>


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
  const displayStatus = binding.status === 'paused'
    ? { status: 'paused', statusText: '已下架，不接新租赁' }
    : resolveVehicleDisplayStatus(binding.vehicle.status, Boolean(options.hasActiveReservation))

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
  const displayStatus = binding.status === 'paused'
    ? { status: 'paused', statusText: '已下架，不接新租赁' }
    : resolveVehicleDisplayStatus(binding.vehicle.status, Boolean(input.hasActiveReservation))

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

function toHostingWithdrawStatusText(status: string) {
  if (status === 'approved') {
    return '已打款'
  }

  if (status === 'rejected') {
    return '已驳回'
  }

  return '审核中'
}

type OwnerIncomeOrder = HostingIncomeOrderRecord & {
  incomeCents: number
  postedAt: Date | null
}

async function listHostingIncomeOrders(
  tx: HostingReadClient,
  input: { accountId: string; vehicleIds?: string[]; startDate?: Date; endDate?: Date }
): Promise<OwnerIncomeOrder[]> {
  if (input.vehicleIds?.length === 0) return []
  const incomePosting = { relatedType: 'hosting_order_income', type: 'INCOME', status: 'success' }
  const ownerPostings = await tx.walletTransaction.findMany({
    where: { ...incomePosting, accountId: input.accountId, relatedId: { not: null } },
    select: { relatedId: true }
  })
  const postedOrderIds = ownerPostings.flatMap(row => row.relatedId ? [row.relatedId] : [])
  const orders = await tx.order.findMany({
    where: {
      OR: [
        { id: { in: postedOrderIds } },
        { status: { in: ['completed', 'settled'] }, hostingCompletionSnapshot: { ownerAccountId: input.accountId, status: 'eligible' } }
      ],
      ...(input.vehicleIds ? { vehicleId: { in: input.vehicleIds } } : {}),
      ...(input.startDate ? { returnTime: { gte: input.startDate } } : {}),
      ...(input.endDate ? { pickupTime: { lte: input.endDate } } : {})
    },
    select: {
      id: true, orderNo: true, vehicleId: true, totalAmount: true, actualAmount: true,
      commissionFeeSnapshot: true, pickupTime: true, returnTime: true, status: true, remarks: true, createdAt: true,
      vehicle: { select: { name: true } },
      hostingCompletionSnapshot: { select: { revenueSharePercent: true, vehicleId: true } }
    },
    orderBy: [{ pickupTime: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }]
  })
  if (!orders.length) return []
  const postings = await tx.walletTransaction.findMany({
    where: { ...incomePosting, relatedId: { in: orders.map(order => order.id) } },
    select: { relatedId: true, accountId: true, amount: true, createdAt: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  })
  const posted = new Map(postings.map(row => [row.relatedId, row]))
  return orders.flatMap(order => {
    const payment = posted.get(order.id)
    if (payment && payment.accountId !== input.accountId) return []
    const snapshot = order.hostingCompletionSnapshot
    const amount = payment?.amount ?? (snapshot?.vehicleId === order.vehicleId
      ? calculateHostingOwnerShare(order, snapshot.revenueSharePercent)
      : null)
    return amount === null ? [] : [{ ...order, incomeCents: amount, postedAt: payment?.createdAt ?? null }]
  })
}

function buildHostingIncomeMetrics(orders: OwnerIncomeOrder[]) {
  const now = new Date()
  let totalIncome = 0
  let todayPending = 0
  let monthEstimate = 0
  const vehicleMap = new Map<string, { totalIncome: number; todayIncome: number; monthIncome: number }>()

  for (const order of orders) {
    const netIncome = order.incomeCents
    const pendingToday = !order.postedAt && formatDate(order.returnTime) === formatDate(now)
    totalIncome += netIncome

    if (pendingToday) {
      todayPending += netIncome
    }

    if (isCurrentMonth(order.pickupTime, now)) {
      monthEstimate += netIncome
    }

    const current = vehicleMap.get(order.vehicleId) ?? {
      totalIncome: 0,
      todayIncome: 0,
      monthIncome: 0
    }

    current.totalIncome += netIncome

    if (pendingToday) {
      current.todayIncome += netIncome
    }

    if (isCurrentMonth(order.pickupTime, now)) {
      current.monthIncome += netIncome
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

export function calculateHostingNetIncome(order: Pick<HostingIncomeOrderRecord, 'actualAmount' | 'commissionFeeSnapshot'>) {
  const snapshot: unknown = order.commissionFeeSnapshot
  if (!Array.isArray(snapshot) || snapshot.length === 0) return order.actualAmount
  const excluded = snapshot.reduce<number>((sum, item: unknown) => {
    if (!item || typeof item !== 'object') return sum
    const row = item as { amountCents?: unknown; excludeFromCommission?: unknown }
    return row.excludeFromCommission === true && typeof row.amountCents === 'number' ? sum + row.amountCents : sum
  }, 0)
  return Math.max(0, order.actualAmount - excluded)
}

export function calculateHostingOwnerShare(
  order: Pick<HostingIncomeOrderRecord, 'actualAmount' | 'commissionFeeSnapshot'>,
  percent: number | null
) {
  return percent !== null && Number.isInteger(percent) && percent >= 0 && percent <= 100
    ? Math.round(calculateHostingNetIncome(order) * percent / 100)
    : null
}

export async function getHostingIncomeSummary(
  tx: HostingReadClient,
  input: {
    accountId: string
    vehicleId?: string
  }
) {
  const orders = await listHostingIncomeOrders(tx, { accountId: input.accountId, vehicleIds: input.vehicleId ? [input.vehicleId] : undefined })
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
  accountId: string,
  vehicleIds: string[]
) {
  const orders = await listHostingIncomeOrders(tx, { accountId, vehicleIds })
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
  const orders = await listHostingIncomeOrders(tx, {
    accountId: input.accountId,
    vehicleIds: input.vehicleId ? [input.vehicleId] : undefined,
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
      amount: centsToYuan(order.incomeCents),
      period: formatDateRange(order.pickupTime, order.returnTime),
      settleDate: formatDate(order.postedAt),
      status: order.postedAt ? 'completed' : 'pending',
      statusText: order.postedAt ? '已结算' : '待结算'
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
