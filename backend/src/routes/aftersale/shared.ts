import type { FastifyInstance } from "fastify";
import { createBusinessHttpError } from '../../lib/http-error.js'
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { centsToYuan, createHttpError, toIsoString } from ".././admin-helpers.js";

export const productionChannelCallbackFields = {
  timestamp: z.string().trim().min(1).max(80),
  nonce: z.string().trim().min(1).max(120),
  signature: z.string().trim().min(1).max(256)
}

export const renewalInclude = {
  order: {
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  }
} satisfies Prisma.OrderExtensionRequestInclude

export const incidentInclude = {
  order: {
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  },
  followUpTask: true,
  serviceWorkOrders: { select: { id: true, workOrderNo: true, serviceCode: true, status: true, sourceNo: true } },
  operationRecord: true
} satisfies Prisma.OrderIncidentReportInclude

export const incidentExpenseInclude = {
  incident: true,
  operationRecord: true,
  order: {
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  },
  account: {
    select: {
      id: true,
      nickname: true,
      phone: true
    }
  },
  reviewer: {
    select: {
      id: true,
      nickname: true,
      phone: true
    }
  }
} satisfies Prisma.OrderIncidentExpenseReviewInclude

export const incidentVendorSettlementInclude = {
  expense: true,
  incident: true,
  operationRecord: true,
  order: {
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      vehicle: true,
      pickupStore: true,
      returnStore: true
    }
  },
  account: {
    select: {
      id: true,
      nickname: true,
      phone: true
    }
  },
  operator: {
    select: {
      id: true,
      nickname: true,
      phone: true
    }
  }
} satisfies Prisma.OrderIncidentVendorSettlementLedgerInclude

export type RenewalWithRelations = Prisma.OrderExtensionRequestGetPayload<{
  include: typeof renewalInclude
}>

export type IncidentWithRelations = Prisma.OrderIncidentReportGetPayload<{
  include: typeof incidentInclude
}>

export type ChannelCallbackStatusPayload = {
  jobId: string
  processingStatus: string
  signatureStatus: string
  retryCount: number
  maxRetryCount: number
  nextRetryAt: string | null
  errorMessage: string | null
  channel: string
  channelTransactionNo: string
  idempotentReplay: boolean
}

export function parseOptionalDate(value?: string | null, fieldName = 'dueAt') {
  if (!value) {
    return null
  }

  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) {
    throw createHttpError(400, `${fieldName} is invalid`)
  }

  return date
}

export function yuanToCents(value: number) {
  return Math.round(value * 100)
}

export function normalizeJsonArray(value: unknown) {
  return Array.isArray(value) ? value : []
}

export function normalizeStringArray(value: string[] | undefined) {
  return value?.map((item) => item.trim()).filter(Boolean)
}

export function toProductionCallbackPayload(input: Record<string, unknown>) {
  return input as Prisma.InputJsonValue
}

export function createRouteError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

export function toOperationRecordPayload(record: IncidentWithRelations['operationRecord']) {
  if (!record) {
    return null
  }

  return {
    id: record.id,
    vehicleId: record.vehicleId,
    recordType: record.recordType,
    title: record.title,
    status: record.status,
    occurredAt: record.occurredAt.toISOString(),
    cost: centsToYuan(record.costCents),
    mileage: record.mileage,
    handlerName: record.handlerName,
    description: record.description,
    attachments: normalizeJsonArray(record.attachments),
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString()
  }
}

export function toOrderSummary(order: RenewalWithRelations['order'] | IncidentWithRelations['order']) {
  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    pickupTime: order.pickupTime.toISOString(),
    returnTime: order.returnTime.toISOString(),
    actualAmount: centsToYuan(order.actualAmount)
  }
}

export function toCustomerSummary(order: RenewalWithRelations['order'] | IncidentWithRelations['order']) {
  return {
    id: order.account.id,
    nickname: order.account.nickname,
    phone: order.account.phone
  }
}

export function toVehicleSummary(order: RenewalWithRelations['order'] | IncidentWithRelations['order']) {
  return {
    id: order.vehicle.id,
    name: order.vehicle.name,
    brand: order.vehicle.brand,
    model: order.vehicle.model,
    status: order.vehicle.status
  }
}

export function toStoreSummary(store: RenewalWithRelations['order']['pickupStore']) {
  return {
    id: store.id,
    name: store.name,
    cityId: store.cityId,
    address: store.address
  }
}

export function toChannelCallbackStatusPayload(
  job: Pick<
    Prisma.ChannelCallbackJobGetPayload<Record<string, never>>,
    | 'id'
    | 'processingStatus'
    | 'signatureStatus'
    | 'retryCount'
    | 'maxRetryCount'
    | 'nextRetryAt'
    | 'errorMessage'
    | 'channel'
    | 'channelTransactionNo'
  >
): ChannelCallbackStatusPayload {
  return {
    jobId: job.id,
    processingStatus: job.processingStatus,
    signatureStatus: job.signatureStatus,
    retryCount: job.retryCount,
    maxRetryCount: job.maxRetryCount,
    nextRetryAt: toIsoString(job.nextRetryAt),
    errorMessage: job.errorMessage ?? null,
    channel: job.channel,
    channelTransactionNo: job.channelTransactionNo,
    idempotentReplay: false
  }
}

export async function buildLatestChannelCallbackMap(
  app: FastifyInstance,
  relatedType: string,
  relatedIds: string[]
) {
  const uniqueIds = [...new Set(relatedIds.filter(Boolean))]
  const map = new Map<string, ChannelCallbackStatusPayload>()

  if (uniqueIds.length === 0) {
    return map
  }

  const jobs = await app.prisma.channelCallbackJob.findMany({
    where: {
      relatedType,
      relatedId: {
        in: uniqueIds
      }
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
  })

  for (const job of jobs) {
    if (map.has(job.relatedId)) {
      continue
    }
    map.set(job.relatedId, toChannelCallbackStatusPayload(job))
  }

  return map
}

export async function findIncidentOrThrow(app: FastifyInstance, id: string) {
  const incident = await app.prisma.orderIncidentReport.findUnique({
    where: { id },
    include: incidentInclude
  })

  if (!incident) {
    throw createHttpError(404, 'incident not found')
  }

  return incident
}

export async function findIncidentExpenseOrThrow(app: FastifyInstance, id: string) {
  const expense = await app.prisma.orderIncidentExpenseReview.findUnique({
    where: { id },
    include: incidentExpenseInclude
  })

  if (!expense) {
    throw createHttpError(404, 'incident expense review not found')
  }

  return expense
}


