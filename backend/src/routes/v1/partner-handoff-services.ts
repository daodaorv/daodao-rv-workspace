import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { priceExternalHandoffLines } from '../../services/handoff-line-settlement.js'
import { success } from '../../lib/response.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { authenticateBoundPartnerPortal, registerBoundPartnerLogin } from '../../services/cooperation-partner-portal-auth.js'
import { createHandoffExternalOrder, handoffOrderPayload } from '../../services/handoff-external-order.js'

const base = '/v1/handoff-services/partner'
const selfOrder = handoffOrderPayload.omit({ payer: true })
const publicRevision = { name: true, acceptance: true, trigger: true, version: true, unit: true, externalCents: true } as const

export async function registerPartnerHandoffRoutes(app: FastifyInstance) {
  registerBoundPartnerLogin(app, base + '/login')
  app.get(base + '/order-options', async request => {
    const partner = await authenticateBoundPartnerPortal(app, request)
    const pilotPartner=process.env.HANDOFF_EXTERNAL_PILOT_PARTNER_ID?.trim()
    const pilotStore=process.env.HANDOFF_EXTERNAL_PILOT_STORE_ID?.trim()
    if ((pilotPartner !== undefined || pilotStore !== undefined) && (!pilotStore || pilotPartner !== partner.id)) return success({projects:[],stores:[]})
    const [catalog, stores] = await Promise.all([
      app.prisma.handoffProject.findMany({
        where: { active: true }, orderBy: { code: 'asc' },
        select: { code: true, revisions: { orderBy: { version: 'desc' }, take: 1, select: publicRevision } }
      }),
      app.prisma.store.findMany({
        where: { status: 'active', AND: pilotStore ? [{id:pilotStore}] : undefined, ...(partner.storeScopeMode === 'all_stores' ? {} : { id: { in: partner.stores.map(s => s.storeId) } }) },
        select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }]
      })
    ])
    return success({ projects: catalog.flatMap(p => p.revisions.map(r => ({ code: p.code, ...r }))), stores })
  })
  app.post(base + '/orders', async request => {
    const partner = await authenticateBoundPartnerPortal(app, request)
    const body = selfOrder.parse(request.body)
    return success(await createHandoffExternalOrder(app.prisma, partner.accountId, {
      ...body, payer: { type: 'partner', partnerId: partner.id }
    }, partner.id))
  })
  async function read(request: FastifyRequest, id?: string) {
    const partner = await authenticateBoundPartnerPortal(app, request)
    const { page } = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).strict().parse(request.query)
    const rows = await app.prisma.handoffServiceOrder.findMany({
      where: { id, source: 'external', payerPartnerId: partner.id },
      select: { id: true, externalOrderNo: true, vehiclePlate: true, payerDiscountBps:true, plannedPickupAt: true, plannedReturnAt: true, createdAt: true,
        lines: { orderBy: { id: 'asc' }, select: { id: true, projectCode: true, status: true, dueAt: true, approvedDiscountBps:true,
          financeEntries:{where:{accrualVersion:{not:null}},select:{payerDelta:true}},
          parkingInterval:{select:{externalCents:true}},store: { select: { id: true, name: true } }, revision: { select: publicRevision } } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: id ? 1 : 31, skip: id ? 0 : (page - 1) * 30
    })
    if (id && !rows.length) throw createBusinessHttpError(404, '服务单不存在或不属于当前合作方')
    const items = rows.slice(0,30).map(order => {
      const charges = order.lines.flatMap(line => {
        if (line.status === 'cancelled') return []
        const amount = line.revision.trigger === 'parking_entry' ? line.parkingInterval?.externalCents : line.revision.externalCents
        return amount == null ? [] : [{id:line.id,externalCents:amount,storeCents:0,approvedDiscountBps:line.approvedDiscountBps ?? undefined}]
      })
      const priced = new Map(priceExternalHandoffLines(charges,order.payerDiscountBps).map(row=>[row.id,row.payerCents]))
      return {...order,lines:order.lines.map(({parkingInterval,financeEntries,...line})=>({
        ...line,parkingSubtotalCents:parkingInterval?.externalCents ?? null,
        postedPayableCents:financeEntries.length ? financeEntries.reduce((total,entry)=>total+entry.payerDelta,0) : null,
        estimatedPayableCents:line.status === 'cancelled' ? 0 : priced.get(line.id) ?? null
      }))}
    })
    return success(id ? items[0] : { items, page, hasMore: rows.length > 30 })
  }
  app.get(base + '/orders', req => read(req))
  app.get(base + '/orders/:id', req => read(req, z.object({ id: z.string().min(1).max(191) }).parse(req.params).id))
}
