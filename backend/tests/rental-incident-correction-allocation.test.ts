import { describe, expect, it } from 'vitest'
import { allocateIncidentCorrection, type IncidentRefundSource } from '../src/services/rental-incident-correction-allocation.js'

const sources: IncidentRefundSource[] = [
  { id: 'wechat-topup', method: 'wechat', collected: 600, reserved: 100 },
  { id: 'wallet-topup', method: 'wallet', collected: 500, reserved: 0 },
  { id: 'alipay-deposit', method: 'alipay', collected: 1000, reserved: 500 }
]

describe('异常结算更正原付款分摊', () => {
  it('仅按剩余可退资金分摊，不混用支付渠道，零头分摊稳定', () => {
    const expected = [
      { sourceId: 'alipay-deposit', method: 'alipay', amount: 334 },
      { sourceId: 'wallet-topup', method: 'wallet', amount: 334 },
      { sourceId: 'wechat-topup', method: 'wechat', amount: 333 }
    ]
    expect(allocateIncidentCorrection(1001, sources)).toEqual(expected)
    expect(allocateIncidentCorrection(1001, [...sources].reverse())).toEqual(expected)
  })

  it('拒绝超额、重复来源和不合法金额，忽略已退完的资金来源', () => {
    expect(() => allocateIncidentCorrection(1501, sources)).toThrow('超过原付款可退金额')
    expect(() => allocateIncidentCorrection(1, [...sources, sources[0]])).toThrow('退款预留无效')
    expect(() => allocateIncidentCorrection(0, sources)).toThrow('必须为正整数分')
    expect(allocateIncidentCorrection(500, [sources[0], { ...sources[1], reserved: 500 }])).toEqual([
      { sourceId: 'wechat-topup', method: 'wechat', amount: 500 }
    ])
  })
})
