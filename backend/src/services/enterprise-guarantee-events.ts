import { acquireTransactionLock } from '../lib/transaction-lock.js'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import type { Prisma, PrismaClient } from '@prisma/client'
import { createBusinessHttpError as error } from '../lib/http-error.js'

type Tx = Prisma.TransactionClient
export type Actor = { id: string; storeId?: string; sessionId?: string }
export type Command = {
  action: string
  target: string
  idempotencyKey: string
  [key: string]: string | number | boolean | undefined
}

// Serialize all mutations, including evidence and auth revocation, on the same master.
export async function recordEvent(
  db: PrismaClient,
  masterOrderId: string,
  actor: Actor,
  command: Command,
  refs: { ledgerId?: string; subOrderId?: string },
  run: (tx: Tx) => Promise<Prisma.InputJsonObject>
) {
  const { action, idempotencyKey, ...payload } = command
  if (actor.storeId) payload.storeId = actor.storeId
  const requestKey = createHash('sha256')
    .update(JSON.stringify([actor.id, action, idempotencyKey]))
    .digest('hex')
  return db.$transaction(
    async (tx) => {
      await acquireTransactionLock(tx, `enterprise-guarantee:${requestKey}`)
      const locked = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM EnterpriseMasterOrder WHERE id = ${masterOrderId} FOR UPDATE`
      if (!locked.length) throw error(404, '企业主单不存在')
      const previous = await tx.enterpriseGuaranteeEvent.findUnique({ where: { requestKey } })
      if (previous) {
        if (previous.masterOrderId !== masterOrderId || !isDeepStrictEqual(previous.payload, payload))
          throw error(409, '请求编号已用于其他操作')
        return previous.result
      }
      const result = await run(tx)
      await tx.enterpriseGuaranteeEvent.create({
        data: { requestKey, action, actorId: actor.id, masterOrderId, ...refs, payload, result }
      })
      return result
    },
    { isolationLevel: 'ReadCommitted' }
  )
}
