import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  buildNextCrowdfundingParticipationPayload,
  canUseNextCrowdfundingParticipation
} from '../../utils/crowdfunding-next-adapter.ts'

describe('众筹认购新后端适配', () => {
  test('风险确认完整且有幂等键时允许切换新后端', () => {
    assert.equal(canUseNextCrowdfundingParticipation({
      riskDisclosureVersion: 'crowdfunding-risk-v1',
      riskConfirmed: true,
      riskConfirmText: '我已阅读并理解众筹风险揭示',
      clientRequestId: 'crowdfunding-1'
    }), true)
    assert.equal(canUseNextCrowdfundingParticipation({
      riskDisclosureVersion: '',
      riskConfirmed: true,
      riskConfirmText: '我已阅读并理解众筹风险揭示',
      clientRequestId: 'crowdfunding-1'
    }), false)
    assert.equal(canUseNextCrowdfundingParticipation({
      riskDisclosureVersion: 'crowdfunding-risk-v1',
      riskConfirmed: false,
      riskConfirmText: '我已阅读并理解众筹风险揭示',
      clientRequestId: 'crowdfunding-1'
    }), false)
  })

  test('构造新后端认购所需的幂等与风险确认字段', () => {
    assert.deepEqual(buildNextCrowdfundingParticipationPayload({
      projectId: 'p1',
      shareCount: 2,
      contactName: '张三',
      contactPhone: '13800000000',
      remark: '认购',
      riskDisclosureVersion: 'crowdfunding-risk-v1',
      riskConfirmed: true,
      riskConfirmText: '我已阅读并理解众筹风险揭示',
      suitabilityAnswers: [{ questionId: 'q1', answer: true }],
      clientRequestId: 'crowdfunding-1'
    }), {
      projectId: 'p1',
      shareCount: 2,
      contactName: '张三',
      contactPhone: '13800000000',
      note: '认购',
      riskDisclosureVersion: 'crowdfunding-risk-v1',
      riskConfirmed: true,
      riskConfirmText: '我已阅读并理解众筹风险揭示',
      clientRequestId: 'crowdfunding-1'
    })
  })
})
