import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { prisma } from '../../lib/prisma.js'
import {
  createMembershipInfoPayload,
  findDefaultMembershipPackage,
  findMembershipPackageById,
  findPublicMembershipPackageById,
  getPublicMembershipBenefits,
  getPublicMembershipPackages,
  issueMembershipEntitlementsForPackage,
  recordMembershipOrder
} from '../../services/membership-service.js'
import { createUnifiedBusinessPayment } from '../../services/unified-business-payment-service.js'

const membershipPurchaseSchema = z.object({
  packageId: z.string().trim().min(1),
  autoRenew: z.boolean().optional().default(false),
  paymentMethod: z.enum(['wechat', 'alipay', 'balance']),
  authCode: z.string().trim().optional()
})

function addMonths(base: Date, months: number) {
  const next = new Date(base)
  next.setMonth(next.getMonth() + months)
  return next
}

async function resolveAccountMembershipPackage(accountPackageId: string | null) {
  if (accountPackageId) {
    const packageRecord = await findMembershipPackageById(prisma, accountPackageId)
    if (packageRecord) {
      return packageRecord
    }
  }

  return findDefaultMembershipPackage(prisma)
}

export async function registerMembershipRoutes(app: FastifyInstance) {
  app.get('/v1/membership/info', { preHandler: [app.authenticate] }, async (request) => {
    const account = await prisma.account.findUniqueOrThrow({
      where: { id: request.user.sub },
      select: {
        id: true,
        memberTagName: true,
        memberStartedAt: true,
        memberEndsAt: true,
        memberAutoRenew: true,
        memberPackageId: true
      }
    })

    const membershipPackage = await resolveAccountMembershipPackage(account.memberPackageId)
    return success(createMembershipInfoPayload(account, membershipPackage))
  })

  app.get('/v1/membership/packages', async () => {
    return success(await getPublicMembershipPackages(prisma))
  })

  app.get('/v1/membership/benefits', async () => {
    return success(await getPublicMembershipBenefits(prisma))
  })

  app.post('/v1/membership/enable-auto-renew', { preHandler: [app.authenticate] }, async (request) => {
    const account = await prisma.account.findUniqueOrThrow({
      where: { id: request.user.sub },
      select: {
        memberPackageId: true
      }
    })
    const membershipPackage = await resolveAccountMembershipPackage(account.memberPackageId)
    const packageId = membershipPackage?.id ?? account.memberPackageId ?? null

    await prisma.account.update({
      where: { id: request.user.sub },
      data: {
        memberTagName: 'PLUS会员',
        memberStartedAt: new Date(),
        memberEndsAt: addMonths(new Date(), 12),
        memberAutoRenew: true,
        ...(packageId ? { memberPackageId: packageId } : {})
      }
    })

    return success({ autoRenew: true })
  })

  app.post('/v1/membership/purchase', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = membershipPurchaseSchema.parse(request.body)
    const pkg = await findPublicMembershipPackageById(prisma, body.packageId)
    if (!pkg) {
      return reply.status(404).send({ code: 404, message: 'membership package not found', data: null })
    }

    const startAt = new Date()
    const endAt = addMonths(startAt, pkg.durationMonths)
    const timestamp = Date.now()
    const orderId = `${request.user.sub}-membership-${timestamp}`
    const orderNo = `MB${timestamp}`

    if (body.paymentMethod === 'wechat' || body.paymentMethod === 'alipay') {
      await recordMembershipOrder(prisma, { orderId, orderNo, accountId: request.user.sub, packageId: pkg.id, orderType: 'purchase', paymentMethod: body.paymentMethod, amount: pkg.price, autoRenew: body.autoRenew, activated: false, occurredAt: startAt })
      const payment = await createUnifiedBusinessPayment({ businessType: 'membership', businessId: orderId, accountId: request.user.sub, provider: body.paymentMethod, amount: pkg.price, authCode: body.authCode ?? '' })
      return success({ orderId, orderNo, amount: pkg.price, paymentMethod: body.paymentMethod, autoRenew: body.autoRenew, activated: false, payment })
    }

    await prisma.account.update({
      where: { id: request.user.sub },
      data: {
        memberTagName: 'PLUS会员',
        memberStartedAt: startAt,
        memberEndsAt: endAt,
        memberAutoRenew: body.autoRenew,
        memberPackageId: pkg.id
      }
    })

    if (body.paymentMethod === 'balance') {
      await issueMembershipEntitlementsForPackage(prisma, {
        accountId: request.user.sub,
        membershipPackage: pkg,
        sourceType: 'membership_purchase',
        sourceId: orderNo,
        reason: '会员购买发放',
        validFrom: startAt
      })
    }

    await recordMembershipOrder(prisma, {
      orderId,
      orderNo,
      accountId: request.user.sub,
      packageId: pkg.id,
      orderType: 'purchase',
      paymentMethod: body.paymentMethod,
      amount: pkg.price,
      autoRenew: body.autoRenew,
      activated: body.paymentMethod === 'balance',
      occurredAt: startAt
    })

    return success({
      orderId,
      orderNo,
      amount: pkg.price,
      paymentMethod: body.paymentMethod,
      autoRenew: body.autoRenew,
      activated: body.paymentMethod === 'balance'
    })
  })

  app.post('/v1/membership/renew', { preHandler: [app.authenticate] }, async (request, reply) => {
    const body = membershipPurchaseSchema.parse(request.body)
    const pkg = await findPublicMembershipPackageById(prisma, body.packageId)
    if (!pkg) {
      return reply.status(404).send({ code: 404, message: 'membership package not found', data: null })
    }

    const account = await prisma.account.findUniqueOrThrow({
      where: { id: request.user.sub },
      select: {
        memberEndsAt: true
      }
    })

    const base = account.memberEndsAt && account.memberEndsAt.getTime() > Date.now() ? account.memberEndsAt : new Date()
    const nextEndAt = addMonths(base, pkg.durationMonths)

    const startAt = account.memberEndsAt ?? new Date()
    const timestamp = Date.now()
    const orderId = `${request.user.sub}-membership-renew-${timestamp}`
    const orderNo = `MR${timestamp}`

    if (body.paymentMethod === 'wechat' || body.paymentMethod === 'alipay') {
      await recordMembershipOrder(prisma, { orderId, orderNo, accountId: request.user.sub, packageId: pkg.id, orderType: 'renew', paymentMethod: body.paymentMethod, amount: pkg.price, autoRenew: body.autoRenew, activated: false, occurredAt: new Date() })
      const payment = await createUnifiedBusinessPayment({ businessType: 'membership', businessId: orderId, accountId: request.user.sub, provider: body.paymentMethod, amount: pkg.price, authCode: body.authCode ?? '' })
      return success({ orderId, orderNo, amount: pkg.price, paymentMethod: body.paymentMethod, autoRenew: body.autoRenew, activated: false, payment })
    }

    await prisma.account.update({
      where: { id: request.user.sub },
      data: {
        memberTagName: 'PLUS会员',
        memberStartedAt: startAt,
        memberEndsAt: nextEndAt,
        memberAutoRenew: body.autoRenew,
        memberPackageId: pkg.id
      }
    })

    if (body.paymentMethod === 'balance') {
      await issueMembershipEntitlementsForPackage(prisma, {
        accountId: request.user.sub,
        membershipPackage: pkg,
        sourceType: 'membership_renew',
        sourceId: orderNo,
        reason: '会员续费发放',
        validFrom: new Date()
      })
    }

    await recordMembershipOrder(prisma, {
      orderId,
      orderNo,
      accountId: request.user.sub,
      packageId: pkg.id,
      orderType: 'renew',
      paymentMethod: body.paymentMethod,
      amount: pkg.price,
      autoRenew: body.autoRenew,
      activated: body.paymentMethod === 'balance',
      occurredAt: new Date()
    })

    return success({
      orderId,
      orderNo,
      amount: pkg.price,
      paymentMethod: body.paymentMethod,
      autoRenew: body.autoRenew,
      activated: body.paymentMethod === 'balance'
    })
  })

  app.post('/v1/membership/cancel-auto-renew', { preHandler: [app.authenticate] }, async (request) => {
    await prisma.account.update({
      where: { id: request.user.sub },
      data: {
        memberAutoRenew: false
      }
    })

    return success({ autoRenew: false })
  })
}
