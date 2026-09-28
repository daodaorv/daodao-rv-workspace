import { afterEach, describe, expect, it, vi } from 'vitest'
import { notifyInboundAttention } from '../src/services/operator-attention.js'
import type { ReceptionInboundNotice } from '../src/services/reception-inbound-notice.js'
import * as wecom from '../src/services/wecom-reception-notifier.js'

// No WeChat adapter imports: operator attention consumes the shared notice directly.
const notice: ReceptionInboundNotice = {
  channel: 'alipay', messageId: 'm2', conversationId: 'c2', customerIdentityId: 'identity2',
  content: '支付宝客户咨询', createdAt: new Date('2026-09-27T06:32:00Z')
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('channel-independent operator attention', () => {
  it.each([
    ['alipay', '支付宝', 'A'], ['douyin', '抖音', 'D'], ['web', '网页', 'B'],
    ['unknown-channel', '其他渠道', 'C'], ['__proto__', '其他渠道', 'C']
  ])('renders %s notices through Attention and WeCom without WeChat', async (channel, name, prefix) => {
    vi.stubEnv('WECOM_RECEPTION_BOT_WEBHOOK_URL', 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=test-only')
    vi.stubEnv('PUBLIC_BASE_URL', 'https://reception.example.test')
    const fetch = vi.fn().mockResolvedValue(new Response('{"errcode":0}'))
    vi.stubGlobal('fetch', fetch)
    const warn = vi.fn()
    await notifyInboundAttention({ ...notice, channel }, { warn })
    expect(fetch).toHaveBeenCalledTimes(1)
    const text = JSON.parse(fetch.mock.calls[0]![1].body).markdown.content
    expect(text).toContain(`渠道：${name}`)
    expect(text).toMatch(new RegExp(`客户：${name} #${prefix}[A-F0-9]{10}`))
    expect(text).toContain('reception?conversation=c2')
    expect(text).not.toContain('微信')
    expect(text).not.toContain('identity2')
    expect(warn).not.toHaveBeenCalled()
  })

  it('contains unexpected adapter failures and logs only diagnostic identifiers', async () => {
    vi.spyOn(wecom, 'notifyWecomReception').mockRejectedValue(new Error('secret-url-must-not-escape'))
    const warn = vi.fn()
    await expect(notifyInboundAttention(notice, { warn })).resolves.toBeUndefined()
    expect(warn).toHaveBeenCalledWith({ messageId: 'm2', reason: 'attention_adapter_error' }, expect.any(String))
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-url-must-not-escape')
  })
})
