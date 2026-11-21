import type {
  Account,
  MembershipBenefit,
  MembershipEntitlement,
  MembershipEntitlementEvent,
  MembershipPackage,
  MembershipPackageBenefit,
  PrismaClient
} from '@prisma/client'
import { Prisma } from '@prisma/client'
import { createBusinessHttpError } from '../lib/http-error.js'
import { administerMembershipEntitlement, getMembershipEntitlementTypeMetadata, restoreMembershipEntitlement, releaseMembershipEntitlement } from './membership-entitlement-service.js'

type MembershipBenefitRecord = MembershipBenefit & {
  _count?: {
    packageBenefits?: number
  }
}

type MembershipPackageRecord = MembershipPackage & {
  packageBenefits?: Array<
    MembershipPackageBenefit & {
      benefit: MembershipBenefit
    }
  >
  _count?: {
    packageBenefits?: number
  }
}

type MembershipEntitlementRecord = MembershipEntitlement & {
  benefit: MembershipBenefit
  package?: MembershipPackage | null
  events: MembershipEntitlementEvent[]
}

export type MembershipAccountState = Pick<
  Account,
  'id' | 'memberTagName' | 'memberStartedAt' | 'memberEndsAt' | 'memberAutoRenew' | 'memberPackageId'
>

function addMonths(base: Date, months: number) {
  const next = new Date(base)
  next.setMonth(next.getMonth() + months)
  return next
}

function addDays(base: Date, days: number) {
  const next = new Date(base)
  next.setDate(next.getDate() + days)
  return next
}

function createMembershipLedgerError(statusCode: number, message: string) {
  return createBusinessHttpError(statusCode, message)
}

function toIsoString(value?: Date | null) {
  return value ? value.toISOString() : null
}

function normalizeGrantQuantity(value: number | null | undefined) {
  return Number.isInteger(value) && Number(value) > 0 ? Number(value) : 1
}

function sortPackageBenefits(
  packageBenefits: Array<
    MembershipPackageBenefit & {
      benefit: MembershipBenefit
    }
  >
) {
  return [...packageBenefits].sort((left, right) => left.sort - right.sort || left.benefit.sort - right.benefit.sort)
}

function mapBenefitPayload(benefit: MembershipBenefit) {
  return {
    id: benefit.id,
    name: benefit.name,
    description: benefit.description,
    icon: benefit.icon,
    type: benefit.type,
    value: benefit.value ?? undefined,
    grantQuantity: benefit.grantQuantity,
    validityDays: benefit.validityDays ?? undefined
  }
}

function mapAdminBenefitPayload(benefit: MembershipBenefitRecord) {
  return {
    ...mapBenefitPayload(benefit),
    active: benefit.active,
    sort: benefit.sort,
    packageCount: benefit._count?.packageBenefits ?? 0,
    createdAt: benefit.createdAt.toISOString(),
    updatedAt: benefit.updatedAt.toISOString()
  }
}

function mapPackageBenefits(
  packageBenefits: Array<
    MembershipPackageBenefit & {
      benefit: MembershipBenefit
    }
  >
) {
  return sortPackageBenefits(packageBenefits)
    .filter((item) => item.benefit.active)
    .map((item) => mapBenefitPayload(item.benefit))
}

function mapPackagePayload(membershipPackage: MembershipPackageRecord) {
  const packageBenefits = Array.isArray(membershipPackage.packageBenefits) ? membershipPackage.packageBenefits : []

  return {
    id: membershipPackage.id,
    name: membershipPackage.name,
    price: membershipPackage.price,
    originalPrice: membershipPackage.originalPrice,
    duration: membershipPackage.durationMonths,
    durationMonths: membershipPackage.durationMonths,
    isRecommended: membershipPackage.isRecommended,
    benefits: mapPackageBenefits(packageBenefits),
    autoRenewEnabled: membershipPackage.autoRenewEnabled,
    autoRenewDescription: membershipPackage.autoRenewDescription,
    active: membershipPackage.active,
    sort: membershipPackage.sort
  }
}

function mapAdminPackagePayload(membershipPackage: MembershipPackageRecord) {
  const packageBenefits = Array.isArray(membershipPackage.packageBenefits) ? membershipPackage.packageBenefits : []

  return {
    id: membershipPackage.id,
    name: membershipPackage.name,
    price: membershipPackage.price,
    originalPrice: membershipPackage.originalPrice,
    durationMonths: membershipPackage.durationMonths,
    isRecommended: membershipPackage.isRecommended,
    active: membershipPackage.active,
    autoRenewEnabled: membershipPackage.autoRenewEnabled,
    autoRenewDescription: membershipPackage.autoRenewDescription,
    sort: membershipPackage.sort,
    benefitCount: packageBenefits.length,
    benefits: mapPackageBenefits(packageBenefits),
    createdAt: membershipPackage.createdAt.toISOString(),
    updatedAt: membershipPackage.updatedAt.toISOString()
  }
}

function mapEntitlementEventPayload(event: MembershipEntitlementEvent) {
  return {
    id: event.id,
    action: event.action,
    quantity: event.quantity ?? null,
    beforeRemaining: event.beforeRemaining ?? null,
    afterRemaining: event.afterRemaining ?? null,
    reason: event.reason,
    operatorId: event.operatorId ?? null,
    businessType: event.businessType ?? null,
    businessId: event.businessId ?? null,
    idempotencyKey: event.idempotencyKey ?? null,
    expectedVersion: event.expectedVersion ?? null,
    createdAt: event.createdAt.toISOString()
  }
}

function mapEntitlementPayload(entitlement: MembershipEntitlementRecord) {
  return {
    id: entitlement.id,
    accountId: entitlement.accountId,
    benefitId: entitlement.benefitId,
    benefitName: entitlement.benefit.name,
    benefitDescription: entitlement.benefit.description,
    benefitType: entitlement.benefit.type,
    benefitValue: entitlement.benefit.value ?? undefined,
    benefitIcon: entitlement.benefit.icon,
    sourcePackageId: entitlement.packageId ?? null,
    sourcePackageName: entitlement.package?.name ?? null,
    sourceType: entitlement.sourceType,
    sourceId: entitlement.sourceId ?? null,
    reason: entitlement.reason,
    status: entitlement.status,
    totalQuantity: entitlement.totalQuantity,
    remainingQuantity: entitlement.remainingQuantity,
    usedQuantity: entitlement.usedQuantity,
    reservedQuantity: entitlement.reservedQuantity,
    version: entitlement.version,
    typeMetadata: getMembershipEntitlementTypeMetadata(entitlement.benefit.type),
    validFrom: entitlement.validFrom.toISOString(),
    expiresAt: toIsoString(entitlement.expiresAt),
    issuedAt: entitlement.issuedAt.toISOString(),
    createdAt: entitlement.createdAt.toISOString(),
    updatedAt: entitlement.updatedAt.toISOString(),
    events: entitlement.events.map(mapEntitlementEventPayload)
  }
}

function buildMembershipInfo(
  account: MembershipAccountState,
  membershipPackage: MembershipPackageRecord | null
) {
  const now = new Date()
  const startDate = account.memberStartedAt ?? now
  const endDate = account.memberEndsAt ?? addMonths(now, 12)
  const active = Boolean(account.memberTagName && endDate.getTime() > now.getTime())
  const benefits = membershipPackage ? mapPackageBenefits(membershipPackage.packageBenefits ?? []) : []

  return {
    id: `${account.id}-membership`,
    userId: account.id,
    tagName: active ? account.memberTagName ?? 'PLUS会员' : '普通会员',
    startDate: startDate.toISOString(),
    endDate: endDate.toISOString(),
    autoRenew: active ? account.memberAutoRenew : false,
    status: active ? 'ACTIVE' : 'EXPIRED',
    benefits
  }
}

async function includeMembershipEntitlementPayload(prisma: PrismaClient, entitlementId: string) {
  return prisma.membershipEntitlement.findUnique({
    where: { id: entitlementId },
    include: {
      benefit: true,
      package: true,
      events: {
        orderBy: { createdAt: 'desc' }
      }
    }
  })
}

export async function getPublicMembershipBenefits(prisma: PrismaClient) {
  const benefits = await prisma.membershipBenefit.findMany({
    where: { active: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      _count: {
        select: {
          packageBenefits: true
        }
      }
    }
  })

  return benefits.map(mapBenefitPayload)
}

export async function getAdminMembershipBenefits(prisma: PrismaClient, options?: { status?: string; type?: string; keyword?: string }) {
  const keywordMatches = options?.keyword
    ? await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM MembershipBenefit
        WHERE LOWER(id) LIKE LOWER(${`%${options.keyword}%`}) OR LOWER(name) LIKE LOWER(${`%${options.keyword}%`})
          OR LOWER(description) LIKE LOWER(${`%${options.keyword}%`}) OR LOWER(value) LIKE LOWER(${`%${options.keyword}%`})
      `)
    : null
  const where = {
    ...(options?.status === 'active' ? { active: true } : {}),
    ...(options?.status === 'inactive' ? { active: false } : {}),
    ...(options?.type ? { type: options.type } : {}),
    ...(keywordMatches ? { id: { in: keywordMatches.map(row => row.id) } } : {})
  }

  const benefits = await prisma.membershipBenefit.findMany({
    where,
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      _count: {
        select: {
          packageBenefits: true
        }
      }
    }
  })

  return benefits.map(mapAdminBenefitPayload)
}

export async function getPublicMembershipPackages(prisma: PrismaClient) {
  const packages = await prisma.membershipPackage.findMany({
    where: { active: true },
    orderBy: [{ isRecommended: 'desc' }, { sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      packageBenefits: {
        include: {
          benefit: true
        }
      }
    }
  })

  return packages.map(mapPackagePayload)
}

export async function getAdminMembershipPackages(
  prisma: PrismaClient,
  options?: { status?: string; keyword?: string }
) {
  const keywordMatches = options?.keyword
    ? await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
        SELECT id FROM MembershipPackage
        WHERE LOWER(id) LIKE LOWER(${`%${options.keyword}%`}) OR LOWER(name) LIKE LOWER(${`%${options.keyword}%`})
          OR LOWER(autoRenewDescription) LIKE LOWER(${`%${options.keyword}%`})
      `)
    : null
  const where = {
    ...(options?.status === 'active' ? { active: true } : {}),
    ...(options?.status === 'inactive' ? { active: false } : {}),
    ...(keywordMatches ? { id: { in: keywordMatches.map(row => row.id) } } : {})
  }

  const packages = await prisma.membershipPackage.findMany({
    where,
    orderBy: [{ isRecommended: 'desc' }, { sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      packageBenefits: {
        include: {
          benefit: true
        }
      }
    }
  })

  return packages.map(mapAdminPackagePayload)
}

export async function findMembershipPackageById(prisma: PrismaClient, packageId: string) {
  return prisma.membershipPackage.findUnique({
    where: { id: packageId },
    include: {
      packageBenefits: {
        include: {
          benefit: true
        }
      }
    }
  })
}

export async function findPublicMembershipPackageById(prisma: PrismaClient, packageId: string) {
  const membershipPackage = await findMembershipPackageById(prisma, packageId)
  if (!membershipPackage) {
    return null
  }

  return membershipPackage.active ? membershipPackage : null
}

export async function findDefaultMembershipPackage(prisma: PrismaClient) {
  const recommended = await prisma.membershipPackage.findFirst({
    where: {
      active: true,
      isRecommended: true
    },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      packageBenefits: {
        include: {
          benefit: true
        }
      }
    }
  })

  if (recommended) {
    return recommended
  }

  return prisma.membershipPackage.findFirst({
    where: { active: true },
    orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    include: {
      packageBenefits: {
        include: {
          benefit: true
        }
      }
    }
  })
}

export async function issueMembershipEntitlementsForPackage(
  prisma: PrismaClient | Prisma.TransactionClient,
  input: {
    accountId: string
    membershipPackage: MembershipPackageRecord
    sourceType: string
    sourceId: string
    reason: string
    validFrom: Date
  }
) {
  const packageBenefits = sortPackageBenefits(input.membershipPackage.packageBenefits ?? []).filter((item) => item.benefit.active)
  const created = []

  for (const packageBenefit of packageBenefits) {
    const quantity = normalizeGrantQuantity(packageBenefit.benefit.grantQuantity)
    const expiresAt = packageBenefit.benefit.validityDays
      ? addDays(input.validFrom, packageBenefit.benefit.validityDays)
      : addMonths(input.validFrom, input.membershipPackage.durationMonths)

    const entitlement = await prisma.membershipEntitlement.create({
      data: {
        accountId: input.accountId,
        benefitId: packageBenefit.benefitId,
        packageId: input.membershipPackage.id,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        reason: input.reason,
        status: 'active',
        totalQuantity: quantity,
        remainingQuantity: quantity,
        usedQuantity: 0,
        validFrom: input.validFrom,
        expiresAt,
        issuedAt: input.validFrom,
        events: {
          create: {
            action: 'issue',
            quantity,
            beforeRemaining: 0,
            afterRemaining: quantity,
            reason: input.reason,
            metadata: {
              sourceType: input.sourceType,
              sourceId: input.sourceId,
              sourcePackageId: input.membershipPackage.id
            }
          }
        }
      }
    })
    created.push(entitlement)
  }

  return created
}

export async function grantMembershipForAdmin(
  prisma: PrismaClient,
  input: { accountId: string; packageId: string; reason: string; idempotencyKey: string; operatorId: string }
) {
  return prisma.$transaction(async tx => {
    const account = await tx.account.findUnique({ where: { id: input.accountId } })
    if (!account) throw createMembershipLedgerError(404, '会员账号不存在')
    const membershipPackage = await tx.membershipPackage.findUnique({ where: { id: input.packageId }, include: { packageBenefits: { include: { benefit: true } } } })
    if (!membershipPackage) throw createMembershipLedgerError(404, '会员套餐不存在')
    const existing = await tx.membershipEntitlement.findFirst({ where: { accountId: input.accountId, sourceType: 'admin_manual', sourceId: input.idempotencyKey } })
    if (existing) return { account, membershipPackage, entitlements: await tx.membershipEntitlement.findMany({ where: { accountId: input.accountId, sourceType: 'admin_manual', sourceId: input.idempotencyKey } }) }
    const validFrom = new Date()
    const memberEndsAt = addMonths(validFrom, membershipPackage.durationMonths)
    const updatedAccount = await tx.account.update({ where: { id: input.accountId }, data: { memberPackageId: membershipPackage.id, memberStartedAt: validFrom, memberEndsAt, memberAutoRenew: false, memberTagName: membershipPackage.name } })
    const entitlements = await issueMembershipEntitlementsForPackage(tx, { accountId: input.accountId, membershipPackage, sourceType: 'admin_manual', sourceId: input.idempotencyKey, reason: input.reason, validFrom })
    return { account: updatedAccount, membershipPackage, entitlements }
  })
}

export async function expireActiveMembershipEntitlements(prisma: PrismaClient, accountId: string) {
  const now = new Date()
  const expiredEntitlements = await prisma.membershipEntitlement.findMany({
    where: {
      accountId,
      status: 'active',
      expiresAt: {
        lt: now
      }
    },
    select: {
      id: true,
      remainingQuantity: true
    }
  })

  for (const entitlement of expiredEntitlements) {
    await administerMembershipEntitlement(prisma, entitlement.id, 'expire', { reason: '权益已过期' })
  }
}

export async function getAdminMembershipUserEntitlements(prisma: PrismaClient, keyword: string) {
  const normalizedKeyword = keyword.trim()
  if (!normalizedKeyword) {
    throw createMembershipLedgerError(400, 'keyword is required')
  }

  const nicknameMatches = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT id FROM Account WHERE LOWER(nickname) LIKE LOWER(${`%${normalizedKeyword}%`})
  `)

  const account = await prisma.account.findFirst({
    where: {
      OR: [
        { id: normalizedKeyword },
        { phone: normalizedKeyword },
        { id: { in: nicknameMatches.map(row => row.id) } }
      ]
    },
    select: {
      id: true,
      phone: true,
      nickname: true,
      avatarAsset: { select: { url: true } },
      status: true,
      memberTagName: true,
      memberStartedAt: true,
      memberEndsAt: true,
      memberAutoRenew: true,
      memberPackageId: true,
      memberPackage: {
        include: {
          packageBenefits: {
            include: {
              benefit: true
            }
          }
        }
      }
    }
  })

  if (!account) {
    return null
  }

  await expireActiveMembershipEntitlements(prisma, account.id)

  const entitlements = await prisma.membershipEntitlement.findMany({
    where: { accountId: account.id },
    orderBy: [{ issuedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
    include: {
      benefit: true,
      package: true,
      events: {
        orderBy: { createdAt: 'desc' }
      }
    }
  })
  const membershipInfo = buildMembershipInfo(account, account.memberPackage)

  return {
    account: {
      id: account.id,
      phone: account.phone,
      nickname: account.nickname,
      avatar: account.avatarAsset?.url ?? '',
      status: account.status
    },
    membership: {
      ...membershipInfo,
      packageId: account.memberPackageId ?? account.memberPackage?.id ?? null,
      packageName: account.memberPackage?.name ?? null
    },
    entitlements: entitlements.map(mapEntitlementPayload)
  }
}

/** User details must resolve the path account exactly, never via the operational keyword search. */
export async function getAdminUserMembershipSummary(
  prisma: PrismaClient,
  accountId: string,
  input: { eventPage: number; eventPageSize: number }
) {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    include: { avatarAsset: { select: { url: true } }, memberPackage: { include: { packageBenefits: { include: { benefit: true } } } } }
  })
  if (!account) return null
  const pagination = (total: number) => ({ current: input.eventPage, pageSize: input.eventPageSize, total,
    pages: total === 0 ? 0 : Math.ceil(total / input.eventPageSize) })
  const accountPayload = { id: account.id, phone: account.phone, nickname: account.nickname,
    avatar: account.avatarAsset?.url ?? '', status: account.status }
  const emptySummary = { activeCount: 0, expiringCount: 0, expiredCount: 0, frozenCount: 0, reservedCount: 0, abnormalCount: 0 }
  if (!account.memberTagName && !account.memberPackageId) {
    return { account: accountPayload, membership: null, summary: emptySummary, entitlements: [], recentEvents: [], eventsPagination: pagination(0) }
  }
  await expireActiveMembershipEntitlements(prisma, account.id)
  const eventOrder = [{ createdAt: 'desc' as const }, { id: 'asc' as const }]
  const [entitlements, events, eventTotal] = await Promise.all([
    prisma.membershipEntitlement.findMany({
      where: { accountId: account.id },
      orderBy: [{ issuedAt: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }],
      include: { benefit: true, package: true, events: { orderBy: eventOrder, take: 20 } }
    }),
    prisma.membershipEntitlementEvent.findMany({
      where: { entitlement: { accountId: account.id } }, orderBy: eventOrder,
      skip: (input.eventPage - 1) * input.eventPageSize, take: input.eventPageSize,
      include: { entitlement: { select: { benefitId: true, benefit: { select: { name: true, type: true } } } } }
    }),
    prisma.membershipEntitlementEvent.count({ where: { entitlement: { accountId: account.id } } })
  ])
  const summary = { ...emptySummary }
  const now = Date.now()
  const expiringBefore = now + 7 * 24 * 60 * 60 * 1000
  const knownStatuses = new Set(['active', 'reserved', 'consumed', 'frozen', 'revoked', 'expired'])
  for (const row of entitlements) {
    const expired = row.status === 'expired' || (row.expiresAt !== null && row.expiresAt.getTime() <= now)
    const available = ['active', 'reserved'].includes(row.status) && !expired && row.validFrom.getTime() <= now && row.remainingQuantity > 0
    if (available) summary.activeCount += 1
    if (available && row.expiresAt && row.expiresAt.getTime() <= expiringBefore) summary.expiringCount += 1
    if (expired) summary.expiredCount += 1
    if (row.status === 'frozen' || row.status === 'reserved') summary.frozenCount += 1
    if (row.status === 'reserved') summary.reservedCount += 1
    if (!knownStatuses.has(row.status) || row.remainingQuantity < 0 || row.reservedQuantity < 0 || row.usedQuantity < 0 ||
      row.remainingQuantity + row.reservedQuantity + row.usedQuantity > row.totalQuantity) summary.abnormalCount += 1
  }
  return {
    account: accountPayload,
    membership: { ...buildMembershipInfo(account, account.memberPackage), packageId: account.memberPackageId,
      packageName: account.memberPackage?.name ?? null },
    summary,
    entitlements: entitlements.map(mapEntitlementPayload),
    recentEvents: events.map(event => ({ ...mapEntitlementEventPayload(event), entitlementId: event.entitlementId,
      benefitId: event.entitlement.benefitId, benefitName: event.entitlement.benefit.name, benefitType: event.entitlement.benefit.type })),
    eventsPagination: pagination(eventTotal)
  }
}

export async function consumeMembershipEntitlement(
  prisma: PrismaClient,
  entitlementId: string,
  input: { quantity: number; reason: string; operatorId: string; accountId?: string; expectedVersion?: number; idempotencyKey?: string }
) {
  const entitlement = await administerMembershipEntitlement(prisma, entitlementId, 'manual_consume', input)
  if (!entitlement) return null
  const updated = await includeMembershipEntitlementPayload(prisma, entitlementId)
  return updated ? mapEntitlementPayload(updated) : null
}

export async function restoreMembershipEntitlementForRentalCancellation(
  prisma: Prisma.TransactionClient,
  input: { entitlementId: string; accountId: string; quantity: number; reason: string; operatorId: string; orderId: string; state?: 'reserved' | 'consumed' }
) {
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0) throw createMembershipLedgerError(400, '会员权益返还数量无效')
  const entitlement = await prisma.membershipEntitlement.findUnique({ where: { id: input.entitlementId } })
  if (!entitlement || entitlement.accountId !== input.accountId || entitlement.status === 'revoked') throw createMembershipLedgerError(409, '会员权益不可返还')
  const operation = input.state === 'reserved' ? releaseMembershipEntitlement : restoreMembershipEntitlement
  await operation(prisma, {
    entitlementId: input.entitlementId,
    quantity: input.quantity,
    accountId: entitlement.accountId,
    businessType: 'rental_order',
    businessId: input.orderId,
    idempotencyKey: `rental:${input.orderId}:restore:${input.entitlementId}`,
    expectedVersion: entitlement.version,
    operatorId: input.operatorId,
    reason: input.reason
  })
  return 1
}

export async function freezeMembershipEntitlement(
  prisma: PrismaClient,
  entitlementId: string,
  input: { reason: string; operatorId: string; accountId?: string; expectedVersion?: number; idempotencyKey?: string }
) {
  const entitlement = await administerMembershipEntitlement(prisma, entitlementId, 'freeze', input)
  if (!entitlement) return null
  const updated = await includeMembershipEntitlementPayload(prisma, entitlementId)
  return updated ? mapEntitlementPayload(updated) : null
}

export async function revokeMembershipEntitlement(
  prisma: PrismaClient,
  entitlementId: string,
  input: { reason: string; operatorId: string; accountId?: string; expectedVersion?: number; idempotencyKey?: string }
) {
  const entitlement = await administerMembershipEntitlement(prisma, entitlementId, 'revoke', input)
  if (!entitlement) return null
  const updated = await includeMembershipEntitlementPayload(prisma, entitlementId)
  return updated ? mapEntitlementPayload(updated) : null
}

export function toPublicMembershipPackagePayload(membershipPackage: MembershipPackageRecord) {
  return mapPackagePayload(membershipPackage)
}

export function toAdminMembershipPackagePayload(membershipPackage: MembershipPackageRecord) {
  return mapAdminPackagePayload(membershipPackage)
}

export function toPublicMembershipBenefitPayload(benefit: MembershipBenefit) {
  return mapBenefitPayload(benefit)
}

export function toAdminMembershipBenefitPayload(benefit: MembershipBenefitRecord) {
  return mapAdminBenefitPayload(benefit)
}

export function createMembershipInfoPayload(
  account: MembershipAccountState,
  membershipPackage: MembershipPackageRecord | null
) {
  return buildMembershipInfo(account, membershipPackage)
}
export const MEMBERSHIP_ORDER_STATUS_TEXT: Record<string, string> = {
  pending: '待支付',
  paid: '已支付',
  active: '已生效',
  refunded: '已退款',
  closed: '已关闭'
}

export const MEMBERSHIP_REFUND_STATUS_TEXT: Record<string, string> = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝'
}

type AdminMembershipAccountSummaryRow = {
  id: string
  phone: string
  nickname: string
  avatar: string | null
  status: string
}

type AdminMembershipPackageSummaryRow = {
  id: string
  name: string
  durationMonths: number
}

type AdminMembershipOrderRow = {
  id: string
  orderNo: string
  accountId: string
  packageId: string
  orderType: string
  paymentMethod: string
  amount: number
  autoRenew: boolean
  status: string
  statusText: string
  paidAt: Date | null
  activatedAt: Date | null
  refundedAt: Date | null
  source: string
  createdAt: Date
  updatedAt: Date
  accountIdValue: string
  accountPhone: string
  accountNickname: string
  accountAvatar: string | null
  accountStatus: string
  packageName: string
  packageDurationMonths: number
}

type AdminMembershipRefundRow = {
  id: string
  refundNo: string
  orderId: string
  orderNo: string
  accountId: string
  amount: number
  reason: string
  status: string
  statusText: string
  reviewRemark: string | null
  reviewedAt: Date | null
  reviewedById: string | null
  createdAt: Date
  updatedAt: Date
  orderPackageId: string
  orderPackageName: string
  orderPaymentMethod: string
  accountPhone: string
  accountNickname: string
  reviewerPhone: string | null
  reviewerNickname: string | null
}

type AdminMembershipGrowthLedgerRow = {
  id: string
  accountId: string
  eventType: string
  sourceType: string
  sourceId: string | null
  points: number
  balanceAfter: number
  reason: string
  operatorId: string | null
  createdAt: Date
  updatedAt: Date
  accountPhone: string
  accountNickname: string
  operatorPhone: string | null
  operatorNickname: string | null
}

type AdminMembershipOrderListOptions = {
  status?: string
  orderType?: string
  keyword?: string
  page: number
  pageSize: number
}

type AdminMembershipRefundListOptions = {
  status?: string
  keyword?: string
  page: number
  pageSize: number
}

type AdminMembershipGrowthLedgerListOptions = {
  accountId?: string
  eventType?: string
  keyword?: string
  page: number
  pageSize: number
}

function membershipStatusText(status: string) {
  return MEMBERSHIP_ORDER_STATUS_TEXT[status] ?? status
}

function membershipRefundStatusText(status: string) {
  return MEMBERSHIP_REFUND_STATUS_TEXT[status] ?? status
}

function buildMembershipListPagination(input: { page: number; pageSize: number; total: number }) {
  return {
    current: input.page,
    pageSize: input.pageSize,
    total: input.total,
    pages: input.total === 0 ? 0 : Math.ceil(input.total / input.pageSize)
  }
}

function getMembershipOrderTypeText(orderType: string) {
  return orderType === 'renew' ? '会员续费' : '会员购买'
}

function toAdminMembershipAccountSummary(row: AdminMembershipAccountSummaryRow) {
  return {
    id: row.id,
    phone: row.phone,
    nickname: row.nickname,
    avatar: row.avatar,
    status: row.status
  }
}

function toAdminMembershipPackageSummary(row: AdminMembershipPackageSummaryRow) {
  return {
    id: row.id,
    name: row.name,
    durationMonths: row.durationMonths
  }
}

function toAdminMembershipOrderPayload(row: AdminMembershipOrderRow) {
  return {
    id: row.id,
    orderNo: row.orderNo,
    accountId: row.accountId,
    packageId: row.packageId,
    orderType: row.orderType,
    orderTypeText: getMembershipOrderTypeText(row.orderType),
    paymentMethod: row.paymentMethod,
    amount: row.amount,
    autoRenew: Boolean(row.autoRenew),
    status: row.status,
    statusText: row.statusText || membershipStatusText(row.status),
    paidAt: toIsoString(row.paidAt),
    activatedAt: toIsoString(row.activatedAt),
    refundedAt: toIsoString(row.refundedAt),
    source: row.source,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    account: toAdminMembershipAccountSummary({
      id: row.accountIdValue,
      phone: row.accountPhone,
      nickname: row.accountNickname,
      avatar: row.accountAvatar,
      status: row.accountStatus
    }),
    package: toAdminMembershipPackageSummary({
      id: row.packageId,
      name: row.packageName,
      durationMonths: row.packageDurationMonths
    })
  }
}

function toAdminMembershipRefundPayload(row: AdminMembershipRefundRow) {
  return {
    id: row.id,
    refundNo: row.refundNo,
    orderId: row.orderId,
    orderNo: row.orderNo,
    accountId: row.accountId,
    amount: row.amount,
    reason: row.reason,
    status: row.status,
    statusText: row.statusText || membershipRefundStatusText(row.status),
    reviewRemark: row.reviewRemark,
    reviewedAt: toIsoString(row.reviewedAt),
    reviewedById: row.reviewedById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    order: {
      id: row.orderId,
      orderNo: row.orderNo,
      packageId: row.orderPackageId,
      packageName: row.orderPackageName,
      paymentMethod: row.orderPaymentMethod
    },
    account: {
      id: row.accountId,
      phone: row.accountPhone,
      nickname: row.accountNickname
    },
    reviewer: row.reviewedById
      ? {
          id: row.reviewedById,
          phone: row.reviewerPhone,
          nickname: row.reviewerNickname
        }
      : null
  }
}

function toAdminMembershipGrowthLedgerPayload(row: AdminMembershipGrowthLedgerRow) {
  return {
    id: row.id,
    accountId: row.accountId,
    eventType: row.eventType,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    points: row.points,
    balanceAfter: row.balanceAfter,
    reason: row.reason,
    operatorId: row.operatorId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    account: {
      id: row.accountId,
      phone: row.accountPhone,
      nickname: row.accountNickname
    },
    operator: row.operatorId
      ? {
          id: row.operatorId,
          phone: row.operatorPhone,
          nickname: row.operatorNickname
        }
      : null
  }
}

function buildOrderListWhere(options: AdminMembershipOrderListOptions) {
  const where: string[] = []
  const values: unknown[] = []

  if (options.status) {
    values.push(options.status)
    where.push(`o.\`status\` = ?`)
  }
  if (options.orderType) {
    values.push(options.orderType)
    where.push(`o.\`orderType\` = ?`)
  }
  const keyword = options.keyword?.trim()
  if (keyword) {
    values.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`)
    where.push(`(LOWER(o.\`orderNo\`) LIKE LOWER(?) OR LOWER(a.\`phone\`) LIKE LOWER(?) OR LOWER(a.\`nickname\`) LIKE LOWER(?))`)
  }

  return {
    clause: where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
    values
  }
}

function buildRefundListWhere(options: AdminMembershipRefundListOptions) {
  const where: string[] = []
  const values: unknown[] = []

  if (options.status) {
    values.push(options.status)
    where.push(`r.\`status\` = ?`)
  }
  const keyword = options.keyword?.trim()
  if (keyword) {
    values.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`)
    where.push(`(LOWER(r.\`refundNo\`) LIKE LOWER(?) OR LOWER(r.\`orderNo\`) LIKE LOWER(?) OR LOWER(a.\`phone\`) LIKE LOWER(?) OR LOWER(a.\`nickname\`) LIKE LOWER(?))`)
  }

  return {
    clause: where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
    values
  }
}

function buildGrowthLedgerWhere(options: AdminMembershipGrowthLedgerListOptions) {
  const where: string[] = []
  const values: unknown[] = []

  if (options.accountId) {
    values.push(options.accountId)
    where.push(`g.\`accountId\` = ?`)
  }
  if (options.eventType) {
    values.push(options.eventType)
    where.push(`g.\`eventType\` = ?`)
  }
  const keyword = options.keyword?.trim()
  if (keyword) {
    values.push(`%${keyword}%`, `%${keyword}%`, `%${keyword}%`, `%${keyword}%`)
    where.push(`(LOWER(a.\`phone\`) LIKE LOWER(?) OR LOWER(a.\`nickname\`) LIKE LOWER(?) OR LOWER(g.\`reason\`) LIKE LOWER(?) OR LOWER(COALESCE(g.\`sourceId\`, '')) LIKE LOWER(?))`)
  }

  return {
    clause: where.length > 0 ? `WHERE ${where.join(' AND ')}` : '',
    values
  }
}

async function findMembershipOrderByNo(prisma: PrismaClient, orderNo: string) {
  const rows = await prisma.$queryRawUnsafe<AdminMembershipOrderRow[]>(
    "SELECT o.*, a.`id` AS `accountIdValue`, a.`phone` AS `accountPhone`, a.`nickname` AS `accountNickname`, avatarAsset.`url` AS `accountAvatar`, a.`status` AS `accountStatus`, p.`name` AS `packageName`, p.`durationMonths` AS `packageDurationMonths`\n     FROM `MembershipOrder` o\n     JOIN `Account` a ON a.`id` = o.`accountId`\n     LEFT JOIN `FileAsset` avatarAsset ON avatarAsset.`id` = a.`avatarAssetId`\n     JOIN `MembershipPackage` p ON p.`id` = o.`packageId`\n     WHERE o.`orderNo` = ?\n     LIMIT 1", orderNo
  )
  return rows[0] ?? null
}

async function findMembershipRefundById(prisma: PrismaClient, refundId: string) {
  const rows = await prisma.$queryRawUnsafe<AdminMembershipRefundRow[]>(
    "SELECT r.*, o.`packageId` AS `orderPackageId`, p.`name` AS `orderPackageName`, o.`paymentMethod` AS `orderPaymentMethod`, a.`phone` AS `accountPhone`, a.`nickname` AS `accountNickname`, reviewer.`phone` AS `reviewerPhone`, reviewer.`nickname` AS `reviewerNickname`\n     FROM `MembershipRefund` r\n     JOIN `MembershipOrder` o ON o.`id` = r.`orderId`\n     JOIN `MembershipPackage` p ON p.`id` = o.`packageId`\n     JOIN `Account` a ON a.`id` = r.`accountId`\n     LEFT JOIN `Account` reviewer ON reviewer.`id` = r.`reviewedById`\n     WHERE r.`id` = ?\n     LIMIT 1", refundId
  )
  return rows[0] ?? null
}

export async function recordMembershipOrder(
  prisma: PrismaClient,
  input: {
    orderId: string
    orderNo: string
    accountId: string
    packageId: string
    orderType: 'purchase' | 'renew'
    paymentMethod: string
    amount: number
    autoRenew: boolean
    activated: boolean
    occurredAt: Date
  }
) {
  const status = input.activated ? 'active' : 'pending'
  await prisma.$executeRaw`
    INSERT INTO \`MembershipOrder\` (\`id\`, \`orderNo\`, \`accountId\`, \`packageId\`, \`orderType\`, \`paymentMethod\`, \`amount\`, \`autoRenew\`, \`status\`, \`statusText\`, \`paidAt\`, \`activatedAt\`, \`source\`, \`createdAt\`, \`updatedAt\`)
    VALUES (${input.orderId}, ${input.orderNo}, ${input.accountId}, ${input.packageId}, ${input.orderType}, ${input.paymentMethod}, ${input.amount}, ${input.autoRenew}, ${status}, ${membershipStatusText(status)}, ${input.activated ? input.occurredAt : null}, ${input.activated ? input.occurredAt : null}, 'miniprogram', ${input.occurredAt}, ${input.occurredAt})
    ON DUPLICATE KEY UPDATE \`orderNo\` = \`orderNo\`
  `
}

export async function listAdminMembershipOrders(prisma: PrismaClient, options: AdminMembershipOrderListOptions) {
  const where = buildOrderListWhere(options)
  const offset = (options.page - 1) * options.pageSize
  const totalRows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
    `SELECT COUNT(*) AS count
     FROM \`MembershipOrder\` o
     JOIN \`Account\` a ON a.\`id\` = o.\`accountId\`
     JOIN \`MembershipPackage\` p ON p.\`id\` = o.\`packageId\`
     ${where.clause}`,
    ...where.values
  )
  const rows = await prisma.$queryRawUnsafe<AdminMembershipOrderRow[]>(
    `SELECT o.*, a.\`id\` AS \`accountIdValue\`, a.\`phone\` AS \`accountPhone\`, a.\`nickname\` AS \`accountNickname\`, avatarAsset.\`url\` AS \`accountAvatar\`, a.\`status\` AS \`accountStatus\`, p.\`name\` AS \`packageName\`, p.\`durationMonths\` AS \`packageDurationMonths\`
     FROM \`MembershipOrder\` o
     JOIN \`Account\` a ON a.\`id\` = o.\`accountId\`
     LEFT JOIN \`FileAsset\` avatarAsset ON avatarAsset.\`id\` = a.\`avatarAssetId\`
     JOIN \`MembershipPackage\` p ON p.\`id\` = o.\`packageId\`
     ${where.clause}
     ORDER BY o.\`createdAt\` DESC, o.\`id\` ASC
     LIMIT ? OFFSET ?`,
    ...where.values,
    options.pageSize,
    offset
  )
  const total = Number(totalRows[0]?.count ?? 0)

  return {
    orders: rows.map(toAdminMembershipOrderPayload),
    pagination: buildMembershipListPagination({ page: options.page, pageSize: options.pageSize, total })
  }
}

export async function createAdminMembershipRefund(
  prisma: PrismaClient,
  input: { orderNo: string; amount: number; reason: string; refundNo: string }
) {
  const order = await findMembershipOrderByNo(prisma, input.orderNo)
  if (!order) {
    throw createMembershipLedgerError(404, '会员订单不存在')
  }
  if (!['paid', 'active'].includes(order.status)) {
    throw createMembershipLedgerError(409, '当前会员订单状态不支持退款')
  }
  if (input.amount > order.amount) {
    throw createMembershipLedgerError(409, '退款金额不能超过会员订单实付金额')
  }

  const createdId = `membership_refund_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  await prisma.$executeRaw`
    INSERT INTO \`MembershipRefund\` (\`id\`, \`refundNo\`, \`orderId\`, \`orderNo\`, \`accountId\`, \`amount\`, \`reason\`, \`status\`, \`statusText\`, \`createdAt\`, \`updatedAt\`)
    VALUES (${createdId}, ${input.refundNo}, ${order.id}, ${order.orderNo}, ${order.accountId}, ${input.amount}, ${input.reason}, 'pending', ${membershipRefundStatusText('pending')}, NOW(3), NOW(3))
  `
  const refund = await findMembershipRefundById(prisma, createdId)
  if (!refund) {
    throw createMembershipLedgerError(500, '会员退款申请创建失败')
  }
  return toAdminMembershipRefundPayload(refund)
}

export async function listAdminMembershipRefunds(prisma: PrismaClient, options: AdminMembershipRefundListOptions) {
  const where = buildRefundListWhere(options)
  const offset = (options.page - 1) * options.pageSize
  const totalRows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
    `SELECT COUNT(*) AS count
     FROM \`MembershipRefund\` r
     JOIN \`MembershipOrder\` o ON o.\`id\` = r.\`orderId\`
     JOIN \`MembershipPackage\` p ON p.\`id\` = o.\`packageId\`
     JOIN \`Account\` a ON a.\`id\` = r.\`accountId\`
     ${where.clause}`,
    ...where.values
  )
  const rows = await prisma.$queryRawUnsafe<AdminMembershipRefundRow[]>(
    `SELECT r.*, o.\`packageId\` AS \`orderPackageId\`, p.\`name\` AS \`orderPackageName\`, o.\`paymentMethod\` AS \`orderPaymentMethod\`, a.\`phone\` AS \`accountPhone\`, a.\`nickname\` AS \`accountNickname\`, reviewer.\`phone\` AS \`reviewerPhone\`, reviewer.\`nickname\` AS \`reviewerNickname\`
     FROM \`MembershipRefund\` r
     JOIN \`MembershipOrder\` o ON o.\`id\` = r.\`orderId\`
     JOIN \`MembershipPackage\` p ON p.\`id\` = o.\`packageId\`
     JOIN \`Account\` a ON a.\`id\` = r.\`accountId\`
     LEFT JOIN \`Account\` reviewer ON reviewer.\`id\` = r.\`reviewedById\`
     ${where.clause}
     ORDER BY r.\`createdAt\` DESC, r.\`id\` ASC
     LIMIT ? OFFSET ?`,
    ...where.values,
    options.pageSize,
    offset
  )
  const total = Number(totalRows[0]?.count ?? 0)

  return {
    refunds: rows.map(toAdminMembershipRefundPayload),
    pagination: buildMembershipListPagination({ page: options.page, pageSize: options.pageSize, total })
  }
}

export async function reviewAdminMembershipRefund(
  prisma: PrismaClient,
  input: { refundId: string; action: 'approve' | 'reject'; remark?: string | null; reviewerId: string }
) {
  const existing = await findMembershipRefundById(prisma, input.refundId)
  if (!existing) {
    throw createMembershipLedgerError(404, '会员退款申请不存在')
  }
  if (existing.status !== 'pending') {
    throw createMembershipLedgerError(409, '会员退款申请已审核，不能重复处理')
  }

  const status = input.action === 'approve' ? 'approved' : 'rejected'
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      UPDATE \`MembershipRefund\`
      SET \`status\` = ${status}, \`statusText\` = ${membershipRefundStatusText(status)}, \`reviewRemark\` = ${input.remark ?? null}, \`reviewedAt\` = NOW(3), \`reviewedById\` = ${input.reviewerId}, \`updatedAt\` = NOW(3)
      WHERE \`id\` = ${input.refundId}
    `

    if (input.action === 'approve') {
      await tx.$executeRaw`
        UPDATE \`MembershipOrder\`
        SET \`status\` = 'refunded', \`statusText\` = ${membershipStatusText('refunded')}, \`refundedAt\` = NOW(3), \`updatedAt\` = NOW(3)
        WHERE \`id\` = ${existing.orderId}
      `
    }
  })

  const updated = await findMembershipRefundById(prisma, input.refundId)
  if (!updated) {
    throw createMembershipLedgerError(500, '会员退款审核失败')
  }
  return toAdminMembershipRefundPayload(updated)
}

export async function listAdminMembershipGrowthLedgers(
  prisma: PrismaClient,
  options: AdminMembershipGrowthLedgerListOptions
) {
  const where = buildGrowthLedgerWhere(options)
  const offset = (options.page - 1) * options.pageSize
  const totalRows = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(
    `SELECT COUNT(*) AS count
     FROM \`MembershipGrowthLedger\` g
     JOIN \`Account\` a ON a.\`id\` = g.\`accountId\`
     ${where.clause}`,
    ...where.values
  )
  const rows = await prisma.$queryRawUnsafe<AdminMembershipGrowthLedgerRow[]>(
    `SELECT g.*, a.\`phone\` AS \`accountPhone\`, a.\`nickname\` AS \`accountNickname\`, operator.\`phone\` AS \`operatorPhone\`, operator.\`nickname\` AS \`operatorNickname\`
     FROM \`MembershipGrowthLedger\` g
     JOIN \`Account\` a ON a.\`id\` = g.\`accountId\`
     LEFT JOIN \`Account\` operator ON operator.\`id\` = g.\`operatorId\`
     ${where.clause}
     ORDER BY g.\`createdAt\` DESC, g.\`id\` ASC
     LIMIT ? OFFSET ?`,
    ...where.values,
    options.pageSize,
    offset
  )
  const total = Number(totalRows[0]?.count ?? 0)

  return {
    ledgers: rows.map(toAdminMembershipGrowthLedgerPayload),
    pagination: buildMembershipListPagination({ page: options.page, pageSize: options.pageSize, total })
  }
}

export async function adjustAdminMembershipGrowth(
  prisma: PrismaClient,
  input: { accountId: string; points: number; reason: string; operatorId: string; sourceId?: string | null }
) {
  const account = await prisma.account.findUnique({
    where: { id: input.accountId },
    select: { id: true }
  })
  if (!account) {
    throw createMembershipLedgerError(404, '会员账号不存在')
  }

  const lastRows = await prisma.$queryRaw<Array<{ balanceAfter: number }>>`
    SELECT \`balanceAfter\`
    FROM \`MembershipGrowthLedger\`
    WHERE \`accountId\` = ${input.accountId}
    ORDER BY \`createdAt\` DESC, \`id\` DESC
    LIMIT 1
  `
  const balanceAfter = Number(lastRows[0]?.balanceAfter ?? 0) + input.points
  if (balanceAfter < 0) {
    throw createMembershipLedgerError(409, '成长值余额不足，不能调整为负数')
  }

  const createdId = `membership_growth_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  await prisma.$executeRaw`
    INSERT INTO \`MembershipGrowthLedger\` (\`id\`, \`accountId\`, \`eventType\`, \`sourceType\`, \`sourceId\`, \`points\`, \`balanceAfter\`, \`reason\`, \`operatorId\`, \`createdAt\`, \`updatedAt\`)
    VALUES (${createdId}, ${input.accountId}, 'manual_adjust', 'admin_adjustment', ${input.sourceId ?? null}, ${input.points}, ${balanceAfter}, ${input.reason}, ${input.operatorId}, NOW(3), NOW(3))
  `
  const rows = await prisma.$queryRawUnsafe<AdminMembershipGrowthLedgerRow[]>(
    "SELECT g.*, a.`phone` AS `accountPhone`, a.`nickname` AS `accountNickname`, operator.`phone` AS `operatorPhone`, operator.`nickname` AS `operatorNickname`\n     FROM `MembershipGrowthLedger` g\n     JOIN `Account` a ON a.`id` = g.`accountId`\n     LEFT JOIN `Account` operator ON operator.`id` = g.`operatorId`\n     WHERE g.`id` = ?\n     LIMIT 1", createdId
  )
  const row = rows[0]
  if (!row) {
    throw createMembershipLedgerError(500, '成长值调整失败')
  }

  return toAdminMembershipGrowthLedgerPayload(row)
}
