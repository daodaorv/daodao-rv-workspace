import type { Prisma } from '@prisma/client'

type Tx = Prisma.TransactionClient

export type RechargeCampaignSnapshot = {
  id: string
  name: string
  thresholdCents: number
  rewardType: 'fixed' | 'percentage'
  rewardCents: number
  rewardCapCents: number | null
  consumptionPolicy: string
  refundPolicy: string
}

export async function selectRechargeCampaign(tx: Tx, amountCents: number, now = new Date()) {
  const campaigns = await tx.walletRechargeCampaign.findMany({
    where: { status: 'published', startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }], thresholdAmount: { lte: amountCents } },
    orderBy: [{ thresholdAmount: 'desc' }, { createdAt: 'desc' }]
  })
  const campaign = campaigns[0]
  if (!campaign) return null
  const reward = campaign.rewardType === 'percentage'
    ? Math.min(Math.round(amountCents * campaign.rewardAmount / 100), campaign.rewardCap ?? Number.MAX_SAFE_INTEGER)
    : Math.min(campaign.rewardAmount, campaign.rewardCap ?? Number.MAX_SAFE_INTEGER)
  return {
    campaign,
    snapshot: {
      id: campaign.id,
      name: campaign.name,
      thresholdCents: campaign.thresholdAmount,
      rewardType: campaign.rewardType === 'percentage' ? 'percentage' : 'fixed',
      rewardCents: reward,
      rewardCapCents: campaign.rewardCap,
      consumptionPolicy: campaign.consumptionPolicy,
      refundPolicy: campaign.refundPolicy
    } satisfies RechargeCampaignSnapshot
  }
}
