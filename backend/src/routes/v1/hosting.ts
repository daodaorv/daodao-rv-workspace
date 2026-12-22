import { ownerPlans, ownerShareSchema, invalidOwnerPlan } from '../../services/hosting-owner-plans.js'
import { cancelParkingBeforeIntake, lockParkingApplication, notifyParkingStorePaid, parkingCancellationSource, parkingDeliverySchema, updateParkingDelivery } from '../../services/static-parking-lifecycle.js'
import { listStaticParkingAddons, priceStaticParking, staticParkingAddonSelections } from '../../services/static-parking-addons.js'
import { sellableStaticParkingPlan } from '../../lib/static-parking-pricing.js'
import { acquireTransactionLock } from '../../lib/transaction-lock.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { addStaticParkingMonths } from '../../lib/static-parking-months.js'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import {
  centsToYuan,
  createHostingOwnerCarApplication,
  hostingOwnerCarApplicationInclude,
  createHostingPurchaseApplication,
  toHostingModelDetailPayload,
  toHostingModelSummaryPayload,
  toHostingOwnerCarApplicationPayload,
  toHostingPurchaseApplicationPayload,
  toHostingStorePayload,
  yuanToCents
} from '../../services/hosting-service.js'
import {
  getHostingIncomeDetail,
  getHostingIncomeSummary,
  getHostingVehicleIncomeMap,
  hasActiveHostingReservation,
  listHostingVehicleBlockedRanges,
  toHostingVehicleDetailPayload,
  toHostingVehicleSummaryPayload
} from '../../services/hosting-income-service.js'
import { consumeWalletFunds } from '../../services/wallet-funding-service.js'
import { verifyPaymentPassword } from '../../services/payment-password-service.js'
import { createWalletWithdrawalRequest } from '../../services/wallet-service.js'
import { createUnifiedBusinessPayment, refreshParkingCancellationRefund, submitUnifiedBusinessRefund } from '../../services/unified-business-payment-service.js'
import { createUnifiedBusinessRefundRequest } from '../../services/unified-business-payment-service.js'
import { createOssAssetMover } from '../../services/media-asset-service.js'
import { processMediaPromotionJob } from '../../services/media-promotion-service.js'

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
  licenseAssetId: z.string().trim().min(1),
  photoAssetIds: z.array(z.string().trim().min(1)).min(2).max(9),
  licenseUploadSessionId: z.string().trim().min(1),
  photoUploadSessionId: z.string().trim().min(1),
  ownerName: z.string().trim().min(1).max(30),
  phone: phoneSchema,
  cityId: z.string().trim().min(1),
  storeId: z.string().trim().min(1),
  revenueSharePercent: ownerShareSchema
})

const hostingStoreQuerySchema = z.object({
  cityId: z.string().trim().min(1).optional()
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
  accountName: z.string().trim().min(1).max(40),
  paymentPassword: z.string()
})

function sendError(reply: { status: (code: number) => { send: (payload: unknown) => unknown } }, statusCode: number, message: string) {
  return reply.status(statusCode).send({
    code: statusCode,
    message,
    data: null
  })
}

function respondToPurchaseError(request: FastifyRequest, reply: FastifyReply, error: unknown) {
  if (error instanceof z.ZodError) return sendError(reply, 400, '请核对购车托管申请资料')
  if (error instanceof Error && 'statusCode' in error && (error.statusCode === 403 || error.statusCode === 404)) {
    return sendError(reply, error.statusCode, error.message)
  }
  request.log.error({ type: error instanceof Error ? error.name : 'unknown' }, 'hosting purchase application failed')
  return sendError(reply, 500, '暂时无法提交申请，请稍后重试')
}

function mapOwnerCarErrorStatus(message: string) {
  if (message === 'account not found' || message === 'city not found' || message === 'store not found') {
    return 404
  }

  if (message === '媒体晋升操作键已绑定不同的申请参数' || message === '媒体晋升操作键已绑定不同的媒体参数' || message === '媒体晋升操作键已绑定不同的操作人') {
    return 409
  }

  return 400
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
  app.get('/v1/hosting/old-car/plans', async () => success(ownerPlans))
  app.get('/v1/hosting/applications/progress', { preHandler: [app.authenticate] }, async request => {
    const where = { accountId: request.user.sub }
    const select = { id: true, applicationNo: true, status: true, createdAt: true, reviewRemark: true } as const
    const orderBy = [{ createdAt: 'desc' }, { id: 'desc' }] as const
    const [purchase, ownerCar] = await Promise.all([
      app.prisma.hostingPurchaseApplication.findMany({ where, select, orderBy: [...orderBy] }),
      app.prisma.hostingOwnerCarApplication.findMany({ where, orderBy: [...orderBy], select: {
        ...select, assetStatus: true, revenueSharePercent: true,
        fulfillmentTasks: { where: { taskType: 'hosting_verify' }, select: { status: true }, orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }], take: 1 }
      } })
    ])
    const progress = ({ id, applicationNo, status, createdAt, reviewRemark }: typeof purchase[number]) => ({
      id, applicationNo, status, createdAt, rejectionReason: status === 'rejected' ? reviewRemark?.trim() || null : null
    })
    return success({ purchase: purchase.map(progress), ownerCar: ownerCar.map(row => ({
      ...progress(row), assetStatus: row.assetStatus, revenueSharePercent: row.revenueSharePercent,
      fulfillmentTaskStatus: row.fulfillmentTasks[0]?.status ?? null
    })) })
  })

  app.get('/v1/hosting/static-parking/plans', async () => success({
    serviceType: 'static_parking',
    title: '房车静态停放托管',
    description: '车主只停不运营，含24h监控、月度清洁、电瓶养护、水电补给、会员权益',
    plans: await app.prisma.staticParkingPlan.findMany({ where: sellableStaticParkingPlan, orderBy: [{ vehicleType: 'asc' }, { months: 'asc' }] }),
    benefits: ['24h监控', '月度清洁', '电瓶养护', '水电补给', '会员权益']
  }))

  app.get('/v1/hosting/static-parking/addons', async () => {
    const fees = await listStaticParkingAddons(app.prisma)
    return success({ items: fees.map(({ id, version, name, priceCents, description, descriptionContent }) => ({ id, version, name, priceCents, description, descriptionContent })) })
  })

  app.post('/v1/hosting/static-parking/apply', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = z.object({ planId: z.string().min(1), storeId: z.string().min(1), ownerName: z.string().trim().min(1).max(40), contactPhone: phoneSchema, licensePlate: z.string().trim().toUpperCase().min(5).max(15), vehicleName: z.string().trim().min(1).max(80), feeSelections: staticParkingAddonSelections, confirmedAmount: z.number().int().positive().optional() }).parse(request.body)
    return app.prisma.$transaction(async tx => {
      const plan = await tx.staticParkingPlan.findFirst({ where: { id: body.planId, ...sellableStaticParkingPlan } }); if (!plan) return sendError(reply,404,'套餐不存在或已下架')
      const store = await tx.store.findFirst({ where: { id: body.storeId, status: 'active', ...(plan.parkingType === 'indoor' ? { staticParkingIndoor: true } : { staticParkingOutdoor: true }) } })
      if (!store) return sendError(reply, 400, '所选门店暂不提供该场地静态托管服务')
      const price = await priceStaticParking(tx, plan.packageFee, body.feeSelections, body.confirmedAmount)
      const a = await tx.staticParkingApplication.create({ data: { id: crypto.randomUUID(), applicationNo:`SP-${crypto.randomUUID()}`, accountId:request.user.sub, planId:plan.id, months:plan.months, totalFee: price.amount, feeSnapshot: price.feeSnapshot, storeId: store.id, ownerName: body.ownerName, contactPhone: body.contactPhone, licensePlate: body.licensePlate, vehicleName: body.vehicleName, parkingType: plan.parkingType } })
      return success(a)
    })
  })
  app.get('/v1/hosting/static-parking/applications', { preHandler: [app.authenticate] }, async (req) => {
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20) }).parse(req.query)
    const where = { accountId: req.user.sub }
    const [applications, total] = await Promise.all([
      app.prisma.staticParkingApplication.findMany({ where, include: { plan: true, vehicle: true, store: { select: { id: true, name: true, address: true, phone: true, latitude: true, longitude: true } } }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize }),
      app.prisma.staticParkingApplication.count({ where })
    ])
    return success({ applications, pagination: { current: query.page, pageSize: query.pageSize, total, pages: total === 0 ? 0 : Math.ceil(total / query.pageSize) } })
  })
  app.put('/v1/hosting/static-parking/:id/delivery', { preHandler: [app.authenticate] }, async req => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const delivery = parkingDeliverySchema.extend({ expectedUpdatedAt: z.string().datetime() }).parse(req.body)
    return success(await app.prisma.$transaction(tx => updateParkingDelivery(tx, { id, accountId: req.user.sub, delivery })))
  })
  app.post('/v1/hosting/static-parking/:id/cancel', { preHandler: [app.authenticate] }, async req => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    z.object({}).strict().parse(req.body ?? {})
    await app.prisma.$transaction(tx => cancelParkingBeforeIntake(tx, id, req.user.sub))
    const refunds = await app.prisma.businessOnlineRefund.findMany({
      where: {
        accountId: req.user.sub, businessType: { in: ['static_parking', 'static_parking_renewal'] },
        AND: [{ metadata: { path: '$.source', equals: parkingCancellationSource } }, { metadata: { path: '$.applicationId', equals: id } }]
      }
    })
    for (const refund of refunds) {
      try {
        if (refund.status === 'APPROVED') await submitUnifiedBusinessRefund({ refundNo: refund.refundNo })
        else await refreshParkingCancellationRefund(refund.refundNo)
      } catch {
        req.log.warn({ refundNo: refund.refundNo }, '静态停放退款等待渠道确认')
      }
    }
    return success(await app.prisma.staticParkingApplication.findFirstOrThrow({ where: { id, accountId: req.user.sub } }))
  })
  app.post('/v1/hosting/static-parking/:id/pay', { preHandler: [app.authenticate] }, async (req) => {
    const { id } = z.object({ id: z.string() }).parse(req.params)
    const body = z.object({ method: z.enum(['balance', 'wechat', 'alipay']), authCode: z.string().trim().optional(), paymentPassword: z.string().optional() }).parse(req.body)
    if (body.method === 'balance') await verifyPaymentPassword(app.prisma, req.user.sub, body.paymentPassword ?? '')
    if (body.method === 'wechat' || body.method === 'alipay') {
      const application = await app.prisma.staticParkingApplication.findFirst({ where: { id, accountId: req.user.sub } })
      if (!application) throw createBusinessHttpError(404, '申请不存在')
      if (application.status !== 'APPROVED' || application.paymentStatus !== 'UNPAID') throw createBusinessHttpError(409, '申请尚未审核通过或已支付')
      const payment = await createUnifiedBusinessPayment({ businessType: 'static_parking', businessId: id, accountId: req.user.sub, provider: body.method, amount: application.totalFee, authCode: body.authCode ?? '' })
      return success({ applicationId: id, paymentNo: payment.paymentNo, paymentParams: payment.paymentParams })
    }
    const fail = (message: string) => createBusinessHttpError(409, message)
    return success(await app.prisma.$transaction(async (tx) => {
      await lockParkingApplication(tx, id)
      const application = await tx.staticParkingApplication.findFirst({ where: { id, accountId: req.user.sub } })
      if (!application) throw createBusinessHttpError(404, '申请不存在')
      if (application.paymentStatus === 'PAID') return application
      const pending = await tx.businessOnlinePayment.count({ where: { businessType: 'static_parking', businessId: id, status: 'pending' } })
      if (pending) throw fail('已有在线支付处理中，请先确认原支付结果')
      const claimed = await tx.staticParkingApplication.updateMany({ where: { id, accountId: req.user.sub, status: 'APPROVED', paymentStatus: 'UNPAID' }, data: { paymentStatus: 'PAID' } })
      if (!claimed.count) throw fail('申请尚未审核通过或已支付')
      let consumed
      try { consumed = await consumeWalletFunds(tx, { accountId: req.user.sub, amount: application.totalFee, relatedType: 'static_parking_payment', relatedId: id, description: '静态停放套餐支付' }) } catch { throw fail('余额不足，请先充值') }
      const payment = await tx.staticParkingPayment.create({ data: { applicationId: id, amount: application.totalFee, status: 'PAID', transactionNo: `BAL-${crypto.randomUUID()}`, walletAllocationSnapshot: consumed.allocations } })
      await tx.walletTransaction.create({ data: { accountId: req.user.sub, type: 'expense', source: 'static_parking', status: 'completed', amount: application.totalFee, balanceAfter: consumed.balanceAfter, description: '静态停放套餐支付', relatedType: 'static_parking_payment', relatedId: payment.id } })
      await notifyParkingStorePaid(tx, application)
      return tx.staticParkingApplication.findUniqueOrThrow({ where: { id } })
    }))
  })
  app.post('/v1/hosting/static-parking/payments/:paymentId/callback', async (_req, reply) => sendError(reply, 403, '不支持未经验证的支付回调'))
  app.post('/v1/hosting/static-parking/:id/renew', { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const body = z.object({
      months: z.union([z.literal(1), z.literal(3), z.literal(12)]),
      confirmedAmount: z.number().int().positive(),
      feeSelections: staticParkingAddonSelections,
      method: z.enum(['balance', 'wechat', 'alipay']).default('balance'),
      authCode: z.string().trim().optional(),
      paymentPassword: z.string().optional()
    }).parse(req.body)
    if (body.method === 'balance') await verifyPaymentPassword(app.prisma, req.user.sub, body.paymentPassword ?? '')
    const idempotencyKey = String(req.headers['idempotency-key'] ?? '').trim()
    if (!idempotencyKey || idempotencyKey.length > 120) return sendError(reply, 400, '请提供有效的幂等键')
    const selectionKey = (items: { feeId: string; version: number }[]) =>
      JSON.stringify(items.map(({ feeId, version }) => [feeId, version]).sort())
    const renewal = await app.prisma.$transaction(async (tx) => {
      await acquireTransactionLock(tx, `static_parking_renewal:${idempotencyKey}`)
      await tx.$queryRaw`SELECT \`id\` FROM \`StaticParkingApplication\` WHERE \`id\` = ${id} FOR UPDATE`
      const application = await tx.staticParkingApplication.findFirst({ where: { id, accountId: req.user.sub }, include: { plan: true } })
      if (!application) throw createBusinessHttpError(404, '申请不存在')
      const existing = await tx.staticParkingRenewal.findUnique({ where: { idempotencyKey } })
      if (existing) {
        const saved = existing.feeSnapshot as { items: { feeId: string; version: number }[] } | null
        if (existing.applicationId !== id || existing.months !== body.months || existing.amount !== body.confirmedAmount ||
          selectionKey(saved?.items ?? []) !== selectionKey(body.feeSelections)) {
          throw createBusinessHttpError(409, '幂等键已用于其他续费请求')
        }
        if (existing.status !== 'PAID' && body.method === 'balance') {
          throw createBusinessHttpError(409, '该续费已有在线支付处理中')
        }
        return existing
      }
      if (!['APPROVED', 'ACTIVE'].includes(application.status) || application.paymentStatus !== 'PAID') throw createBusinessHttpError(409, '申请当前状态不可续费')
      const currentPlan = await tx.staticParkingPlan.findFirst({ where: { AND: [sellableStaticParkingPlan], parkingType: application.plan.parkingType, vehicleType: application.plan.vehicleType, months: body.months } })
      if (!currentPlan) throw createBusinessHttpError(409, '当前续费周期暂无上架套餐')
      const price = await priceStaticParking(tx, currentPlan.packageFee, body.feeSelections, body.confirmedAmount)
      const { amount } = price
      if (body.method !== 'balance') {
        return tx.staticParkingRenewal.create({ data: { applicationId: id, months: body.months, amount, feeSnapshot: price.feeSnapshot, status: 'PENDING', idempotencyKey } })
      }
      await tx.$queryRaw`SELECT \`id\` FROM \`Account\` WHERE \`id\` = ${req.user.sub} FOR UPDATE`
      let consumed
      try { consumed = await consumeWalletFunds(tx, { accountId: req.user.sub, amount, relatedType: 'static_parking_renewal', relatedId: idempotencyKey, description: '静态停放续费' }) } catch { throw createBusinessHttpError(409, '余额不足，请先充值') }
      const created = await tx.staticParkingRenewal.create({ data: { applicationId: application.id, months: body.months, amount, feeSnapshot: price.feeSnapshot, status: 'PAID', idempotencyKey } })
      await tx.staticParkingPayment.create({ data: { applicationId: application.id, amount, status: 'PAID', transactionNo: `BAL-RENEW-${created.id}`, walletAllocationSnapshot: consumed.allocations } })
      await tx.walletTransaction.create({ data: { accountId: req.user.sub, type: 'expense', source: 'static_parking', status: 'completed', amount, balanceAfter: consumed.balanceAfter, description: '静态停放续费', relatedType: 'static_parking_renewal', relatedId: created.id } })
      if (application.endAt) {
        const next = addStaticParkingMonths(application.endAt, body.months)
        await tx.staticParkingApplication.update({ where: { id }, data: { endAt: next, nextRenewalAt: next } })
      }
      return created
    }, { isolationLevel: 'ReadCommitted' })
    if (renewal.status === 'PAID' || body.method === 'balance') return success(renewal)
    const payment = await createUnifiedBusinessPayment({ businessType: 'static_parking_renewal', businessId: renewal.id, accountId: req.user.sub, provider: body.method, amount: renewal.amount, authCode: body.authCode ?? '' })
    return success({ renewal, paymentNo: payment.paymentNo, paymentParams: payment.paymentParams })
  })
  app.post('/v1/hosting/static-parking/:id/refund', { preHandler: [app.authenticate] }, async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const body = z.object({ amount: z.number().int().positive(), reason: z.string().trim().max(200).optional() }).parse(req.body)
    const idempotencyKey = String(req.headers['idempotency-key'] ?? '').trim()
    if (!idempotencyKey || idempotencyKey.length > 120) return sendError(reply, 400, '请提供有效的幂等键')
    const channelPayment = await app.prisma.businessOnlinePayment.findFirst({ where: { businessType: 'static_parking', businessId: id, accountId: req.user.sub, status: 'success' }, orderBy: { createdAt: 'desc' } })
    if (channelPayment) {
      try {
        const created = await createUnifiedBusinessRefundRequest({ paymentNo: channelPayment.paymentNo, accountId: req.user.sub, amount: Number((body as { amount: unknown }).amount), reason: String((body as { reason?: unknown }).reason || '静态停放退款'), idempotencyKey })
        return success(created)
      } catch (error) {
        return sendError(reply, 409, error instanceof Error ? error.message : '静态停放渠道退款申请失败')
      }
    }
    const application = await app.prisma.staticParkingApplication.findFirst({
      where: { id, accountId: req.user.sub }, select: { paymentStatus: true }
    })
    if (!application) return sendError(reply, 404, '申请不存在')
    if (application.paymentStatus !== 'PAID') return sendError(reply, 409, '申请尚未支付，不可退款')
    return sendError(reply, 409, '当前退款需先核对原支付记录，请联系客服')
  })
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
        status: { in: ['active', 'paused'] }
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
      request.user.sub,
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
        status: { in: ['active', 'paused'] }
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
    const incomeMap = await getHostingVehicleIncomeMap(app.prisma, request.user.sub, [binding.vehicleId])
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
      return respondToPurchaseError(request, reply, error)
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
      return respondToPurchaseError(request, reply, error)
    }
  })

  app.post('/v1/hosting/old-car/apply', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const parsed = ownerCarApplySchema.safeParse(request.body)
      if (!parsed.success) return sendError(reply, 400, parsed.error.issues.some(issue => issue.path[0] === 'revenueSharePercent') ? invalidOwnerPlan : '请核对自有车托管申请资料')
      const body = parsed.data
      const mediaOperationKey = `hosting-owner-car:${request.user.sub}:${body.licenseUploadSessionId}:${body.photoUploadSessionId}`
      const application = await app.prisma.$transaction((tx) =>
        createHostingOwnerCarApplication(tx, {
          accountId: request.user.sub,
          ownerName: body.ownerName,
          revenueSharePercent: body.revenueSharePercent,
          phone: body.phone,
          cityId: body.cityId,
          storeId: body.storeId,
          licenseAssetId: body.licenseAssetId,
          photoAssetIds: body.photoAssetIds,
          licenseUploadSessionId: body.licenseUploadSessionId,
          photoUploadSessionId: body.photoUploadSessionId,
          mediaOperationKey
        }), { timeout: 30_000 })

      // Try the first promotion immediately so the normal path remains fast,
      // while the persisted job and worker cover process crashes or OSS outages.
      const job = await app.prisma.mediaPromotionJob.findUnique({ where: { operationKey: mediaOperationKey } })
      if (job) {
        try {
          const storage = await createOssAssetMover(app.prisma)
          await processMediaPromotionJob(app.prisma, storage, job.id)
        } catch (error) {
          app.log.warn({ err: error, jobId: job.id }, '托管媒体晋升未即时完成，将由持久化任务重试')
        }
      }

      const latestApplication = await app.prisma.hostingOwnerCarApplication.findUnique({
        where: { id: application.id },
        include: hostingOwnerCarApplicationInclude
      })

      return success({
        ...toHostingOwnerCarApplicationPayload(latestApplication ?? application),
        success: true,
        message: '申请已提交'
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'failed to submit owner-car application'
      const statusCode = typeof (error as { statusCode?: unknown })?.statusCode === 'number'
        ? (error as { statusCode: number }).statusCode
        : mapOwnerCarErrorStatus(message)
      return sendError(reply, statusCode, message)
    }
  })


  app.post('/v1/hosting/withdraw', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      const body = hostingWithdrawSchema.parse(request.body)
      await verifyPaymentPassword(app.prisma, request.user.sub, body.paymentPassword)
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
