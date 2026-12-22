import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError as fail } from '../lib/http-error.js'
import { success } from '../lib/response.js'
import { verifyPaymentPassword } from '../services/payment-password-service.js'
import { resolveRolePermissions } from '../services/system-role-service.js'
import { scopedSessionStore, staffScopeRoles } from '../services/staff-scope-roles.js'
import { createWalletTransaction, getWalletAvailability } from '../services/wallet-service.js'
import { consumeWalletFunds } from '../services/wallet-funding-service.js'
import { hostingCostDetails, hostingCostPaymentType, lockHostingCost, presentHostingCost, readPayableHostingCost, recordHostingCostPayment } from '../services/hosting-cost-payment.js'
import { createUnifiedBusinessPayment } from '../services/unified-business-payment-service.js'

const path = '/v1/hosting/cost-charges'
const permission = 'finance.hosting_cost.collect'
const params = z.object({ id: z.string().min(1) })
const include = {
  authorization: true,
  binding: {
    select: {
      accountId: true,
      vehicleId: true,
      status: true,
      plateNumber: true,
      chargeAuthorizations: { where: { revokedAt: null } }
    }
  }
} as const
type Charge = Prisma.HostingCostChargeGetPayload<{ include: typeof include }>
function applicableGrant(c: Charge) {
  if (
    c.amount <= 0 ||
    c.binding.accountId !== c.ownerId ||
    c.binding.vehicleId !== c.vehicleId ||
    c.binding.status !== 'active'
  )
    return
  const now = new Date()
  return c.binding.chargeAuthorizations.find(
    (a) =>
      !a.revokedAt &&
      a.authorizedAt <= now &&
      a.expiresAt > now &&
      a.ownerId === c.ownerId &&
      a.bindingId === c.bindingId &&
      a.vehicleId === c.vehicleId &&
      a.costType === c.costType &&
      a.remainingAmount >= c.amount
  )
}
function present(c: Charge) {
  const grant = c.status === 'paid' ? c.authorization : applicableGrant(c)
  return {
    id: c.id,
    chargeNo: c.chargeNo,
    ownerId: c.ownerId,
    bindingId: c.bindingId,
    vehicleId: c.vehicleId,
    plateNumber: c.binding.plateNumber,
    costType: c.costType,
    reason: c.reason,
    amount: c.amount / 100,
    amountCents: c.amount,
    status: c.status,
    paidAt: c.paidAt,
    authorized: !!grant,
    authorizationId: grant?.id,
    authorizationLimit: grant ? grant.amount / 100 : null,
    authorizationRemaining: grant ? grant.remainingAmount / 100 : null,
    expiresAt: grant?.expiresAt,
    createdAt: c.createdAt
  }
}
async function lockCharge(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT c.id FROM HostingCostCharge c JOIN HostingVehicleBinding b ON c.bindingId=b.id WHERE c.id=${id} FOR UPDATE`
  const c = await tx.hostingCostCharge.findUnique({ where: { id }, include })
  if (!c) throw fail(404, '托管成本收款单不存在')
  return c
}
async function requireFinance(
  tx: Prisma.TransactionClient,
  request: FastifyRequest
) {
  if (request.user.userType !== 'staff') throw fail(403, '请使用平台财务账号')
  const account = await tx.account.findFirst({
    where: { id: request.user.sub, userType: 'staff', staffScope: 'headquarters', status: 'active' },
    select: { roles: true, usesScopedRoleGrants: true }
  })
  if (!account || (account.usesScopedRoleGrants && await scopedSessionStore(tx, request.user.sub, request.user.sessionId)))
    throw fail(403, '请在总部工作范围办理收款')
  const roles = await staffScopeRoles(tx, request.user.sub, account, 'headquarters', null)
  if (!(await resolveRolePermissions(tx, roles)).includes(permission))
    throw fail(403, '需要平台财务收款权限')
}
function audit(
  tx: Prisma.TransactionClient,
  c: Charge,
  actorId: string,
  action: string,
  extra: Record<string, string | number> = {}
) {
  return tx.adminAuditLog.create({
    data: {
      module: 'hosting',
      action,
      actorId,
      targetType: 'hosting_cost_charge',
      targetId: c.id,
      metadata: {
        ownerId: c.ownerId,
        vehicleId: c.vehicleId,
        bindingId: c.bindingId,
        costType: c.costType,
        amountCents: c.amount,
        ...extra
      }
    }
  })
}
export function registerOwnerHostingCosts(app: FastifyInstance) {
  app.get(path, { preHandler: [app.authenticate] }, async (request) => {
    if (request.user.userType !== 'customer') throw fail(403, '请使用车主账号')
    const query = z.object({ vehicleId: z.string().min(1).optional(), status: z.enum(['pending', 'paid']).optional() }).parse(request.query)
    const items = await app.prisma.hostingCostCharge.findMany({
      where: {
        ownerId: request.user.sub, owner: { userType: 'customer', status: 'active' },
        binding: { accountId: request.user.sub }, ownerConfirmationRequired: true, vehicleId: query.vehicleId, status: query.status
      },
      include: hostingCostDetails,
      orderBy: [{ status: 'desc' }, { createdAt: 'desc' }], take: 100
    })
    return success({ items: items.map(presentHostingCost) })
  })
  app.post(path + '/:id/pay', { preHandler: [app.authenticate] }, async request => {
    if (request.user.userType !== 'customer') throw fail(403, '请使用车主账号')
    const { id } = params.parse(request.params)
    const body = z.discriminatedUnion('method', [
      z.object({ method: z.literal('balance'), paymentPassword: z.string().regex(/^\d{6}$/) }).strict(),
      z.object({ method: z.enum(['wechat', 'alipay']), authCode: z.string().trim().min(1) }).strict()
    ]).parse(request.body)
    const ownerId = request.user.sub
    const charge = await readPayableHostingCost(app.prisma, id, ownerId)
    if (charge.status === 'paid') return success({ charge: presentHostingCost(charge) })
    if (body.method !== 'balance') {
      const payment = await createUnifiedBusinessPayment({
        businessType: hostingCostPaymentType, businessId: id, accountId: ownerId,
        amount: charge.amount, provider: body.method, authCode: body.authCode
      })
      return success({ paymentNo: payment.paymentNo, paymentParams: payment.paymentParams, paymentStatus: payment.status })
    }
    await verifyPaymentPassword(app.prisma, ownerId, body.paymentPassword)
    return app.prisma.$transaction(async tx => {
      await lockHostingCost(tx, id)
      const [owner] = await tx.$queryRaw<Array<{ balance: number }>>`SELECT balance FROM Account WHERE id = ${ownerId} FOR UPDATE`
      const current = await readPayableHostingCost(tx, id, ownerId)
      if (current.status === 'paid') return success({ charge: presentHostingCost(current) })
      const onlinePayment = await tx.businessOnlinePayment.findFirst({
        where: { businessType: hostingCostPaymentType, businessId: id, status: { in: ['pending', 'success'] } }, select: { id: true }
      })
      if (onlinePayment) throw fail(409, '已有线上支付单，请先确认原支付结果')
      const wallet = await getWalletAvailability(tx, ownerId)
      if (!owner || owner.balance < current.amount || !wallet || wallet.availableBalance < current.amount) throw fail(409, '车主可用余额不足')
      const details = {
        accountId: ownerId, amount: current.amount, relatedType: 'hosting_cost_charge',
        relatedId: id, description: `托管成本 ${current.chargeNo}`
      }
      const funds = await consumeWalletFunds(tx, details)
      const ledger = await createWalletTransaction(tx, {
        ...details, type: 'EXPENSE', source: 'HOSTING_COST', status: 'success', balanceAfter: funds.balanceAfter
      })
      const paid = await recordHostingCostPayment(tx, current, 'balance', new Date(), ledger.id)
      return success({ charge: presentHostingCost(paid) })
    }, { isolationLevel: 'ReadCommitted' })
  })
  const grantsPath = '/v1/hosting/vehicles/:id/cost-authorizations'
  async function currentBinding(tx: Prisma.TransactionClient, request: FastifyRequest, lock = false) {
    const vehicleId = params.parse(request.params).id,
      accountId = request.user.sub
    if (request.user.userType !== 'customer') throw fail(403, '仅车主可办理授权')
    if (lock)
      await tx.$queryRaw`SELECT id FROM HostingVehicleBinding WHERE vehicleId=${vehicleId} AND accountId=${accountId} FOR UPDATE`
    const binding = await tx.hostingVehicleBinding.findFirst({
      where: { vehicleId, accountId, status: 'active', account: { userType: 'customer', status: 'active' } }
    })
    if (!binding) throw fail(403, '仅当前托管车辆的车主可办理')
    return binding
  }
  app.get(grantsPath, { preHandler: [app.authenticate] }, async (request) => {
    const binding = await currentBinding(app.prisma, request)
    const items = await app.prisma.hostingChargeAuthorization.findMany({
      where: { bindingId: binding.id, ownerId: request.user.sub },
      orderBy: { authorizedAt: 'desc' }
    })
    return success({ items })
  })
  app.post(grantsPath, { preHandler: [app.authenticate] }, async (request) => {
    const body = z
      .object({
        requestId: z.string().min(16).max(100),
        costType: z.string().trim().min(1).max(80),
        amountCents: z.number().int().positive().max(2147483647),
        expiresAt: z.string().datetime(),
        paymentPassword: z.string().regex(/^\d{6}$/)
      })
      .strict()
      .parse(request.body)
    await currentBinding(app.prisma, request)
    await verifyPaymentPassword(app.prisma, request.user.sub, body.paymentPassword)
    return app.prisma.$transaction(async (tx) => {
      const binding = await currentBinding(tx, request, true),
        expiresAt = new Date(body.expiresAt)
      const previous = await tx.hostingChargeAuthorization.findUnique({ where: { id: body.requestId } })
      if (previous) {
        if (
          previous.ownerId !== request.user.sub ||
          previous.bindingId !== binding.id ||
          previous.costType !== body.costType ||
          previous.amount !== body.amountCents ||
          previous.expiresAt.getTime() !== expiresAt.getTime()
        )
          throw fail(409, '该申请编号已用于不同授权')
        return success(previous)
      }
      if (expiresAt <= new Date()) throw fail(409, '有效期必须晚于当前时间')
      if (
        await tx.hostingChargeAuthorization.findFirst({
          where: {
            bindingId: binding.id,
            ownerId: request.user.sub,
            costType: body.costType,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            remainingAmount: { gt: 0 }
          }
        })
      )
        throw fail(409, '该费用类型已有有效授权，请先撤销后再设置')
      const grant = await tx.hostingChargeAuthorization.create({
        data: {
          id: body.requestId,
          ownerId: request.user.sub,
          bindingId: binding.id,
          vehicleId: binding.vehicleId,
          costType: body.costType,
          amount: body.amountCents,
          remainingAmount: body.amountCents,
          authorizedAt: new Date(),
          expiresAt
        }
      })
      await tx.adminAuditLog.create({
        data: {
          actorId: request.user.sub,
          module: 'hosting',
          action: 'hosting.cost.authorize',
          targetType: 'hosting_authorization',
          targetId: grant.id,
          metadata: {
            bindingId: binding.id,
            vehicleId: binding.vehicleId,
            costType: body.costType,
            amountCents: body.amountCents,
            expiresAt: body.expiresAt
          }
        }
      })
      return success(grant)
    })
  })
  app.post(grantsPath + '/:grantId/revoke', { preHandler: [app.authenticate] }, async (request) =>
    app.prisma.$transaction(async (tx) => {
      const binding = await currentBinding(tx, request, true),
        { grantId } = z.object({ grantId: z.string().min(1) }).parse(request.params)
      const grant = await tx.hostingChargeAuthorization.findFirst({
        where: { id: grantId, bindingId: binding.id, ownerId: request.user.sub }
      })
      if (!grant) throw fail(404, '授权记录不存在')
      if (!grant.revokedAt) {
        await tx.hostingChargeAuthorization.update({
          where: { id: grant.id },
          data: { revokedAt: new Date() }
        })
        await tx.adminAuditLog.create({
          data: {
            actorId: request.user.sub,
            module: 'hosting',
            action: 'hosting.cost.revoke',
            targetType: 'hosting_authorization',
            targetId: grant.id,
            metadata: { remainingAmount: grant.remainingAmount }
          }
        })
      }
      return success({ revoked: true })
    })
  )
}
export function registerFinanceHostingCosts(app: FastifyInstance) {
  app.get(path + '/owner-pending', { preHandler: [app.authenticate] }, async request => {
    await requireFinance(app.prisma, request)
    const items = await app.prisma.hostingCostCharge.findMany({
      where: { ownerConfirmationRequired: true, status: 'pending' },
      select: { id: true, chargeNo: true, ownerId: true, vehicleId: true, costType: true, reason: true,
        amount: true, status: true, ownerConfirmationRequired: true, createdAt: true, binding: { select: { plateNumber: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
    })
    return success({ items: items.map(({ binding, amount, ...item }) => ({
      ...item, plateNumber: binding.plateNumber, amount: amount / 100, amountCents: amount, authorized: false
    })) })
  })

  app.get(path, { preHandler: [app.authenticate] }, async (request) => {
    await requireFinance(app.prisma, request)
    const query = z
      .object({ ownerId: z.string().optional(), status: z.enum(['pending', 'paid']).optional() })
      .parse(request.query)
    const items = await app.prisma.hostingCostCharge.findMany({
      where: { ...query, ownerConfirmationRequired: false },
      include,
      orderBy: { createdAt: 'desc' }
    })
    return success({ items: items.map(present) })
  })
  app.post(path + '/:id/pay-wallet', { preHandler: [app.authenticate] }, async (request) => {
    z.object({})
      .strict()
      .parse(request.body ?? {})
    return app.prisma.$transaction(
      async (tx) => {
        await requireFinance(tx, request)
        const c = await lockCharge(tx, params.parse(request.params).id)
        if (c.ownerConfirmationRequired) throw fail(409, '成本单须由车主确认并支付')
        if (c.status === 'paid') return success(present(c))
        const [owner] = await tx.$queryRaw<
          Array<{ balance: number }>
        >`SELECT balance FROM Account WHERE id=${c.ownerId} AND status='active' AND userType='customer' FOR UPDATE`
        if (!owner) throw fail(409, '车主账户当前不可扣款')
        const grant = applicableGrant(c)
        if (c.status !== 'pending' || !grant) throw fail(409, '缺少与本单匹配的有效车主授权')
        const wallet = await getWalletAvailability(tx, c.ownerId)
        if (!wallet || owner.balance < c.amount || wallet.availableBalance < c.amount)
          throw fail(409, '车主可用余额不足')
        const details = {
          accountId: c.ownerId,
          amount: c.amount,
          relatedType: 'hosting_cost_charge',
          relatedId: c.id,
          description: `托管成本 ${c.chargeNo}`
        }
        const reserved = await tx.hostingChargeAuthorization.updateMany({
          where: {
            id: grant.id,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            remainingAmount: { gte: c.amount }
          },
          data: { remainingAmount: { decrement: c.amount } }
        })
        if (!reserved.count) throw fail(409, '授权已失效或剩余额度不足')
        const funds = await consumeWalletFunds(tx, details)
        const ledger = await createWalletTransaction(tx, {
          ...details,
          type: 'EXPENSE',
          source: 'HOSTING_COST',
          status: 'success',
          balanceAfter: funds.balanceAfter
        })
        const paid = await tx.hostingCostCharge.update({
          where: { id: c.id },
          data: { status: 'paid', paidAt: new Date(), authorizationId: grant.id },
          include
        })
        await audit(tx, c, request.user.sub, 'hosting.cost.collect', {
          transactionId: ledger.id,
          authorizationId: grant.id,
          authorizedAt: grant.authorizedAt.toISOString(),
          expiresAt: grant.expiresAt.toISOString()
        })
        return success(present(paid))
      },
      { isolationLevel: 'ReadCommitted' }
    )
  })
}
