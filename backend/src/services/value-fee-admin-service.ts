import type { Prisma, PrismaClient } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'
import { assertValueFeeVersion, getRentalFeeConfigurationIssues, isRentalFeeConfigured, normalizeValueFeeCode, toValueFeePayload, valueFeeCreateSchema, validateValueFeeRules, valueFeeBaseSchema } from './value-fee-service.js'
import { recordValueFeeAudit } from './value-fee-admin-audit.js'
import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { richContentPlainText, type RichContentDocument } from '../lib/rich-content.js'
import { saveVehicleRichContentMedia } from './vehicle-rich-content-media.js'

export const valueFeeUpdateSchema = valueFeeBaseSchema.extend({ version: z.number().int().positive() }).superRefine(validateValueFeeRules)
type Db = PrismaClient | Prisma.TransactionClient

export async function listUnconfiguredRentalFees(db: Db) {
  const items = await db.valueFee.findMany({ where: { businessLine: 'rental', OR: [{ feeType: '' }, { excludeFromCommission: null }] }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }] })
  return items.map(item => ({ ...toValueFeePayload(item), configurationIssues: getRentalFeeConfigurationIssues(item) }))
}

async function saveFeeDescription<T>(db: PrismaClient, ownerId: string, actorId: string, archiveTitle: string, content: RichContentDocument | undefined, sessionIds: string[] | undefined, save: (tx: Prisma.TransactionClient, fields: { descriptionContent?: RichContentDocument; description?: string }) => Promise<T>) {
  if (!content) return db.$transaction(tx => save(tx, {}))
  return saveVehicleRichContentMedia({
    app: { prisma: db }, actorId, ownerType: 'value_fee', ownerId, archiveTitle, sessionIds, richContent: content,
    save: (tx, validated) => save(tx, { descriptionContent: validated, description: richContentPlainText(validated).slice(0, 1000) })
  })
}

export async function createValueFee(db: PrismaClient, input: { body: unknown; actorId: string }): Promise<ReturnType<typeof toValueFeePayload>> {
  const body = valueFeeCreateSchema.parse(input.body)
  const { descriptionContent, mediaUploadSessionIds, ...data } = body
  const id = randomUUID()
  return saveFeeDescription(db, id, input.actorId, data.name, descriptionContent, mediaUploadSessionIds, async (tx, fields) => {
    const base = normalizeValueFeeCode(data.code, data.name, data.businessLine)
    let code = base
    let suffix = 2
    while (await tx.valueFee.findUnique({ where: { code }, select: { id: true } })) code = `${base}-${suffix++}`
    const item = await tx.valueFee.create({ data: { ...data, description: data.description ?? '', ...fields, id, scope: data.scope as Prisma.InputJsonValue, code, createdById: input.actorId, updatedById: input.actorId } })
    await recordValueFeeAudit(tx, { action: 'value-fees.create', actorId: input.actorId, targetId: item.id, after: item })
    return toValueFeePayload(item)
  })
}

export async function updateValueFee(db: PrismaClient, input: { id: string; body: unknown; actorId: string }): Promise<ReturnType<typeof toValueFeePayload>> {
  const body = valueFeeUpdateSchema.parse(input.body)
  const { version, code, descriptionContent, mediaUploadSessionIds, ...data } = body
  return saveFeeDescription(db, input.id, input.actorId, data.name, descriptionContent, mediaUploadSessionIds, async (tx, fields) => {
    const current = await tx.valueFee.findUnique({ where: { id: input.id } })
    if (!current) throw createHttpError(404, '增值费用不存在')
    assertValueFeeVersion(current, version)
    const result = await tx.valueFee.updateMany({ where: { id: input.id, version }, data: { ...data, ...fields, scope: data.scope as Prisma.InputJsonValue, ...(code ? { code } : {}), version: { increment: 1 }, updatedById: input.actorId } })
    if (result.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
    const item = await tx.valueFee.findUniqueOrThrow({ where: { id: input.id } })
    await recordValueFeeAudit(tx, { action: 'value-fees.update', actorId: input.actorId, targetId: input.id, before: current, after: item })
    return toValueFeePayload(item)
  })
}

export async function disableValueFee(db: Db, input: { id: string; version: number; actorId: string; reason: string }): Promise<ReturnType<typeof toValueFeePayload>> {
  if ('$transaction' in db) return db.$transaction(tx => disableValueFee(tx, input))
  const current = await db.valueFee.findUnique({ where: { id: input.id } })
  if (!current) throw createHttpError(404, '增值费用不存在')
  assertValueFeeVersion(current, input.version)
  const result = await db.valueFee.updateMany({ where: { id: input.id, version: input.version }, data: { status: 'inactive', version: { increment: 1 }, updatedById: input.actorId } })
  if (result.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
  const item = await db.valueFee.findUniqueOrThrow({ where: { id: input.id } })
  await recordValueFeeAudit(db as Prisma.TransactionClient, { action: 'value-fees.disable', actorId: input.actorId, targetId: input.id, reason: input.reason, before: current, after: item })
  return toValueFeePayload(item)
}

export async function enableValueFee(db: Db, input: { id: string; version: number; actorId: string; reason?: string }): Promise<ReturnType<typeof toValueFeePayload>> {
  if ('$transaction' in db) return db.$transaction(tx => enableValueFee(tx, input))
  const current = await db.valueFee.findUnique({ where: { id: input.id } })
  if (!current) throw createHttpError(404, '增值费用不存在')
  if (!isRentalFeeConfigured(current)) throw createHttpError(409, '租赁费用配置不完整，补齐费用板块和分润属性后才能启用')
  assertValueFeeVersion(current, input.version)
  const result = await db.valueFee.updateMany({ where: { id: input.id, version: input.version }, data: { status: 'active', version: { increment: 1 }, updatedById: input.actorId } })
  if (result.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
  const item = await db.valueFee.findUniqueOrThrow({ where: { id: input.id } })
  await recordValueFeeAudit(db as Prisma.TransactionClient, { action: 'value-fees.enable', actorId: input.actorId, targetId: input.id, reason: input.reason ?? '重新启用增值费用', before: current, after: item })
  return toValueFeePayload(item)
}

export async function deleteValueFee(db: PrismaClient, { id, version, actorId }: { id: string; version: number; actorId: string }) {
  await db.$transaction(async tx => {
    const current = await tx.valueFee.findUnique({ where: { id } })
    if (!current) throw createHttpError(404, '增值费用不存在')
    assertValueFeeVersion(current, version)
    const removed = await tx.valueFee.deleteMany({ where: { id, version } })
    if (removed.count !== 1) throw createHttpError(409, '费用配置已更新，请刷新后重试')
    await tx.fileAssetReference.deleteMany({ where: { ownerType: 'value_fee', ownerId: id, field: 'descriptionContent' } })
    await recordValueFeeAudit(tx, { action: 'value-fees.delete', actorId, targetId: id, before: current })
  })
  return { id, deleted: true }
}
