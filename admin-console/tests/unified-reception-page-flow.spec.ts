import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildInquiryPayload, canReply, channelLabel, createInquiryDraft } from '@/modules/customer-service/unified-reception-page-logic'

const pageSource = fs.readFileSync(path.resolve(import.meta.dirname, '../src/modules/customer-service/pages/UnifiedReceptionPage.vue'), 'utf8')

describe('unified reception page flow', () => {
  it('builds an editable inquiry from API context and confirms through the same model', () => {
    const draft = createInquiryDraft({
      id: 'inquiry-1', conversationId: 'conversation-1', type: 'rental', status: 'collecting', summary: ' 国庆租车 ',
      details: { city: ' 杭州 ', startDate: '2026-10-01', endDate: '2026-10-06', travelers: ' 4 ', vehiclePreference: ' C 型 ' },
      createdAt: '2026-09-25T00:00:00.000Z', updatedAt: '2026-09-25T00:00:00.000Z'
    })
    expect(buildInquiryPayload(draft, true)).toEqual({
      type: 'rental', status: 'confirmed', summary: '国庆租车',
      details: { city: '杭州', startDate: '2026-10-01', endDate: '2026-10-06', travelers: '4', vehiclePreference: 'C 型' }
    })
  })

  it('blocks replies for closed conversations and labels all demo sources as simulated', () => {
    expect(canReply({ status: 'closed' } as never)).toBe(false)
    expect(canReply({ status: 'open' } as never)).toBe(true)
    expect(channelLabel('wechat_demo')).toBe('微信模拟进线')
    expect(channelLabel('alipay_demo')).toBe('支付宝模拟进线')
  })

  it('keeps the three-column operational surface and explicit simulation boundary visible', () => {
    expect(pageSource).toContain('grid-template-columns: minmax(250px, 300px) minmax(420px, 1fr) minmax(300px, 360px)')
    expect(pageSource).toContain('模拟来源的回复仍只写入本地会话')
    expect(pageSource).toContain('微信已受理')
    expect(pageSource).toContain('发送模拟回复')
    expect(pageSource).toContain('查看订单详情')
    expect(pageSource).toContain('确认需求')
    expect(pageSource).toContain('关闭会话')
  })
})
