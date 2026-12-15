import { cooperationPhoneRequired, hasMainlandMobile } from '../lib/business-phone.js'
import type { Prisma, PrismaClient } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'

export const partnerSelfPermissions = ['commission.earnings.self', 'cooperation.inquiries.self', 'cooperation.vehicles.self'] as const

// Resolve from live database state on every request; JWT claims cannot revive a binding.
export async function findActiveCooperationPartner(db: PrismaClient, accountId: string) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') return null
  return findActivePartnerBinding(db, accountId)
}

export async function findActivePartnerBinding(db: Prisma.TransactionClient, accountId: string, rejectUnboundPhone = false) {
  const binding = await db.cooperationPartnerAccountBinding.findUnique({
    where: { accountId },
    include: { account: { select: { status: true, phone: true } }, partner: { include: { stores: { select: { storeId: true } } } } }
  })
  if (rejectUnboundPhone) {
    const account = binding?.account ?? await db.account.findUnique({ where: { id: accountId }, select: { status: true, phone: true } })
    if (account?.status === 'active' && !hasMainlandMobile(account.phone)) {
      throw createBusinessHttpError(403, cooperationPhoneRequired)
    }
  }
  if (!binding) return null
  if (binding.status !== 'active' || binding.account.status !== 'active' || binding.partner.status !== 'active') {
    return null
  }
  return hasMainlandMobile(binding.account.phone) ? binding.partner : null
}

export async function requireActiveCooperationPartner(db: PrismaClient, accountId: string) {
  if (process.env.COOPERATION_MANAGEMENT_ENABLED !== 'true') throw createBusinessHttpError(503, '合作业务尚未完成上线验收')
  const partner = await findActivePartnerBinding(db, accountId, true)
  if (!partner) throw createBusinessHttpError(403, '当前账号未绑定有效合作方')
  return partner
}
