import type { Prisma, PrismaClient } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'

export const partnerSelfPermissions = ['commission.earnings.self', 'cooperation.inquiries.self', 'cooperation.vehicles.self'] as const

// Resolve from live database state on every request; JWT claims cannot revive a binding.
export async function findActiveCooperationPartner(db: PrismaClient, accountId: string) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') return null
  return findActivePartnerBinding(db, accountId)
}

export async function findActivePartnerBinding(db: Prisma.TransactionClient, accountId: string) {
  const binding = await db.cooperationPartnerAccountBinding.findUnique({
    where: { accountId },
    include: { account: { select: { status: true } }, partner: { include: { stores: { select: { storeId: true } } } } }
  })
  if (!binding) return null
  if (binding.status !== 'active' || binding.account.status !== 'active' || binding.partner.status !== 'active') {
    return null
  }
  return binding.partner
}

export async function requireActiveCooperationPartner(db: PrismaClient, accountId: string) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createBusinessHttpError(503, '合作业务尚未完成上线验收')
  const partner = await findActiveCooperationPartner(db, accountId)
  if (!partner) throw createBusinessHttpError(403, '当前账号未绑定有效合作方')
  return partner
}
