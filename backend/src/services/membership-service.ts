import type {
  Account,
  MembershipBenefit,
  MembershipPackage,
  MembershipPackageBenefit,
  PrismaClient
} from '@prisma/client'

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

export type MembershipAccountState = Pick<
  Account,
  'id' | 'memberTagName' | 'memberStartedAt' | 'memberEndsAt' | 'memberAutoRenew' | 'memberPackageId'
>

function addMonths(base: Date, months: number) {
  const next = new Date(base)
  next.setMonth(next.getMonth() + months)
  return next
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
    value: benefit.value ?? undefined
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
  const where = {
    ...(options?.status === 'active' ? { active: true } : {}),
    ...(options?.status === 'inactive' ? { active: false } : {}),
    ...(options?.type ? { type: options.type } : {}),
    ...(options?.keyword
      ? {
          OR: [
            { id: { contains: options.keyword } },
            { name: { contains: options.keyword } },
            { description: { contains: options.keyword } },
            { value: { contains: options.keyword } }
          ]
        }
      : {})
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
  const where = {
    ...(options?.status === 'active' ? { active: true } : {}),
    ...(options?.status === 'inactive' ? { active: false } : {}),
    ...(options?.keyword
      ? {
          OR: [
            { id: { contains: options.keyword } },
            { name: { contains: options.keyword } },
            { autoRenewDescription: { contains: options.keyword } }
          ]
        }
      : {})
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
