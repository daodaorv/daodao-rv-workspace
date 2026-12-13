import type { Prisma } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { quoteHandoffParking } from './handoff-parking-pricing.js'
import { releaseFinishedHandoffLock } from './handoff-inventory-release.js'

const details = {parkingLine:{select:{projectCode:true,projectVersion:true,revision:{select:{externalCents:true,storeCents:true}}}}} as const
type Finish = {storeId:string; actorId:string; requestKey:string; reason:'departure'|'pickup'; exitedAt:Date}

export async function closeHandoffParking(tx: Prisma.TransactionClient, intervalId: string, finish: Finish) {
  await tx.$queryRaw`SELECT id FROM HandoffParkingInterval WHERE id = ${intervalId} AND storeId = ${finish.storeId} FOR UPDATE`
  const current = await tx.handoffParkingInterval.findFirst({where:{id:intervalId,storeId:finish.storeId},include:details})
  if (!current) throw createHttpError(404, '在场记录不存在或不在当前门店范围')
  if (current.exitedAt) {
    if (current.exitKey === finish.requestKey && current.exitedBy === finish.actorId && current.exitReason === finish.reason) return current
    throw createHttpError(409, '停车区间已结束')
  }
  const revision = current.parkingLine?.revision
  const fees = quoteHandoffParking(current.enteredAt, finish.exitedAt, revision?.externalCents ?? 0, revision?.storeCents ?? 0)
  if (current.parkingLineId) {
    await tx.handoffServiceLine.update({where:{id:current.parkingLineId},data:{status:'completed',completedAt:finish.exitedAt,executorId:finish.actorId,version:{increment:1}}})
  }
  const closed=await tx.handoffParkingInterval.update({where:{id:intervalId},data:{...fees,openPlate:null,exitedAt:finish.exitedAt,exitedBy:finish.actorId,exitReason:finish.reason,exitKey:finish.requestKey},include:details})
  await releaseFinishedHandoffLock(tx,current.serviceOrderId)
  return closed
}

export async function closeParkingAtPickup(tx: Prisma.TransactionClient, pickup: {plate:string;storeId:string;actorId:string|null;taskId:string;at:Date}) {
  const plate = pickup.plate.trim().toUpperCase()
  await acquireTransactionLock(tx, 'physical-parking:' + plate)
  const [opened] = await tx.$queryRaw<{id:string;storeId:string}[]>`SELECT id,storeId FROM HandoffParkingInterval WHERE openPlate = ${plate} AND enteredAt <= ${pickup.at} FOR UPDATE`
  if (!opened) return
  if (opened.storeId !== pickup.storeId) throw createHttpError(409, '车辆仍登记在其他门店，请核对实际停放地点')
  if (!pickup.actorId) throw createHttpError(409, '缺少实际交车人员，无法确认停车出场')
  return closeHandoffParking(tx, opened.id, {storeId:pickup.storeId,actorId:pickup.actorId,requestKey:'pickup:' + pickup.taskId,reason:'pickup',exitedAt:pickup.at})
}
