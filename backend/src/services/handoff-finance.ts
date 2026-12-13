import { Prisma, type HandoffFinanceEntry, type PrismaClient } from '@prisma/client'
import { priceExternalHandoffLines } from './handoff-line-settlement.js'
import { createHttpError } from '../routes/admin-helpers.js'

export function sumHandoffEntries(entries: HandoffFinanceEntry[]) {
  const totals = {payerCents:0,storeCents:0,platformCents:0,fundingCents:0,receivedCents:0,paidCents:0}
  for (const item of entries) {
    totals.payerCents += item.payerDelta
    totals.storeCents += item.storeDelta
    totals.platformCents += item.platformDelta
    totals.fundingCents += item.fundingDelta
    totals.receivedCents += item.receivedDelta
    totals.paidCents += item.paidDelta
  }
  return {...totals,payerBalanceCents:totals.payerCents-totals.receivedCents,storeBalanceCents:totals.storeCents-totals.paidCents}
}

/** Serialize posting and manual movement for each order. Repricing appends differences. */
export async function accrueHandoffOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT id FROM HandoffServiceOrder WHERE id = ${orderId} FOR UPDATE`
  const order = await tx.handoffServiceOrder.findUniqueOrThrow({
    where:{id:orderId},select:{source:true,payerDiscountBps:true,discountVersion:true,lines:{
      where:{status:'completed'},select:{id:true,projectCode:true,projectVersion:true,approvedDiscountBps:true,
        revision:{select:{trigger:true,externalCents:true,storeCents:true,currency:true}},
        parkingInterval:{select:{exitedAt:true,externalCents:true,storeCents:true}},financeEntries:{orderBy:{accrualVersion:'desc'}}}
    }}
  })
  const charges = order.lines.flatMap(line => {
    const parking = line.revision.trigger === 'parking_entry'
    if (parking && (!line.parkingInterval?.exitedAt || line.parkingInterval.externalCents == null || line.parkingInterval.storeCents == null)) return []
    return [{...line,approvedDiscountBps:line.approvedDiscountBps ?? undefined,
      externalCents:parking ? line.parkingInterval!.externalCents! : line.revision.externalCents,
      storeCents:parking ? line.parkingInterval!.storeCents! : line.revision.storeCents}]
  })
  const priced = order.source === 'external' ? priceExternalHandoffLines(charges, order.payerDiscountBps) :
    charges.map(line => ({id:line.id,payerCents:0,storeCents:line.storeCents,platformCents:0}))
  for (const [i,amount] of priced.entries()) {
    const line = charges[i]
    const accruals = line.financeEntries.filter(entry => entry.accrualVersion !== null)
    const posted = sumHandoffEntries(accruals)
    const payerDelta = amount.payerCents-posted.payerCents
    const storeDelta = amount.storeCents-posted.storeCents
    const platformDelta = amount.platformCents-posted.platformCents
    const fundingDelta = (order.source === 'platform' ? amount.storeCents : 0)-posted.fundingCents
    const appliedBps = order.source === 'external' ? line.approvedDiscountBps ?? order.payerDiscountBps : null
    const lastSnapshot = accruals[0]?.snapshot as Prisma.JsonObject | null | undefined
    if (accruals.length && !payerDelta && !storeDelta && !platformDelta && !fundingDelta &&
      (order.source !== 'external' || lastSnapshot?.appliedBps === appliedBps)) continue
    await tx.handoffFinanceEntry.create({data:{lineId:line.id,kind:accruals.length ? 'adjustment':'accrual',accrualVersion:accruals.length+1,
      payerDelta,storeDelta,platformDelta,fundingDelta,snapshot:{source:order.source,code:line.projectCode,version:line.projectVersion,
        discountVersion:order.discountVersion,appliedBps,
        currency:line.revision.currency,externalStandard:line.externalCents,storeStandard:line.storeCents}}})
  }
}

export async function scanHandoffAccruals(db: PrismaClient, after?: string) {
  // A new line or a changed discount can redistribute rounding across the whole order.
  const orders = await db.$queryRaw<{id:string}[]>`
    SELECT o.id FROM HandoffServiceOrder o
    WHERE EXISTS (
      SELECT 1 FROM HandoffServiceLine l
      JOIN HandoffProjectRevision r ON r.projectCode = l.projectCode AND r.version = l.projectVersion
      LEFT JOIN HandoffParkingInterval p ON p.parkingLineId = l.id
      LEFT JOIN HandoffFinanceEntry e ON e.lineId = l.id AND e.accrualVersion = (
        SELECT MAX(f.accrualVersion) FROM HandoffFinanceEntry f WHERE f.lineId = l.id
      )
      WHERE l.serviceOrderId = o.id AND l.status = 'completed'
        AND (r.\`trigger\` <> 'parking_entry' OR
          (p.exitedAt IS NOT NULL AND p.externalCents IS NOT NULL AND p.storeCents IS NOT NULL))
        AND (e.id IS NULL OR (o.source = 'external' AND NOT (
          CAST(JSON_UNQUOTE(JSON_EXTRACT(e.snapshot, '$.appliedBps')) AS SIGNED)
          <=> COALESCE(l.approvedDiscountBps, o.payerDiscountBps)
        )))
    )
    ${after ? Prisma.sql`AND o.id > ${after}` : Prisma.empty}
    ORDER BY o.id LIMIT 50`
  const failures: unknown[] = []
  for (const order of orders) {
    try { await db.$transaction(tx => accrueHandoffOrder(tx, order.id)) }
    catch (error) { failures.push({orderId:order.id,error}) }
  }
  return {after:orders.length === 50 ? orders.at(-1)!.id : undefined,failures}
}

export type MovementKind = 'receipt'|'refund'|'payout'|'recovery'
export async function recordHandoffMovement(db: PrismaClient, lineId: string, actorId: string,
  input: {kind:MovementKind;amountCents:number;requestKey:string;reference:string}) {
  const line = await db.handoffServiceLine.findUnique({where:{id:lineId},select:{serviceOrderId:true}})
  if (!line) throw createHttpError(404,'服务项目记录不存在')
  try {
    return await db.$transaction(async tx => {
      await accrueHandoffOrder(tx,line.serviceOrderId)
      const entries = await tx.handoffFinanceEntry.findMany({where:{lineId}})
      const previous = entries.find(entry => entry.requestKey === input.requestKey && entry.actorId === actorId ||
        entry.kind === input.kind && entry.reference === input.reference)
      if (previous) {
        if (previous.kind !== input.kind || previous.reference !== input.reference ||
          Math.abs(previous.receivedDelta || previous.paidDelta) !== input.amountCents) throw createHttpError(409,'请求编号或凭证已用于其他金额')
        return {id:previous.id}
      }
      const totals = sumHandoffEntries(entries)
      const available = {receipt:totals.payerBalanceCents,refund:-totals.payerBalanceCents,payout:totals.storeBalanceCents,recovery:-totals.storeBalanceCents}
      if (input.amountCents > available[input.kind]) throw createHttpError(409,'登记金额超过当前可收、可付或可冲回的余额')
      const signed = ['receipt','payout'].includes(input.kind) ? input.amountCents : -input.amountCents
      return tx.handoffFinanceEntry.create({data:{lineId,kind:input.kind,actorId,requestKey:input.requestKey,reference:input.reference,
        receivedDelta:['receipt','refund'].includes(input.kind) ? signed : 0,
        paidDelta:['payout','recovery'].includes(input.kind) ? signed : 0},select:{id:true}})
    })
  } catch (error) {
    if ((error as {code?:string}).code === 'P2002') throw createHttpError(409,'该财务请求或凭证已登记，请核对')
    throw error
  }
}
