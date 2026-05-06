import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import {
  centsToYuan,
  createHostingOwnerCarApplication,
  createHostingPurchaseApplication,
  toHostingModelDetailPayload,
  toHostingModelSummaryPayload,
  toHostingOwnerCarApplicationPayload,
  toHostingPurchaseApplicationPayload,
  toHostingStorePayload,
  yuanToCents
} from '../../services/hosting-service.js'
import {
  createHostingSelfUseRequest,
  getHostingIncomeDetail,
  getHostingIncomeSummary,
  getHostingVehicleIncomeMap,
  hasActiveHostingReservation,
  listHostingVehicleBlockedRanges,
  toHostingIncomeSummaryPayload,
  toHostingSelfUseRequestPayload,
  toHostingVehicleDetailPayload,
  toHostingVehicleSummaryPayload
} from '../../services/hosting-self-use-service.js'
import { createWalletWithdrawalRequest } from '../../services/wallet-service.js'

const phoneSchema = z.string().trim().regex(/^1[3-9]\d{9}$/)

const newCarApplySchema = z.object({
  modelId: z.string().trim().min(1),
  name: z.string().trim().min(1).max(30),
  phone: phoneSchema,
  city: z.string().trim().max(30).optional(),
  purchaseMethod: z.enum(['full', 'loan']).optional(),
  budget: z.number().positive().optional(),
  remark: z.string().trim().max(200).optional()
})

const modelBookingSchema = z.object({
  modelId: z.string().trim().min(1),
  name: z.string().trim().min(1).max(30),
  phone: phoneSchema,
  city: z.string().trim().max(30).optional(),
  remark: z.string().trim().max(200).optional()
})

const ownerCarApplySchema = z.object({
  licenseImage: z.string().trim().url(),
  photos: z.array(z.string().trim().url()).min(2).max(9),
  ownerName: z.string().trim().min(1).max(30),
  phone: phoneSchema,
  cityId: z.string().trim().min(1),
  storeId: z.string().trim().min(1)
})

const hostingStoreQuerySchema = z.object({
  cityId: z.string().trim().min(1).optional()
})

const selfUseApplySchema = z.object({
  vehicleId: z.string().trim().min(1),
  pickupStoreId: z.string().trim().min(1),
  returnStoreId: z.string().trim().min(1),
  pickupTime: z.string().trim().min(1),
  returnTime: z.string().trim().min(1),
  insurancePlan: z.enum(['basic', 'standard', 'comprehensive']).optional(),
  differentLocation: z.boolean().default(false),
  serviceFee: z.number().min(0),
  insuranceFee: z.number().min(0),
  crossCityFee: z.number().min(0),
  totalFee: z.number().min(0)
})

const hostingIncomeDetailQuerySchema = z.object({
  vehicleId: z.string().trim().min(1).optional(),
  startDate: z.string().trim().min(1).optional(),
  endDate: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const hostingWithdrawSchema = z.object({
  amount: z.number().positive(),
  method: z.enum(['wechat', 'alipay', 'bank']),
  account: z.string().trim().min(1).max(100),
  accountName: z.string().trim().min(1).max(40)
})

function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, statusCode: number, message: string) {
  return reply.status(statusCode).send({
    code: statusCode,
    message,
    data: null
  })
}

function mapPurchaseErrorStatus(message: string) {
  if (message === 'account not found' || message === 'hosting model not found') {
    return 404
  }

  return 400
}

function mapOwnerCarErrorStatus(message: string) {
  if (message === 'account not found' || message === 'city not found' || message === 'store not found') {
    return 404
  }

  return 400
}

function mapSelfUseErrorStatus(message: string) {
  if (message === 'hosting vehicle binding not found' || message === 'store not found') {
    return 404
  }

  if (message === 'hosting self-use window unavailable') {
    return 409
  }

  return 400
}

function parseDateInput(value: string) {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00`
    : value.replace(' ', 'T')
  const parsed = new Date(normalized)

  if (Number.isNaN(parsed.getTime())) {
    return null
  }

  return parsed
}

function parseDateBoundaryInput(value: string, boundary: 'start' | 'end') {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? boundary === 'end'
      ? `${value}T23:59:59.999`
      : `${value}T00:00:00`
    : value.replace(' ', 'T')
  const parsed = new Date(normalized)

  if (Number.isNaN(parsed.getTime())) {
    return null
  }

  return parsed
}

async function buildPurchaseApplicationResponse(
  app: FastifyInstance,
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
  const application = await app.prisma.$transaction((tx) =>
    createHostingPurchaseApplication(tx, {
      accountId: input.accountId,
      modelId: input.modelId,
      source: input.source,
      contactName: input.contactName,
      contactPhone: input.contactPhone,
      city: input.city,
      purchaseMethod: input.purchaseMethod,
      budget: input.budget,
      remark: input.remark
    })
  )

  return success({
    ...toHostingPurchaseApplicationPayload(application),
    success: true,
    message: '申请已提交'
  })
}

export async function registerHostingRoutes(app: FastifyInstance) {
  app.get('/v1/hosting/income', { preHandler: [app.authenticate] }, async (request) => {
    const payload = await getHostingIncomeSummary(app.prisma, {
      accountId: request.user.sub
    })

    return success(payload)
  })

  app.get('/v1/hosting/vehicles', { preHandler: [app.authenticate] }, async (request) => {
    const bindings = await app.prisma.hostingVehicleBinding.findMany({
      where: {
        accountId: request.user.sub,
        status: 'active'
      },
      include: {
        account: {
          select: {
            id: true,
            nickname: true,
            phone: true
          }
        },
        vehicle: {
          include: {
            store: {
              include: {
                city: true
              }
            }
          }
        }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    })
    const incomeMap = await getHostingVehicleIncomeMap(
      app.prisma,
      bindings.map((binding) => binding.vehicleId)
    )

    const activeReservedVehicleIds = new Set(
      (
        await app.prisma.order.findMany({
          where: {
            vehicleId: {
              in: bindings.map((binding) => binding.vehicleId)
            },
            status: {
              in: ['pending', 'paid', 'confirmed', 'ready', 'in_use']
            },
            returnTime: {
              gte: new Date()
            }
          },
          select: {
            vehicleId: true
          }
        })
      ).map((item) => item.vehicleId)
    )

    return success(
      bindings.map((binding) =>
        toHostingVehicleSummaryPayload(binding, {
          hasActiveReservation: activeReservedVehicleIds.has(binding.vehicleId),
          todayIncome: incomeMap.get(binding.vehicleId)?.todayIncome ?? 0,
          monthIncome: incomeMap.get(binding.vehicleId)?.monthIncome ?? 0,
          totalIncome: incomeMap.get(binding.vehicleId)?.totalIncome ?? 0
        })
      )
    )
  })

  app.get('/v1/hosting/vehicles/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const binding = await app.prisma.hostingVehicleBinding.findFirst({
      where: {
        accountId: request.user.sub,
        vehicleId: id,
        status: 'active'
      },
      include: {
        account: {
          select: {
            id: true,
            nickname: true,
            phone: true
          }
        },
        vehicle: {
          include: {
            store: {
              include: {
                city: true
              }
            }
          }
        }
      }
    })

    if (!binding) {
      return sendError(reply, 404, 'hosting vehicle not found')
    }

    const [blockedRanges, hasActiveReservation] = await Promise.all([
      listHostingVehicleBlockedRanges(app.prisma, binding.vehicleId),
      hasActiveHostingReservation(app.prisma, binding.vehicleId)
    ])
    const incomeMap = await getHostingVehicleIncomeMap(app.prisma, [binding.vehicleId])
    const income = incomeMap.get(binding.vehicleId)

    return success(
      toHostingVehicleDetailPayload(binding, {
        blockedRanges,
        hasActiveReservation,
        todayIncome: income?.todayIncome ?? 0,
        monthIncome: income?.monthIncome ?? 0,
        totalIncome: income?.totalIncome ?? 0
      })
    )
  })

  app.get('/v1/hosting/income/detail', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const query = hostingIncomeDetailQuerySchema.parse(request.query)
      const startDate = query.startDate ? parseDateBoundaryInput(query.startDate, 'start') : null
      const endDate = query.endDate ? parseDateBoundaryInput(query.endDate, 'end') : null

      if ((query.startDate && !startDate) || (query.endDate && !endDate)) {
        return sendError(reply, 400, 'invalid hosting income detail date range')
      }

      const payload = await getHostingIncomeDetail(app.prisma, {
        accountId: request.user.sub,
        vehicleId: query.vehicleId,
        startDate: startDate ?? undefined,
        endDate: endDate ?? undefined,
        page: query.page,
        pageSize: query.pageSize
      })

      return success(payload)
    } catch (error) {
      return sendError(reply, 400, error instanceof Error ? error.message : 'invalid hosting income detail query')
    }
  })

  app.get('/v1/hosting/models/popular', async () => {
    const models = await prisma.hostingVehicleModel.findMany({
      where: {
        status: 'active',
        isPopular: true
      },
      orderBy: [{ sort: 'asc' }, { createdAt: 'desc' }]
    })

    return success(models.map(toHostingModelSummaryPayload))
  })

  app.get('/v1/hosting/models/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const model = await prisma.hostingVehicleModel.findFirst({
      where: {
        id,
        status: 'active'
      }
    })

    if (!model) {
      return sendError(reply, 404, 'hosting model not found')
    }

    return success(toHostingModelDetailPayload(model))
  })

  app.get('/v1/hosting/stores', async (request, reply) => {
    try {
      const query = hostingStoreQuerySchema.parse(request.query)
      const stores = await prisma.store.findMany({
        where: query.cityId ? { cityId: query.cityId } : undefined,
        include: {
          city: {
            select: {
              id: true,
              name: true
            }
          }
        },
        orderBy: [{ cityId: 'asc' }, { name: 'asc' }]
      })

      return success(stores.map(toHostingStorePayload))
    } catch (error) {
      return sendError(reply, 400, error instanceof Error ? error.message : 'invalid hosting store query')
    }
  })

  app.post('/v1/hosting/new-car/apply', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = newCarApplySchema.parse(request.body)
      return await buildPurchaseApplicationResponse(app, {
        accountId: request.user.sub,
        modelId: body.modelId,
        source: 'new_car_apply',
        contactName: body.name,
        contactPhone: body.phone,
        city: body.city,
        purchaseMethod: body.purchaseMethod,
        budget: typeof body.budget === 'number' ? yuanToCents(body.budget) : undefined,
        remark: body.remark
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to submit purchase application'
      return sendError(reply, mapPurchaseErrorStatus(message), message)
    }
  })

  app.post('/v1/hosting/models/booking', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = modelBookingSchema.parse(request.body)
      return await buildPurchaseApplicationResponse(app, {
        accountId: request.user.sub,
        modelId: body.modelId,
        source: 'model_booking',
        contactName: body.name,
        contactPhone: body.phone,
        city: body.city,
        remark: body.remark
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to submit model booking'
      return sendError(reply, mapPurchaseErrorStatus(message), message)
    }
  })

  app.post('/v1/hosting/old-car/apply', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = ownerCarApplySchema.parse(request.body)
      const application = await app.prisma.$transaction((tx) =>
        createHostingOwnerCarApplication(tx, {
          accountId: request.user.sub,
          ownerName: body.ownerName,
          phone: body.phone,
          cityId: body.cityId,
          storeId: body.storeId,
          licenseImage: body.licenseImage,
          photos: body.photos
        })
      )

      return success({
        ...toHostingOwnerCarApplicationPayload(application),
        success: true,
        message: '申请已提交'
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to submit owner-car application'
      return sendError(reply, mapOwnerCarErrorStatus(message), message)
    }
  })

  app.post('/v1/hosting/self-use/apply', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = selfUseApplySchema.parse(request.body)
      const pickupTime = parseDateInput(body.pickupTime)
      const returnTime = parseDateInput(body.returnTime)

      if (!pickupTime || !returnTime || returnTime <= pickupTime) {
        return sendError(reply, 400, 'invalid self-use time range')
      }

      const application = await app.prisma.$transaction((tx) =>
        createHostingSelfUseRequest(tx, {
          accountId: request.user.sub,
          vehicleId: body.vehicleId,
          pickupStoreId: body.pickupStoreId,
          returnStoreId: body.returnStoreId,
          pickupTime,
          returnTime,
          insurancePlan: body.insurancePlan,
          differentLocation: body.differentLocation,
          serviceFee: body.serviceFee,
          insuranceFee: body.insuranceFee,
          crossCityFee: body.crossCityFee,
          totalFee: body.totalFee
        })
      )

      if (!application) {
        return sendError(reply, 500, 'failed to create self-use application')
      }

      return success(toHostingSelfUseRequestPayload(application))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to submit self-use application'
      return sendError(reply, mapSelfUseErrorStatus(message), message)
    }
  })

  app.post('/v1/hosting/withdraw', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = hostingWithdrawSchema.parse(request.body)
      const withdrawal = await app.prisma.$transaction((tx) =>
        createWalletWithdrawalRequest(tx, {
          accountId: request.user.sub,
          amount: yuanToCents(body.amount),
          accountType: body.method,
          accountInfo: `${body.accountName} ${body.account}`.trim()
        })
      )

      return success({
        id: withdrawal.id,
        withdrawalNo: withdrawal.withdrawalNo,
        amount: centsToYuan(withdrawal.amount),
        accountType: withdrawal.accountType,
        accountInfo: withdrawal.accountInfo,
        status: withdrawal.status,
        createdAt: withdrawal.createdAt.toISOString()
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to submit hosting withdraw'
      return sendError(reply, 400, message)
    }
  })
}
