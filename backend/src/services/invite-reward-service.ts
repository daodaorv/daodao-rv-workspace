import type { InviteRewardLedger, InviteRewardRule, Prisma } from '@prisma/client'
import { claimCoupon } from './coupon-service.js'

export const INVITE_REWARD_TRIGGER_EVENTS = ['register', 'first_order_completed'] as const
export const INVITE_REWARD_TYPES = ['cash', 'coupon'] as const

type InviteRewardTriggerEvent = (typeof INVITE_REWARD_TRIGGER_EVENTS)[number]

type RewardSettlementInput = {
  inviterAccountId: string
  invitedAccountId: string
  triggerEvent: InviteRewardTriggerEvent
  orderId?: string | null
  orderNo?: string | null
  settledAt?: Date
  fallbackAmount?: number
}

function isUniqueLedgerConflict(error: unknown) {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002'
  )
}

function getFallbackRule(input: RewardSettlementInput): InviteRewardRule {
  const now = new Date()
  return {
    id: `fallback-${input.triggerEvent}`,
    name: input.triggerEvent === 'register' ? 'Registration invite reward' : 'First-order invite reward',
    triggerEvent: input.triggerEvent,
    rewardType: 'cash',
    rewardAmount: input.fallbackAmount ?? 0,
    couponId: null,
    startsAt: null,
    endsAt: null,
    audienceType: 'all',
    channelParams: {},
    active: true,
    limitPerInviter: null,
    sort: 9999,
    createdAt: now,
    updatedAt: now
  }
}

export async function findActiveInviteRewardRule(
  tx: Prisma.TransactionClient,
  triggerEvent: InviteRewardTriggerEvent
) {
  return tx.inviteRewardRule.findFirst({
    where: {
      triggerEvent,
      active: true,
      OR: [
        { startsAt: null },
        { startsAt: { lte: new Date() } }
      ],
      AND: [
        {
          OR: [
            { endsAt: null },
            { endsAt: { gte: new Date() } }
          ]
        }
      ]
    },
    orderBy: [{ sort: 'asc' }, { updatedAt: 'desc' }, { id: 'asc' }]
  })
}

async function resolveRiskStatus(
  tx: Prisma.TransactionClient,
  rule: InviteRewardRule,
  input: RewardSettlementInput
) {
  if (rule.limitPerInviter === null || typeof rule.limitPerInviter !== 'number') {
    return 'clear'
  }

  const settledCount = await tx.inviteRewardLedger.count({
    where: {
      inviterAccountId: input.inviterAccountId,
      rewardSource: input.triggerEvent
    }
  })

  return settledCount >= rule.limitPerInviter ? 'limit_exceeded' : 'clear'
}

async function issueCouponReward(
  tx: Prisma.TransactionClient,
  input: {
    accountId: string
    couponId: string
  }
) {
  try {
    await claimCoupon(tx, input)
    return 'clear'
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    return message ? `coupon_failed:${message}` : 'coupon_failed'
  }
}

export async function settleInviteRewardForTrigger(
  tx: Prisma.TransactionClient,
  input: RewardSettlementInput
): Promise<{ ledger: InviteRewardLedger | null; created: boolean }> {
  const existing = await tx.inviteRewardLedger.findUnique({
    where: {
      invitedAccountId_rewardSource: {
        invitedAccountId: input.invitedAccountId,
        rewardSource: input.triggerEvent
      }
    }
  })

  if (existing) {
    return { ledger: existing, created: false }
  }

  const activeRule = await findActiveInviteRewardRule(tx, input.triggerEvent)
  if (!activeRule && input.fallbackAmount === undefined) {
    return { ledger: null, created: false }
  }

  const rule = activeRule ?? getFallbackRule(input)
  let riskStatus = await resolveRiskStatus(tx, rule, input)
  let rewardStatus = riskStatus === 'clear' ? 'pending' : 'frozen'

  if (rule.rewardType === 'coupon') {
    if (!rule.couponId) {
      riskStatus = 'missing_coupon'
      rewardStatus = 'frozen'
    } else if (riskStatus === 'clear') {
      const couponRisk = await issueCouponReward(tx, {
        accountId: input.inviterAccountId,
        couponId: rule.couponId
      })
      riskStatus = couponRisk
      rewardStatus = couponRisk === 'clear' ? 'granted' : 'frozen'
    }
  }

  try {
    const ledger = await tx.inviteRewardLedger.create({
      data: {
        inviterAccountId: input.inviterAccountId,
        invitedAccountId: input.invitedAccountId,
        rewardAmount: rule.rewardAmount,
        rewardStatus,
        rewardSource: input.triggerEvent,
        rewardType: rule.rewardType,
        ruleId: activeRule?.id ?? null,
        couponId: rule.couponId,
        orderId: input.orderId ?? null,
        orderNo: input.orderNo ?? null,
        settledAt: input.settledAt ?? new Date(),
        riskStatus
      }
    })

    return { ledger, created: true }
  } catch (error) {
    if (isUniqueLedgerConflict(error)) {
      const ledger = await tx.inviteRewardLedger.findUnique({
        where: {
          invitedAccountId_rewardSource: {
            invitedAccountId: input.invitedAccountId,
            rewardSource: input.triggerEvent
          }
        }
      })
      return { ledger, created: false }
    }

    throw error
  }
}

export async function settleRegistrationInviteReward(
  tx: Prisma.TransactionClient,
  input: {
    inviterAccountId: string
    invitedAccountId: string
    settledAt?: Date
  }
) {
  return settleInviteRewardForTrigger(tx, {
    ...input,
    triggerEvent: 'register',
    fallbackAmount: 500
  })
}

export async function settleFirstOrderInviteReward(
  tx: Prisma.TransactionClient,
  input: {
    invitedAccountId: string
    orderId: string
    orderNo: string
    settledAt?: Date
  }
) {
  const invited = await tx.account.findUnique({
    where: { id: input.invitedAccountId },
    select: {
      id: true,
      referredById: true,
      inviteRelationStatus: true
    }
  })

  if (!invited?.referredById || invited.referredById === invited.id) {
    return { ledger: null, created: false }
  }
  if (invited.inviteRelationStatus !== 'active') {
    return { ledger: null, created: false }
  }

  const paidOrderCount = await tx.order.count({
    where: {
      accountId: input.invitedAccountId,
      status: {
        in: ['paid', 'ready', 'in_progress', 'completed']
      }
    }
  })

  if (paidOrderCount > 1) {
    return { ledger: null, created: false }
  }

  return settleInviteRewardForTrigger(tx, {
    inviterAccountId: invited.referredById,
    invitedAccountId: input.invitedAccountId,
    triggerEvent: 'first_order_completed',
    orderId: input.orderId,
    orderNo: input.orderNo,
    settledAt: input.settledAt
  })
}
