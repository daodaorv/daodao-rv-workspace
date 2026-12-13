import { createHash, randomUUID } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { createBusinessHttpError as fail } from '../lib/http-error.js'
import { success } from '../lib/response.js'
import { hostingCostManage } from '../services/hosting-cost-access.js'
import { rentalStaffStore } from '../services/rental-handoff-scope.js'
import { scopedSessionStore, staffScopeRoles } from '../services/staff-scope-roles.js'
import { resolveRolePermissions } from '../services/system-role-service.js'
import { hostingCostDetails, lockHostingCost, presentHostingCost } from '../services/hosting-cost-payment.js'
import { createNotificationMessage } from '../services/notification-service.js'

const base = '/v1/hosting'
const params = z.object({ id: z.string().min(1) })
const chargeBody = z.object({
  costType: z.enum(['维修', '保养', '其他运营成本']),
  amount: z.number().positive(),
  reason: z.string().trim().min(1).max(1000),
  requestId: z.string().min(16).max(100).optional()
}).strict()
const serviceBody = z.object({
  status: z.enum(['arranged', 'completed']),
  note: z.string().trim().min(1).max(1000),
  expectedUpdatedAt: z.string().datetime()
}).strict()

export function registerHostingCostOperations(app: FastifyInstance) {
  async function actor(tx: Prisma.TransactionClient, request: FastifyRequest, lock = false) {
    if (request.user.userType !== 'staff') throw fail(403, '请使用员工账号')
    if (lock) await tx.$queryRaw`SELECT id FROM Account WHERE id = ${request.user.sub} FOR UPDATE`
    const account = await tx.account.findFirst({
      where: { id: request.user.sub, userType: 'staff', status: 'active' },
      select: { roles: true, staffScope: true, usesScopedRoleGrants: true }
    })
    if (!account) throw fail(403, '需要托管成本管理权限')
    const storeId = account.usesScopedRoleGrants ? await scopedSessionStore(tx, request.user.sub, request.user.sessionId)
      : account.staffScope === 'headquarters' ? null : await rentalStaffStore(tx, request.user.sub, request.user.sessionId)
    const platform = !storeId && account.staffScope === 'headquarters'
    const roles = await staffScopeRoles(tx, request.user.sub, account, platform ? 'headquarters' : 'store', storeId)
    if (!(await resolveRolePermissions(tx, roles)).includes(hostingCostManage)) throw fail(403, '需要托管成本管理权限')
    if (storeId && !(await tx.store.findFirst({ where: { id: storeId, status: 'active' }, select: { id: true } }))) throw fail(403, '所属门店当前不可办理')
    if (!platform && !storeId) throw fail(403, '所属门店当前不可办理')
    return { platform, storeId }
  }

  app.get(base + '/cost-operations/bindings', { preHandler: [app.authenticate] }, async request => {
    const { platform, storeId } = await actor(app.prisma, request)
    const { keyword, page } = z.object({
      keyword: z.string().trim().max(80).optional(),
      page: z.coerce.number().int().min(1).max(10000).default(1)
    }).parse(request.query)
    const rows = await app.prisma.hostingVehicleBinding.findMany({
      where: {
        status: { in: ['active', 'paused'] }, contractStatus: { not: 'terminated' }, terminatedAt: null,
        vehicle: { storeId: platform ? undefined : storeId!, store: { status: 'active' } },
        ...(keyword ? { OR: [{ plateNumber: { contains: keyword } }, { vehicle: { name: { contains: keyword } } }] } : {})
      },
      select: { id: true, plateNumber: true, vehicle: { select: { name: true, store: { select: { name: true } } } } },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * 20, take: 21
    })
    return success({ items: rows.slice(0, 20), hasMore: rows.length > 20 })
  })

  app.post(base + '/bindings/:id/cost-charges', { preHandler: [app.authenticate] }, async request => {
    await actor(app.prisma, request)
    const { id } = params.parse(request.params)
    const body = chargeBody.parse(request.body)
    const amount = Math.round(body.amount * 100)
    if (amount < 1 || amount > 2147483647 || amount / 100 !== body.amount) throw fail(400, '请输入有效的成本金额，最多两位小数')
    const requestKey = body.requestId ? createHash('sha256').update(JSON.stringify([request.user.sub, body.requestId])).digest('hex') : randomUUID()
    const chargeNo = 'HC' + requestKey
    return app.prisma.$transaction(async tx => {
      const reference = await tx.hostingVehicleBinding.findUnique({ where: { id }, select: { vehicleId: true } })
      if (!reference) throw fail(404, '托管车辆绑定不存在')
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${reference.vehicleId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM HostingVehicleBinding WHERE id = ${id} FOR UPDATE`
      const binding = await tx.hostingVehicleBinding.findUnique({
        where: { id },
        include: { vehicle: { include: { store: { select: { status: true } } } }, account: { select: { status: true, userType: true } } }
      })
      if (!binding || binding.vehicleId !== reference.vehicleId) throw fail(409, '车辆绑定已变化，请刷新后重试')
      const { platform, storeId } = await actor(tx, request, true)
      if (!platform && storeId !== binding.vehicle.storeId) throw fail(403, '仅车辆当前所属门店可开单')
      if (binding.vehicle.store.status !== 'active') throw fail(409, '车辆所属门店当前不可办理')
      const existing = await tx.hostingCostCharge.findUnique({ where: { chargeNo }, include: hostingCostDetails })
      if (existing) {
        if (existing.bindingId !== id || existing.amount !== amount || existing.costType !== body.costType || existing.reason !== body.reason) {
          throw fail(409, '该提交编号已用于另一张成本单')
        }
        return success(presentHostingCost(existing))
      }
      if (!['active', 'paused'].includes(binding.status) || binding.terminatedAt || binding.contractStatus === 'terminated') {
        throw fail(409, '仅未终止且已生效的托管绑定可开单')
      }
      if (binding.account.userType !== 'customer' || binding.account.status !== 'active') throw fail(409, '车主账号当前不可用')
      const charge = await tx.hostingCostCharge.create({
        data: {
          chargeNo, bindingId: id, ownerId: binding.accountId, vehicleId: binding.vehicleId,
          costType: body.costType, amount, reason: body.reason
        },
        include: hostingCostDetails
      })
      await createNotificationMessage(tx, {
        recipientAccountId: charge.ownerId,
        type: 'hosting_cost_confirmation',
        title: '请确认托管成本单',
        content: `${charge.vehicle.name}有一张待支付的${charge.costType}成本单，金额 ${body.amount.toFixed(2)} 元。请在托管车辆详情确认并支付。`,
        metadata: { chargeId: charge.id, vehicleId: charge.vehicleId, path: `/pages/hosting-sub/vehicle-detail/index?id=${encodeURIComponent(charge.vehicleId)}` }
      })
      await tx.adminAuditLog.create({
        data: {
          module: 'hosting', action: 'hosting.cost.create', actorId: request.user.sub,
          targetType: 'hosting_cost_charge', targetId: charge.id,
          metadata: { bindingId: id, storeId: binding.vehicle.storeId, amountCents: amount, costType: body.costType }
        }
      })
      return success(presentHostingCost(charge))
    }, { isolationLevel: 'ReadCommitted' })
  })

  const servicesPath = base + '/cost-operations/services'
  app.get(servicesPath, { preHandler: [app.authenticate] }, async request => {
    const { storeId } = await actor(app.prisma, request)
    const { page } = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }).parse(request.query)
    if (!storeId) return success({ hasStore: false, items: [], hasMore: false })
    const charges = await app.prisma.hostingCostCharge.findMany({
      where: { ownerConfirmationRequired: true, status: 'paid', vehicle: { storeId } },
      include: hostingCostDetails, orderBy: [{ paidAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * 20, take: 21
    })
    return success({ hasStore: true, items: charges.slice(0, 20).map(presentHostingCost), hasMore: charges.length > 20 })
  })

  app.post(servicesPath + '/:id/progress', { preHandler: [app.authenticate] }, async request => {
    await actor(app.prisma, request)
    const { id } = params.parse(request.params)
    const body = serviceBody.parse(request.body)
    return app.prisma.$transaction(async tx => {
      await lockHostingCost(tx, id)
      const charge = await tx.hostingCostCharge.findFirst({ where: { id, ownerConfirmationRequired: true }, include: hostingCostDetails })
      if (!charge) throw fail(404, '托管成本单不存在')
      const [vehicle] = await tx.$queryRaw<Array<{ storeId: string }>>`SELECT storeId FROM Vehicle WHERE id = ${charge.vehicleId} FOR UPDATE`
      const { storeId } = await actor(tx, request, true)
      if (!storeId || storeId !== vehicle?.storeId) throw fail(403, '仅车辆当前所属门店可安排服务')
      if (charge.status !== 'paid' || !charge.paidAt) throw fail(409, '成本单支付完成后才能安排服务')
      if (charge.updatedAt.getTime() !== Date.parse(body.expectedUpdatedAt)) throw fail(409, '成本单已变化，请刷新后重试')
      if (charge.serviceStatus === 'completed' || (charge.serviceStatus !== 'arranged' && body.status === 'completed')) {
        throw fail(409, '请先安排服务，已完成的服务不能重复办理')
      }
      const updated = await tx.hostingCostCharge.update({
        where: { id }, data: { serviceStatus: body.status, serviceNote: body.note }, include: hostingCostDetails
      })
      await tx.adminAuditLog.create({
        data: {
          module: 'hosting', action: 'hosting.cost.service_progress', actorId: request.user.sub,
          targetType: 'hosting_cost_charge', targetId: charge.id,
          metadata: { storeId, before: charge.serviceStatus, after: body.status, note: body.note }
        }
      })
      return success(presentHostingCost(updated))
    }, { isolationLevel: 'ReadCommitted' })
  })
}
