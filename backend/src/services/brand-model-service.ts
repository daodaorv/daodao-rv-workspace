import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { insensitiveWhere } from '../lib/mysql-search.js'
import { emptyRichContent, type RichContentDocument } from '../lib/rich-content.js'
import type { Prisma } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'

export interface BrandModelInput {
  brand: string
  model: string
  vehicleType: string
  images: string[]
  seats: number
  beds: number
  fuelType: string
  transmission: string
  features: string[]
  parameters?: Record<string, unknown>
  richContent?: RichContentDocument
  dimensions?: { lengthMm?: number; widthMm?: number; heightMm?: number }
}

/** Reuse the brand model profile for vehicle specifications. Rental price remains on that profile. */
export async function resolveBrandModel(tx: Prisma.TransactionClient, input: BrandModelInput) {
  const brand = input.brand.normalize('NFKC').trim(), model = input.model.normalize('NFKC').trim()
  if (!brand || !model) throw createHttpError(400, '品牌和型号不能为空')
  // Transaction advisory lock serializes first-time creation without changing existing profiles.
  const identity = JSON.stringify([brand.toLowerCase(), model.toLowerCase()])
  await acquireTransactionLock(tx, identity)
  const matches = await tx.brandModelProfile.findMany({ where: {
    AND: [await insensitiveWhere(tx, 'BrandModelProfile', ['brand'], brand, 'equals'), await insensitiveWhere(tx, 'BrandModelProfile', ['model'], model, 'equals')], status: 'active'
  }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 2 })
  if (matches.length > 1) throw createHttpError(409, '存在多个同名品牌型号，请明确选择资料版本')
  if (matches[0]) return matches[0]
  return tx.brandModelProfile.create({ data: {
    brand, model, vehicleType: input.vehicleType, images: [...input.images],
    seats: input.seats, beds: input.beds, fuelType: input.fuelType,
    transmission: input.transmission, features: [...input.features],
    parameters: input.parameters as Prisma.InputJsonValue ?? {},
    richContent: input.richContent ?? emptyRichContent(), dimensions: input.dimensions ?? {}, status: 'active'
  } })
}

