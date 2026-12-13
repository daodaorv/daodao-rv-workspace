import type { FastifyInstance, FastifyRequest } from 'fastify'
import { Readable } from 'node:stream'
import type { HandoffFinanceEntry } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { recordHandoffMovement, sumHandoffEntries } from '../services/handoff-finance.js'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'

const params = z.object({id:z.string().min(1).max(191)})
const movement = z.object({kind:z.enum(['receipt','refund','payout','recovery']),amountCents:z.number().int().positive().max(2147483647),
  requestKey:z.string().trim().min(16).max(100),reference:z.string().trim().min(1).max(191)}).strict()
const dateRange = z.object({from:z.string().datetime({offset:true}),to:z.string().datetime({offset:true})}).strict()
const storeKinds = ['accrual','adjustment','payout','recovery']
const kindLabels:Record<string,string> = {accrual:'履约计费',adjustment:'金额调整',receipt:'收款',refund:'退款',payout:'门店付款',recovery:'门店收回'}

function visibleEntry(e: HandoffFinanceEntry, atStore:boolean) {
  return {id:e.id,lineId:e.lineId,kind:e.kind,createdAt:e.createdAt,reference:e.reference,storeDelta:e.storeDelta,paidDelta:e.paidDelta,
    ...(!atStore ? {payerDelta:e.payerDelta,receivedDelta:e.receivedDelta,platformDelta:e.platformDelta,fundingDelta:e.fundingDelta} : {})}
}

function csv(cells: (string|number|null)[]) {
  return cells.map(value => {
    const text = typeof value === 'string' && /^\s*[=+@-]/.test(value) ? "'" + value : String(value ?? '')
    return '"' + text.replaceAll('"','""') + '"'
  }).join(',') + '\r\n'
}

export async function registerHandoffFinanceRoutes(app:FastifyInstance) {
  const opts = {preHandler:[app.authenticate]}
  const base = '/v1/handoff-services'
  async function viewScope(req:FastifyRequest) {
    const {dataScope} = await getAdminAuthorizationContext(app,req,'handoff.finance.view')
    if (dataScope.type === 'platform') return undefined
    if (dataScope.type === 'store' && dataScope.storeId) return dataScope.storeId
    throw createHttpError(403,'请选择有权查看账务的工作范围')
  }
  app.get(base + '/orders/:id/finance',opts,async req => {
    const storeId = await viewScope(req)
    const orderId = params.parse(req.params).id
    const lines = await app.prisma.handoffServiceLine.findMany({
      where:{serviceOrderId:orderId,storeId},orderBy:{id:'asc'},select:{id:true,status:true,storeId:true,revision:{select:{name:true}},
        store:{select:{name:true}},financeEntries:{where:storeId ? {kind:{in:storeKinds}}:undefined,orderBy:[{createdAt:'asc'},{id:'asc'}]}}
    })
    if (!lines.length) throw createHttpError(404,'服务单不存在或不在当前工作范围')
    return success({lines:lines.map(line => {
      const amounts = sumHandoffEntries(line.financeEntries)
      return {id:line.id,name:line.revision.name,storeId:line.storeId,storeName:line.store.name,status:line.status,
        posted:line.financeEntries.some(e => e.kind === 'accrual'),storeCents:amounts.storeCents,paidCents:amounts.paidCents,storeBalanceCents:amounts.storeBalanceCents,
        ...(!storeId ? amounts : {})}
    }),entries:lines.flatMap(line=>line.financeEntries.map(e=>visibleEntry(e,!!storeId)))})
  })
  app.post(base + '/lines/:id/finance-movements',opts,async req => {
    const {dataScope} = await getAdminAuthorizationContext(app,req,'handoff.finance.record')
    if (dataScope.type !== 'platform') throw createHttpError(403,'平台财务负责登记收款和门店付款')
    return success(await recordHandoffMovement(app.prisma,params.parse(req.params).id,req.user.sub,movement.parse(req.body)))
  })
  app.get(base + '/finance/export',opts,async (req,reply) => {
    const storeId = await viewScope(req)
    const range = dateRange.parse(req.query)
    const from = new Date(range.from), to = new Date(range.to)
    if (to <= from) throw createHttpError(400,'结束时间必须晚于开始时间')
    async function* rows() {
      yield '\uFEFF' + csv(['服务单','项目','执行门店','发生时间','类型','凭据','门店应结变动（分）','门店实付变动（分）',...(!storeId?['应收变动（分）','实收变动（分）','平台所得变动（分）','平台承担变动（分）']:[])])
      let after: {createdAt:Date;id:string}|undefined
      while (true) {
        const entries: (HandoffFinanceEntry & {line:{serviceOrderId:string;revision:{name:string};store:{name:string}}})[] = await app.prisma.handoffFinanceEntry.findMany({
          where:{createdAt:{gte:from,lt:to},line:{storeId},kind:storeId?{in:storeKinds}:undefined,
            OR:after?[{createdAt:{gt:after.createdAt}},{createdAt:after.createdAt,id:{gt:after.id}}]:undefined},
          include:{line:{select:{serviceOrderId:true,revision:{select:{name:true}},store:{select:{name:true}}}}},
          orderBy:[{createdAt:'asc'},{id:'asc'}],take:200
        })
        for (const e of entries) yield csv([e.line.serviceOrderId,e.line.revision.name,e.line.store.name,e.createdAt.toISOString(),kindLabels[e.kind],e.reference,e.storeDelta,e.paidDelta,
          ...(!storeId?[e.payerDelta,e.receivedDelta,e.platformDelta,e.fundingDelta]:[])])
        if (entries.length < 200) return
        after = entries[entries.length-1]
      }
    }
    return reply.type('text/csv; charset=utf-8').header('Content-Disposition','attachment; filename="handoff-finance.csv"').send(Readable.from(rows()))
  })
}
