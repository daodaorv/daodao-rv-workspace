import type { AdminConversationInquiry, AdminConversationRecord, UpdateAdminConversationInquiryParams } from '@/api/types/reception'

export interface InquiryDraft {
  type: string
  status: 'collecting' | 'confirmed' | 'cancelled'
  summary: string
  city: string
  startDate: string
  endDate: string
  travelers: string
  vehiclePreference: string
}

function text(value: unknown) { return typeof value === 'string' ? value.trim() : '' }

export function createInquiryDraft(inquiry?: AdminConversationInquiry | null): InquiryDraft {
  const details = inquiry?.details && typeof inquiry.details === 'object' ? inquiry.details : {}
  const status: InquiryDraft['status'] = inquiry?.status === 'confirmed'
    ? 'confirmed'
    : inquiry?.status === 'cancelled'
      ? 'cancelled'
      : 'collecting'
  return {
    type: text(inquiry?.type) || 'rental',
    status,
    summary: text(inquiry?.summary),
    city: text(details.city),
    startDate: text(details.startDate),
    endDate: text(details.endDate),
    travelers: text(details.travelers),
    vehiclePreference: text(details.vehiclePreference)
  }
}

export function buildInquiryPayload(draft: InquiryDraft, confirm = false): UpdateAdminConversationInquiryParams {
  const summary = draft.summary.trim()
  if (!summary) throw new TypeError('请填写咨询摘要')
  return {
    type: draft.type.trim() || 'rental',
    status: confirm ? 'confirmed' : draft.status,
    summary,
    details: {
      city: draft.city.trim(),
      startDate: draft.startDate.trim(),
      endDate: draft.endDate.trim(),
      travelers: draft.travelers.trim(),
      vehiclePreference: draft.vehiclePreference.trim()
    }
  }
}

export function canReply(conversation?: AdminConversationRecord | null) {
  return Boolean(conversation && conversation.status === 'open' && conversation.source !== 'unknown')
}

export function channelLabel(channel: string) {
  return ({ manual: '模拟进线', wechat_demo: '微信模拟进线', alipay_demo: '支付宝模拟进线', wechat: '微信', alipay: '支付宝', douyin: '抖音', mall: '商城线索', inbox: '站内咨询', legacy: '历史会话', account: '站内账号' } as Record<string, string>)[channel] ?? channel
}
