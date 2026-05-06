import type {
  CrowdfundingProject,
  CrowdfundingProjectInitiator,
  CrowdfundingProjectModel,
  CrowdfundingShare,
  CrowdfundingVehicleModel,
  CreateCrowdfundingProjectParams,
  ParticipateCrowdfundingParams
} from '../types/crowdfunding'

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
  isParticipated: false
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

function pickNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function pickObject(value: unknown) {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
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
    contactPhone: trimString(input.contactPhone)
  }

  const remark = trimOptionalString(input.remark)
  if (remark) {
    payload.remark = remark
  }

  return payload
}

export function normalizeCrowdfundingModelSummary(input: LooseRecord): CrowdfundingVehicleModel {
  const images = pickStringArray(input.images)
  const thumbnail = trimString(input.thumbnail) || images[0] || ''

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

export function normalizeCrowdfundingProject(input: LooseRecord): CrowdfundingProject {
  const project = {
    ...emptyProject,
    id: trimString(input.id),
    projectNo: trimString(input.projectNo),
    title: trimString(input.title),
    description: trimString(input.description),
    images: pickStringArray(input.images),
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

  project.model = {
    id: trimString(model.id),
    name: trimString(model.name),
    brand: trimString(model.brand),
    thumbnail: trimString(model.thumbnail)
  }

  project.initiator = {
    id: trimString(initiator.id),
    name: trimString(initiator.name),
    avatar: trimString(initiator.avatar)
  }

  if (!project.statusText) {
    project.statusText =
      {
        pending: '待审核',
        funding: '募集中',
        success: '募集完成',
        rejected: '已驳回'
      }[project.status] || project.status
  }

  return project
}

export function normalizeCrowdfundingShare(input: LooseRecord): CrowdfundingShare {
  const project = pickObject(input.project)
  const model = pickObject(project.model)

  return {
    id: trimString(input.id),
    projectId: trimString(input.projectId),
    shares: pickNumber(input.shares),
    amount: pickNumber(input.amount),
    holdingDays: pickNumber(input.holdingDays),
    totalIncome: pickNumber(input.totalIncome),
    project: {
      id: trimString(project.id),
      title: trimString(project.title),
      status: (trimString(project.status) || 'pending') as CrowdfundingShare['project']['status'],
      statusText: trimString(project.statusText),
      estimatedAnnualReturn: pickNumber(project.estimatedAnnualReturn),
      model: {
        id: trimString(model.id),
        name: trimString(model.name),
        brand: trimString(model.brand),
        thumbnail: trimString(model.thumbnail)
      }
    }
  }
}

export function createEmptyCrowdfundingProject() {
  return {
    ...emptyProject,
    initiator: { ...emptyInitiator },
    model: { ...emptyProjectModel }
  }
}
