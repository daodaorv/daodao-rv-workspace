import { requireFinanceAccess } from './mobile-access.js'
import type { FastifyInstance } from 'fastify'
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { centsToYuan, createHttpError } from ".././admin-helpers.js";
import { parseDateBoundary, accountSelect, sendError } from './shared.js'

const operatingReportQuerySchema = z.object({
  from: z.string().trim().min(1),
  to: z.string().trim().min(1),
  cityId: z.string().trim().optional(),
  storeId: z.string().trim().optional()
})

type OperatingReportTaxReadinessStats = {
  expenseCount: number
  approvedExpenseCount: number
  expenseAmountCents: number
  expenseTaxAmountCents: number
  validTaxExpenseCount: number
  invalidTaxExpenseCount: number
  uncheckedTaxExpenseCount: number
  notApplicableTaxExpenseCount: number
  invoiceMissingCount: number
  vendorSettlementCount: number
  pendingVendorSettlementCount: number
  vendorSettlementPayableCents: number
  vendorSettlementTaxAmountCents: number
}

type OperatingReportStoreStats = {
  storeId: string
  storeName: string
  cityId: string
  cityName: string
  totalOrderCount: number
  cancelledOrderCount: number
  incidentCount: number
  incidentOrderIds: Set<string>
  accidentIncidentCount: number
  accidentOrderIds: Set<string>
  paymentCount: number
  refundCount: number
  grossRevenueCents: number
  refundAmountCents: number
  ownerIncomeCents: number
  channelStats: Map<string, OperatingReportChannelStats>
  taxStats: OperatingReportTaxReadinessStats
}

type OperatingReportChannelStats = {
  channel: string
  paymentCount: number
  refundCount: number
  grossRevenueCents: number
  refundAmountCents: number
}

type OperatingReportIncidentTypeStats = {
  reportType: string
  incidentCount: number
  orderIds: Set<string>
}

type OperatingReportCityStats = {
  cityId: string
  cityName: string
  storeIds: Set<string>
  orderIds: Set<string>
  totalOrderCount: number
  cancelledOrderCount: number
  incidentCount: number
  incidentOrderIds: Set<string>
  accidentIncidentCount: number
  accidentOrderIds: Set<string>
  paymentCount: number
  refundCount: number
  grossRevenueCents: number
  refundAmountCents: number
  ownerIncomeCents: number
  channelStats: Map<string, OperatingReportChannelStats>
  taxStats: OperatingReportTaxReadinessStats
}

function formatDate(value: Date) {
  return value.toISOString().slice(0, 10)
}

function roundRate(numerator: number, denominator: number) {
  if (denominator <= 0) {
    return 0
  }

  return Math.round((numerator / denominator) * 10000) / 100
}

function createOperatingTaxReadinessStats(): OperatingReportTaxReadinessStats {
  return {
    expenseCount: 0,
    approvedExpenseCount: 0,
    expenseAmountCents: 0,
    expenseTaxAmountCents: 0,
    validTaxExpenseCount: 0,
    invalidTaxExpenseCount: 0,
    uncheckedTaxExpenseCount: 0,
    notApplicableTaxExpenseCount: 0,
    invoiceMissingCount: 0,
    vendorSettlementCount: 0,
    pendingVendorSettlementCount: 0,
    vendorSettlementPayableCents: 0,
    vendorSettlementTaxAmountCents: 0
  }
}

function addOperatingTaxReadinessStats(
  target: OperatingReportTaxReadinessStats,
  source: OperatingReportTaxReadinessStats
) {
  target.expenseCount += source.expenseCount
  target.approvedExpenseCount += source.approvedExpenseCount
  target.expenseAmountCents += source.expenseAmountCents
  target.expenseTaxAmountCents += source.expenseTaxAmountCents
  target.validTaxExpenseCount += source.validTaxExpenseCount
  target.invalidTaxExpenseCount += source.invalidTaxExpenseCount
  target.uncheckedTaxExpenseCount += source.uncheckedTaxExpenseCount
  target.notApplicableTaxExpenseCount += source.notApplicableTaxExpenseCount
  target.invoiceMissingCount += source.invoiceMissingCount
  target.vendorSettlementCount += source.vendorSettlementCount
  target.pendingVendorSettlementCount += source.pendingVendorSettlementCount
  target.vendorSettlementPayableCents += source.vendorSettlementPayableCents
  target.vendorSettlementTaxAmountCents += source.vendorSettlementTaxAmountCents
}

function buildOperatingTaxReadinessPayload(stats: OperatingReportTaxReadinessStats) {
  const requiredTaxExpenseCount = Math.max(0, stats.approvedExpenseCount - stats.notApplicableTaxExpenseCount)
  const readyExpenseCount = Math.max(0, stats.validTaxExpenseCount + stats.notApplicableTaxExpenseCount)
  const missingTaxValidationCount = Math.max(0, requiredTaxExpenseCount - stats.validTaxExpenseCount)
  const missingItems: string[] = []

  if (stats.invoiceMissingCount > 0) {
    missingItems.push(`缺少发票号费用 ${stats.invoiceMissingCount} 条`)
  }
  if (stats.uncheckedTaxExpenseCount > 0) {
    missingItems.push(`待税票校验费用 ${stats.uncheckedTaxExpenseCount} 条`)
  }
  if (stats.invalidTaxExpenseCount > 0) {
    missingItems.push(`税票异常费用 ${stats.invalidTaxExpenseCount} 条`)
  }
  if (stats.pendingVendorSettlementCount > 0) {
    missingItems.push(`待供应商结算 ${stats.pendingVendorSettlementCount} 条`)
  }

  return {
    expenseCount: stats.expenseCount,
    approvedExpenseCount: stats.approvedExpenseCount,
    expenseAmount: centsToYuan(stats.expenseAmountCents),
    expenseTaxAmount: centsToYuan(stats.expenseTaxAmountCents),
    validTaxExpenseCount: stats.validTaxExpenseCount,
    invalidTaxExpenseCount: stats.invalidTaxExpenseCount,
    uncheckedTaxExpenseCount: stats.uncheckedTaxExpenseCount,
    notApplicableTaxExpenseCount: stats.notApplicableTaxExpenseCount,
    invoiceMissingCount: stats.invoiceMissingCount,
    vendorSettlementCount: stats.vendorSettlementCount,
    pendingVendorSettlementCount: stats.pendingVendorSettlementCount,
    vendorSettlementPayableAmount: centsToYuan(stats.vendorSettlementPayableCents),
    vendorSettlementTaxAmount: centsToYuan(stats.vendorSettlementTaxAmountCents),
    requiredTaxExpenseCount,
    readyExpenseCount,
    missingTaxValidationCount,
    ready: missingItems.length === 0,
    missingItems
  }
}

function buildOperatingReportOrderWhere(query: z.infer<typeof operatingReportQuerySchema>) {
  const where: Prisma.OrderWhereInput = {}

  if (query.storeId && query.storeId !== 'all') {
    where.pickupStoreId = query.storeId
  }
  if (query.cityId && query.cityId !== 'all') {
    where.pickupStore = {
      cityId: query.cityId
    }
  }

  return where
}

function getOperatingStoreStats(
  map: Map<string, OperatingReportStoreStats>,
  order: {
    pickupStore: {
      id: string
      name: string
      cityId: string
      city: {
        name: string
      }
    }
  }
) {
  const existing = map.get(order.pickupStore.id)
  if (existing) {
    return existing
  }

  const next: OperatingReportStoreStats = {
    storeId: order.pickupStore.id,
    storeName: order.pickupStore.name,
    cityId: order.pickupStore.cityId,
    cityName: order.pickupStore.city.name,
    totalOrderCount: 0,
    cancelledOrderCount: 0,
    incidentCount: 0,
    incidentOrderIds: new Set(),
    accidentIncidentCount: 0,
    accidentOrderIds: new Set(),
    paymentCount: 0,
    refundCount: 0,
    grossRevenueCents: 0,
    refundAmountCents: 0,
    ownerIncomeCents: 0,
    channelStats: new Map(),
    taxStats: createOperatingTaxReadinessStats()
  }
  map.set(next.storeId, next)
  return next
}

function getOperatingChannelStats(map: Map<string, OperatingReportChannelStats>, channel: string) {
  const key = channel || 'unknown'
  const existing = map.get(key)
  if (existing) {
    return existing
  }

  const next: OperatingReportChannelStats = {
    channel: key,
    paymentCount: 0,
    refundCount: 0,
    grossRevenueCents: 0,
    refundAmountCents: 0
  }
  map.set(key, next)
  return next
}

function getOperatingIncidentTypeStats(
  map: Map<string, OperatingReportIncidentTypeStats>,
  reportType: string
) {
  const key = reportType || 'unknown'
  const existing = map.get(key)
  if (existing) {
    return existing
  }

  const next: OperatingReportIncidentTypeStats = {
    reportType: key,
    incidentCount: 0,
    orderIds: new Set()
  }
  map.set(key, next)
  return next
}

function toOperatingChannelPayload(channel: OperatingReportChannelStats) {
  const netRevenueCents = channel.grossRevenueCents - channel.refundAmountCents

  return {
    channel: channel.channel,
    paymentCount: channel.paymentCount,
    refundCount: channel.refundCount,
    grossRevenue: centsToYuan(channel.grossRevenueCents),
    refundAmount: centsToYuan(channel.refundAmountCents),
    netRevenue: centsToYuan(netRevenueCents)
  }
}

function toSortedOperatingChannelPayloads(map: Map<string, OperatingReportChannelStats>) {
  return Array.from(map.values())
    .map(toOperatingChannelPayload)
    .sort((left, right) => right.netRevenue - left.netRevenue || left.channel.localeCompare(right.channel))
}

function toOperatingStorePayload(
  store: OperatingReportStoreStats,
  orderCount: number
) {
  const netRevenueCents = store.grossRevenueCents - store.refundAmountCents
  const platformGrossMarginCents = netRevenueCents - store.ownerIncomeCents

  return {
    storeId: store.storeId,
    storeName: store.storeName,
    cityId: store.cityId,
    cityName: store.cityName,
    orderCount,
    paymentCount: store.paymentCount,
    refundCount: store.refundCount,
    grossRevenue: centsToYuan(store.grossRevenueCents),
    refundAmount: centsToYuan(store.refundAmountCents),
    netRevenue: centsToYuan(netRevenueCents),
    ownerIncome: centsToYuan(store.ownerIncomeCents),
    platformGrossMargin: centsToYuan(platformGrossMarginCents),
    grossMarginRate: roundRate(platformGrossMarginCents, netRevenueCents),
    totalOrderCount: store.totalOrderCount,
    cancelledOrderCount: store.cancelledOrderCount,
    cancellationRate: roundRate(store.cancelledOrderCount, store.totalOrderCount),
    incidentCount: store.incidentCount,
    incidentOrderCount: store.incidentOrderIds.size,
    incidentRate: roundRate(store.incidentOrderIds.size, store.totalOrderCount),
    accidentIncidentCount: store.accidentIncidentCount,
    accidentOrderCount: store.accidentOrderIds.size,
    accidentRate: roundRate(store.accidentOrderIds.size, store.totalOrderCount),
    channelSettlementRecords: toSortedOperatingChannelPayloads(store.channelStats),
    taxReadiness: buildOperatingTaxReadinessPayload(store.taxStats)
  }
}

function toOperatingIncidentTypePayload(record: OperatingReportIncidentTypeStats) {
  return {
    reportType: record.reportType,
    incidentCount: record.incidentCount,
    incidentOrderCount: record.orderIds.size
  }
}

function buildOperatingCityRecords(
  stores: OperatingReportStoreStats[],
  storeOrderIds: Map<string, Set<string>>
) {
  const cityMap = new Map<string, OperatingReportCityStats>()

  for (const store of stores) {
    let city = cityMap.get(store.cityId)
    if (!city) {
      city = {
        cityId: store.cityId,
        cityName: store.cityName,
        storeIds: new Set(),
        orderIds: new Set(),
        totalOrderCount: 0,
        cancelledOrderCount: 0,
        incidentCount: 0,
        incidentOrderIds: new Set(),
        accidentIncidentCount: 0,
        accidentOrderIds: new Set(),
        paymentCount: 0,
        refundCount: 0,
        grossRevenueCents: 0,
        refundAmountCents: 0,
        ownerIncomeCents: 0,
        channelStats: new Map(),
        taxStats: createOperatingTaxReadinessStats()
      }
      cityMap.set(store.cityId, city)
    }

    city.storeIds.add(store.storeId)
    for (const orderId of storeOrderIds.get(store.storeId) ?? []) {
      city.orderIds.add(orderId)
    }
    for (const orderId of store.incidentOrderIds) {
      city.incidentOrderIds.add(orderId)
    }
    for (const orderId of store.accidentOrderIds) {
      city.accidentOrderIds.add(orderId)
    }
    for (const channel of store.channelStats.values()) {
      const cityChannel = getOperatingChannelStats(city.channelStats, channel.channel)
      cityChannel.paymentCount += channel.paymentCount
      cityChannel.refundCount += channel.refundCount
      cityChannel.grossRevenueCents += channel.grossRevenueCents
      cityChannel.refundAmountCents += channel.refundAmountCents
    }

    city.totalOrderCount += store.totalOrderCount
    city.cancelledOrderCount += store.cancelledOrderCount
    city.incidentCount += store.incidentCount
    city.accidentIncidentCount += store.accidentIncidentCount
    city.paymentCount += store.paymentCount
    city.refundCount += store.refundCount
    city.grossRevenueCents += store.grossRevenueCents
    city.refundAmountCents += store.refundAmountCents
    city.ownerIncomeCents += store.ownerIncomeCents
    addOperatingTaxReadinessStats(city.taxStats, store.taxStats)
  }

  return Array.from(cityMap.values())
    .map((city) => {
      const netRevenueCents = city.grossRevenueCents - city.refundAmountCents
      const platformGrossMarginCents = netRevenueCents - city.ownerIncomeCents

      return {
        cityId: city.cityId,
        cityName: city.cityName,
        storeCount: city.storeIds.size,
        orderCount: city.orderIds.size,
        paymentCount: city.paymentCount,
        refundCount: city.refundCount,
        grossRevenue: centsToYuan(city.grossRevenueCents),
        refundAmount: centsToYuan(city.refundAmountCents),
        netRevenue: centsToYuan(netRevenueCents),
        ownerIncome: centsToYuan(city.ownerIncomeCents),
        platformGrossMargin: centsToYuan(platformGrossMarginCents),
        grossMarginRate: roundRate(platformGrossMarginCents, netRevenueCents),
        totalOrderCount: city.totalOrderCount,
        cancelledOrderCount: city.cancelledOrderCount,
        cancellationRate: roundRate(city.cancelledOrderCount, city.totalOrderCount),
        incidentCount: city.incidentCount,
        incidentOrderCount: city.incidentOrderIds.size,
        incidentRate: roundRate(city.incidentOrderIds.size, city.totalOrderCount),
        accidentIncidentCount: city.accidentIncidentCount,
        accidentOrderCount: city.accidentOrderIds.size,
        accidentRate: roundRate(city.accidentOrderIds.size, city.totalOrderCount),
        channelSettlementRecords: toSortedOperatingChannelPayloads(city.channelStats),
        taxReadiness: buildOperatingTaxReadinessPayload(city.taxStats)
      }
    })
    .sort((left, right) => right.netRevenue - left.netRevenue || left.cityName.localeCompare(right.cityName))
}

export function registerFinanceGetV1FinanceOperatingReportRoute(app: FastifyInstance, mobile = false) {

  app.get('/v1/finance/operating-report', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireFinanceAccess(app, request, mobile, 'finance.view')
      const query = operatingReportQuerySchema.parse(request.query)
      const from = parseDateBoundary(query.from, false)
      const to = parseDateBoundary(query.to, true)

      if (!from || !to || from.getTime() > to.getTime()) {
        throw createHttpError(400, 'invalid operating report date range')
      }

      const orderWhere = buildOperatingReportOrderWhere(query)
      const periodFilter = {
        gte: from,
        lte: to
      }
      const [payments, refunds, operatingOrders, incidentReports, incidentExpenses, vendorSettlements] = await Promise.all([
        app.prisma.payment.findMany({
          where: {
            status: 'success',
            OR: [
              {
                paidAt: periodFilter
              },
              {
                paidAt: null,
                createdAt: periodFilter
              }
            ],
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                },
                vehicle: {
                  select: {
                    id: true,
                    name: true,
                    licensePlate: true,
                    sourceType: true
                  }
                }
              }
            }
          },
          orderBy: [{ paidAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.paymentRefund.findMany({
          where: {
            status: 'succeeded',
            OR: [
              {
                reviewedAt: periodFilter
              },
              {
                reviewedAt: null,
                createdAt: periodFilter
              }
            ],
            order: orderWhere
          },
          include: {
            payment: {
              select: {
                paymentMethod: true
              }
            },
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                },
                vehicle: {
                  select: {
                    id: true,
                    name: true,
                    licensePlate: true,
                    sourceType: true
                  }
                }
              }
            }
          },
          orderBy: [{ reviewedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.order.findMany({
          where: {
            ...orderWhere,
            pickupTime: periodFilter
          },
          include: {
            pickupStore: {
              include: {
                city: true
              }
            }
          },
          orderBy: [{ pickupTime: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.orderIncidentReport.findMany({
          where: {
            createdAt: periodFilter,
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ reportType: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.orderIncidentExpenseReview.findMany({
          where: {
            createdAt: periodFilter,
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        }),
        app.prisma.orderIncidentVendorSettlementLedger.findMany({
          where: {
            createdAt: periodFilter,
            order: orderWhere
          },
          include: {
            order: {
              include: {
                pickupStore: {
                  include: {
                    city: true
                  }
                }
              }
            }
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
        })
      ])

      const storeMap = new Map<string, OperatingReportStoreStats>()
      const channelStats = new Map<string, OperatingReportChannelStats>()
      const incidentTypeStats = new Map<string, OperatingReportIncidentTypeStats>()
      const storeOrderIds = new Map<string, Set<string>>()
      const incidentOrderIds = new Set<string>()
      const accidentOrderIds = new Set<string>()
      const paidOrderMap = new Map<
        string,
        {
          order: (typeof payments)[number]['order']
          grossRevenueCents: number
        }
      >()
      const refundByOrderId = new Map<string, number>()

      for (const order of operatingOrders) {
        const store = getOperatingStoreStats(storeMap, order)
        store.totalOrderCount += 1
        if (order.status === 'cancelled') {
          store.cancelledOrderCount += 1
        }
      }

      for (const incident of incidentReports) {
        const store = getOperatingStoreStats(storeMap, incident.order)
        const typeStats = getOperatingIncidentTypeStats(incidentTypeStats, incident.reportType)
        store.incidentCount += 1
        store.incidentOrderIds.add(incident.orderId)
        incidentOrderIds.add(incident.orderId)
        typeStats.incidentCount += 1
        typeStats.orderIds.add(incident.orderId)
        if (incident.reportType === 'accident') {
          store.accidentIncidentCount += 1
          store.accidentOrderIds.add(incident.orderId)
          accidentOrderIds.add(incident.orderId)
        }
      }

      for (const expense of incidentExpenses) {
        const store = getOperatingStoreStats(storeMap, expense.order)
        const taxStats = store.taxStats
        taxStats.expenseCount += 1
        taxStats.expenseAmountCents += expense.amount
        taxStats.expenseTaxAmountCents += expense.taxAmount
        if (expense.status === 'approved') {
          taxStats.approvedExpenseCount += 1
          if (expense.taxValidationStatus !== 'not_applicable' && !expense.invoiceNo?.trim()) {
            taxStats.invoiceMissingCount += 1
          }
          if (expense.taxValidationStatus === 'valid') {
            taxStats.validTaxExpenseCount += 1
          } else if (expense.taxValidationStatus === 'invalid') {
            taxStats.invalidTaxExpenseCount += 1
          } else if (expense.taxValidationStatus === 'not_applicable') {
            taxStats.notApplicableTaxExpenseCount += 1
          } else {
            taxStats.uncheckedTaxExpenseCount += 1
          }
        }
      }

      for (const settlement of vendorSettlements) {
        const store = getOperatingStoreStats(storeMap, settlement.order)
        const taxStats = store.taxStats
        taxStats.vendorSettlementCount += 1
        taxStats.vendorSettlementPayableCents += settlement.payableAmount
        taxStats.vendorSettlementTaxAmountCents += settlement.taxAmount
        if (!['paid', 'cancelled'].includes(settlement.status)) {
          taxStats.pendingVendorSettlementCount += 1
        }
      }

      for (const payment of payments) {
        const store = getOperatingStoreStats(storeMap, payment.order)
        const channel = payment.paymentMethod || 'unknown'
        const channelSummary = getOperatingChannelStats(channelStats, channel)
        const storeChannelSummary = getOperatingChannelStats(store.channelStats, channel)
        store.paymentCount += 1
        store.grossRevenueCents += payment.amount
        channelSummary.paymentCount += 1
        channelSummary.grossRevenueCents += payment.amount
        storeChannelSummary.paymentCount += 1
        storeChannelSummary.grossRevenueCents += payment.amount

        if (!storeOrderIds.has(store.storeId)) {
          storeOrderIds.set(store.storeId, new Set())
        }
        storeOrderIds.get(store.storeId)?.add(payment.orderId)

        const current = paidOrderMap.get(payment.orderId)
        if (current) {
          current.grossRevenueCents += payment.amount
        } else {
          paidOrderMap.set(payment.orderId, {
            order: payment.order,
            grossRevenueCents: payment.amount
          })
        }
      }

      for (const refund of refunds) {
        const store = getOperatingStoreStats(storeMap, refund.order)
        const channel = refund.payment?.paymentMethod || 'unknown'
        const channelSummary = getOperatingChannelStats(channelStats, channel)
        const storeChannelSummary = getOperatingChannelStats(store.channelStats, channel)
        store.refundCount += 1
        store.refundAmountCents += refund.amount
        channelSummary.refundCount += 1
        channelSummary.refundAmountCents += refund.amount
        storeChannelSummary.refundCount += 1
        storeChannelSummary.refundAmountCents += refund.amount
        refundByOrderId.set(refund.orderId, (refundByOrderId.get(refund.orderId) ?? 0) + refund.amount)
      }

      const hostingBindings = await app.prisma.hostingVehicleBinding.findMany({
        where: {
          status: 'active',
          vehicleId: {
            in: Array.from(new Set(Array.from(paidOrderMap.values()).map((item) => item.order.vehicleId)))
          }
        },
        include: {
          account: {
            select: accountSelect
          }
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
      })
      const bindingByVehicleId = new Map<string, (typeof hostingBindings)[number]>()
      for (const binding of hostingBindings) {
        if (!bindingByVehicleId.has(binding.vehicleId)) {
          bindingByVehicleId.set(binding.vehicleId, binding)
        }
      }

      const ownerIncomeRecords = Array.from(paidOrderMap.values())
        .map((item) => {
          const binding = bindingByVehicleId.get(item.order.vehicleId)
          if (!binding) {
            return null
          }

          const revenueSharePercent = binding.revenueSharePercent ?? 0
          if (revenueSharePercent <= 0) {
            return null
          }

          const refundAmountCents = refundByOrderId.get(item.order.id) ?? 0
          const netAmountCents = Math.max(0, item.grossRevenueCents - refundAmountCents)
          const ownerIncomeCents = Math.round((netAmountCents * revenueSharePercent) / 100)
          const platformIncomeCents = netAmountCents - ownerIncomeCents
          const store = getOperatingStoreStats(storeMap, item.order)
          store.ownerIncomeCents += ownerIncomeCents

          return {
            id: `${item.order.id}:${binding.id}`,
            orderId: item.order.id,
            orderNo: item.order.orderNo,
            vehicleId: item.order.vehicleId,
            vehicleName: item.order.vehicle.name,
            licensePlate: item.order.vehicle.licensePlate ?? '',
            storeId: item.order.pickupStoreId,
            storeName: item.order.pickupStore.name,
            ownerAccountId: binding.accountId,
            ownerPhone: binding.account.phone,
            ownerNickname: binding.account.nickname,
            bindingId: binding.id,
            revenueSharePercent,
            orderAmount: centsToYuan(item.grossRevenueCents),
            refundAmount: centsToYuan(refundAmountCents),
            netAmount: centsToYuan(netAmountCents),
            ownerIncome: centsToYuan(ownerIncomeCents),
            platformIncome: centsToYuan(platformIncomeCents),
            orderStatus: item.order.status,
            settleDate: formatDate(item.order.returnTime)
          }
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .sort((left, right) => left.settleDate.localeCompare(right.settleDate) || left.orderNo.localeCompare(right.orderNo))

      const grossRevenueCents = payments.reduce((sum, payment) => sum + payment.amount, 0)
      const refundAmountCents = refunds.reduce((sum, refund) => sum + refund.amount, 0)
      const netRevenueCents = grossRevenueCents - refundAmountCents
      const ownerIncomeCents = ownerIncomeRecords.reduce((sum, item) => sum + Math.round(item.ownerIncome * 100), 0)
      const platformGrossMarginCents = netRevenueCents - ownerIncomeCents
      const stores = Array.from(storeMap.values())
        .map((store) => toOperatingStorePayload(store, storeOrderIds.get(store.storeId)?.size ?? 0))
        .sort((left, right) => right.netRevenue - left.netRevenue || left.storeName.localeCompare(right.storeName))
      const channelSettlementRecords = toSortedOperatingChannelPayloads(channelStats)
      const totalOrderCount = operatingOrders.length
      const cancelledOrderCount = operatingOrders.filter((order) => order.status === 'cancelled').length
      const incidentTypeRecords = Array.from(incidentTypeStats.values())
        .map(toOperatingIncidentTypePayload)
        .sort((left, right) => right.incidentCount - left.incidentCount || left.reportType.localeCompare(right.reportType))
      const cityRecords = buildOperatingCityRecords(Array.from(storeMap.values()), storeOrderIds)
      const taxStats = createOperatingTaxReadinessStats()
      for (const store of storeMap.values()) {
        addOperatingTaxReadinessStats(taxStats, store.taxStats)
      }
      const taxReadiness = buildOperatingTaxReadinessPayload(taxStats)

      return success({
        period: {
          from: query.from,
          to: query.to
        },
        filters: {
          cityId: query.cityId && query.cityId !== 'all' ? query.cityId : null,
          storeId: query.storeId && query.storeId !== 'all' ? query.storeId : null
        },
        summary: {
          storeCount: stores.length,
          orderCount: paidOrderMap.size,
          paymentCount: payments.length,
          refundCount: refunds.length,
          grossRevenue: centsToYuan(grossRevenueCents),
          refundAmount: centsToYuan(refundAmountCents),
          netRevenue: centsToYuan(netRevenueCents),
          ownerIncome: centsToYuan(ownerIncomeCents),
          platformGrossMargin: centsToYuan(platformGrossMarginCents),
          grossMarginRate: roundRate(platformGrossMarginCents, netRevenueCents),
          channelCount: channelSettlementRecords.length,
          totalOrderCount,
          cancelledOrderCount,
          cancellationRate: roundRate(cancelledOrderCount, totalOrderCount),
          incidentCount: incidentReports.length,
          incidentOrderCount: incidentOrderIds.size,
          incidentRate: roundRate(incidentOrderIds.size, totalOrderCount),
          accidentIncidentCount: incidentReports.filter((incident) => incident.reportType === 'accident').length,
          accidentOrderCount: accidentOrderIds.size,
          accidentRate: roundRate(accidentOrderIds.size, totalOrderCount),
          taxReadiness
        },
        cityRecords,
        stores,
        channelSettlementRecords,
        incidentTypeRecords,
        taxReadiness,
        ownerIncomeRecords
      })
    } catch (error) {
      return sendError(reply, error, 'load operating report failed')
    }
  })
}
