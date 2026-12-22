import { ownerShareSchema, unresolvedOwnerPlan, type OwnerShare } from './hosting-owner-plans.js'
import { createBusinessHttpError } from '../lib/http-error.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { customAlphabet } from 'nanoid'
import type {
  HostingOwnerCarApplication,
  HostingPurchaseApplication,
  HostingVehicleModel,
  FulfillmentTask,
  Prisma,
  Store
} from '@prisma/client'
import { nanoid } from 'nanoid'
import { enqueueMediaPromotionJob } from './media-promotion-service.js'

const applicationNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)
const taskNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

export const HOSTING_PURCHASE_PENDING_STATUSES = ['pending'] as const
export const HOSTING_OWNER_CAR_PENDING_STATUSES = ['pending'] as const
const OPEN_TASK_STATUSES = ['pending', 'accepted', 'in_progress'] as const

type HostingStoreRecord = Store & {
  city: {
    id: string
    name: string
  }
}

type HostingOwnerCarApplicationRecord = HostingOwnerCarApplication & {
  account?: {
    id: string
    nickname: string
    phone: string
  } | null
  city?: {
    id: string
    name: string
  } | null
  store?: {
    id: string
    name: string
    address: string
    phone: string
    latitude: number
    longitude: number
    businessHours: string
    vehicleCount: number
    rating: number
    images: Prisma.JsonValue
    facilities: Prisma.JsonValue
    services: Prisma.JsonValue
  } | null
  fulfillmentTasks?: Array<
    Pick<FulfillmentTask, 'id' | 'taskNo' | 'taskType' | 'status' | 'createdAt' | 'updatedAt'> & {
      assignee?: {
        id: string
        nickname: string
        phone: string
      } | null
    }
  >
}

type HostingPurchaseApplicationRecord = HostingPurchaseApplication & {
  account?: {
    id: string
    nickname: string
    phone: string
  } | null
  model?: {
    id: string
    name: string
    brand: string
    image: string
  } | null
}

function generateApplicationNo(prefix: string) {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `${prefix}${y}${m}${d}${applicationNoAlphabet()}`
}

function generateTaskNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `TK${y}${m}${d}${taskNoAlphabet()}`
}

function normalizeTransmission(transmission: string) {
  if (transmission === 'automatic') {
    return '自动挡'
  }

  if (transmission === 'manual') {
    return '手动挡'
  }

  return transmission
}

function toStringArray(value: Prisma.JsonValue | null | undefined) {
  if (!Array.isArray(value)) {
    return []
  }

  return value.filter((item): item is string => typeof item === 'string')
}

export function centsToYuan(value: number | null | undefined) {
  return Number((((value ?? 0) as number) / 100).toFixed(2))
}

export function yuanToCents(value: number | null | undefined) {
  return Math.round((value ?? 0) * 100)
}

export function toHostingStorePayload(store: HostingStoreRecord) {
  return {
    id: store.id,
    cityId: store.cityId,
    cityName: store.city.name,
    name: store.name,
    address: store.address,
    phone: store.phone,
    latitude: store.latitude,
    longitude: store.longitude,
    businessHours: store.businessHours,
    vehicleCount: store.vehicleCount,
    rating: store.rating,
    images: toStringArray(store.images),
    facilities: toStringArray(store.facilities),
    services: toStringArray(store.services)
  }
}

export function toHostingModelSummaryPayload(model: HostingVehicleModel) {
  return {
    id: model.id,
    name: model.name,
    brand: model.brand,
    image: model.image,
    price: centsToYuan(model.price),
    seats: model.seats,
    beds: model.beds,
    transmission: normalizeTransmission(model.transmission),
    length: model.length,
    features: toStringArray(model.detailedFeatures).slice(0, 6)
  }
}

export function toHostingModelDetailPayload(model: HostingVehicleModel) {
  return {
    id: model.id,
    name: model.name,
    brand: model.brand,
    image: model.image,
    images: toStringArray(model.images),
    price: centsToYuan(model.price),
    description: model.description,
    specs: {
      seats: model.seats,
      beds: model.beds,
      transmission: normalizeTransmission(model.transmission),
      length: model.length,
      width: model.width,
      height: model.height,
      weight: model.weight,
      fuelType: model.fuelType,
      displacement: model.displacement
    },
    hostingInfo: {
      insurance: model.insurance
    },
    detailedFeatures: toStringArray(model.detailedFeatures)
  }
}

export function toHostingPurchaseApplicationPayload(application: HostingPurchaseApplicationRecord) {
  return {
    id: application.id,
    applicationNo: application.applicationNo,
    source: application.source,
    status: application.status,
    modelId: application.modelId,
    modelName: application.model?.name ?? '',
    modelBrand: application.model?.brand ?? '',
    modelImage: application.model?.image ?? '',
    contactName: application.contactName,
    contactPhone: application.contactPhone,
    city: application.city,
    purchaseMethod: application.purchaseMethod,
    budget: centsToYuan(application.budget),
    remark: application.remark,
    reviewRemark: application.reviewRemark,
    reviewedAt: application.reviewedAt?.toISOString() ?? null,
    createdAt: application.createdAt.toISOString(),
    applicant: application.account
      ? {
          id: application.account.id,
          nickname: application.account.nickname,
          phone: application.account.phone
        }
      : null
  }
}

export function toHostingOwnerCarApplicationPayload(application: HostingOwnerCarApplicationRecord) {
  const verificationTask =
    application.fulfillmentTasks?.find((task) => task.taskType === 'hosting_verify') ?? null
  const assetSnapshot = application.assetSnapshot && typeof application.assetSnapshot === 'object' && !Array.isArray(application.assetSnapshot)
    ? application.assetSnapshot
    : {}

  return {
    id: application.id,
    applicationNo: application.applicationNo,
    ownerName: application.ownerName,
    revenueSharePercent: application.revenueSharePercent,
    phone: application.phone,
    cityId: application.cityId,
    cityName: application.city?.name ?? '',
    storeId: application.storeId,
    storeName: application.store?.name ?? '',
    licenseAssetId: application.licenseAssetId,
    photoAssetIds: toStringArray(application.photoAssetIds),
    status: application.status,
    mediaStatus: application.mediaStatus ?? 'ready',
    assetStatus: application.assetStatus ?? 'pending',
    vehicleId: application.vehicleId ?? null,
    bindingId: application.bindingId ?? null,
    contractNo: application.contractNo ?? null,
    contractFileAssetId: typeof assetSnapshot.contractFileAssetId === 'string' ? assetSnapshot.contractFileAssetId : null,
    signatureAssetId: typeof assetSnapshot.signatureAssetId === 'string' ? assetSnapshot.signatureAssetId : null,
    onboardedAt: application.onboardedAt?.toISOString() ?? null,
    reviewRemark: application.reviewRemark,
    reviewedAt: application.reviewedAt?.toISOString() ?? null,
    createdAt: application.createdAt.toISOString(),
    fulfillmentTaskId: verificationTask?.id ?? null,
    fulfillmentTaskNo: verificationTask?.taskNo ?? null,
    fulfillmentTaskStatus: verificationTask?.status ?? null,
    fulfillmentAssigneeId: verificationTask?.assignee?.id ?? null,
    fulfillmentAssigneeName: verificationTask?.assignee?.nickname ?? null,
    fulfillmentAssigneePhone: verificationTask?.assignee?.phone ?? null,
    applicant: application.account
      ? {
          id: application.account.id,
          nickname: application.account.nickname,
          phone: application.account.phone
        }
      : null
  }
}

async function createOwnerCarVerificationTask(
  tx: Prisma.TransactionClient,
  input: {
    applicationId: string
    operatorId: string
  }
) {
  const existingTask = await tx.fulfillmentTask.findFirst({
    where: {
      hostingOwnerCarApplicationId: input.applicationId,
      taskType: 'hosting_verify',
      status: {
        in: OPEN_TASK_STATUSES as unknown as string[]
      }
    },
    orderBy: [
      {
        updatedAt: 'desc'
      },
      {
        createdAt: 'desc'
      }
    ]
  })

  if (existingTask) {
    return existingTask
  }

  const task = await tx.fulfillmentTask.create({
    data: {
      taskNo: generateTaskNo(),
      hostingOwnerCarApplicationId: input.applicationId,
      taskType: 'hosting_verify',
      status: 'pending',
      createdById: input.operatorId
    }
  })

  await tx.fulfillmentTaskLog.create({
    data: {
      taskId: task.id,
      action: 'created',
      status: 'pending',
      note: 'auto created after owner-car hosting approval',
      operatorId: input.operatorId
    }
  })

  return task
}

export async function createHostingPurchaseApplication(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    modelId: string
    source: 'new_car_apply' | 'model_booking'
    contactName: string
    contactPhone: string
    city?: string
    purchaseMethod?: string
    budget?: number
    remark?: string
  }
) {
  const [account, model] = await Promise.all([
    tx.account.findFirst({
      where: { id: input.accountId, status: 'active', userType: 'customer' },
      select: { id: true }
    }),
    tx.hostingVehicleModel.findFirst({
      where: {
        id: input.modelId,
        status: 'active'
      }
    })
  ])

  if (!account) {
    throw createBusinessHttpError(403, '仅有效客户账号可提交购车托管申请')
  }

  if (!model) {
    throw createBusinessHttpError(404, '车型不存在或已下架')
  }

  return tx.hostingPurchaseApplication.create({
    data: {
      applicationNo: generateApplicationNo('HPA'),
      accountId: input.accountId,
      modelId: model.id,
      source: input.source,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      city: input.city ?? null,
      purchaseMethod: input.purchaseMethod ?? null,
      budget: typeof input.budget === 'number' ? input.budget : null,
      remark: input.remark ?? null,
      status: 'pending'
    },
    include: {
      model: {
        select: {
          id: true,
          name: true,
          brand: true,
          image: true
        }
      }
    }
  })
}

async function assertHostingDraftSession(
  tx: Prisma.TransactionClient,
  input: { sessionId: string; actorId: string; purpose: 'driver-license' | 'gallery'; assetIds: string[] }
) {
  const session = await tx.mediaUploadSession.findUnique({ where: { id: input.sessionId }, include: { assets: true } })
  if (!session || session.createdBy !== input.actorId) throw new Error('媒体上传会话不存在或无权使用')
  if (session.status !== 'draft' || session.expiresAt.getTime() <= Date.now()) throw new Error('媒体上传会话已过期或已绑定')
  if (session.domain !== 'hosting' || session.purpose !== input.purpose || session.visibility !== 'private') throw new Error('托管媒体上传会话用途或可见性无效')
  const sessionAssetIds = session.assets.map(asset => asset.id)
  if (sessionAssetIds.length !== input.assetIds.length || sessionAssetIds.some(id => !input.assetIds.includes(id))) {
    throw new Error('提交的媒体资产必须完整来自对应上传会话')
  }
  if (session.assets.some(asset => asset.uploadedBy !== input.actorId || asset.storageProvider !== 'oss' || !asset.objectKey)) {
    throw new Error('托管媒体资产必须为当前用户上传的 OSS 私有对象')
  }
}

export const hostingOwnerCarApplicationInclude = {
  account: { select: { id: true, nickname: true, phone: true } },
  city: { select: { id: true, name: true } },
  store: { select: { id: true, name: true, address: true, phone: true, latitude: true, longitude: true, businessHours: true, vehicleCount: true, rating: true, images: true, facilities: true, services: true } },
  fulfillmentTasks: {
    where: { taskType: 'hosting_verify' },
    include: { assignee: { select: { id: true, nickname: true, phone: true } } },
    orderBy: [{ updatedAt: 'desc' as const }, { createdAt: 'desc' as const }] as Prisma.FulfillmentTaskOrderByWithRelationInput[]
  }
} as const

export async function createHostingOwnerCarApplication(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    ownerName: string
    revenueSharePercent: OwnerShare
    phone: string
    cityId: string
    storeId: string
    licenseAssetId: string
    photoAssetIds: string[]
    licenseUploadSessionId: string
    photoUploadSessionId: string
    mediaOperationKey: string
  }
) {
  ownerShareSchema.parse(input.revenueSharePercent)
  const [account, city, store] = await Promise.all([
    tx.account.findUnique({
      where: { id: input.accountId },
      select: { id: true }
    }),
    tx.city.findUnique({
      where: { id: input.cityId },
      select: { id: true, name: true }
    }),
    tx.store.findUnique({
      where: { id: input.storeId },
      include: {
        city: {
          select: {
            id: true,
            name: true
          }
        }
      }
    })
  ])

  if (!account) {
    throw new Error('account not found')
  }

  if (!city) {
    throw new Error('city not found')
  }

  if (!store) {
    throw new Error('store not found')
  }

  if (store.cityId !== input.cityId) {
    throw new Error('store does not belong to city')
  }

  if (typeof tx.$queryRaw === 'function') {
    await acquireTransactionLock(tx, input.mediaOperationKey)
  }

  const existing = await tx.hostingOwnerCarApplication.findUnique({
    where: { mediaOperationKey: input.mediaOperationKey },
    include: hostingOwnerCarApplicationInclude
  })
  if (existing) {
    const samePhotos = JSON.stringify(toStringArray(existing.photoAssetIds)) === JSON.stringify(input.photoAssetIds)
    const sameApplication = existing.accountId === input.accountId &&
      existing.ownerName === input.ownerName &&
      (existing.revenueSharePercent ?? null) === (input.revenueSharePercent ?? null) &&
      existing.phone === input.phone &&
      existing.cityId === input.cityId &&
      existing.storeId === input.storeId &&
      existing.licenseAssetId === input.licenseAssetId &&
      samePhotos &&
      existing.licenseUploadSessionId === input.licenseUploadSessionId &&
      existing.photoUploadSessionId === input.photoUploadSessionId
    if (!sameApplication) throw new Error('媒体晋升操作键已绑定不同的申请参数')
    return existing
  }

  if (input.photoAssetIds.length < 2 || input.photoAssetIds.length > 9 || new Set(input.photoAssetIds).size !== input.photoAssetIds.length) {
    throw new Error('车辆照片数量必须为 2 至 9 张且不能重复')
  }
  if (!input.licenseAssetId.trim() || !input.licenseUploadSessionId.trim() || !input.photoUploadSessionId.trim()) {
    throw new Error('驾驶证和车辆照片上传会话不能为空')
  }
  await assertHostingDraftSession(tx, {
    sessionId: input.licenseUploadSessionId,
    actorId: input.accountId,
    purpose: 'driver-license',
    assetIds: [input.licenseAssetId]
  })
  await assertHostingDraftSession(tx, {
    sessionId: input.photoUploadSessionId,
    actorId: input.accountId,
    purpose: 'gallery',
    assetIds: input.photoAssetIds
  })

  const applicationId = `hoc_${nanoid(24)}`
  const application = await tx.hostingOwnerCarApplication.create({
    data: {
      id: applicationId,
      applicationNo: generateApplicationNo('HOC'),
      accountId: input.accountId,
      ownerName: input.ownerName,
      revenueSharePercent: input.revenueSharePercent,
      phone: input.phone,
      cityId: input.cityId,
      storeId: input.storeId,
      licenseAssetId: input.licenseAssetId,
      photoAssetIds: input.photoAssetIds,
      mediaStatus: 'pending',
      mediaOperationKey: input.mediaOperationKey,
      licenseUploadSessionId: input.licenseUploadSessionId,
      photoUploadSessionId: input.photoUploadSessionId,
      status: 'pending'
    },
    include: hostingOwnerCarApplicationInclude
  })

  await enqueueMediaPromotionJob({
    tx,
    operationKey: input.mediaOperationKey,
    actorId: input.accountId,
    ownerType: 'hosting_owner_car_application',
    ownerId: application.id,
    promotions: [
      { sessionId: input.licenseUploadSessionId, field: 'licenseAssetId', purpose: 'driver-license', visibility: 'private', assetIds: [input.licenseAssetId] },
      { sessionId: input.photoUploadSessionId, field: 'photoAssetIds', purpose: 'gallery', visibility: 'private', assetIds: input.photoAssetIds }
    ]
  })

  return tx.hostingOwnerCarApplication.findUniqueOrThrow({
    where: { id: application.id },
    include: hostingOwnerCarApplicationInclude
  })
}

export async function reviewHostingPurchaseApplication(
  tx: Prisma.TransactionClient,
  input: {
    applicationId: string
    reviewerId: string
    action: 'approve' | 'reject'
    reviewRemark?: string
  }
) {
  await tx.$queryRaw`SELECT id FROM HostingPurchaseApplication WHERE id = ${input.applicationId} FOR UPDATE`
  const application = await tx.hostingPurchaseApplication.findUnique({
    where: { id: input.applicationId }
  })

  if (!application) {
    throw new Error('purchase application not found')
  }

  if (
    !HOSTING_PURCHASE_PENDING_STATUSES.includes(
      application.status as (typeof HOSTING_PURCHASE_PENDING_STATUSES)[number]
    )
  ) {
    throw new Error('purchase application already reviewed')
  }

  return tx.hostingPurchaseApplication.update({
    where: { id: input.applicationId },
    data: {
      status: input.action === 'approve' ? 'approved' : 'rejected',
      reviewRemark: input.reviewRemark ?? null,
      reviewedAt: new Date(),
      reviewedById: input.reviewerId
    },
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      model: {
        select: {
          id: true,
          name: true,
          brand: true,
          image: true
        }
      }
    }
  })
}

export async function reviewHostingOwnerCarApplication(
  tx: Prisma.TransactionClient,
  input: {
    applicationId: string
    reviewerId: string
    action: 'approve' | 'reject'
    actorType: string
    reviewRemark?: string
  }
) {
  await tx.$queryRaw`SELECT id FROM HostingOwnerCarApplication WHERE id = ${input.applicationId} FOR UPDATE`
  const application = await tx.hostingOwnerCarApplication.findUnique({
    where: { id: input.applicationId }
  })

  if (!application) {
    throw new Error('owner-car application not found')
  }

  const unsigned = application.assetStatus === 'pending' && !application.bindingId && !application.contractNo &&
    !application.onboardedAt && !application.assetSnapshot
  const legacyReturn = input.action === 'reject' && [null, 60, 70].includes(application.revenueSharePercent) &&
    ['pending', 'verify_pending', 'verified'].includes(application.status)
  if (!unsigned || (application.status !== 'pending' && !legacyReturn)) {
    throw new Error('owner-car application already reviewed')
  }
  if (legacyReturn && !input.reviewRemark?.trim()) throw createBusinessHttpError(400, '请填写车主可见的退回原因')
  if (legacyReturn) {
    const openTasks = await tx.fulfillmentTask.findMany({ where: {
      hostingOwnerCarApplicationId: application.id, taskType: 'hosting_verify', status: { in: [...OPEN_TASK_STATUSES] }
    }, select: { id: true } })
    for (const task of openTasks) {
      const changed = await tx.fulfillmentTask.updateMany({ where: { id: task.id, status: { in: [...OPEN_TASK_STATUSES] } }, data: { status: 'cancelled' } })
      if (changed.count) await tx.fulfillmentTaskLog.create({ data: {
        taskId: task.id, action: 'cancelled', status: 'cancelled', operatorId: input.reviewerId, note: '旧托管申请已退回，核验任务已取消'
      } })
    }
  }

  if (input.action === 'approve' && application.mediaStatus !== 'ready') {
    throw new Error('托管申请媒体尚未完成，暂不能审核通过')
  }

  if (input.action === 'approve' && !ownerShareSchema.safeParse(application.revenueSharePercent).success) {
    throw new Error(unresolvedOwnerPlan)
  }

  const nextStatus = input.action === 'approve' ? 'verify_pending' : 'rejected'
  await tx.hostingOwnerCarApplication.update({
    where: { id: input.applicationId },
    data: {
      status: nextStatus,
      reviewRemark: input.reviewRemark ?? null,
      reviewedAt: new Date(),
      reviewedById: input.reviewerId
    }
  })

  if (input.action === 'approve') {
    await createOwnerCarVerificationTask(tx, {
      applicationId: input.applicationId,
      operatorId: input.reviewerId
    })
  }

  await tx.adminAuditLog.create({
    data: {
      module: 'hosting',
      action: 'hosting.owner_car.review',
      actorId: input.reviewerId,
      targetType: 'hosting_owner_car_application',
      targetId: application.id,
      reason: input.reviewRemark || null,
      before: { status: application.status },
      after: { status: nextStatus },
      metadata: { decision: input.action, source: input.actorType }
    }
  })

  const reviewedApplication = await tx.hostingOwnerCarApplication.findUnique({
    where: { id: input.applicationId },
    include: {
      account: {
        select: {
          id: true,
          nickname: true,
          phone: true
        }
      },
      city: {
        select: {
          id: true,
          name: true
        }
      },
      store: {
        select: {
          id: true,
          name: true,
          address: true,
          phone: true,
          latitude: true,
          longitude: true,
          businessHours: true,
          vehicleCount: true,
          rating: true,
          images: true,
          facilities: true,
          services: true
        }
      },
      fulfillmentTasks: {
        where: {
          taskType: 'hosting_verify'
        },
        include: {
          assignee: {
            select: {
              id: true,
              nickname: true,
              phone: true
            }
          }
        },
        orderBy: [
          {
            updatedAt: 'desc'
          },
          {
            createdAt: 'desc'
          }
        ]
      }
    }
  })

  if (!reviewedApplication) {
    throw new Error('owner-car application not found')
  }

  return reviewedApplication
}
