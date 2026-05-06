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
  getPublicMembershipPackages
} from '../../services/membership-service.js'

const membershipPurchaseSchema = z.object({
  packageId: z.string().trim().min(1),
  autoRenew: z.boolean().optional().default(false),
  paymentMethod: z.enum(['wechat', 'alipay', 'balance'])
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

    return success({
      orderId: `${request.user.sub}-membership-${Date.now()}`,
      orderNo: `MB${Date.now()}`,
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

    await prisma.account.update({
      where: { id: request.user.sub },
      data: {
        memberTagName: 'PLUS会员',
        memberStartedAt: account.memberEndsAt ?? new Date(),
        memberEndsAt: nextEndAt,
        memberAutoRenew: body.autoRenew,
        memberPackageId: pkg.id
      }
    })

    return success({
      orderId: `${request.user.sub}-membership-renew-${Date.now()}`,
      orderNo: `MR${Date.now()}`,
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
