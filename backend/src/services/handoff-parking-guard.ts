import { Prisma } from '@prisma/client'
import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { createHttpError } from '../routes/admin-helpers.js'

export async function guardParkingEntry(tx: Prisma.TransactionClient, plate: string, engine: 'handoff' | 'cooperation' | 'static') {
  const key = plate.trim().toUpperCase()
  await acquireTransactionLock(tx, 'physical-parking:' + key)
  const occupied: Prisma.Sql[] = []
  if (engine !== 'handoff') occupied.push(Prisma.sql`SELECT id FROM HandoffParkingInterval WHERE openPlate = ${key} LIMIT 1 FOR UPDATE`)
  if (engine !== 'cooperation') occupied.push(Prisma.sql`SELECT id FROM CooperationParkingInterval WHERE exitedAt IS NULL AND UPPER(TRIM(licensePlate)) = ${key} LIMIT 1 FOR UPDATE`)
  if (engine !== 'static') occupied.push(Prisma.sql`SELECT id FROM StaticParkingVehicle WHERE status = 'parked' AND UPPER(TRIM(licensePlate)) = ${key} LIMIT 1 FOR UPDATE`)
  for (const query of occupied) {
    if ((await tx.$queryRaw<{id:string}[]>(query)).length) throw createHttpError(409, '车辆已有在场记录，请先核对原停车业务')
  }
}
