import type { ParticipateCrowdfundingParams } from '@/types/crowdfunding'

export type NextCrowdfundingParticipationInput = ParticipateCrowdfundingParams & {
  clientRequestId?: string
}

export function canUseNextCrowdfundingParticipation(input: Pick<NextCrowdfundingParticipationInput, 'riskDisclosureVersion' | 'riskConfirmed' | 'riskConfirmText' | 'clientRequestId'>) {
  return Boolean(
    input.riskDisclosureVersion === 'crowdfunding-risk-v1' &&
      input.riskConfirmed &&
      input.riskConfirmText === '我已阅读并理解众筹风险揭示' &&
      input.clientRequestId
  )
}

export function buildNextCrowdfundingParticipationPayload(input: NextCrowdfundingParticipationInput) {
  return {
    projectId: input.projectId,
    shareCount: input.shareCount,
    contactName: input.contactName,
    contactPhone: input.contactPhone,
    note: input.remark,
    riskDisclosureVersion: input.riskDisclosureVersion,
    riskConfirmed: true,
    riskConfirmText: input.riskConfirmText,
    clientRequestId: input.clientRequestId
  }
}
