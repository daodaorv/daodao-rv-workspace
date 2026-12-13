import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { priceExternalHandoffLines } from '../services/handoff-line-settlement.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'

const projectCode = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/)
const cents = z.number().int().min(0).max(2147483647)
const fields = z.object({
  name: z.string().trim().min(1).max(100),
  acceptance: z.string().trim().min(1).max(4000),
  unit: z.enum(['occurrence', 'vehicle', 'day']),
  externalCents: cents, storeCents: cents
}).strict()
// Only replace untouched defaults. Later edits keep the assigned node by project code.
const defaultNodes = new Map([
  ['发车','pickup'], ['收车','return'], ['车辆查验','before_pickup_48h'],
  ['清洁整备','before_pickup_24h'], ['停车收费','parking_entry'], ['特殊清洁','on_occurrence']
])
const untouched = { currentVersion: 1, revisions: { some: { version: 1, actorId: 'system:handoff' } } }
const latest = { revisions: { orderBy: { version: 'desc' as const }, take: 1 } }

function validateParkingUnit(revision: z.infer<typeof fields>, trigger:string) {
  if (trigger === 'parking_entry' && revision.unit !== 'day') {
    throw createHttpError(400, '停车项目请按天设置对外价和门店结算价')
  }
}

export async function registerHandoffProjectRoutes(app: FastifyInstance) {
  const base = '/v1/handoff-services/projects'
  const opts = { preHandler: [app.authenticate] }
  const discounts = '/v1/handoff-services/payer-discounts'
  async function authorizeDiscount(req: FastifyRequest) {
    const ctx = await getAdminAuthorizationContext(app, req, 'handoff.discounts.manage')
    if (ctx.dataScope.type !== 'platform') throw createHttpError(403, '仅总部可维护付款方折扣名单')
  }
  app.get(discounts, opts, async req => {
    await authorizeDiscount(req)
    return success(await app.prisma.cooperationPartner.findMany({where:{status:'active'},orderBy:{name:'asc'},
      select:{id:true,name:true,handoffDiscounts:{orderBy:{version:'desc'},take:1,select:{version:true,discountBps:true}}}}))
  })
  app.put(discounts + '/:partnerId', opts, async req => {
    await authorizeDiscount(req)
    const { partnerId } = z.object({partnerId:z.string().min(1).max(191)}).parse(req.params)
    const body = z.object({expectedVersion:z.number().int().nonnegative(),discountBps:z.number().int().min(0).max(10000)}).strict().parse(req.body)
    return success(await app.prisma.$transaction(async tx => {
      await acquireTransactionLock(tx, 'handoff-discount:' + partnerId)
      const partner = await tx.cooperationPartner.findFirst({where:{id:partnerId,status:'active'},select:{id:true}})
      if (!partner) throw createHttpError(404, '付款合作方未启用')
      const last = await tx.handoffPayerDiscount.findFirst({where:{partnerId},orderBy:{version:'desc'}})
      if ((last?.version ?? 0) !== body.expectedVersion) throw createHttpError(409, '折扣名单已更新，请刷新')
      return tx.handoffPayerDiscount.create({data:{partnerId,version:body.expectedVersion+1,
        discountBps:body.discountBps,actorId:req.user.sub}})
    }))
  })
  async function authorize(req: FastifyRequest) {
    const ctx = await getAdminAuthorizationContext(app, req, 'handoff.catalog.manage')
    if (ctx.dataScope.type !== 'platform') throw createHttpError(403, '仅总部可维护项目与双价')
  }
  app.get(base, opts, async req => {
    await authorize(req)
    return success(await app.prisma.handoffProject.findMany({ where: { NOT: { ...untouched, active: false } }, include: latest, orderBy: { code: 'asc' } }))
  })
  app.post(base + '/preview', opts, async req => {
    await authorize(req)
    const {externalCents,storeCents,discountBps}=z.object({externalCents:cents,storeCents:cents,discountBps:z.number().int().min(0).max(10000)}).strict().parse(req.body)
    const [quote]=priceExternalHandoffLines([{id:'preview',externalCents,storeCents}],discountBps)
    return success({payerCents:quote.payerCents,storeCents:quote.storeCents,platformCents:quote.platformCents})
  })
  app.post(base, opts, async req => {
    await authorize(req)
    const { code, ...revision } = fields.extend({ code: projectCode }).parse(req.body)
    try {
      return success(await app.prisma.$transaction(async tx => {
        const node = defaultNodes.get(revision.name)
        const replaced = node && await tx.handoffProject.updateMany({
          where: { ...untouched, code: 'system_handoff_' + node, active: true }, data: { active: false }
        })
        const trigger = replaced && replaced.count ? node! : 'on_demand'
        validateParkingUnit(revision, trigger)
        return tx.handoffProject.create({ data: { code, currentVersion: 1,
          revisions: { create: { ...revision, trigger, version: 1, actorId: req.user.sub } } }, include: latest })
      }))
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') throw createHttpError(409, '项目编码已存在')
      throw err
    }
  })
  app.patch(base + '/:code', opts, async req => {
    await authorize(req)
    const { code } = z.object({ code: projectCode }).parse(req.params)
    const { expectedVersion, active, ...revision } = fields.extend({ expectedVersion: z.number().int().positive(), active: z.boolean() }).parse(req.body)
    return success(await app.prisma.$transaction(async tx => {
      const changed = await tx.handoffProject.updateMany({ where: { code, currentVersion: expectedVersion }, data: { active, currentVersion: { increment: 1 } } })
      if (!changed.count) throw createHttpError(409, '项目不存在或版本已更新，请刷新')
      const prior = await tx.handoffProjectRevision.findUniqueOrThrow({where:{projectCode_version:{projectCode:code,version:expectedVersion}},select:{trigger:true}})
      validateParkingUnit(revision, prior.trigger)
      await tx.handoffProjectRevision.create({ data: { ...revision, trigger: prior.trigger, projectCode: code, version: expectedVersion+1, actorId: req.user.sub } })
      return tx.handoffProject.findUniqueOrThrow({ where: { code }, include: latest })
    }))
  })
}
