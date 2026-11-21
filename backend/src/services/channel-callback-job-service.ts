import { customAlphabet } from 'nanoid'
import { createBusinessHttpError } from '../lib/http-error.js'
import { Prisma, type PrismaClient } from '@prisma/client'
import { processVendorPaymentCallback } from './vendor-payment-callback-service.js'

const callbackJobNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 8)

export type ChannelCallbackJobRecordInput = {
  businessType: string
  channel: string
  channelTransactionNo: string
  signatureStatus: string
  processingStatus: string
  relatedType: string
  relatedId: string
  idempotencyKey: string
  requestPayload: Prisma.InputJsonValue
  responsePayload?: Prisma.InputJsonValue | null
  errorMessage?: string | null
  retryCount?: number
  nextRetryAt?: Date | null
  processedAt?: Date | null
}

const retryVendorSettlementInclude = {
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

function generateChannelCallbackJobNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `CCB${y}${m}${d}${callbackJobNoAlphabet()}`
}

export function getNextRetryAt(retryCount: number) {
  const delayMinutes = Math.min(Math.max(retryCount, 1) * 5, 60)
  return new Date(Date.now() + delayMinutes * 60 * 1000)
}

export async function upsertChannelCallbackJob(
  tx: Prisma.TransactionClient,
  input: ChannelCallbackJobRecordInput
) {
  const existing = await tx.channelCallbackJob.findUnique({
    where: { idempotencyKey: input.idempotencyKey }
  })

  if (existing) {
    return tx.channelCallbackJob.update({
      where: { id: existing.id },
      data: {
        businessType: input.businessType,
        channel: input.channel,
        channelTransactionNo: input.channelTransactionNo,
        signatureStatus: input.signatureStatus,
        processingStatus: input.processingStatus,
        relatedType: input.relatedType,
        relatedId: input.relatedId,
        requestPayload: input.requestPayload,
        responsePayload: input.responsePayload === undefined ? undefined : input.responsePayload === null ? Prisma.JsonNull : input.responsePayload,
        errorMessage: input.errorMessage ?? null,
        retryCount: input.retryCount ?? existing.retryCount,
        nextRetryAt: input.nextRetryAt ?? null,
        processedAt: input.processedAt ?? null
      }
    })
  }

  return tx.channelCallbackJob.create({
    data: {
      jobNo: generateChannelCallbackJobNo(),
      businessType: input.businessType,
      channel: input.channel,
      channelTransactionNo: input.channelTransactionNo,
      signatureStatus: input.signatureStatus,
      processingStatus: input.processingStatus,
      relatedType: input.relatedType,
      relatedId: input.relatedId,
      idempotencyKey: input.idempotencyKey,
      requestPayload: input.requestPayload,
      responsePayload: input.responsePayload === undefined ? undefined : input.responsePayload === null ? Prisma.JsonNull : input.responsePayload,
      errorMessage: input.errorMessage ?? null,
      retryCount: input.retryCount ?? 0,
      nextRetryAt: input.nextRetryAt ?? null,
      processedAt: input.processedAt ?? null
    }
  })
}

export async function recordInitialVendorPaymentFailure(prisma: PrismaClient, input: ChannelCallbackJobRecordInput) {
  const { businessType, channel, channelTransactionNo, relatedType, relatedId, idempotencyKey, requestPayload } = input
  const failure = {
    signatureStatus: 'verified',
    processingStatus: 'retry_scheduled',
    requestPayload,
    errorMessage: input.errorMessage,
    retryCount: input.retryCount,
    nextRetryAt: input.nextRetryAt
  }
  const inserted = await prisma.channelCallbackJob.createMany({
    data: { jobNo: generateChannelCallbackJobNo(), businessType, channel, channelTransactionNo, relatedType, relatedId, idempotencyKey, ...failure },
    skipDuplicates: true
  })
  if (!inserted.count) {
    await prisma.channelCallbackJob.updateMany({
      where: { idempotencyKey, relatedId, processingStatus: 'failed', signatureStatus: { not: 'verified' } },
      data: failure
    })
  }
}

function createServiceError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

export async function retryChannelCallbackJob(
  prisma: PrismaClient,
  input: {
    jobId: string
    operatorId: string
  }
) {
  const job = await prisma.channelCallbackJob.findUnique({
    where: { id: input.jobId }
  })
  if (!job) {
    throw createServiceError(404, 'channel callback job not found')
  }
  if (job.businessType !== 'vendor_payment') {
    throw createServiceError(409, 'channel callback job type is not retryable')
  }
  if (job.signatureStatus !== 'verified') {
    throw createServiceError(409, '渠道回调尚未通过验签，无法重试')
  }
  if (!['retry_scheduled', 'failed'].includes(job.processingStatus)) {
    throw createServiceError(409, 'channel callback job is not pending retry')
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const requestPayload = job.requestPayload as Record<string, unknown>
      const result = await processVendorPaymentCallback(tx, {
        settlementId: job.relatedId,
        operatorId: input.operatorId,
        channel: job.channel,
        channelTransactionNo: job.channelTransactionNo,
        paidAmount: Number(requestPayload.paidAmount),
        paymentMethod: String(requestPayload.paymentMethod),
        paymentReferenceNo: String(requestPayload.paymentReferenceNo),
        paymentProofAttachments: Array.isArray(requestPayload.paymentProofAttachments)
          ? requestPayload.paymentProofAttachments.filter((item): item is string => typeof item === 'string')
          : [],
        paymentRemark: typeof requestPayload.paymentRemark === 'string' ? requestPayload.paymentRemark : undefined,
        callbackPayload: requestPayload as Prisma.InputJsonValue
      }, retryVendorSettlementInclude)

      const updatedJob = await tx.channelCallbackJob.update({
        where: { id: job.id },
        data: {
          processingStatus: 'processed',
          signatureStatus: 'verified',
          responsePayload: {
            settlementId: result.settlement.id,
            status: result.settlement.status,
            idempotentReplay: result.idempotentReplay
          } as Prisma.InputJsonValue,
          errorMessage: null,
          nextRetryAt: null,
          processedAt: new Date()
        }
      })

      return {
        settlement: result.settlement,
        job: updatedJob,
        idempotentReplay: result.idempotentReplay
      }
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : '渠道回调重试失败'
    const retryCount = job.retryCount + 1
    // The posting transaction has rolled back. Persist retry metadata separately,
    // without overwriting a newer attempt or an already processed callback.
    await prisma.channelCallbackJob.updateMany({
      where: { id: job.id, processingStatus: job.processingStatus, retryCount: job.retryCount },
      data: {
        processingStatus: 'retry_scheduled',
        retryCount,
        nextRetryAt: getNextRetryAt(retryCount),
        errorMessage: message
      }
    })
    throw error
  }
}
