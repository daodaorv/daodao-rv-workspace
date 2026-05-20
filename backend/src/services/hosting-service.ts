import { customAlphabet } from 'nanoid'
import type {
  HostingOwnerCarApplication,
  HostingPurchaseApplication,
  HostingVehicleModel,
  FulfillmentTask,
  Prisma,
  Store
} from '@prisma/client'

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
      minMonthlyIncome: centsToYuan(model.minMonthlyIncome),
      profitShare: model.profitShare,
      estimatedYearlyIncome: centsToYuan(model.estimatedYearlyIncome),
      subsidyPolicy: model.subsidyPolicy,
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

  return {
    id: application.id,
    applicationNo: application.applicationNo,
    ownerName: application.ownerName,
    phone: application.phone,
    cityId: application.cityId,
    cityName: application.city?.name ?? '',
    storeId: application.storeId,
    storeName: application.store?.name ?? '',
    licenseImage: application.licenseImage,
    photos: toStringArray(application.photos),
    status: application.status,
    assetStatus: application.assetStatus ?? 'pending',
    vin: application.vin ?? null,
    vehicleId: application.vehicleId ?? null,
    bindingId: application.bindingId ?? null,
    contractNo: application.contractNo ?? null,
    contractFileUrl: application.contractFileUrl ?? null,
    signatureAssetUrl: application.signatureAssetUrl ?? null,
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
    tx.account.findUnique({
      where: { id: input.accountId },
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
    throw new Error('account not found')
  }

  if (!model) {
    throw new Error('hosting model not found')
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

export async function createHostingOwnerCarApplication(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    ownerName: string
    phone: string
    cityId: string
    storeId: string
    licenseImage: string
    photos: string[]
  }
) {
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

  return tx.hostingOwnerCarApplication.create({
    data: {
      applicationNo: generateApplicationNo('HOC'),
      accountId: input.accountId,
      ownerName: input.ownerName,
      phone: input.phone,
      cityId: input.cityId,
      storeId: input.storeId,
      licenseImage: input.licenseImage,
      photos: input.photos,
      status: 'pending'
    },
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
    reviewRemark?: string
  }
) {
  const application = await tx.hostingOwnerCarApplication.findUnique({
    where: { id: input.applicationId }
  })

  if (!application) {
    throw new Error('owner-car application not found')
  }

  if (
    !HOSTING_OWNER_CAR_PENDING_STATUSES.includes(
      application.status as (typeof HOSTING_OWNER_CAR_PENDING_STATUSES)[number]
    )
  ) {
    throw new Error('owner-car application already reviewed')
  }

  await tx.hostingOwnerCarApplication.update({
    where: { id: input.applicationId },
    data: {
      status: input.action === 'approve' ? 'verify_pending' : 'rejected',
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
