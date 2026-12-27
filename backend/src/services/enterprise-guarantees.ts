import { createFinancialPosting } from './financial-posting-service.js'
import { randomUUID } from 'node:crypto'
import type { EnterpriseGuaranteeLedger as Pool, Prisma, PrismaClient } from '@prisma/client'
import { z } from 'zod'
import { createBusinessHttpError as error } from '../lib/http-error.js'
import { hasPlatformStaffPermission } from '../routes/admin-helpers.js'
import { debitPrincipal, distributePrincipal } from './enterprise-guarantee-wallet.js'
import { recordEvent, type Actor } from './enterprise-guarantee-events.js'
import { requestKey, settlementBlockers } from './enterprise-guarantee-evidence.js'

const cents = z.number().int().positive().max(2147483647)
const base = { idempotencyKey: requestKey, version: cents }
const confirmed = { ...base, confirmedAmount: cents }
const authorizationId = z.string().uuid()
export const ownerPayment = z.object({ ...confirmed, paymentPassword: z.string() }).strict()
export const revoke = z.object({ ...base, authorizationId }).strict()
export const createPools = z
  .object({
    idempotencyKey: requestKey,
    vehicleAmount: cents.or(z.literal(0)),
    trafficAmount: cents.or(z.literal(0))
  })
  .strict()
  .refine((v) => v.vehicleAmount + v.trafficAmount > 0 && v.vehicleAmount + v.trafficAmount <= 2147483647)
export const pcSchemas = {
  'pay-wallet': z.object({ ...confirmed, authorizationId }).strict(),
  review: z.object({ ...confirmed, authorizationId, approved: z.boolean() }).strict(),
  deduct: z
    .object({
      ...base,
      subOrderId: z.string().min(1).max(191),
      amount: cents,
      reason: z.string().trim().min(1).max(1000)
    })
    .strict(),
  settle: z.object(base).strict()
}
type Action = keyof typeof pcSchemas | 'authorize' | 'revoke' | 'self'
type Body = z.infer<typeof pcSchemas.settle> & {
  confirmedAmount?: number
  authorizationId?: string
  approved?: boolean
  subOrderId?: string
  reason?: string
  amount?: number
}
const remaining = (pool: Pool) => pool.paidAmount - pool.deductedAmount - pool.releasedAmount
const live = (pool: Pool) => ['held', 'partially_deducted'].includes(pool.status)
const legacy = (pool: Pool) =>
  !pool.version ||
  pool.poolKey !== `${pool.masterOrderId}:${pool.guaranteeType}` ||
  !['pending', 'held', 'partially_deducted', 'settled'].includes(pool.status)
const closed = (status: string) => ['cancelled', 'refunded', 'settled'].includes(status)
const sameReviewer = '须由另一名有权限的员工复核'
const authorized = (pool: Pool) =>
  pool.authorizedById === pool.accountId &&
  !!pool.authorizationId &&
  ['authorized', 'pending_review'].includes(pool.authorizationStatus ?? '') &&
  (!pool.authorizationExpiry || pool.authorizationExpiry > new Date())
const summary = (pool: Pool) => ({
  id: pool.id,
  guaranteeNo: pool.guaranteeNo,
  guaranteeType: pool.guaranteeType,
  status: pool.status,
  amount: pool.amount,
  frozenAmount: pool.frozenAmount,
  version: pool.version,
  paidAmount: pool.paidAmount,
  deductedAmount: pool.deductedAmount,
  releasedAmount: pool.releasedAmount,
  remainingAmount: legacy(pool) ? null : remaining(pool),
  manualReview: legacy(pool),
  authorizationId: pool.authorizationId,
  authorizationStatus:
    pool.authorizationExpiry &&
    pool.authorizationExpiry <= new Date() &&
    ['authorized', 'pending_review'].includes(pool.authorizationStatus ?? '')
      ? 'expired'
      : pool.authorizationStatus
})

export async function guaranteeDetail(
  db: PrismaClient,
  master: { id: string; status: string; accountId: string; guaranteeLedgers: Pool[] },
  actorId: string,
  permissions?: string[]
) {
  const can = (action: string) => permissions?.includes(`enterprise.guarantees.${action}`) ?? false
  const guaranteeLedgers = await Promise.all(
    master.guaranteeLedgers.map(async (pool) => {
      const allowedActions: string[] = []
      const manualReview = legacy(pool) || master.accountId !== pool.accountId
      const blockers = manualReview
        ? ['历史保证金需人工核对']
        : live(pool)
          ? await settlementBlockers(db, pool.masterOrderId, pool.guaranteeType)
          : []
      let reviewBlockedReason: string | null = null
      if (!manualReview && pool.status === 'pending') {
        if (!permissions && actorId === pool.accountId) {
          if (authorized(pool)) allowedActions.push('revoke')
          if (!closed(master.status)) {
            allowedActions.push('pay-wallet')
            if (!authorized(pool)) allowedActions.push('authorize')
          }
        } else if (!closed(master.status) && authorized(pool)) {
          if (pool.authorizationStatus === 'authorized' && can('pay')) allowedActions.push('pay-wallet')
          if (pool.authorizationStatus === 'pending_review') {
            if (actorId === pool.requestedById) reviewBlockedReason = sameReviewer
            else if (can('review')) allowedActions.push('review')
          }
        }
      }
      if (!manualReview && pool.status === 'settled' && can('deduct')) allowedActions.push('report')
      if (!manualReview && live(pool)) {
        if (can('deduct')) allowedActions.push('deduct')
        if (can('settle') && !blockers.length) allowedActions.push('settle')
      }
      return {
        ...summary(pool),
        manualReview,
        allowedActions,
        reviewBlockedReason,
        settlementBlockers: blockers
      }
    })
  )
  const manualCases =
    can('deduct') || can('settle')
      ? await db.enterpriseGuaranteeEvent.findMany({
          where: {
            masterOrderId: master.id,
            action: { in: ['deduct', 'evidence'] },
            result: { path: '$.manualReview', equals: true }
          },
          select: {
            id: true,
            ledgerId: true,
            subOrderId: true,
            action: true,
            payload: true,
            createdAt: true
          },
          orderBy: { createdAt: 'desc' }
        })
      : []
  return {
    guaranteeManualCases: manualCases,
    guaranteeLedgers,
    canCreateGuarantees: can('create') && !closed(master.status) && !guaranteeLedgers.length
  }
}

export function initializePools(
  db: PrismaClient,
  actor: Actor,
  id: string,
  body: z.infer<typeof createPools>
) {
  return recordEvent(db, id, actor, { ...body, action: 'create', target: id }, {}, async (tx) => {
    const master = await tx.enterpriseMasterOrder.findUniqueOrThrow({ where: { id } })
    if (closed(master.status) || (await tx.enterpriseGuaranteeLedger.count({ where: { masterOrderId: id } })))
      throw error(409, '当前主单不可重复建池，请核对保证金')
    const items = []
    for (const [guaranteeType, amount] of [
      ['vehicle', body.vehicleAmount],
      ['traffic', body.trafficAmount]
    ] as const) {
      if (!amount) continue
      const pool = await tx.enterpriseGuaranteeLedger.create({
        data: {
          masterOrderId: id,
          accountId: master.accountId,
          guaranteeType,
          amount,
          guaranteeNo: `EG${randomUUID().replaceAll('-', '')}`,
          poolKey: `${id}:${guaranteeType}`,
          version: 1,
          reason: '企业共享保证金',
          operatedById: actor.id,
          operatedAt: new Date()
        }
      })
      items.push(summary(pool))
    }
    await tx.enterpriseMasterOrder.update({
      where: { id },
      data: { guaranteeAmount: body.vehicleAmount + body.trafficAmount }
    })
    return { guaranteeLedgers: items }
  })
}

async function payment(
  tx: Prisma.TransactionClient,
  pool: Pool,
  actor: Actor,
  action: Action,
  body: Body
): Promise<Prisma.EnterpriseGuaranteeLedgerUpdateInput> {
  if (
    pool.status !== 'pending' ||
    pool.paidAmount ||
    pool.frozenAmount ||
    pool.deductedAmount ||
    pool.releasedAmount ||
    pool.amount <= 0
  )
    throw error(409, '保证金不可重复交款')
  if (action !== 'revoke' && body.confirmedAmount !== pool.amount)
    throw error(409, '保证金金额已变更，请重新确认')
  if (
    await tx.businessOnlinePayment.count({
      where: { businessType: 'enterprise_guarantee', businessId: pool.id }
    })
  )
    throw error(409, '存在渠道支付记录，请先人工查单')
  if (action === 'authorize') {
    if (authorized(pool)) throw error(409, '已有有效授权')
    return {
      authorizationId: randomUUID(),
      authorizationStatus: 'authorized',
      authorizedById: actor.id,
      requestedById: null
    }
  }
  if (action !== 'self') {
    if (!authorized(pool) || pool.authorizationId !== body.authorizationId)
      throw error(409, '代付授权无效，请重新确认')
    if (action === 'revoke') return { authorizationStatus: 'revoked' }
    const grant = await tx.enterpriseGuaranteeEvent.findFirst({
      where: {
        ledgerId: pool.id,
        actorId: pool.accountId,
        action: 'authorize',
        result: { path: '$.authorizationId', equals: pool.authorizationId! }
      }
    })
    const snapshot = grant?.result as Prisma.JsonObject | undefined
    const grantVersion = action === 'review' ? pool.version - 1 : pool.version
    if (
      !snapshot ||
      snapshot.amount !== pool.amount ||
      snapshot.version !== grantVersion ||
      snapshot.guaranteeType !== pool.guaranteeType ||
      grant?.masterOrderId !== pool.masterOrderId
    )
      throw error(409, '授权金额或版本不匹配，请重新授权')
    if (action === 'review') {
      if (pool.requestedById === actor.id) throw error(403, sameReviewer)
      if (
        pool.amount <= 150000 ||
        pool.authorizationStatus !== 'pending_review' ||
        !pool.requestedById ||
        !(await hasPlatformStaffPermission(tx, pool.requestedById, 'enterprise.guarantees.pay'))
      )
        throw error(409, '代付申请已失效')
      if (!body.approved) return { authorizationStatus: 'rejected' }
    } else {
      if (pool.authorizationStatus !== 'authorized') throw error(409, '代付已申请，请等待复核')
      if (pool.amount > 150000) return { authorizationStatus: 'pending_review', requestedById: actor.id }
    }
  }
  await debitPrincipal(tx, pool)
  return {
    paidAmount: pool.amount,
    status: 'held',
    authorizationStatus: action !== 'self' ? 'used' : authorized(pool) ? 'revoked' : pool.authorizationStatus,
    ...(action === 'pay-wallet' ? { requestedById: actor.id } : {})
  }
}

export async function mutatePool(db: PrismaClient, actor: Actor, id: string, action: Action, body: Body) {
  const owner = ['self', 'authorize', 'revoke'].includes(action)
  const target = await db.enterpriseGuaranteeLedger.findFirst({
    where: { id, ...(owner ? { accountId: actor.id } : {}) },
    select: { masterOrderId: true }
  })
  if (!target) throw error(404, '保证金不存在')
  return recordEvent(
    db,
    target.masterOrderId,
    actor,
    { ...body, action, target: id },
    { ledgerId: id, subOrderId: body.subOrderId },
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM EnterpriseGuaranteeLedger WHERE id = ${id} FOR UPDATE`
      const pool = await tx.enterpriseGuaranteeLedger.findUniqueOrThrow({
        where: { id },
        include: { masterOrder: true }
      })
      if (
        pool.masterOrderId !== target.masterOrderId ||
        pool.masterOrder.accountId !== pool.accountId ||
        (owner && pool.accountId !== actor.id)
      )
        throw error(404, '保证金不存在')
      if (
        !owner &&
        !(await hasPlatformStaffPermission(
          tx,
          actor.id,
          `enterprise.guarantees.${action === 'pay-wallet' ? 'pay' : action}`,
          actor
        ))
      )
        throw error(403, '当前账号无此保证金权限')
      if (legacy(pool)) throw error(409, '历史保证金请人工核对')
      if (pool.version !== body.version) throw error(409, '保证金已变更，请刷新后重新确认')
      let data: Prisma.EnterpriseGuaranteeLedgerUpdateInput
      if (action === 'deduct') {
        if (
          !body.amount ||
          !body.subOrderId ||
          !(await tx.enterpriseRentalSubOrder.count({
            where: { id: body.subOrderId, masterOrderId: pool.masterOrderId }
          }))
        )
          throw error(404, '本主单无此子单')
        if (pool.status === 'settled' || (live(pool) && body.amount > remaining(pool)))
          return { ...summary(pool), manualReview: true, message: '超出本池余额或已结清，已记录并转人工处理' }
        if (!live(pool)) throw error(409, '保证金尚未交款')
        await distributePrincipal(tx, pool, body.amount)
        data = { deductedAmount: { increment: body.amount }, status: 'partially_deducted' }
      } else if (action === 'settle') {
        if (!live(pool)) throw error(409, '当前保证金不可结清')
        const blockers = await settlementBlockers(tx, pool.masterOrderId, pool.guaranteeType)
        if (blockers.length) throw error(409, blockers[0])
        data = { status: 'settled', releasedAmount: await distributePrincipal(tx, pool) }
      } else {
        if (action !== 'revoke' && closed(pool.masterOrder.status)) throw error(409, '主单已关闭')
        data = await payment(tx, pool, actor, action, body)
      }
      const amount =
        action === 'deduct'
          ? body.amount
          : action === 'settle'
            ? remaining(pool)
            : data.status === 'held'
              ? pool.amount
              : 0
      if (amount) {
        const postingType =
          action === 'deduct'
            ? 'guarantee_deduct'
            : action === 'settle'
              ? 'guarantee_release'
              : 'guarantee_freeze'
        await createFinancialPosting(tx, {
          accountId: pool.accountId,
          orderNo: pool.masterOrder.masterOrderNo,
          postingType,
          direction: 'internal',
          amount,
          relatedType: 'enterprise_guarantee_ledger',
          relatedId: id,
          channel: 'wallet',
          idempotencyKey: 'enterprise-guarantee:' + id + ':' + pool.version,
          description:
            action === 'deduct'
              ? '企业保证金扣罚'
              : action === 'settle'
                ? '企业保证金退回钱包'
                : '企业钱包交纳保证金',
          ...(postingType === 'guarantee_freeze'
            ? { debitAccountCode: '2241.02', debitAccountName: '用户钱包余额' }
            : {}),
          ...(postingType === 'guarantee_release'
            ? { creditAccountCode: '2241.02', creditAccountName: '用户钱包余额' }
            : {})
        })
      }
      return summary(
        await tx.enterpriseGuaranteeLedger.update({
          where: { id },
          data: { ...data, version: { increment: 1 }, operatedById: actor.id, operatedAt: new Date() }
        })
      )
    }
  )
}
