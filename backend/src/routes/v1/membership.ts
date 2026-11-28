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
import { randomUUID } from 'node:crypto'
import { consumeWalletFunds } from '../../services/wallet-funding-service.js'
import { createHttpError } from '../admin-helpers.js'
import { createWalletTransaction, getWalletAvailability, yuanToCents } from '../../services/wallet-service.js'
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
    await prisma.account.update({ where: { id: request.user.sub }, data: { memberAutoRenew: true } })

    return success({ autoRenew: true })
  })

  for (const orderType of ['purchase', 'renew'] as const) {
    app.post('/v1/membership/' + orderType, { preHandler: [app.authenticate] }, async request => {
      const body = membershipPurchaseSchema.parse(request.body)
      const pkg = await findPublicMembershipPackageById(prisma, body.packageId)
      if (!pkg) throw createHttpError(404, '会员套餐不存在')
      const accountId = request.user.sub
      const orderId = randomUUID()
      const orderNo = (orderType === 'purchase' ? 'MB' : 'MR') + BigInt('0x' + orderId.replaceAll('-', '')).toString()
      const order = { orderId, orderNo, accountId, packageId: pkg.id, orderType, paymentMethod: body.paymentMethod, amount: pkg.price, autoRenew: body.autoRenew, occurredAt: new Date() }
      const result = { orderId, orderNo, amount: pkg.price, paymentMethod: body.paymentMethod, autoRenew: body.autoRenew }
      const amount = yuanToCents(pkg.price)
      if (body.paymentMethod !== 'balance') {
        await recordMembershipOrder(prisma, { ...order, activated: false })
        const payment = await createUnifiedBusinessPayment({ businessType: 'membership', businessId: orderId, accountId, provider: body.paymentMethod, amount, authCode: body.authCode ?? '' })
        return success({ ...result, activated: false, payment })
      }
      await prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM Account WHERE id = ${accountId} FOR UPDATE`
        const wallet = await getWalletAvailability(tx, accountId)
        if (!wallet || wallet.availableBalance < amount) throw createHttpError(409, '钱包可用余额不足')
        const reference = { accountId, amount, relatedType: 'membership_order', relatedId: orderId, description: '会员订单 ' + orderNo + ' 余额支付' }
        const { balanceAfter, allocations } = await consumeWalletFunds(tx, reference)
        await createWalletTransaction(tx, { ...reference, type: 'EXPENSE', source: 'ORDER_PAYMENT', status: 'success', balanceAfter })
        const account = await tx.account.findUniqueOrThrow({ where: { id: accountId } })
        const now = order.occurredAt
        const base = orderType === 'renew' && account.memberEndsAt && account.memberEndsAt > now ? account.memberEndsAt : now
        await tx.account.update({ where: { id: accountId }, data: {
          memberTagName: 'PLUS会员', memberStartedAt: base > now ? account.memberStartedAt ?? now : now,
          memberEndsAt: addMonths(base, pkg.durationMonths), memberAutoRenew: body.autoRenew, memberPackageId: pkg.id
        } })
        await recordMembershipOrder(tx, { ...order, activated: true })
        await tx.membershipOrder.update({ where: { id: orderId }, data: { walletPaymentReceipt: {
          allocations, validUntil: addMonths(base, pkg.durationMonths).toISOString(), before: {
            memberTagName: account.memberTagName, memberStartedAt: account.memberStartedAt?.toISOString() ?? null,
            memberEndsAt: account.memberEndsAt?.toISOString() ?? null, memberPackageId: account.memberPackageId, memberAutoRenew: account.memberAutoRenew
          }
        } } })
        await issueMembershipEntitlementsForPackage(tx, { accountId, membershipPackage: pkg, sourceType: 'membership_' + orderType, sourceId: orderNo, reason: orderType === 'purchase' ? '会员购买发放' : '会员续费发放', validFrom: now })
      })
      return success({ ...result, activated: true })
    })
  }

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
