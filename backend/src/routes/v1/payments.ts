import { pendingRentalSplit } from '../../lib/pending-rental-split.js'
import { createOnlinePayment, clientPaymentParams, lockPaymentBusiness, refreshOnlinePayment } from '../../services/online-payment-service.js'
import { customAlphabet } from 'nanoid'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { success } from '../../lib/response.js'
import { assertRentalPrimaryPaymentAllowed, assertRentalVehicleChangePaymentAllowed, isRentalVehicleChange, progressRentalPayment } from '../../services/rental-payment-progression-service.js'
import { normalizeSystemSettingConfig } from '../../services/system-settings-service.js'
import { applyWalletOrderPayment, centsToYuan, refundWalletOrderPayment, yuanToCents } from '../../services/wallet-service.js'
import { matchesMediaObjectKey } from '../../lib/media-key.js'
import { resolveOssConfig } from '../../services/oss-config-service.js'
import { verifyPaymentPassword } from '../../services/payment-password-service.js'

const paymentNoAlphabet = customAlphabet('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ', 6)

const createPaymentSchema = z.object({
  authCode: z.string().trim().min(1).max(512).optional(),
  orderId: z.string().min(1),
  orderNo: z.string().optional(),
  paymentMethod: z.string().min(1),
  amount: z.number().nonnegative().optional(),
  retryPaymentNo: z.string().trim().min(1).optional(),
  splitPayment: z.array(
    z.object({
      method: z.string().min(1),
      amount: z.number().positive()
    })
  ).optional(),
  paymentPassword: z.string().optional()
})

const createTransferProofSchema = z.object({
  orderNo: z.string().min(1),
  assetIds: z.array(z.string().min(1)).min(1),
  remark: z.string().trim().max(200).optional()
}).strict()

function isAdminUser(request: { user: { userType: string } }) {
  return request.user.userType === 'pc_admin' || request.user.userType === 'mobile_admin'
}

function generatePaymentNo() {
  const now = new Date()
  const y = now.getFullYear()
  const m = `${now.getMonth() + 1}`.padStart(2, '0')
  const d = `${now.getDate()}`.padStart(2, '0')
  return `PM${y}${m}${d}${paymentNoAlphabet()}`
}

function normalizePaymentMethod(method: string): 'wechat' | 'alipay' | 'balance' | 'bank_transfer' | undefined {
  const normalized = method.trim().toLowerCase()

  switch (normalized) {
    case 'wechat':
    case 'wxpay':
      return 'wechat'
    case 'alipay':
      return 'alipay'
    case 'balance':
    case 'wallet':
      return 'balance'
    case 'bank_transfer':
    case 'transfer':
    case 'offline_transfer':
      return 'bank_transfer'
    default:
      return undefined
  }
}

function toPaymentPayload(payment: {
  paymentNo: string
  orderNo: string
  paymentMethod: string
  amount: number
  status: string
  paidAt: Date | null
  paymentParams?: unknown
}) {
  return {
    paymentNo: payment.paymentNo,
    orderNo: payment.orderNo,
    status: payment.status,
    method: payment.paymentMethod,
    paymentMethod: payment.paymentMethod,
    amount: centsToYuan(payment.amount),
    paidAt: payment.paidAt?.toISOString() ?? null,
    paymentParams: clientPaymentParams(payment.paymentParams)
  }
}

async function assertOrderAccess(
  request: { user: { sub: string; userType: string } },
  orderIdOrNo: string
) {
  const order = await prisma.order.findFirst({
    where: {
      OR: [
        { id: orderIdOrNo },
        { orderNo: orderIdOrNo }
      ]
    }
  })

  if (!order) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '订单不存在'
    }
  }

  if (!isAdminUser(request) && order.accountId !== request.user.sub) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '订单不存在'
    }
  }

  return {
    ok: true as const,
    order
  }
}

async function assertPaymentAccess(
  request: { user: { sub: string; userType: string } },
  paymentNo: string
) {
  const payment = await prisma.payment.findUnique({
    where: { paymentNo },
    include: {
      order: true
    }
  })

  if (!payment) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '支付单不存在'
    }
  }

  if (!isAdminUser(request) && payment.order.accountId !== request.user.sub) {
    return {
      ok: false as const,
      statusCode: 404,
      message: '支付单不存在'
    }
  }

  return {
    ok: true as const,
    payment
  }
}

function resolvePaymentRequest(body: z.infer<typeof createPaymentSchema>) {
  if (Array.isArray(body.splitPayment) && body.splitPayment.length > 1) {
    const items = body.splitPayment.map(item => ({ method: normalizePaymentMethod(item.method), amountCents: yuanToCents(item.amount) }))
    if (items.length !== 2 || items.some(item => !item.method) || !items.some(item => item.method === 'balance') || !items.some(item => item.method === 'wechat' || item.method === 'alipay')) return { ok: false as const, statusCode: 400, message: '组合支付必须为余额加微信或支付宝' }
    return { ok: true as const, split: items as Array<{ method: 'balance' | 'wechat' | 'alipay'; amountCents: number }>, paymentMethod: items[0].method!, amountCents: items.reduce((sum, item) => sum + item.amountCents, 0) }
  }

  const splitItem = body.splitPayment?.[0]
  const effectiveMethod = normalizePaymentMethod(splitItem?.method ?? body.paymentMethod)

  if (!effectiveMethod) {
    return {
      ok: false as const,
      statusCode: 400,
      message: '支付方式无效'
    }
  }

  const effectiveAmount = splitItem?.amount ?? body.amount

  if (typeof effectiveAmount !== 'number' || Number.isNaN(effectiveAmount) || effectiveAmount <= 0) {
    return {
      ok: false as const,
      statusCode: 400,
      message: '支付金额无效'
    }
  }

  return {
    ok: true as const,
    paymentMethod: effectiveMethod,
    amountCents: yuanToCents(effectiveAmount)
  }
}

async function transferRecipient() {
  const row = await prisma.systemConfig.findUnique({ where: { category: 'payment' } })
  const config = normalizeSystemSettingConfig('payment', row?.value)
  const enabled = Boolean(row && config.enabled && config.bankAccountName && config.bankAccountNo && config.bankName)
  return { enabled, bankAccountName: enabled ? config.bankAccountName : '', bankAccountNo: enabled ? config.bankAccountNo : '', bankName: enabled ? config.bankName : '' }
}

export async function registerPaymentRoutes(app: FastifyInstance) {
  app.get('/v1/payments/transfer-recipient', { preHandler: [app.authenticate] }, async () => success(await transferRecipient()))
  app.post('/v1/payments', { preHandler: [app.authenticate], config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = createPaymentSchema.parse(request.body)
    const resolvedPayment = resolvePaymentRequest(body)

    if (!resolvedPayment.ok) {
      return reply.status(resolvedPayment.statusCode).send({
        code: resolvedPayment.statusCode,
        message: resolvedPayment.message,
        data: null
      })
    }

    if (body.retryPaymentNo && !('split' in resolvedPayment && resolvedPayment.split)) {
      return reply.status(400).send({ code: 400, message: '请按原组合支付方式重试', data: null })
    }
    const orderResult = await assertOrderAccess(request, body.orderId)
    if (!orderResult.ok) {
      return reply.status(orderResult.statusCode).send({
        code: orderResult.statusCode,
        message: orderResult.message,
        data: null
      })
    }

    if (body.orderNo && body.orderNo !== orderResult.order.orderNo) {
      return reply.status(400).send({ code: 400, message: '订单号与订单 ID 不匹配', data: null })
    }

    if (['paid', 'ready'].includes(orderResult.order.status) && isRentalVehicleChange(orderResult.order.pricingSnapshot)) {
      const { paymentMethod, amountCents } = resolvedPayment
      if (('split' in resolvedPayment && resolvedPayment.split) || paymentMethod === 'bank_transfer') {
        return reply.status(400).send({ code: 400, message: '换车差价请选择余额、微信或支付宝单独支付', data: null })
      }
      if (paymentMethod !== 'balance') {
        const payment = await createOnlinePayment({ business: 'order', businessId: orderResult.order.id,
          accountId: request.user.sub, provider: paymentMethod, authCode: body.authCode, amountCents, vehicleChange: true })
        return success(toPaymentPayload(payment))
      }
      await verifyPaymentPassword(prisma, request.user.sub, body.paymentPassword ?? '')
      const payment = await prisma.$transaction(async tx => {
        const order = await assertRentalVehicleChangePaymentAllowed(tx, orderResult.order.id, request.user.sub, amountCents)
        if (await tx.payment.count({ where: { orderId: order.id, status: 'pending' } })) {
          throw createBusinessHttpError(409, '已有支付单处理中，请先确认原支付结果')
        }
        const created = await tx.payment.create({ data: { paymentNo: generatePaymentNo(), orderId: order.id,
          orderNo: order.orderNo, paymentMethod: 'balance', amount: amountCents, status: 'success', paidAt: new Date() } })
        await applyWalletOrderPayment(tx, { accountId: order.accountId, orderId: order.id, orderNo: order.orderNo, amount: amountCents, paymentId: created.id })
        await progressRentalPayment(tx, order.id)
        return created
      })
      return success(toPaymentPayload(payment))
    }

    if (orderResult.order.status !== 'pending') {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可创建支付单', data: null })
    }

    if (resolvedPayment.amountCents !== orderResult.order.actualAmount) {
      return reply.status(400).send({ code: 400, message: '支付金额必须与订单应付金额一致', data: null })
    }

    if ('split' in resolvedPayment && resolvedPayment.split && orderResult.order.accountId !== request.user.sub) {
      return reply.status(403).send({ code: 403, message: '仅订单本人可以组合支付', data: null })
    }
    const usesWallet = resolvedPayment.paymentMethod === 'balance' || ('split' in resolvedPayment && resolvedPayment.split?.some(item => item.method === 'balance'))
    if (usesWallet) await verifyPaymentPassword(prisma, request.user.sub, body.paymentPassword ?? '')

    if ('split' in resolvedPayment && resolvedPayment.split) {
      const walletPart = resolvedPayment.split.find(item => item.method === 'balance')!
      const channelPart = resolvedPayment.split.find(item => item.method !== 'balance')!
      if (body.paymentMethod !== channelPart.method ||
          body.amount === undefined || yuanToCents(body.amount) !== resolvedPayment.amountCents || walletPart.amountCents <= 0 || channelPart.amountCents <= 0) {
        return reply.status(400).send({ code: 400, message: '组合支付渠道或金额不匹配', data: null })
      }
      let balancePaymentId: string | undefined
      try {
        const attempt = await prisma.$transaction(async tx => {
          const currentOrder = await assertRentalPrimaryPaymentAllowed(tx, orderResult.order.id)
          if (currentOrder.actualAmount !== resolvedPayment.amountCents) throw new Error('订单金额已变化，请刷新后付款')
          if (currentOrder.accountId !== request.user.sub) throw new Error('仅订单本人可以支付')
          const active = await tx.payment.findMany({ where: { orderId: currentOrder.id, status: { in: ['pending', 'success'] } } })
          if (active.length || body.retryPaymentNo) {
            const split = pendingRentalSplit(currentOrder, active)
            if (!split || split.balanceCents !== walletPart.amountCents || split.channelCents !== channelPart.amountCents ||
                split.paymentMethod !== channelPart.method || (body.retryPaymentNo && body.retryPaymentNo !== split.paymentNo)) {
              throw new Error('原支付单已变化，请先确认支付结果')
            }
            return { retryPaymentNo: split.paymentNo }
          }
          const balancePayment = await tx.payment.create({ data: { paymentNo: generatePaymentNo(), orderId: orderResult.order.id, orderNo: orderResult.order.orderNo, paymentMethod: 'balance', amount: walletPart.amountCents, status: 'success', paidAt: new Date() } })
          await applyWalletOrderPayment(tx, { accountId: orderResult.order.accountId, orderId: orderResult.order.id, orderNo: orderResult.order.orderNo, amount: walletPart.amountCents, paymentId: balancePayment.id })
          return { balancePaymentId: balancePayment.id }
        })
        balancePaymentId = attempt.balancePaymentId
        const onlinePayment = await createOnlinePayment({ retryPaymentNo: attempt.retryPaymentNo, business: 'order', businessId: orderResult.order.id, accountId: request.user.sub, provider: channelPart.method as 'wechat' | 'alipay', authCode: body.authCode, amountCents: channelPart.amountCents })
        return success({ balanceAmount: centsToYuan(walletPart.amountCents), channelPayment: toPaymentPayload(onlinePayment) })
      } catch (error) {
        if (balancePaymentId) await prisma.$transaction(async tx => {
          await lockPaymentBusiness(tx, 'order', orderResult.order.id)
          const order = await tx.order.findUniqueOrThrow({ where: { id: orderResult.order.id }, select: { status: true } })
          if (order.status === 'cancelled') return
          if (await tx.payment.count({ where: { orderId: orderResult.order.id, paymentMethod: { in: ['wechat', 'alipay'] }, status: { in: ['pending', 'success'] } } })) return
          if (await tx.paymentRefund.count({ where: { paymentId: balancePaymentId } })) return
          const reversed = await tx.payment.updateMany({ where: { id: balancePaymentId, status: 'success' }, data: { status: 'refunded' } })
          if (!reversed.count) return
          await refundWalletOrderPayment(tx, { accountId: orderResult.order.accountId, orderId: orderResult.order.id, orderNo: orderResult.order.orderNo, amount: walletPart.amountCents })
        }).catch(() => undefined)
        return reply.status(400).send({ code: 400, message: error instanceof Error ? error.message : '组合支付失败', data: null })
      }
    }
    if (resolvedPayment.paymentMethod === 'balance') {
      let payment

      try {
        payment = await prisma.$transaction(async (tx) => {
          const currentOrder = await assertRentalPrimaryPaymentAllowed(tx, orderResult.order.id)
          if (currentOrder.actualAmount !== resolvedPayment.amountCents) throw new Error('订单金额已变化，请刷新后付款')
          const activePayment = await tx.payment.findFirst({ where: { orderId: orderResult.order.id, status: { in: ['pending', 'success'] } } })
          if (activePayment) throw new Error('已有支付单处理中，请先确认原支付结果')

          const createdPayment = await tx.payment.create({
            data: {
              paymentNo: generatePaymentNo(),
              orderId: orderResult.order.id,
              orderNo: orderResult.order.orderNo,
              paymentMethod: 'balance',
              amount: orderResult.order.actualAmount,
              status: 'success',
              paidAt: new Date()
            }
          })
          await applyWalletOrderPayment(tx, {
            accountId: orderResult.order.accountId,
            orderId: orderResult.order.id,
            orderNo: orderResult.order.orderNo,
            amount: orderResult.order.actualAmount,
            paymentId: createdPayment.id
          })

          const progression = await progressRentalPayment(tx, orderResult.order.id)
          if (!progression.eligible) throw new Error(progression.reason ?? '订单暂不可推进付款')

          return createdPayment
        })
      } catch (error) {
        const message = error instanceof Error ? error.message : '余额支付失败'
        const statusCode = message === '钱包余额不足' ? 400 : message.includes('支付') ? 409 : 404
        return reply.status(statusCode).send({
          code: statusCode,
          message,
          data: null
        })
      }

      return success(toPaymentPayload(payment))
    }

    if (resolvedPayment.paymentMethod === 'bank_transfer') {
      return reply.status(400).send({ code: 400, message: '请通过转账凭证入口提交线下支付', data: null })
    }
    const payment = await createOnlinePayment({ business: 'order', businessId: orderResult.order.id,
      accountId: request.user.sub, provider: resolvedPayment.paymentMethod, authCode: body.authCode })
    return success(toPaymentPayload(payment))
  })

  app.get('/v1/payments/:paymentNo/status', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { paymentNo: string }
    const paymentResult = await assertPaymentAccess(request, params.paymentNo)

    if (!paymentResult.ok) {
      return reply.status(paymentResult.statusCode).send({
        code: paymentResult.statusCode,
        message: paymentResult.message,
        data: null
      })
    }

    await refreshOnlinePayment(paymentResult.payment)
    const latest = await prisma.payment.findUniqueOrThrow({ where: { id: paymentResult.payment.id } })
    return success(toPaymentPayload(latest))
  })

  app.post('/v1/payments/transfer-proof', { preHandler: [app.authenticate], config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = createTransferProofSchema.parse(request.body)
    const orderResult = await assertOrderAccess(request, body.orderNo)

    if (!orderResult.ok) {
      return reply.status(orderResult.statusCode).send({
        code: orderResult.statusCode,
        message: orderResult.message,
        data: null
      })
    }

    if (orderResult.order.status !== 'pending') {
      return reply.status(409).send({ code: 409, message: '当前订单状态不可提交转账凭证', data: null })
    }

    if (!(await transferRecipient()).enabled) return reply.status(409).send({ code: 409, message: '平台暂未配置转账收款账户，请选择其他支付方式', data: null })

    const [activeOnlinePayment, latestTransferPayment] = await Promise.all([
      prisma.payment.findFirst({
        where: {
          orderId: orderResult.order.id,
          paymentMethod: {
            not: 'bank_transfer'
          },
          status: {
            in: ['pending', 'success']
          }
        },
        orderBy: {
          createdAt: 'desc'
        }
      }),
      prisma.payment.findFirst({
        where: {
          orderId: orderResult.order.id,
          paymentMethod: 'bank_transfer'
        },
        orderBy: {
          createdAt: 'desc'
        }
      })
    ])

    if (activeOnlinePayment) {
      return reply.status(409).send({ code: 409, message: '当前订单已存在在线支付记录', data: null })
    }

    if (latestTransferPayment?.status === 'success') {
      return reply.status(409).send({ code: 409, message: '当前订单的转账凭证已审核通过', data: null })
    }

    const assetIds = body.assetIds
    const assets = await prisma.fileAsset.findMany({ where: { id: { in: assetIds }, uploadedBy: request.user.sub, storageProvider: 'oss', objectKey: { not: null }, mimeType: { startsWith: 'image/' } }, select: { id: true, objectKey: true } })
    const ossConfig = await resolveOssConfig(prisma)
    if (assets.length !== new Set(assetIds).size || assets.some(asset => !matchesMediaObjectKey(asset.objectKey, { domain: 'payments', entityId: orderResult.order.id, purpose: 'transfer-proof', visibility: 'private' }, ossConfig.pathPrefix))) return reply.status(400).send({ code: 400, message: '转账凭证资产无效或不属于当前订单', data: null })

    const proof = await prisma.$transaction(async (tx) => {
      const currentOrder = await assertRentalPrimaryPaymentAllowed(tx, orderResult.order.id)
      const config = await tx.systemConfig.findUnique({ where: { category: 'payment' } })
      const recipient = normalizeSystemSettingConfig('payment', config?.value)
      if (!config || !recipient.enabled || !recipient.bankAccountName || !recipient.bankAccountNo || !recipient.bankName) throw new Error('平台暂未配置转账收款账户')
      if (await tx.payment.count({ where: { orderId: currentOrder.id, paymentMethod: { not: 'bank_transfer' }, status: { in: ['pending', 'success'] } } })) throw new Error('当前订单已存在其他支付记录')
      const latestTransferPayment = await tx.payment.findFirst({ where: { orderId: currentOrder.id, paymentMethod: 'bank_transfer' }, orderBy: { createdAt: 'desc' } })
      if (latestTransferPayment?.status === 'success') throw new Error('当前订单转账已审核通过')
      const payment =
        latestTransferPayment?.status === 'pending'
          ? latestTransferPayment
          : await tx.payment.create({
              data: {
                paymentNo: generatePaymentNo(),
                orderId: orderResult.order.id,
                orderNo: orderResult.order.orderNo,
                paymentMethod: 'bank_transfer',
                amount: currentOrder.actualAmount,
                status: 'pending',
                paymentParams: {
                  provider: 'bank_transfer',
                  reviewRequired: true,
                  source: 'transfer_proof'
                }
              }
            })

      const createdProof = await tx.transferProof.create({
        data: {
          paymentId: payment.id,
          orderNo: orderResult.order.orderNo,
          assetIds,
          remark: body.remark || null,
          reviewStatus: 'pending'
        }
      })

      await tx.orderStatusLog.create({
        data: {
          orderId: orderResult.order.id,
          status: orderResult.order.status,
          message: '已提交转账凭证，待后台审核'
        }
      })

      return {
        proof: createdProof,
        payment
      }
    })

    return success({
      proofId: proof.proof.id,
      paymentNo: proof.payment.paymentNo,
      orderNo: proof.proof.orderNo,
      status: 'submitted',
      assetIds: Array.isArray(proof.proof.assetIds) ? proof.proof.assetIds : [],
      remark: proof.proof.remark,
      submittedAt: proof.proof.createdAt.toISOString()
    })
  })
}
