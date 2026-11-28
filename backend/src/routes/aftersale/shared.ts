import type { FastifyInstance } from "fastify";
import { createBusinessHttpError } from '../../lib/http-error.js'
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { centsToYuan, createHttpError, toIsoString } from ".././admin-helpers.js";
import { matchesMediaObjectKey } from '../../lib/media-key.js'
import { resolveOssConfig } from '../../services/oss-config-service.js'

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

/**
 * Resolve newly uploaded aftersale assets and bind them to the owning record.
 * After-sale material is always private OSS media; accepting URLs here would
 * bypass the ownership and authorization checks on private reads.
 */
export async function bindAftersalePrivateAssets(
  tx: Prisma.TransactionClient,
  assetIds: readonly string[] | undefined,
  ownerType: string,
  ownerId: string,
  field: string,
  purpose: 'evidence' | 'attachment' | 'invoice' | 'settlement' | 'transfer-proof' = 'attachment'
) {
  const ids = [...new Set((assetIds ?? []).map(item => item.trim()).filter(Boolean))]
  if (!ids.length) return []
  const pathPrefix = tx.systemConfig ? (await resolveOssConfig(tx as any)).pathPrefix : ''
  const objectPrefix = [pathPrefix, 'private', 'aftersale'].filter(Boolean).join('/') + '/'
  const entityIdPattern = /^[^/\\]+$/u
  const assets = await tx.fileAsset.findMany({
    where: {
      id: { in: ids },
      storageProvider: 'oss',
      objectKey: { startsWith: objectPrefix }
    },
    select: { id: true, objectKey: true }
  })
  const valid = assets.filter((asset: { id: string; objectKey: string | null }) => entityIdPattern.test(ownerId) && matchesMediaObjectKey(asset.objectKey, {
    domain: 'aftersale', entityId: ownerId, purpose: purpose as 'evidence' | 'attachment' | 'invoice' | 'settlement' | 'transfer-proof', visibility: 'private'
  }, pathPrefix))
  if (valid.length !== ids.length) {
    throw createBusinessHttpError(400, '售后媒体资产无效，必须使用已上传的私有 OSS 资产')
  }
  await tx.fileAssetReference.createMany({
    data: ids.map((assetId, sort) => ({ assetId, ownerType, ownerId, field, purpose, sort, visibility: 'private' })),
    skipDuplicates: true
  })
  return ids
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

export async function findIncidentOrThrow(app: FastifyInstance, id: string, scope: Prisma.OrderIncidentReportWhereInput = {}) {
  const incident = await app.prisma.orderIncidentReport.findFirst({
    where: { ...scope, id },
    include: incidentInclude
  })

  if (!incident) {
    throw createHttpError(404, '找不到该异常记录')
  }

  return incident
}

export async function findIncidentExpenseOrThrow(app: FastifyInstance, id: string, scope: Prisma.OrderIncidentExpenseReviewWhereInput = {}) {
  const expense = await app.prisma.orderIncidentExpenseReview.findFirst({
    where: { ...scope, id },
    include: incidentExpenseInclude
  })

  if (!expense) {
    throw createHttpError(404, '找不到该费用记录')
  }

  return expense
}
