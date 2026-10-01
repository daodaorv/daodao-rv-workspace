import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { requireActiveServiceCatalogItem } from './service-catalog.js'

type Tx = Prisma.TransactionClient

export type UnifiedServiceWorkOrderInput = {
  serviceCode: string
  sourceType: string
  sourceId: string
  sourceNo?: string | null
  vehicleId?: string | null
  storeId?: string | null
  publishedAmountCents?: number
  executorAmountCents?: number
  platformFeeCents?: number
  materialAmountCents?: number
  executorDirectoryId?: string | null
  requirementSnapshot?: Prisma.InputJsonValue
  createdById: string
  status?: string
  incidentReportId?: string | null
  executorSnapshot?: Prisma.InputJsonValue
  acceptanceSnapshot?: Prisma.InputJsonValue
}

export async function ensureUnifiedServiceWorkOrder(tx: Tx, input: UnifiedServiceWorkOrderInput) {
  const existing = await tx.serviceWorkOrder.findFirst({ where: { sourceType: input.sourceType, sourceId: input.sourceId } })
  if (existing) return existing
  const normalizedServiceCode = input.serviceCode === 'pickup' || input.serviceCode === 'return' ? 'handover' : input.serviceCode
  const catalog = await requireActiveServiceCatalogItem(tx, normalizedServiceCode)
  if (!catalog) throw new Error(`服务项目未在统一服务目录中启用：${normalizedServiceCode}`)
  const workOrderNo = `SW-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()}`
  const publishedAmountCents = input.publishedAmountCents ?? 0
  const executorAmountCents = input.executorAmountCents ?? 0
  const platformFeeCents = input.platformFeeCents ?? 0
  const materialAmountCents = input.materialAmountCents ?? 0
  try {
    return await tx.serviceWorkOrder.create({
      data: {
        id: randomUUID(), workOrderNo, serviceType: catalog.serviceCode, serviceCode: catalog.serviceCode,
        serviceCatalogVersion: catalog.version, sourceType: input.sourceType, sourceId: input.sourceId,
        sourceNo: input.sourceNo ?? null, vehicleId: input.vehicleId ?? null, storeId: input.storeId ?? null,
        publishedAmountCents, executorAmountCents, platformFeeCents, materialAmountCents,
        feeSnapshot: [], requirementSnapshot: input.requirementSnapshot ?? {}, status: input.status ?? 'published',
        executorDirectoryId: input.executorDirectoryId ?? null,
        incidentReportId: input.incidentReportId ?? null,
        executorSnapshot: input.executorSnapshot,
        acceptanceSnapshot: input.acceptanceSnapshot,
        createdById: input.createdById
      }
    })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const replay = await tx.serviceWorkOrder.findFirst({ where: { sourceType: input.sourceType, sourceId: input.sourceId } })
      if (replay) return replay
    }
    throw error
  }
}
