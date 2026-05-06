import { customAlphabet } from 'nanoid'
import type {
  CrowdfundingModel,
  CrowdfundingProject,
  CrowdfundingSubscription,
  Prisma
} from '@prisma/client'
import { centsToYuan, yuanToCents } from './hosting-service.js'

const projectNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const subscriptionNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const projectStatusTextMap: Record<string, string> = {
  pending: '待审核',
  funding: '募集中',
  success: '募集完成',
  rejected: '已驳回'
}

type CrowdfundingProjectRecord = CrowdfundingProject & {
  model?: Pick<CrowdfundingModel, 'id' | 'name' | 'brand' | 'thumbnail'> | null
  initiator?: {
    id: string
    nickname: string
    avatar: string
  } | null
  subscriptions?: Array<
    Pick<CrowdfundingSubscription, 'id' | 'shareCount' | 'amount' | 'accountId' | 'createdAt'>
  >
}

type CrowdfundingSubscriptionRecord = CrowdfundingSubscription & {
  project: CrowdfundingProject & {
    model: Pick<CrowdfundingModel, 'id' | 'name' | 'brand' | 'thumbnail'>
  }
}

function roundNumber(value: number, digits = 2) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function generateProjectNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `CFP${y}${m}${d}${projectNoAlphabet()}`
}

function generateSubscriptionNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `CFS${y}${m}${d}${subscriptionNoAlphabet()}`
}

function pickStringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function pickObject(value: unknown) {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function getStatusText(status: string) {
  return projectStatusTextMap[status] ?? status
}

function calculateProgress(soldShares: number, totalShares: number) {
  if (totalShares <= 0) {
    return 0
  }

  return Math.min(100, Math.round((soldShares / totalShares) * 100))
}

function calculateRemainingShares(soldShares: number, totalShares: number) {
  return Math.max(0, totalShares - soldShares)
}

function calculateDays(start: Date, end: Date) {
  const diff = end.getTime() - start.getTime()
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)))
}

export function toCrowdfundingModelSummaryPayload(
  model: CrowdfundingModel & {
    _count?: {
      projects?: number
    }
  }
) {
  return {
    id: model.id,
    name: model.name,
    brand: model.brand,
    thumbnail: model.thumbnail,
    images: pickStringArray(model.images),
    purchasePrice: centsToYuan(model.purchasePrice),
    suggestedShares: model.suggestedShares,
    suggestedPricePerShare: centsToYuan(model.suggestedPricePerShare),
    estimatedMonthlyIncome: centsToYuan(model.estimatedMonthlyIncome),
    estimatedAnnualReturn: roundNumber(model.estimatedAnnualReturn),
    description: model.description,
    specifications: pickObject(model.specifications),
    isRecommended: model.isRecommended,
    projectCount: model._count?.projects ?? 0
  }
}

export function toCrowdfundingModelDetailPayload(
  model: CrowdfundingModel & {
    _count?: {
      projects?: number
    }
  }
) {
  return {
    ...toCrowdfundingModelSummaryPayload(model),
    projectCount: model._count?.projects ?? 0
  }
}

export function toCrowdfundingProjectPayload(
  project: CrowdfundingProjectRecord,
  currentAccountId?: string
) {
  const totalShares = project.totalShares
  const soldShares = project.soldShares
  const mySubscriptions = Array.isArray(project.subscriptions)
    ? project.subscriptions.filter((item) => !currentAccountId || item.accountId === currentAccountId)
    : []
  const myShares = mySubscriptions.reduce((sum, item) => sum + item.shareCount, 0)
  const progress = calculateProgress(soldShares, totalShares)
  const remainingShares = calculateRemainingShares(soldShares, totalShares)

  return {
    id: project.id,
    projectNo: project.projectNo,
    title: project.title,
    description: project.description,
    images: pickStringArray(project.images),
    totalShares,
    pricePerShare: centsToYuan(project.pricePerShare),
    targetAmount: centsToYuan(project.targetAmount),
    soldShares,
    remainingShares,
    progress,
    participantCount: project.participantCount,
    estimatedMonthlyIncome: centsToYuan(project.estimatedMonthlyIncome),
    estimatedAnnualReturn: roundNumber(project.estimatedAnnualReturn),
    durationDays: project.durationDays,
    status: project.status,
    statusText: getStatusText(project.status),
    reviewRemark: project.reviewRemark,
    startTime: project.startTime?.toISOString() ?? null,
    endTime: project.endTime?.toISOString() ?? null,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
    contactName: project.contactName,
    contactPhone: project.contactPhone,
    initiator: project.initiator
      ? {
          id: project.initiator.id,
          name: project.initiator.nickname,
          avatar: project.initiator.avatar
        }
      : null,
    model: project.model
      ? {
          id: project.model.id,
          name: project.model.name,
          brand: project.model.brand,
          thumbnail: project.model.thumbnail
        }
      : null,
    myShares,
    myInvestment: centsToYuan(mySubscriptions.reduce((sum, item) => sum + item.amount, 0)),
    myIncome: 0,
    isParticipated: myShares > 0
  }
}

export function toCrowdfundingSubscriptionPayload(subscription: CrowdfundingSubscription) {
  return {
    id: subscription.id,
    subscriptionNo: subscription.subscriptionNo,
    projectId: subscription.projectId,
    shareCount: subscription.shareCount,
    amount: centsToYuan(subscription.amount),
    contactName: subscription.contactName,
    contactPhone: subscription.contactPhone,
    remark: subscription.remark,
    createdAt: subscription.createdAt.toISOString()
  }
}

export function buildCrowdfundingSharePayload(subscriptions: CrowdfundingSubscriptionRecord[]) {
  const grouped = new Map<
    string,
    {
      id: string
      projectId: string
      shares: number
      amount: number
      firstCreatedAt: Date
      project: CrowdfundingSubscriptionRecord['project']
    }
  >()

  for (const subscription of subscriptions) {
    const existing = grouped.get(subscription.projectId)

    if (existing) {
      existing.shares += subscription.shareCount
      existing.amount += subscription.amount
      if (subscription.createdAt < existing.firstCreatedAt) {
        existing.firstCreatedAt = subscription.createdAt
      }
      continue
    }

    grouped.set(subscription.projectId, {
      id: subscription.id,
      projectId: subscription.projectId,
      shares: subscription.shareCount,
      amount: subscription.amount,
      firstCreatedAt: subscription.createdAt,
      project: subscription.project
    })
  }

  return Array.from(grouped.values())
    .sort((left, right) => right.firstCreatedAt.getTime() - left.firstCreatedAt.getTime())
    .map((item) => ({
      id: item.id,
      projectId: item.projectId,
      shares: item.shares,
      amount: centsToYuan(item.amount),
      totalIncome: 0,
      holdingDays: calculateDays(item.firstCreatedAt, new Date()),
      project: {
        id: item.project.id,
        title: item.project.title,
        status: item.project.status,
        statusText: getStatusText(item.project.status),
        estimatedAnnualReturn: roundNumber(item.project.estimatedAnnualReturn),
        model: {
          id: item.project.model.id,
          name: item.project.model.name,
          brand: item.project.model.brand,
          thumbnail: item.project.model.thumbnail
        }
      }
    }))
}

export function buildCrowdfundingStatistics(
  shares: Array<{
    shares: number
    amount: number
    project: {
      estimatedAnnualReturn: number
      estimatedMonthlyIncome: number
      totalShares: number
    }
  }>
) {
  const projectCount = shares.length
  const totalShares = shares.reduce((sum, item) => sum + item.shares, 0)
  const totalInvestment = shares.reduce((sum, item) => sum + item.amount, 0)
  const monthIncome = roundNumber(
    shares.reduce((sum, item) => {
      if (item.project.totalShares <= 0) {
        return sum
      }

      return sum + (item.project.estimatedMonthlyIncome * item.shares) / item.project.totalShares
    }, 0)
  )
  const averageReturn =
    totalShares === 0
      ? 0
      : roundNumber(
          shares.reduce((sum, item) => sum + item.project.estimatedAnnualReturn * item.shares, 0) / totalShares
        )

  return {
    projectCount,
    totalShares,
    totalInvestment: centsToYuan(totalInvestment),
    totalIncome: 0,
    averageReturn,
    monthIncome
  }
}

export async function createCrowdfundingProject(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    modelId: string
    title: string
    description: string
    images?: string[]
    totalShares: number
    pricePerShare: number
    durationDays: number
    contactName: string
    contactPhone: string
  }
) {
  const [account, model] = await Promise.all([
    tx.account.findUnique({
      where: { id: input.accountId },
      select: { id: true }
    }),
    tx.crowdfundingModel.findFirst({
      where: {
        id: input.modelId,
        status: 'active'
      }
    })
  ])

  if (!account) {
    throw new Error('用户不存在')
  }

  if (!model) {
    throw new Error('众筹车型不存在')
  }

  const pricePerShare = yuanToCents(input.pricePerShare)

  return tx.crowdfundingProject.create({
    data: {
      projectNo: generateProjectNo(),
      modelId: model.id,
      initiatorId: input.accountId,
      title: input.title,
      description: input.description,
      images: input.images ?? [],
      totalShares: input.totalShares,
      pricePerShare,
      targetAmount: input.totalShares * pricePerShare,
      estimatedMonthlyIncome: model.estimatedMonthlyIncome,
      estimatedAnnualReturn: model.estimatedAnnualReturn,
      durationDays: input.durationDays,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      status: 'pending'
    },
    include: {
      model: {
        select: {
          id: true,
          name: true,
          brand: true,
          thumbnail: true
        }
      },
      initiator: {
        select: {
          id: true,
          nickname: true,
          avatar: true
        }
      },
      subscriptions: {
        select: {
          id: true,
          shareCount: true,
          amount: true,
          accountId: true,
          createdAt: true
        }
      }
    }
  })
}

export async function reviewCrowdfundingProject(
  tx: Prisma.TransactionClient,
  input: {
    projectId: string
    reviewerId: string
    action: 'approve' | 'reject'
    reviewRemark?: string
  }
) {
  const project = await tx.crowdfundingProject.findUnique({
    where: { id: input.projectId }
  })

  if (!project) {
    throw new Error('众筹项目不存在')
  }

  if (project.status !== 'pending') {
    throw new Error('众筹项目已处理')
  }

  const now = new Date()
  const approved = input.action === 'approve'

  return tx.crowdfundingProject.update({
    where: { id: input.projectId },
    data: {
      status: approved ? 'funding' : 'rejected',
      reviewRemark: input.reviewRemark ?? null,
      reviewedAt: now,
      reviewedById: input.reviewerId,
      startTime: approved ? now : null,
      endTime: approved ? new Date(now.getTime() + project.durationDays * 24 * 60 * 60 * 1000) : null
    },
    include: {
      model: {
        select: {
          id: true,
          name: true,
          brand: true,
          thumbnail: true
        }
      },
      initiator: {
        select: {
          id: true,
          nickname: true,
          avatar: true
        }
      },
      subscriptions: {
        select: {
          id: true,
          shareCount: true,
          amount: true,
          accountId: true,
          createdAt: true
        }
      }
    }
  })
}

export async function createCrowdfundingSubscription(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    projectId: string
    shareCount: number
    contactName: string
    contactPhone: string
    remark?: string
  }
) {
  const [account, project, existingCount] = await Promise.all([
    tx.account.findUnique({
      where: { id: input.accountId },
      select: { id: true }
    }),
    tx.crowdfundingProject.findUnique({
      where: { id: input.projectId }
    }),
    tx.crowdfundingSubscription.count({
      where: {
        projectId: input.projectId,
        accountId: input.accountId
      }
    })
  ])

  if (!account) {
    throw new Error('用户不存在')
  }

  if (!project) {
    throw new Error('众筹项目不存在')
  }

  if (project.status !== 'funding') {
    throw new Error('当前项目暂不可认购')
  }

  const remainingShares = calculateRemainingShares(project.soldShares, project.totalShares)

  if (input.shareCount > remainingShares) {
    throw new Error('可认购份额不足')
  }

  const amount = project.pricePerShare * input.shareCount
  const nextSoldShares = project.soldShares + input.shareCount
  const nextParticipantCount = project.participantCount + (existingCount > 0 ? 0 : 1)
  const nextStatus = nextSoldShares >= project.totalShares ? 'success' : 'funding'

  const subscription = await tx.crowdfundingSubscription.create({
    data: {
      subscriptionNo: generateSubscriptionNo(),
      projectId: input.projectId,
      accountId: input.accountId,
      shareCount: input.shareCount,
      amount,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      remark: input.remark ?? null
    }
  })

  await tx.crowdfundingProject.update({
    where: { id: input.projectId },
    data: {
      soldShares: nextSoldShares,
      participantCount: nextParticipantCount,
      status: nextStatus
    }
  })

  return subscription
}
