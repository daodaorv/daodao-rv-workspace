import { requireFinanceAccess } from './mobile-access.js'
import type { FastifyInstance } from "fastify";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { success } from "../../lib/response.js";
import { retryInviteRewardRecovery } from "../../services/invite-reward-recovery-service.js";
import { applyWalletInviteRewardSettlement } from "../../services/wallet-service.js";
import { buildPagination, centsToYuan, createHttpError, toIsoString } from ".././admin-helpers.js";
import { type WalletTransactionWithAccount, toWalletTransactionPayload, walletTransactionInclude, writeFinanceAuditLog, sendError } from './shared.js'

const listInviteRewardsQuerySchema = z.object({
  status: z.string().trim().optional(),
  source: z.string().trim().optional(),
  keyword: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const settleInviteRewardSchema = z.object({
  reason: z.string().trim().min(1).max(300)
})

const inviteRewardAccountSelect = {
  id: true,
  phone: true,
  nickname: true,
  avatarAsset: { select: { url: true } },
  inviteCode: true
} satisfies Prisma.AccountSelect

type InviteRewardAccountSummary = Prisma.AccountGetPayload<{
  select: typeof inviteRewardAccountSelect
}>

type InviteRewardWithWalletTrace = Prisma.InviteRewardLedgerGetPayload<{}> & {
  walletTransaction?: WalletTransactionWithAccount | null
}

async function buildInviteRewardWhere(app: FastifyInstance, query: z.infer<typeof listInviteRewardsQuerySchema>) {
  const where: Prisma.InviteRewardLedgerWhereInput = {}

  if (query.status && query.status !== 'all') {
    where.rewardStatus = query.status
  }
  if (query.source && query.source !== 'all') {
    where.rewardSource = query.source
  }
  if (query.keyword) {
    const accounts = await app.prisma.account.findMany({
      where: {
        OR: [
          { id: { contains: query.keyword } },
          { phone: { contains: query.keyword } },
          { nickname: { contains: query.keyword } },
          { inviteCode: { contains: query.keyword } }
        ]
      },
      select: {
        id: true
      }
    })
    const accountIds = accounts.map((account) => account.id)

    where.OR = [
      { id: { contains: query.keyword } },
      { rewardSource: { contains: query.keyword } },
      { inviterAccountId: { in: accountIds } },
      { invitedAccountId: { in: accountIds } }
    ]
  }

  return where
}

function toInviteRewardAccountPayload(account?: InviteRewardAccountSummary | null) {
  if (!account) {
    return null
  }

  return {
    id: account.id,
    phone: account.phone,
    nickname: account.nickname,
    avatar: account.avatarAsset?.url ?? '',
    inviteCode: account.inviteCode ?? ''
  }
}

function toInviteRewardPayload(
  reward: InviteRewardWithWalletTrace,
  accountMap: Map<string, InviteRewardAccountSummary>
) {
  return {
    id: reward.id,
    inviterAccountId: reward.inviterAccountId,
    invitedAccountId: reward.invitedAccountId,
    rewardAmount: centsToYuan(reward.rewardAmount),
    rewardStatus: reward.rewardStatus,
    rewardSource: reward.rewardSource,
    rewardType: reward.rewardType,
    ruleId: reward.ruleId ?? null,
    couponId: reward.couponId ?? null,
    orderId: reward.orderId ?? null,
    orderNo: reward.orderNo ?? null,
    settledAt: toIsoString(reward.settledAt),
    riskStatus: reward.riskStatus,
    inviter: toInviteRewardAccountPayload(accountMap.get(reward.inviterAccountId)),
    invited: toInviteRewardAccountPayload(accountMap.get(reward.invitedAccountId)),
    walletTransaction: reward.walletTransaction ? toWalletTransactionPayload(reward.walletTransaction) : null,
    createdAt: reward.createdAt.toISOString(),
    updatedAt: reward.updatedAt.toISOString()
  }
}

export function registerFinanceGetV1FinanceInviteRewardsRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/invite-rewards', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const query = listInviteRewardsQuerySchema.parse(request.query)
    const where = await buildInviteRewardWhere(app, query)
    const skip = (query.page - 1) * query.pageSize

    const [total, rewards] = await Promise.all([
      app.prisma.inviteRewardLedger.count({ where }),
      app.prisma.inviteRewardLedger.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize
      })
    ])
    const [accounts, walletTransactions] = await Promise.all([
      app.prisma.account.findMany({
        where: {
          id: {
            in: Array.from(new Set(rewards.flatMap((reward) => [reward.inviterAccountId, reward.invitedAccountId])))
          }
        },
        select: inviteRewardAccountSelect
      }),
      app.prisma.walletTransaction.findMany({
        where: {
          relatedType: 'invite_reward_ledger',
          relatedId: {
            in: rewards.map((reward) => reward.id)
          }
        },
        include: walletTransactionInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }]
      })
    ])
    const accountMap = new Map(accounts.map((account) => [account.id, account]))
    const walletTransactionMap = new Map(walletTransactions.map((transaction) => [transaction.relatedId ?? '', transaction]))

    return success({
      rewards: rewards.map((reward) =>
        toInviteRewardPayload(
          {
            ...reward,
            walletTransaction: walletTransactionMap.get(reward.id) ?? null
          },
          accountMap
        )
      ),
      pagination: buildPagination({
        page: query.page,
        pageSize: query.pageSize,
        total
      })
    })
  })
}

export function registerFinancePostV1FinanceInviteRewardsByIdSettleRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/finance/invite-rewards/:id/settle', { preHandler: [app.authenticate] }, async (request, reply) => {
    try {
      await requireFinanceAccess(app, request, mobile, 'finance.invite_rewards.settle')
      const { id } = request.params as { id: string }
      const body = settleInviteRewardSchema.parse(request.body)
      const settledAt = new Date()

      const updatedReward = await app.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM InviteRewardLedger WHERE id=${id} FOR UPDATE`
        const existing = await tx.inviteRewardLedger.findUnique({
          where: { id }
        })

        if (!existing) {
          throw createHttpError(404, 'invite reward ledger not found')
        }
        if (existing.rewardStatus !== 'pending') {
          throw createHttpError(409, 'invite reward is not pending')
        }
        if (existing.rewardType !== 'cash') {
          throw createHttpError(409, 'invite reward is not cash-settleable')
        }
        if (existing.riskStatus !== 'clear') {
          throw createHttpError(409, 'invite reward risk is not clear')
        }
        if (existing.rewardAmount <= 0) {
          throw createHttpError(409, 'invite reward amount must be positive')
        }

        const duplicateTransaction = await tx.walletTransaction.findFirst({
          where: {
            relatedType: 'invite_reward_ledger',
            relatedId: existing.id
          }
        })

        if (duplicateTransaction) {
          throw createHttpError(409, 'invite reward is already settled')
        }

        const walletResult = await applyWalletInviteRewardSettlement(tx, {
          accountId: existing.inviterAccountId,
          rewardId: existing.id,
          rewardSource: existing.rewardSource,
          amount: existing.rewardAmount
        })
        const updated = await tx.inviteRewardLedger.update({
          where: { id },
          data: {
            rewardStatus: 'granted',
            settledAt
          }
        })
        const accountMap = new Map<string, InviteRewardAccountSummary>()
        const payload = toInviteRewardPayload(
          {
            ...updated,
            walletTransaction: {
              ...walletResult.transaction,
              account: {
                id: existing.inviterAccountId,
                nickname: '',
                phone: '',
                userType: ''
              }
            }
          },
          accountMap
        )

        await writeFinanceAuditLog(tx, {
          action: 'finance.invite_reward.settle',
          actorId: request.user.sub,
          actorPhone: request.user.phone,
          targetType: 'invite_reward_ledger',
          targetId: existing.id,
          reason: body.reason,
          before: {
            rewardStatus: existing.rewardStatus,
            rewardAmount: centsToYuan(existing.rewardAmount),
            rewardSource: existing.rewardSource,
            riskStatus: existing.riskStatus,
            settledAt: toIsoString(existing.settledAt)
          } as Prisma.InputJsonValue,
          after: {
            rewardStatus: updated.rewardStatus,
            rewardAmount: centsToYuan(updated.rewardAmount),
            rewardSource: updated.rewardSource,
            riskStatus: updated.riskStatus,
            settledAt: toIsoString(updated.settledAt),
            walletTransactionId: walletResult.transaction.id
          } as Prisma.InputJsonValue,
          metadata: {
            inviterAccountId: existing.inviterAccountId,
            invitedAccountId: existing.invitedAccountId,
            walletTransactionId: walletResult.transaction.id
          } as Prisma.InputJsonValue
        })

        return payload
      })

      const accounts = await app.prisma.account.findMany({
        where: {
          id: {
            in: [updatedReward.inviterAccountId, updatedReward.invitedAccountId]
          }
        },
        select: inviteRewardAccountSelect
      })
      const accountMap = new Map(accounts.map((account) => [account.id, account]))

      return success({
        ...updatedReward,
        inviter: toInviteRewardAccountPayload(accountMap.get(updatedReward.inviterAccountId)),
        invited: toInviteRewardAccountPayload(accountMap.get(updatedReward.invitedAccountId))
      })
    } catch (error) {
      return sendError(reply, error, 'settle invite reward failed')
    }
  })
}

export function registerFinanceGetV1FinanceInviteRewardRecoveriesRoute(app: FastifyInstance, mobile = false) {


  app.get('/v1/finance/invite-reward-recoveries', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.view')
    const query = z.object({ status: z.string().trim().optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query)
    const where = query.status ? { status: query.status } : {}
    const [items, total] = await Promise.all([
      app.prisma.inviteRewardRecovery.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (query.page - 1) * query.pageSize, take: query.pageSize, include: { rewardLedger: { select: { inviterAccountId: true, invitedAccountId: true } } } }),
      app.prisma.inviteRewardRecovery.count({ where })
    ])
    return success({ items, total, page: query.page, pageSize: query.pageSize })
  })
}

export function registerFinancePostV1FinanceInviteRewardRecoveriesByIdRecoverRoute(app: FastifyInstance, mobile = false) {


  app.post('/v1/finance/invite-reward-recoveries/:id/recover', { preHandler: [app.authenticate] }, async (request) => {
    await requireFinanceAccess(app, request, mobile, 'finance.invite_rewards.settle')
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const result = await app.prisma.$transaction(async tx => {
      const recovery = await retryInviteRewardRecovery(tx, id, request.user.sub)
      await writeFinanceAuditLog(tx, { action: 'finance.invite_reward.recover', actorId: request.user.sub, targetType: 'invite_reward_recovery', targetId: id, metadata: { status: recovery.status, recoveredAmountCents: recovery.recoveredAmountCents } })
      return recovery
    })
    return success(result)
  })
}
