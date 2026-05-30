import type {
  CrowdfundingIncomeRecord,
  CrowdfundingProject,
  CrowdfundingProjectInitiator,
  CrowdfundingProjectModel,
  CrowdfundingExitRuleDisclosure,
  CrowdfundingRiskDisclosure,
  CrowdfundingShare,
  CrowdfundingSelfUseAvailability,
  CrowdfundingSelfUseBookingParams,
  CrowdfundingSelfUseQuota,
  CrowdfundingSelfUseStore,
  CrowdfundingVehicleModel,
  CrowdfundingWithdrawParams,
  CreateCrowdfundingProjectParams,
  ListShareForSaleParams,
  ParticipateCrowdfundingParams,
  ShareTransaction
} from '../types/crowdfunding'
import { resolveAvatarUrl, resolveVehicleImageUrl } from './image-url.ts'

type LooseRecord = Record<string, unknown>

const CROWDFUNDING_PHONE_PATTERN = /^1[3-9]\d{9}$/

const emptyInitiator: CrowdfundingProjectInitiator = {
  id: '',
  name: '',
  avatar: ''
}

const emptyProjectModel: CrowdfundingProjectModel = {
  id: '',
  name: '',
  brand: '',
  thumbnail: ''
}

const emptyRiskDisclosure: CrowdfundingRiskDisclosure = {
  version: '',
  title: '',
  summary: '',
  projectSnapshot: {
    projectId: '',
    projectNo: '',
    title: '',
    totalShares: 0,
    pricePerShare: 0,
    targetAmount: 0,
    estimatedMonthlyIncome: 0,
    estimatedAnnualReturn: 0,
    durationDays: 0
  },
  items: [],
  suitabilityQuestions: [],
  requiredConfirmText: ''
}

const emptyExitRuleDisclosure: CrowdfundingExitRuleDisclosure = {
  version: '',
  title: '',
  summary: '',
  projectSnapshot: {
    projectId: '',
    projectNo: '',
    title: '',
    totalShares: 0,
    pricePerShare: 0,
    estimatedAnnualReturn: 0,
    status: ''
  },
  items: [],
  requiredConfirmText: ''
}

const emptySelfUseQuota: CrowdfundingSelfUseQuota = {
  period: '',
  total: 0,
  used: 0,
  remaining: 0
}

const emptyProject: CrowdfundingProject = {
  id: '',
  projectNo: '',
  title: '',
  description: '',
  images: [],
  totalShares: 0,
  pricePerShare: 0,
  targetAmount: 0,
  soldShares: 0,
  remainingShares: 0,
  progress: 0,
  participantCount: 0,
  estimatedMonthlyIncome: 0,
  estimatedAnnualReturn: 0,
  durationDays: 0,
  status: 'pending',
  statusText: '待审核',
  reviewRemark: '',
  startTime: '',
  endTime: '',
  createdAt: '',
  updatedAt: '',
  contactName: '',
  contactPhone: '',
  initiator: { ...emptyInitiator },
  model: { ...emptyProjectModel },
  myShares: 0,
  myInvestment: 0,
  myIncome: 0,
  isParticipated: false,
  riskDisclosure: { ...emptyRiskDisclosure }
}

function trimString(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

function trimOptionalString(value: unknown) {
  const trimmed = trimString(value)
  return trimmed ? trimmed : undefined
}

function pickStringArray(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim())
    : []
}

function pickVehicleImageArray(value: unknown) {
  return pickStringArray(value).map((item) => resolveVehicleImageUrl(item))
}

function pickNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }

  return 0
}

function pickOptionalNumber(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }

  return undefined
}

function pickObject(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function normalizePaginatedResponse<T>(input: unknown, mapItem: (item: LooseRecord) => T) {
  const record = pickObject(input)
  return {
    list: Array.isArray(record.list) ? record.list.map((item) => mapItem(pickObject(item))) : [],
    total: pickNumber(record.total),
    page: pickNumber(record.page),
    pageSize: pickNumber(record.pageSize),
    hasMore: Boolean(record.hasMore)
  }
}

function pickFirstNumber(...values: unknown[]) {
  for (const value of values) {
    const numericValue = pickNumber(value)
    if (numericValue !== 0) {
      return numericValue
    }
  }

  return 0
}

function trimFirstString(...values: unknown[]) {
  for (const value of values) {
    const trimmed = trimString(value)
    if (trimmed) {
      return trimmed
    }
  }

  return ''
}

function getCrowdfundingStatusText(status: string) {
  return (
    {
      pending: '待审核',
      preparing: '筹备中',
      funding: '募集中',
      success: '募集完成',
      failed: '募集失败',
      rejected: '已驳回',
      operating: '运营中',
      closed: '已关闭',
      listing: '挂单中',
      trading: '交易中',
      completed: '已成交',
      cancelled: '已取消'
    }[status] || status
  )
}

function normalizeProjectModel(input: LooseRecord): CrowdfundingProjectModel {
  return {
    id: trimString(input.id),
    name: trimFirstString(input.name, input.modelName),
    brand: trimString(input.brand),
    thumbnail: resolveVehicleImageUrl(trimString(input.thumbnail))
  }
}

function normalizeRiskDisclosure(input: LooseRecord): CrowdfundingRiskDisclosure {
  const snapshot = pickObject(input.projectSnapshot)
  const questions = Array.isArray(input.suitabilityQuestions) ? input.suitabilityQuestions : []

  return {
    version: trimString(input.version),
    title: trimString(input.title),
    summary: trimString(input.summary),
    projectSnapshot: {
      projectId: trimString(snapshot.projectId),
      projectNo: trimString(snapshot.projectNo),
      title: trimString(snapshot.title),
      totalShares: pickNumber(snapshot.totalShares),
      pricePerShare: pickNumber(snapshot.pricePerShare),
      targetAmount: pickNumber(snapshot.targetAmount),
      estimatedMonthlyIncome: pickNumber(snapshot.estimatedMonthlyIncome),
      estimatedAnnualReturn: pickNumber(snapshot.estimatedAnnualReturn),
      durationDays: pickNumber(snapshot.durationDays)
    },
    items: pickStringArray(input.items),
    suitabilityQuestions: questions
      .map((item) => {
        const question = pickObject(item)
        return {
          id: trimString(question.id),
          question: trimString(question.question),
          requiredAnswer: Boolean(question.requiredAnswer)
        }
      })
      .filter((item) => item.id && item.question),
    requiredConfirmText: trimString(input.requiredConfirmText)
  }
}

function normalizeExitRuleDisclosure(input: LooseRecord): CrowdfundingExitRuleDisclosure {
  const snapshot = pickObject(input.projectSnapshot)

  return {
    ...emptyExitRuleDisclosure,
    version: trimString(input.version),
    title: trimString(input.title),
    summary: trimString(input.summary),
    projectSnapshot: {
      ...emptyExitRuleDisclosure.projectSnapshot,
      projectId: trimString(snapshot.projectId),
      projectNo: trimString(snapshot.projectNo),
      title: trimString(snapshot.title),
      totalShares: pickNumber(snapshot.totalShares),
      pricePerShare: pickNumber(snapshot.pricePerShare),
      estimatedAnnualReturn: pickNumber(snapshot.estimatedAnnualReturn),
      status: trimString(snapshot.status)
    },
    items: pickStringArray(input.items),
    requiredConfirmText: trimString(input.requiredConfirmText)
  }
}

function normalizeSeller(input: LooseRecord) {
  return {
    id: trimString(input.id),
    name: trimFirstString(input.name, input.nickname, input.nickName),
    avatar: resolveAvatarUrl(trimFirstString(input.avatar, input.avatarUrl))
  }
}

export function validateCrowdfundingPhone(phone: string) {
  return CROWDFUNDING_PHONE_PATTERN.test(trimString(phone))
}

export function buildCrowdfundingProjectPayload(
  input: CreateCrowdfundingProjectParams
): CreateCrowdfundingProjectParams {
  const payload: CreateCrowdfundingProjectParams = {
    modelId: trimString(input.modelId),
    title: trimString(input.title),
    description: trimString(input.description),
    totalShares: input.totalShares,
    pricePerShare: input.pricePerShare,
    durationDays: input.durationDays,
    contactName: trimString(input.contactName),
    contactPhone: trimString(input.contactPhone)
  }

  const images = pickStringArray(input.images)
  if (images.length > 0) {
    payload.images = images
  }

  return payload
}

export function buildCrowdfundingParticipationPayload(
  input: ParticipateCrowdfundingParams
): ParticipateCrowdfundingParams {
  const payload: ParticipateCrowdfundingParams = {
    projectId: trimString(input.projectId),
    shareCount: input.shareCount,
    contactName: trimString(input.contactName),
    contactPhone: trimString(input.contactPhone),
    riskDisclosureVersion: trimString(input.riskDisclosureVersion),
    riskConfirmed: true,
    riskConfirmText: trimString(input.riskConfirmText),
    suitabilityAnswers: Array.isArray(input.suitabilityAnswers)
      ? input.suitabilityAnswers.map((item) => ({
          questionId: trimString(item.questionId),
          answer: Boolean(item.answer)
        }))
      : []
  }

  const remark = trimOptionalString(input.remark)
  if (remark) {
    payload.remark = remark
  }

  return payload
}

export function buildShareForSalePayload(input: ListShareForSaleParams): ListShareForSaleParams {
  const payload: ListShareForSaleParams = {
    pricePerShare: input.pricePerShare,
    exitRuleVersion: trimString(input.exitRuleVersion),
    exitConfirmed: true,
    exitConfirmText: trimString(input.exitConfirmText)
  }

  const shareId = trimOptionalString(input.shareId)
  const projectId = trimOptionalString(input.projectId)
  if (shareId) {
    payload.shareId = shareId
  }
  if (projectId) {
    payload.projectId = projectId
  }
  if (typeof input.quantity === 'number') {
    payload.quantity = input.quantity
  }
  if (typeof input.shares === 'number') {
    payload.shares = input.shares
  }

  return payload
}

export function buildCrowdfundingSelfUseBookingPayload(
  input: CrowdfundingSelfUseBookingParams
): CrowdfundingSelfUseBookingParams {
  const payload: CrowdfundingSelfUseBookingParams = {
    projectId: trimString(input.projectId),
    startDate: trimString(input.startDate),
    endDate: trimString(input.endDate)
  }

  const shareId = trimOptionalString(input.shareId)
  const storeId = trimOptionalString(input.storeId)
  const purpose = trimOptionalString(input.purpose)
  if (shareId) {
    payload.shareId = shareId
  }
  if (storeId) {
    payload.storeId = storeId
  }
  if (purpose) {
    payload.purpose = purpose
  }

  return payload
}

export function buildCrowdfundingWithdrawPayload(input: CrowdfundingWithdrawParams): CrowdfundingWithdrawParams {
  const payload: CrowdfundingWithdrawParams = {
    amount: input.amount,
    method: trimString(input.method),
    account: trimString(input.account)
  }

  const projectId = trimOptionalString(input.projectId)
  if (projectId) {
    payload.projectId = projectId
  }

  return payload
}

export function normalizeCrowdfundingModelSummary(input: LooseRecord): CrowdfundingVehicleModel {
  const images = pickVehicleImageArray(input.images)
  const thumbnail = resolveVehicleImageUrl(trimString(input.thumbnail) || images[0] || '')

  return {
    id: trimString(input.id),
    name: trimString(input.name),
    brand: trimString(input.brand),
    thumbnail,
    images: images.length > 0 ? images : thumbnail ? [thumbnail] : [],
    purchasePrice: pickNumber(input.purchasePrice),
    suggestedShares: pickNumber(input.suggestedShares),
    suggestedPricePerShare: pickNumber(input.suggestedPricePerShare),
    estimatedMonthlyIncome: pickNumber(input.estimatedMonthlyIncome),
    estimatedAnnualReturn: pickNumber(input.estimatedAnnualReturn),
    description: trimString(input.description),
    specifications: pickObject(input.specifications),
    isRecommended: Boolean(input.isRecommended),
    projectCount: pickNumber(input.projectCount)
  }
}

export function normalizeCrowdfundingModelListResponse(input: unknown) {
  return normalizePaginatedResponse(input, normalizeCrowdfundingModelSummary)
}

export function normalizeCrowdfundingProject(input: LooseRecord): CrowdfundingProject {
  const project = {
    ...emptyProject,
    id: trimString(input.id),
    projectNo: trimString(input.projectNo),
    title: trimString(input.title),
    description: trimString(input.description),
    images: pickVehicleImageArray(input.images),
    totalShares: pickNumber(input.totalShares),
    pricePerShare: pickNumber(input.pricePerShare),
    targetAmount: pickNumber(input.targetAmount),
    soldShares: pickNumber(input.soldShares),
    remainingShares: pickNumber(input.remainingShares),
    progress: pickNumber(input.progress),
    participantCount: pickNumber(input.participantCount),
    estimatedMonthlyIncome: pickNumber(input.estimatedMonthlyIncome),
    estimatedAnnualReturn: pickNumber(input.estimatedAnnualReturn),
    durationDays: pickNumber(input.durationDays),
    status: (trimString(input.status) || 'pending') as CrowdfundingProject['status'],
    statusText: trimString(input.statusText),
    reviewRemark: trimString(input.reviewRemark),
    startTime: trimString(input.startTime),
    endTime: trimString(input.endTime),
    createdAt: trimString(input.createdAt),
    updatedAt: trimString(input.updatedAt),
    contactName: trimString(input.contactName),
    contactPhone: trimString(input.contactPhone),
    myShares: pickNumber(input.myShares),
    myInvestment: pickNumber(input.myInvestment),
    myIncome: pickNumber(input.myIncome),
    isParticipated: Boolean(input.isParticipated)
  }

  const model = pickObject(input.model)
  const initiator = pickObject(input.initiator)
  const riskDisclosure = pickObject(input.riskDisclosure)

  project.model = normalizeProjectModel(model)
  project.riskDisclosure = normalizeRiskDisclosure(riskDisclosure)

  project.initiator = {
    id: trimString(initiator.id),
    name: trimString(initiator.name),
    avatar: resolveAvatarUrl(trimString(initiator.avatar))
  }

  if (!project.statusText) {
    project.statusText = getCrowdfundingStatusText(project.status)
  }

  return project
}

export function normalizeCrowdfundingProjectListResponse(input: unknown) {
  return normalizePaginatedResponse(input, normalizeCrowdfundingProject)
}

export function normalizeCrowdfundingShare(input: LooseRecord): CrowdfundingShare {
  const project = pickObject(input.project)
  const model = pickObject(project.model)
  const status = trimString(project.status) || 'pending'
  const projectId = trimFirstString(input.projectId, project.id)
  const totalShares = pickNumber(project.totalShares)
  const progress = pickNumber(project.progress)
  const contactName = trimString(project.contactName)
  const contactPhone = trimString(project.contactPhone)
  const normalizedProject: CrowdfundingShare['project'] = {
    id: trimString(project.id),
    title: trimFirstString(project.title, project.projectNo, project.modelName),
    status: status as CrowdfundingShare['project']['status'],
    statusText: trimString(project.statusText) || getCrowdfundingStatusText(status),
    estimatedAnnualReturn: pickNumber(project.estimatedAnnualReturn),
    model: normalizeProjectModel({ ...model, modelName: project.modelName })
  }

  if (totalShares > 0) {
    normalizedProject.totalShares = totalShares
  }
  if (progress > 0) {
    normalizedProject.progress = progress
  }
  if (contactName) {
    normalizedProject.contactName = contactName
  }
  if (contactPhone) {
    normalizedProject.contactPhone = contactPhone
  }

  return {
    id: trimString(input.id),
    projectId,
    shares: pickFirstNumber(input.shares, input.shareCount, input.quantity),
    amount: pickNumber(input.amount),
    holdingDays: pickNumber(input.holdingDays),
    totalIncome: pickNumber(input.totalIncome),
    project: normalizedProject,
    exitRuleDisclosure: normalizeExitRuleDisclosure(pickObject(input.exitRuleDisclosure))
  }
}

export function normalizeCrowdfundingShareList(input: unknown) {
  return Array.isArray(input) ? input.map((item) => normalizeCrowdfundingShare(pickObject(item))) : []
}

export function normalizeShareTransaction(input: LooseRecord): ShareTransaction {
  const project = pickObject(input.project)
  const model = pickObject(project.model)
  const seller = normalizeSeller(pickObject(input.seller))
  const status = trimString(input.status)
  const shares = pickFirstNumber(input.shares, input.quantity, input.shareCount)
  const pricePerShare = pickNumber(input.pricePerShare)
  const referencePrice = pickNumber(input.referencePrice) || pricePerShare
  const priceChange =
    typeof input.priceChange === 'number'
      ? input.priceChange
      : referencePrice > 0
        ? Math.round(((pricePerShare - referencePrice) / referencePrice) * 100)
        : 0
  const projectStatus = trimString(project.status)

  return {
    id: trimString(input.id),
    projectId: trimFirstString(input.projectId, project.id),
    shareId: trimString(input.shareId),
    project: {
      id: trimString(project.id),
      title: trimFirstString(project.title, project.projectNo, project.modelName),
      model: normalizeProjectModel({ ...model, modelName: project.modelName }),
      totalShares: pickNumber(project.totalShares),
      progress: pickNumber(project.progress),
      status: projectStatus,
      statusText: trimString(project.statusText) || (projectStatus ? getCrowdfundingStatusText(projectStatus) : ''),
      estimatedAnnualReturn: pickNumber(project.estimatedAnnualReturn),
      contactName: trimString(project.contactName),
      contactPhone: trimString(project.contactPhone)
    },
    seller,
    quantity: shares,
    shares,
    pricePerShare,
    referencePrice,
    priceChange,
    returnRate: pickNumber(input.returnRate),
    holdingDays: pickNumber(input.holdingDays),
    totalIncome: pickNumber(input.totalIncome),
    exitRuleVersion: trimString(input.exitRuleVersion),
    exitConfirmedAt: trimString(input.exitConfirmedAt) || null,
    exitConfirmText: trimString(input.exitConfirmText) || null,
    status,
    statusText: trimString(input.statusText) || (status ? getCrowdfundingStatusText(status) : ''),
    listedAt: trimString(input.listedAt),
    createdAt: trimString(input.createdAt),
    updatedAt: trimString(input.updatedAt)
  }
}

export function normalizeShareMarketResponse(input: unknown) {
  return normalizePaginatedResponse(input, normalizeShareTransaction)
}

export function normalizeCrowdfundingIncomeRecord(input: LooseRecord): CrowdfundingIncomeRecord {
  const description = trimString(input.description)
  const title = trimFirstString(input.title, input.description, input.type)

  return {
    id: trimString(input.id),
    projectId: trimString(input.projectId),
    listingId: trimString(input.listingId),
    amount: pickNumber(input.amount),
    availableAmount: pickOptionalNumber(input.availableAmount),
    withdrawnAmount: pickOptionalNumber(input.withdrawnAmount),
    pendingWithdrawalAmount: pickOptionalNumber(input.pendingWithdrawalAmount),
    type: trimString(input.type),
    title,
    description,
    status: trimString(input.status),
    statusText: trimString(input.statusText),
    createdAt: trimString(input.createdAt)
  }
}

export function normalizeCrowdfundingIncomeResponse(input: unknown) {
  return normalizePaginatedResponse(input, normalizeCrowdfundingIncomeRecord)
}

export function normalizeCrowdfundingSelfUseAvailability(input: LooseRecord): CrowdfundingSelfUseAvailability {
  const quota = pickObject(input.quota)
  const stores = Array.isArray(input.stores) ? input.stores : []

  return {
    dates: pickStringArray(input.dates),
    maxDaysPerMonth: pickNumber(input.maxDaysPerMonth),
    quota: {
      period: trimString(quota.period),
      total: pickNumber(quota.total),
      used: pickNumber(quota.used),
      remaining: pickNumber(quota.remaining)
    },
    stores: stores
      .map((store): CrowdfundingSelfUseStore => {
        const storeRecord = pickObject(store)
        return {
          id: trimString(storeRecord.id),
          name: trimString(storeRecord.name),
          address: trimString(storeRecord.address)
        }
      })
      .filter((store) => store.id && store.name)
  }
}

export function createEmptyCrowdfundingSelfUseAvailability(): CrowdfundingSelfUseAvailability {
  return {
    dates: [],
    maxDaysPerMonth: 0,
    quota: { ...emptySelfUseQuota },
    stores: []
  }
}

export function getCrowdfundingIncomeAvailableAmount(record: CrowdfundingIncomeRecord): number {
  if (typeof record.availableAmount === 'number') {
    return Math.max(record.availableAmount, 0)
  }

  return Math.max(
    record.amount - (record.withdrawnAmount ?? 0) - (record.pendingWithdrawalAmount ?? 0),
    0
  )
}

export function isCrowdfundingIncomeRecordDeduction(record: CrowdfundingIncomeRecord): boolean {
  const type = (record.type || '').toLowerCase()
  return type === 'withdraw' || type === 'withdrawal'
}

export function getCrowdfundingErrorMessage(error: unknown, fallback = '操作失败，请重试') {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim()
  }

  if (error && typeof error === 'object') {
    const message = trimString((error as LooseRecord).message)
    if (message) {
      return message
    }
  }

  return fallback
}

export function createEmptyCrowdfundingProject() {
  return {
    ...emptyProject,
    initiator: { ...emptyInitiator },
    model: { ...emptyProjectModel },
    riskDisclosure: {
      ...emptyRiskDisclosure,
      projectSnapshot: { ...emptyRiskDisclosure.projectSnapshot },
      items: [...emptyRiskDisclosure.items],
      suitabilityQuestions: [...emptyRiskDisclosure.suitabilityQuestions]
    }
  }
}
