import { customAlphabet } from 'nanoid'
import type {
  CrowdfundingModel,
  CrowdfundingProject,
  CrowdfundingSubscription,
  Prisma
} from '@prisma/client'
import { prisma } from '../lib/prisma.js'
import { centsToYuan, yuanToCents } from './hosting-service.js'
import { createWalletTransaction, getWalletAvailability } from './wallet-service.js'

const projectNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const subscriptionNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const listingNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const incomeNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const incomeWithdrawalNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const selfUseBookingNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const CROWDFUNDING_SELF_USE_MAX_DAYS_PER_MONTH = 3
const ACTIVE_SELF_USE_BOOKING_STATUSES = ['pending', 'approved', 'confirmed'] as const
export const CROWDFUNDING_RISK_DISCLOSURE_VERSION = 'crowdfunding-risk-v1'
export const CROWDFUNDING_RISK_CONFIRM_TEXT = '我已阅读并理解众筹风险揭示'
export const CROWDFUNDING_EXIT_RULE_VERSION = 'crowdfunding-exit-v1'
export const CROWDFUNDING_EXIT_CONFIRM_TEXT = '我已阅读并理解众筹份额转让规则'
export const CROWDFUNDING_SUITABILITY_QUESTIONS = [
  {
    id: 'riskTolerance',
    question: '我理解众筹项目可能出现收益低于预估、车辆维修、事故或提前终止等风险。',
    requiredAnswer: true
  },
  {
    id: 'liquidity',
    question: '我理解众筹份额退出依赖后续转让撮合或项目规则，不能保证随时退出。',
    requiredAnswer: true
  },
  {
    id: 'incomeVolatility',
    question: '我确认用于认购的资金为可承受风险的自有资金，并能接受收益波动。',
    requiredAnswer: true
  }
] as const

const projectStatusTextMap: Record<string, string> = {
  pending: '待审核',
  funding: '募集中',
  success: '募集完成',
  rejected: '已驳回'
}

const shareListingStatusTextMap: Record<string, string> = {
  listing: '挂牌中',
  completed: '已成交',
  cancelled: '已取消'
}

const incomeStatusTextMap: Record<string, string> = {
  available: '可提现',
  pending_withdrawal: '提现处理中',
  withdrawn: '已提现'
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

type CrowdfundingShareListingRecord = Prisma.CrowdfundingShareListingGetPayload<{
  include: {
    subscription: true
    project: {
      include: {
        model: {
          select: {
            id: true
            name: true
            brand: true
            thumbnail: true
          }
        }
      }
    }
    seller: {
      select: {
        id: true
        nickname: true
        avatar: true
      }
    }
    buyer: {
      select: {
        id: true
        nickname: true
        avatar: true
      }
    }
  }
}>

type CrowdfundingIncomeRecordPayload = Prisma.CrowdfundingIncomeRecordGetPayload<Record<string, never>>

type CrowdfundingSelfUseBookingRecord = Prisma.CrowdfundingSelfUseBookingGetPayload<Record<string, never>>

type CrowdfundingIncomeSummaryOptions = {
  incomeByProjectId?: Map<string, number>
}

type CrowdfundingSuitabilityAnswerInput = {
  questionId: string
  answer: boolean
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

function generateDatedNo(prefix: string, alphabet: () => string) {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `${prefix}${y}${m}${d}${alphabet()}`
}

function generateListingNo() {
  return generateDatedNo('CFL', listingNoAlphabet)
}

function generateIncomeNo() {
  return generateDatedNo('CFI', incomeNoAlphabet)
}

function generateIncomeWithdrawalNo() {
  return generateDatedNo('CFW', incomeWithdrawalNoAlphabet)
}

function generateSelfUseBookingNo() {
  return generateDatedNo('CFU', selfUseBookingNoAlphabet)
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

function getShareListingStatusText(status: string) {
  return shareListingStatusTextMap[status] ?? status
}

function getIncomeStatusText(status: string) {
  return incomeStatusTextMap[status] ?? status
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

function buildCrowdfundingRiskDisclosure(project: CrowdfundingProjectRecord | CrowdfundingProject) {
  const pricePerShare = centsToYuan(project.pricePerShare)
  const targetAmount = centsToYuan(project.targetAmount)
  const estimatedMonthlyIncome = centsToYuan(project.estimatedMonthlyIncome)

  return {
    version: CROWDFUNDING_RISK_DISCLOSURE_VERSION,
    title: '众筹风险揭示',
    summary: '本材料用于认购前风险揭示和适当性确认，不构成收益承诺或保本承诺。',
    projectSnapshot: {
      projectId: project.id,
      projectNo: project.projectNo,
      title: project.title,
      totalShares: project.totalShares,
      pricePerShare,
      targetAmount,
      estimatedMonthlyIncome,
      estimatedAnnualReturn: roundNumber(project.estimatedAnnualReturn),
      durationDays: project.durationDays
    },
    items: [
      `项目目标募集金额为 ¥${targetAmount}，单份金额为 ¥${pricePerShare}，最终收益以车辆真实运营、订单、维修和费用结算为准。`,
      '预估月收益和年化收益率仅为测算结果，不代表平台、发起人或车辆经营方承诺固定收益。',
      '车辆可能发生空置、维修、事故、保险理赔、政策限制、门店调度变化等情况，可能影响收益和自用权益。',
      '份额退出依赖项目规则、二级转让撮合和买方支付结果，平台不承诺随时退出、原价退出或固定回购。',
      '项目审核、募集成功、收益结算、自用预约和争议处理以平台当前合同、订单、财务和履约记录为准。'
    ],
    suitabilityQuestions: CROWDFUNDING_SUITABILITY_QUESTIONS.map((item) => ({
      ...item
    })),
    requiredConfirmText: CROWDFUNDING_RISK_CONFIRM_TEXT
  }
}

export function buildCrowdfundingExitRuleDisclosure(project: CrowdfundingProject) {
  return {
    version: CROWDFUNDING_EXIT_RULE_VERSION,
    title: '众筹份额转让规则',
    summary: '本规则用于挂牌前确认份额退出和转让边界，挂单不代表平台承诺成交、回购或保本退出。',
    projectSnapshot: {
      projectId: project.id,
      projectNo: project.projectNo,
      title: project.title,
      totalShares: project.totalShares,
      pricePerShare: centsToYuan(project.pricePerShare),
      estimatedAnnualReturn: roundNumber(project.estimatedAnnualReturn),
      status: project.status
    },
    items: [
      '挂牌仅代表向份额市场提交转让意向，不保证成交时间、成交价格或一定有买方承接。',
      '挂单期间对应份额会计入已挂牌冻结量，不能重复挂牌；可用自用权益和后续收益以实际持有份额为准。',
      '成交后该部分份额对应的后续收益权和自用权益转移给买方，卖方不再享有该部分后续权益。',
      '当前仅支持买方使用钱包余额支付；成交后资金进入卖方钱包，提现仍按钱包和财务审核规则处理。',
      '未成交挂单可由卖方取消；已成交挂单不可撤销，相关资金流水和收益记录会留痕。'
    ],
    requiredConfirmText: CROWDFUNDING_EXIT_CONFIRM_TEXT
  }
}

function validateCrowdfundingRiskConfirmation(input: {
  riskDisclosureVersion?: string
  riskConfirmed?: boolean
  riskConfirmText?: string
  suitabilityAnswers?: CrowdfundingSuitabilityAnswerInput[]
}) {
  if (input.riskDisclosureVersion !== CROWDFUNDING_RISK_DISCLOSURE_VERSION) {
    throw new Error('请阅读最新众筹风险揭示后再认购')
  }

  if (input.riskConfirmed !== true || input.riskConfirmText !== CROWDFUNDING_RISK_CONFIRM_TEXT) {
    throw new Error('请确认众筹风险揭示')
  }

  const answerMap = new Map(
    Array.isArray(input.suitabilityAnswers)
      ? input.suitabilityAnswers.map((item) => [item.questionId, item.answer])
      : []
  )
  const missingQuestion = CROWDFUNDING_SUITABILITY_QUESTIONS.find(
    (question) => answerMap.get(question.id) !== question.requiredAnswer
  )

  if (missingQuestion) {
    throw new Error('请完成投资者适当性确认')
  }

  return CROWDFUNDING_SUITABILITY_QUESTIONS.map((question) => ({
    questionId: question.id,
    question: question.question,
    answer: question.requiredAnswer
  }))
}

function validateCrowdfundingExitRuleConfirmation(input: {
  exitRuleVersion?: string
  exitConfirmed?: boolean
  exitConfirmText?: string
}) {
  if (input.exitRuleVersion !== CROWDFUNDING_EXIT_RULE_VERSION) {
    throw new Error('请阅读最新众筹份额转让规则后再挂牌')
  }

  if (input.exitConfirmed !== true || input.exitConfirmText !== CROWDFUNDING_EXIT_CONFIRM_TEXT) {
    throw new Error('请确认众筹份额转让规则')
  }
}

function calculateDays(start: Date, end: Date) {
  const diff = end.getTime() - start.getTime()
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)))
}

function normalizeDateOnly(value: Date) {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()))
}

function calculateInclusiveDays(start: Date, end: Date) {
  const normalizedStart = normalizeDateOnly(start)
  const normalizedEnd = normalizeDateOnly(end)
  const diff = normalizedEnd.getTime() - normalizedStart.getTime()
  return Math.max(0, Math.floor(diff / (24 * 60 * 60 * 1000)) + 1)
}

function getMonthRange(value: Date) {
  const monthStart = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), 1))
  const nextMonthStart = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 1))
  return {
    monthStart,
    nextMonthStart,
    period: `${value.getUTCFullYear()}-${`${value.getUTCMonth() + 1}`.padStart(2, '0')}`
  }
}

function calculatePriceChange(pricePerShare: number, referencePrice: number) {
  if (referencePrice <= 0) {
    return 0
  }

  return Math.round(((pricePerShare - referencePrice) / referencePrice) * 100)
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
  currentAccountId?: string,
  options: CrowdfundingIncomeSummaryOptions = {}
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
    myIncome: currentAccountId ? centsToYuan(options.incomeByProjectId?.get(project.id) ?? 0) : 0,
    isParticipated: myShares > 0,
    riskDisclosure: buildCrowdfundingRiskDisclosure(project)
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
    riskDisclosureVersion: subscription.riskDisclosureVersion,
    riskConfirmedAt: subscription.riskConfirmedAt?.toISOString() ?? null,
    riskConfirmText: subscription.riskConfirmText,
    suitabilityAnswers: subscription.suitabilityAnswers ?? [],
    createdAt: subscription.createdAt.toISOString()
  }
}

export function toCrowdfundingShareListingPayload(listing: CrowdfundingShareListingRecord) {
  const pricePerShare = centsToYuan(listing.pricePerShare)
  const referencePrice = centsToYuan(listing.referencePrice)

  return {
    id: listing.id,
    listingNo: listing.listingNo,
    projectId: listing.projectId,
    shareId: listing.subscriptionId,
    sellerId: listing.sellerId,
    buyerId: listing.buyerId,
    project: {
      id: listing.project.id,
      title: listing.project.title,
      model: {
        id: listing.project.model.id,
        name: listing.project.model.name,
        brand: listing.project.model.brand,
        thumbnail: listing.project.model.thumbnail
      },
      totalShares: listing.project.totalShares,
      progress: calculateProgress(listing.project.soldShares, listing.project.totalShares),
      status: listing.project.status,
      statusText: getStatusText(listing.project.status),
      estimatedAnnualReturn: roundNumber(listing.project.estimatedAnnualReturn),
      contactName: listing.project.contactName,
      contactPhone: listing.project.contactPhone
    },
    seller: {
      id: listing.seller.id,
      name: listing.seller.nickname,
      avatar: listing.seller.avatar
    },
    buyer: listing.buyer
      ? {
          id: listing.buyer.id,
          name: listing.buyer.nickname,
          avatar: listing.buyer.avatar
        }
      : null,
    quantity: listing.shares,
    shares: listing.shares,
    pricePerShare,
    referencePrice,
    priceChange: calculatePriceChange(listing.pricePerShare, listing.referencePrice),
    amount: centsToYuan(listing.totalAmount),
    returnRate: roundNumber(listing.project.estimatedAnnualReturn),
    holdingDays: calculateDays(listing.subscription?.createdAt ?? listing.createdAt, new Date()),
    totalIncome: 0,
    exitRuleVersion: listing.exitRuleVersion,
    exitConfirmedAt: listing.exitConfirmedAt?.toISOString() ?? null,
    exitConfirmText: listing.exitConfirmText,
    status: listing.status,
    statusText: getShareListingStatusText(listing.status),
    listedAt: listing.listedAt.toISOString(),
    createdAt: listing.createdAt.toISOString(),
    updatedAt: listing.updatedAt.toISOString()
  }
}

export function toCrowdfundingIncomeRecordPayload(record: CrowdfundingIncomeRecordPayload) {
  const availableAmount = Math.max(record.amount - record.withdrawnAmount - record.pendingWithdrawalAmount, 0)

  return {
    id: record.id,
    incomeNo: record.incomeNo,
    projectId: record.projectId,
    listingId: record.listingId,
    amount: centsToYuan(record.amount),
    availableAmount: centsToYuan(availableAmount),
    withdrawnAmount: centsToYuan(record.withdrawnAmount),
    pendingWithdrawalAmount: centsToYuan(record.pendingWithdrawalAmount),
    type: record.type,
    title: record.title,
    description: record.description,
    status: record.status,
    statusText: getIncomeStatusText(record.status),
    createdAt: record.createdAt.toISOString()
  }
}

export function toCrowdfundingSelfUseBookingPayload(
  booking: CrowdfundingSelfUseBookingRecord,
  quota: { period: string; total: number; used: number; remaining: number }
) {
  return {
    id: booking.id,
    bookingNo: booking.bookingNo,
    projectId: booking.projectId,
    shareId: booking.shareId,
    storeId: booking.storeId,
    startDate: booking.startDate.toISOString().slice(0, 10),
    endDate: booking.endDate.toISOString().slice(0, 10),
    days: booking.days,
    purpose: booking.purpose,
    status: booking.status,
    quota,
    createdAt: booking.createdAt.toISOString()
  }
}

export function buildCrowdfundingSharePayload(
  subscriptions: CrowdfundingSubscriptionRecord[],
  options: CrowdfundingIncomeSummaryOptions = {}
) {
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
      totalIncome: centsToYuan(options.incomeByProjectId?.get(item.projectId) ?? 0),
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
  }>,
  options: { totalIncomeCents?: number } = {}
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
    totalIncome: centsToYuan(options.totalIncomeCents ?? 0),
    averageReturn,
    monthIncome
  }
}

const crowdfundingShareListingInclude = {
  subscription: true,
  project: {
    include: {
      model: {
        select: {
          id: true,
          name: true,
          brand: true,
          thumbnail: true
        }
      }
    }
  },
  seller: {
    select: {
      id: true,
      nickname: true,
      avatar: true
    }
  },
  buyer: {
    select: {
      id: true,
      nickname: true,
      avatar: true
    }
  }
} satisfies Prisma.CrowdfundingShareListingInclude

async function getActiveListedShares(tx: Prisma.TransactionClient, subscriptionId: string) {
  const aggregate = await tx.crowdfundingShareListing.aggregate({
    where: {
      subscriptionId,
      status: 'listing'
    },
    _sum: {
      shares: true
    }
  })

  return aggregate._sum.shares ?? 0
}

async function getAvailableIncomeCents(tx: Prisma.TransactionClient, accountId: string, projectId?: string) {
  const aggregate = await tx.crowdfundingIncomeRecord.aggregate({
    where: {
      accountId,
      ...(projectId ? { projectId } : {})
    },
    _sum: {
      amount: true,
      withdrawnAmount: true,
      pendingWithdrawalAmount: true
    }
  })

  return Math.max(
    (aggregate._sum.amount ?? 0) -
      (aggregate._sum.withdrawnAmount ?? 0) -
      (aggregate._sum.pendingWithdrawalAmount ?? 0),
    0
  )
}

async function updateIncomeRecordStatus(tx: Prisma.TransactionClient, recordId: string) {
  const record = await tx.crowdfundingIncomeRecord.findUnique({ where: { id: recordId } })
  if (!record) {
    return null
  }

  const availableAmount = Math.max(record.amount - record.withdrawnAmount - record.pendingWithdrawalAmount, 0)
  const status =
    availableAmount > 0 ? 'available' : record.pendingWithdrawalAmount > 0 ? 'pending_withdrawal' : 'withdrawn'

  return tx.crowdfundingIncomeRecord.update({
    where: { id: recordId },
    data: { status }
  })
}

export async function listCrowdfundingShareMarket(input: {
  page: number
  pageSize: number
  projectId?: string
}) {
  const skip = (input.page - 1) * input.pageSize
  const where: Prisma.CrowdfundingShareListingWhereInput = {
    status: 'listing',
    ...(input.projectId ? { projectId: input.projectId } : {})
  }

  const [total, list] = await Promise.all([
    prisma.crowdfundingShareListing.count({ where }),
    prisma.crowdfundingShareListing.findMany({
      where,
      include: crowdfundingShareListingInclude,
      orderBy: [{ listedAt: 'desc' }, { id: 'desc' }],
      skip,
      take: input.pageSize
    })
  ])

  return {
    list: list.map(toCrowdfundingShareListingPayload),
    total,
    page: input.page,
    pageSize: input.pageSize,
    hasMore: input.page * input.pageSize < total
  }
}

export async function getCrowdfundingIncomeTotalsByProject(input: {
  accountId: string
  projectIds?: string[]
}) {
  const projectIds = input.projectIds
    ? Array.from(new Set(input.projectIds.map((projectId) => projectId.trim()).filter(Boolean)))
    : undefined

  if (input.projectIds && (!projectIds || projectIds.length === 0)) {
    return new Map<string, number>()
  }

  const rows = await prisma.crowdfundingIncomeRecord.groupBy({
    by: ['projectId'],
    where: {
      accountId: input.accountId,
      ...(projectIds ? { projectId: { in: projectIds } } : {})
    },
    _sum: {
      amount: true
    }
  })

  return new Map(rows.map((row) => [row.projectId, row._sum.amount ?? 0]))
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
    riskDisclosureVersion: string
    riskConfirmed: boolean
    riskConfirmText: string
    suitabilityAnswers: CrowdfundingSuitabilityAnswerInput[]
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

  const confirmedAnswers = validateCrowdfundingRiskConfirmation(input)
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
      remark: input.remark ?? null,
      riskDisclosureVersion: CROWDFUNDING_RISK_DISCLOSURE_VERSION,
      riskConfirmedAt: new Date(),
      riskConfirmText: CROWDFUNDING_RISK_CONFIRM_TEXT,
      suitabilityAnswers: confirmedAnswers as Prisma.InputJsonValue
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

export async function createCrowdfundingShareListing(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    shareId?: string
    projectId?: string
    shares: number
    pricePerShare: number
    exitRuleVersion?: string
    exitConfirmed?: boolean
    exitConfirmText?: string
  }
) {
  const pricePerShare = yuanToCents(input.pricePerShare)
  validateCrowdfundingExitRuleConfirmation(input)

  const subscription = await tx.crowdfundingSubscription.findFirst({
    where: {
      id: input.shareId,
      accountId: input.accountId,
      ...(input.projectId ? { projectId: input.projectId } : {})
    },
    include: {
      project: true
    }
  })

  if (!subscription) {
    throw new Error('份额不存在')
  }

  if (!['funding', 'success'].includes(subscription.project.status)) {
    throw new Error('当前项目不可挂牌')
  }

  if (input.shares <= 0) {
    throw new Error('挂牌份额必须大于 0')
  }

  const activeListedShares = await getActiveListedShares(tx, subscription.id)
  const availableShares = subscription.shareCount - activeListedShares

  if (input.shares > availableShares) {
    throw new Error('可挂牌份额不足')
  }

  const listing = await tx.crowdfundingShareListing.create({
    data: {
      listingNo: generateListingNo(),
      subscriptionId: subscription.id,
      projectId: subscription.projectId,
      sellerId: input.accountId,
      shares: input.shares,
      pricePerShare,
      referencePrice: subscription.project.pricePerShare,
      totalAmount: pricePerShare * input.shares,
      status: 'listing',
      exitRuleVersion: CROWDFUNDING_EXIT_RULE_VERSION,
      exitConfirmedAt: new Date(),
      exitConfirmText: CROWDFUNDING_EXIT_CONFIRM_TEXT
    },
    include: crowdfundingShareListingInclude
  })

  return listing
}

export async function buyCrowdfundingShareListing(
  tx: Prisma.TransactionClient,
  input: {
    buyerId: string
    listingId: string
    paymentMethod: string
  }
) {
  if (input.paymentMethod !== 'wallet') {
    throw new Error('当前仅支持钱包余额支付')
  }

  const listing = await tx.crowdfundingShareListing.findUnique({
    where: { id: input.listingId },
    include: {
      subscription: true,
      project: true
    }
  })

  if (!listing) {
    throw new Error('份额挂单不存在')
  }

  if (listing.status !== 'listing') {
    throw new Error('当前挂单不可购买')
  }

  if (listing.sellerId === input.buyerId) {
    throw new Error('不能购买自己的份额')
  }

  const updateResult = await tx.crowdfundingShareListing.updateMany({
    where: {
      id: input.listingId,
      status: 'listing'
    },
    data: {
      status: 'completed',
      buyerId: input.buyerId,
      paymentMethod: input.paymentMethod,
      completedAt: new Date()
    }
  })

  if (updateResult.count !== 1) {
    throw new Error('当前挂单不可购买')
  }

  const buyerAvailability = await getWalletAvailability(tx, input.buyerId)
  if (!buyerAvailability) {
    throw new Error('用户不存在')
  }

  if (buyerAvailability.availableBalance < listing.totalAmount) {
    throw new Error('钱包余额不足')
  }

  const sellerAccount = await tx.account.findUnique({
    where: { id: listing.sellerId },
    select: { balance: true }
  })

  if (!sellerAccount) {
    throw new Error('卖家不存在')
  }

  const buyerBalanceAfter = buyerAvailability.balance - listing.totalAmount
  const sellerBalanceAfter = sellerAccount.balance + listing.totalAmount

  await tx.account.update({
    where: { id: input.buyerId },
    data: {
      balance: {
        decrement: listing.totalAmount
      }
    }
  })

  await createWalletTransaction(tx, {
    accountId: input.buyerId,
    type: 'EXPENSE',
    source: 'CROWDFUNDING_SHARE_PURCHASE',
    status: 'success',
    amount: listing.totalAmount,
    balanceAfter: buyerBalanceAfter,
    description: `购买众筹份额 ${listing.listingNo}`,
    relatedType: 'crowdfunding_share_listing',
    relatedId: listing.id
  })

  await tx.account.update({
    where: { id: listing.sellerId },
    data: {
      balance: {
        increment: listing.totalAmount
      }
    }
  })

  await createWalletTransaction(tx, {
    accountId: listing.sellerId,
    type: 'INCOME',
    source: 'CROWDFUNDING_SHARE_TRANSFER',
    status: 'success',
    amount: listing.totalAmount,
    balanceAfter: sellerBalanceAfter,
    description: `出售众筹份额 ${listing.listingNo}`,
    relatedType: 'crowdfunding_share_listing',
    relatedId: listing.id
  })

  await tx.crowdfundingSubscription.update({
    where: { id: listing.subscriptionId },
    data: {
      shareCount: {
        decrement: listing.shares
      },
      amount: {
        decrement: Math.min(listing.subscription.amount, listing.referencePrice * listing.shares)
      }
    }
  })

  await tx.crowdfundingSubscription.create({
    data: {
      subscriptionNo: generateSubscriptionNo(),
      projectId: listing.projectId,
      accountId: input.buyerId,
      shareCount: listing.shares,
      amount: listing.totalAmount,
      contactName: '份额受让人',
      contactPhone: '13800000000',
      remark: `share-listing:${listing.listingNo}`
    }
  })

  await tx.crowdfundingIncomeRecord.create({
    data: {
      incomeNo: generateIncomeNo(),
      accountId: listing.sellerId,
      projectId: listing.projectId,
      listingId: listing.id,
      amount: listing.totalAmount,
      type: 'share_transfer',
      status: 'available',
      title: '众筹份额转让收入',
      description: `挂单 ${listing.listingNo} 已成交`
    }
  })

  const updatedListing = await tx.crowdfundingShareListing.findUniqueOrThrow({
    where: { id: input.listingId },
    include: crowdfundingShareListingInclude
  })

  return updatedListing
}

export async function cancelCrowdfundingShareListing(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    listingId: string
  }
) {
  const listing = await tx.crowdfundingShareListing.findUnique({
    where: { id: input.listingId }
  })

  if (!listing) {
    throw new Error('份额挂单不存在')
  }

  if (listing.sellerId !== input.accountId) {
    throw new Error('只能取消自己的挂单')
  }

  if (listing.status !== 'listing') {
    throw new Error('当前挂单不可取消')
  }

  return tx.crowdfundingShareListing.update({
    where: { id: input.listingId },
    data: {
      status: 'cancelled',
      cancelledAt: new Date()
    },
    include: crowdfundingShareListingInclude
  })
}

export async function listCrowdfundingIncomeRecords(input: {
  accountId: string
  projectId?: string
  page: number
  pageSize: number
}) {
  const skip = (input.page - 1) * input.pageSize
  const where: Prisma.CrowdfundingIncomeRecordWhereInput = {
    accountId: input.accountId,
    ...(input.projectId ? { projectId: input.projectId } : {})
  }

  const [total, list] = await Promise.all([
    prisma.crowdfundingIncomeRecord.count({ where }),
    prisma.crowdfundingIncomeRecord.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip,
      take: input.pageSize
    })
  ])

  return {
    list: list.map(toCrowdfundingIncomeRecordPayload),
    total,
    page: input.page,
    pageSize: input.pageSize,
    hasMore: input.page * input.pageSize < total
  }
}

export async function createCrowdfundingIncomeWithdrawal(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    amount: number
    method: string
    account: string
    projectId?: string
  }
) {
  const amount = yuanToCents(input.amount)
  if (amount <= 0) {
    throw new Error('提现金额必须大于 0')
  }

  const availableIncome = await getAvailableIncomeCents(tx, input.accountId, input.projectId)
  if (amount > availableIncome) {
    throw new Error('可提现收益不足')
  }

  const withdrawal = await tx.crowdfundingIncomeWithdrawal.create({
    data: {
      withdrawalNo: generateIncomeWithdrawalNo(),
      accountId: input.accountId,
      amount,
      method: input.method,
      accountInfo: input.account,
      status: 'pending'
    }
  })

  let remainingAmount = amount
  const records = await tx.crowdfundingIncomeRecord.findMany({
    where: {
      accountId: input.accountId,
      ...(input.projectId ? { projectId: input.projectId } : {})
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
  })

  for (const record of records) {
    if (remainingAmount <= 0) {
      break
    }

    const recordAvailable = Math.max(record.amount - record.withdrawnAmount - record.pendingWithdrawalAmount, 0)
    if (recordAvailable <= 0) {
      continue
    }

    const frozenAmount = Math.min(recordAvailable, remainingAmount)
    await tx.crowdfundingIncomeRecord.update({
      where: { id: record.id },
      data: {
        pendingWithdrawalAmount: {
          increment: frozenAmount
        }
      }
    })
    await updateIncomeRecordStatus(tx, record.id)
    remainingAmount -= frozenAmount
  }

  return {
    withdrawal,
    availableIncome: centsToYuan(Math.max(availableIncome - amount, 0))
  }
}

export async function getCrowdfundingSelfUseAvailability(input: {
  accountId: string
  projectId?: string
  shareId?: string
}) {
  const share = await prisma.crowdfundingSubscription.findFirst({
    where: {
      accountId: input.accountId,
      ...(input.shareId ? { id: input.shareId } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {})
    }
  })
  const quota = share
    ? await getCrowdfundingSelfUseQuota(prisma, input.accountId, share.projectId, new Date())
    : {
        period: getMonthRange(new Date()).period,
        total: CROWDFUNDING_SELF_USE_MAX_DAYS_PER_MONTH,
        used: 0,
        remaining: CROWDFUNDING_SELF_USE_MAX_DAYS_PER_MONTH
      }
  const stores = await prisma.store.findMany({
    where: { status: 'active' },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: 20
  })

  return {
    dates: [],
    maxDaysPerMonth: CROWDFUNDING_SELF_USE_MAX_DAYS_PER_MONTH,
    quota,
    stores: stores.map((store) => ({
      id: store.id,
      name: store.name,
      address: store.address
    }))
  }
}

async function getCrowdfundingSelfUseQuota(
  tx: Pick<Prisma.TransactionClient, 'crowdfundingSelfUseBooking'>,
  accountId: string,
  projectId: string,
  date: Date
) {
  const { monthStart, nextMonthStart, period } = getMonthRange(date)
  const aggregate = await tx.crowdfundingSelfUseBooking.aggregate({
    where: {
      accountId,
      projectId,
      status: {
        in: ACTIVE_SELF_USE_BOOKING_STATUSES as unknown as string[]
      },
      startDate: {
        gte: monthStart,
        lt: nextMonthStart
      }
    },
    _sum: {
      days: true
    }
  })
  const used = aggregate._sum.days ?? 0

  return {
    period,
    total: CROWDFUNDING_SELF_USE_MAX_DAYS_PER_MONTH,
    used,
    remaining: Math.max(CROWDFUNDING_SELF_USE_MAX_DAYS_PER_MONTH - used, 0)
  }
}

export async function createCrowdfundingSelfUseBooking(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    projectId: string
    shareId?: string
    startDate: Date
    endDate: Date
    storeId?: string
    purpose?: string
  }
) {
  const startDate = normalizeDateOnly(input.startDate)
  const endDate = normalizeDateOnly(input.endDate)
  const days = calculateInclusiveDays(startDate, endDate)

  if (days <= 0 || endDate < startDate) {
    throw new Error('自用预约日期不合法')
  }

  const share = await tx.crowdfundingSubscription.findFirst({
    where: {
      id: input.shareId,
      projectId: input.projectId,
      accountId: input.accountId,
      shareCount: {
        gt: 0
      }
    }
  })

  if (!share) {
    throw new Error('可预约份额不存在')
  }

  const store = input.storeId
    ? await tx.store.findFirst({ where: { id: input.storeId, status: 'active' } })
    : await tx.store.findFirst({ where: { status: 'active' }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })

  if (!store) {
    throw new Error('预约门店不存在')
  }

  const overlappingBooking = await tx.crowdfundingSelfUseBooking.findFirst({
    where: {
      accountId: input.accountId,
      projectId: input.projectId,
      status: {
        in: ACTIVE_SELF_USE_BOOKING_STATUSES as unknown as string[]
      },
      startDate: {
        lte: endDate
      },
      endDate: {
        gte: startDate
      }
    }
  })

  if (overlappingBooking) {
    throw new Error('该日期已有自用预约')
  }

  const quotaBefore = await getCrowdfundingSelfUseQuota(tx, input.accountId, input.projectId, startDate)
  if (days > quotaBefore.remaining) {
    throw new Error('本月自用额度不足')
  }

  const booking = await tx.crowdfundingSelfUseBooking.create({
    data: {
      bookingNo: generateSelfUseBookingNo(),
      accountId: input.accountId,
      projectId: input.projectId,
      shareId: share.id,
      storeId: store.id,
      startDate,
      endDate,
      days,
      purpose: input.purpose ?? null,
      status: 'pending'
    }
  })

  const quotaAfter = await getCrowdfundingSelfUseQuota(tx, input.accountId, input.projectId, startDate)
  return toCrowdfundingSelfUseBookingPayload(booking, quotaAfter)
}
