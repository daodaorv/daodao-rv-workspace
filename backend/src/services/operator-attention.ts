import type { AttentionLogger, ReceptionInboundNotice } from './reception-inbound-notice.js'
import { notifyWecomReception } from './wecom-reception-notifier.js'

/** Post-commit, best-effort attention boundary; not an event bus or durable queue. */
export async function notifyInboundAttention(notice: ReceptionInboundNotice, log: AttentionLogger): Promise<void> {
  try {
    await notifyWecomReception(notice, log)
  } catch {
    // Never leak adapter errors/credentials or let them escape into the customer channel.
    try { log.warn({ messageId: notice.messageId, reason: 'attention_adapter_error' }, '运营接待提醒未送达') }
    catch { /* A failing logger must not create an unhandled rejection either. */ }
  }
}
