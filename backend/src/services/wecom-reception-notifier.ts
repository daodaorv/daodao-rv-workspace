import { createHash } from 'node:crypto'

import type { AttentionLogger, ReceptionInboundNotice } from './reception-inbound-notice.js'

const channelDisplays = new Map([
  ['wechat', { name: '微信', prefix: 'W' }],
  ['alipay', { name: '支付宝', prefix: 'A' }],
  ['douyin', { name: '抖音', prefix: 'D' }],
  ['web', { name: '网页', prefix: 'B' }]
])
const channelDisplay = (channel: string) => channelDisplays.get(channel) ?? { name: '其他渠道', prefix: 'C' }

// Customer text is data, never robot markdown, mentions, or arbitrary links.
function summary(text: string) {
  // Control characters are intentionally removed from customer-supplied robot text.
  // eslint-disable-next-line no-control-regex
  return Array.from(text.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/[<>[\]()*_`#@!\\:]/g, ' '))
    .slice(0, 240).join('')
}

export function receptionMarkdown(notice: ReceptionInboundNotice, base: URL) {
  const display = channelDisplay(notice.channel)
  const link = new URL('/customer-service/reception', base.origin)
  link.searchParams.set('conversation', notice.conversationId)
  const visitor = createHash('sha256').update(notice.customerIdentityId).digest('hex').slice(0, 10).toUpperCase()
  const time = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).format(notice.createdAt)
  return `🔔 叨叨房车 · 新客户咨询\n\n渠道：${display.name}\n客户：${display.name} #${display.prefix}${visitor}\n消息：${summary(notice.content)}\n时间：${time}（北京时间）\n\n[打开接待](${link.href})`
}

/** Best effort only. No raw exceptions/response text: they can contain the webhook key. */
export async function notifyWecomReception(notice: ReceptionInboundNotice, log: AttentionLogger): Promise<void> {
  const configured = process.env.WECOM_RECEPTION_BOT_WEBHOOK_URL?.trim()
  if (!configured) return
  const report = (reason: string, extra: Record<string, unknown> = {}) => {
    log.warn({ reason, messageId: notice.messageId, conversationId: notice.conversationId, ...extra }, '企微接待提醒未送达')
  }
  let webhook: URL
  let base: URL
  try {
    webhook = new URL(configured)
    base = new URL(process.env.PUBLIC_BASE_URL || '')
    if (webhook.origin !== 'https://qyapi.weixin.qq.com' || webhook.pathname !== '/cgi-bin/webhook/send'
      || webhook.username || webhook.password || !webhook.searchParams.get('key') || webhook.hash
      || base.protocol !== 'https:' || base.username || base.password || base.origin.length > 250) {
      report('invalid_configuration'); return
    }
  } catch { report('invalid_configuration'); return }
  try {
    const response = await fetch(webhook, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ msgtype: 'markdown', markdown: { content: receptionMarkdown(notice, base) } })
    })
    if (!response.ok) { report('http_error', { status: response.status }); return }
    const data = await response.json() as { errcode?: unknown }
    if (data.errcode !== 0) report('platform_rejected', { errcode: typeof data.errcode === 'number' ? data.errcode : 'unknown' })
  } catch { report('network_timeout_or_invalid_response') }
}
