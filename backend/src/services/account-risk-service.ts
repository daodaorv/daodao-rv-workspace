import type { PrismaClient } from '@prisma/client'

type AccountOrderRiskGate =
  | {
      allowed: true
      riskLevel: string
      riskTags: string[]
      driverLicenseStatus?: string
    }
  | {
      allowed: false
      statusCode: 403 | 404
      message: string
      riskLevel?: string
      riskTags?: string[]
      driverLicenseStatus?: string
    }

type AccountOrderRiskOptions = {
  blockRejectedDriverLicense?: boolean
}

function normalizeRiskTags(value: unknown) {
  if (!Array.isArray(value)) {
    return []
  }

  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
    )
  )
}

export async function evaluateAccountOrderCreationRisk(
  prisma: PrismaClient,
  accountId: string,
  options: AccountOrderRiskOptions = {}
): Promise<AccountOrderRiskGate> {
  const account = await prisma.account.findUnique({
    where: { id: accountId },
    select: {
      status: true,
      riskLevel: true,
      riskTags: true,
      driverLicense: {
        select: {
          status: true
        }
      }
    }
  })

  if (!account) {
    return {
      allowed: false,
      statusCode: 404,
      message: '账号不存在'
    }
  }

  const riskLevel = account.riskLevel || 'normal'
  const riskTags = normalizeRiskTags(account.riskTags)
  const driverLicenseStatus = account.driverLicense?.status ?? 'missing'

  if (account.status !== 'active') {
    return {
      allowed: false,
      statusCode: 403,
      message: '账号当前不可下单，请联系客服处理',
      riskLevel,
      riskTags,
      driverLicenseStatus
    }
  }

  if (riskLevel === 'blocked') {
    return {
      allowed: false,
      statusCode: 403,
      message: '账号已被限制下单，请联系客服处理',
      riskLevel,
      riskTags,
      driverLicenseStatus
    }
  }

  if (options.blockRejectedDriverLicense && driverLicenseStatus === 'rejected') {
    return {
      allowed: false,
      statusCode: 403,
      message: '驾驶证审核未通过，请更新驾驶证资料后再下单',
      riskLevel,
      riskTags,
      driverLicenseStatus
    }
  }

  return {
    allowed: true,
    riskLevel,
    riskTags,
    driverLicenseStatus
  }
}
