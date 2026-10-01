import type { Prisma, PrismaClient } from '@prisma/client'

export const quoteStatuses = ['draft', 'pending_review', 'approved', 'rejected', 'inactive'] as const
export type QuoteStatus = typeof quoteStatuses[number]

export function quoteIsCurrentlyUsable(quote: { status: string; validFrom: Date | null; validTo: Date | null }, at = new Date()) {
  return quote.status === 'approved' && (!quote.validFrom || quote.validFrom <= at) && (!quote.validTo || quote.validTo >= at)
}

export async function findUsablePartnerServiceQuote(
  db: PrismaClient | Prisma.TransactionClient,
  input: { partnerId: string; serviceCatalogItemId: string; storeId: string; at?: Date }
) {
  const quotes = await db.cooperationPartnerServiceQuote.findMany({
    where: { partnerId: input.partnerId, serviceCatalogItemId: input.serviceCatalogItemId, status: 'approved', OR: [{ validFrom: null }, { validFrom: { lte: input.at ?? new Date() } }], AND: [{ OR: [{ validTo: null }, { validTo: { gte: input.at ?? new Date() } }] }] },
    orderBy: [{ version: 'desc' }, { updatedAt: 'desc' }]
  })
  return quotes.find(quote => quote.storeScopeMode === 'all_stores' || (Array.isArray(quote.storeIdsSnapshot) && (quote.storeIdsSnapshot as unknown[]).map(String).includes(input.storeId))) ?? null
}

export function quoteSnapshot(quote: { id: string; version: number; priceCents: number; pricingUnit: string; storeScopeMode: string; storeIdsSnapshot: Prisma.JsonValue; validFrom: Date | null; validTo: Date | null }) {
  return { id: quote.id, version: quote.version, priceCents: quote.priceCents, pricingUnit: quote.pricingUnit, storeScopeMode: quote.storeScopeMode, storeIdsSnapshot: quote.storeIdsSnapshot, validFrom: quote.validFrom?.toISOString() ?? null, validTo: quote.validTo?.toISOString() ?? null }
}
