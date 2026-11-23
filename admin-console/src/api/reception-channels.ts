import { request } from './http'

export const channelNames = { wechat: '微信小程序', alipay: '支付宝小程序', douyin: '抖音小程序' } as const
export const modeNames = { inbox: '小程序内咨询', native: '微信原生客服', workbench: '平台工作台接待', phone: '电话接待' } as const
export type Channel = keyof typeof channelNames
export interface ChannelDraft {
  channel: Channel
  appId: string
  environment: 'test' | 'production'
  displayName: string
  mode: keyof typeof modeNames
  hotline: string
  serviceHours: string
  entryLabel: string
  unavailableText: string
  platformProduct: string
  platformAccount: string
  reuseAppSecret: boolean
}
export interface ChannelAccount extends ChannelDraft {
  id: string
  version: number
  enabled: boolean
  callbackUrl: string | null
  hasAppSecret: boolean
  hasCallbackToken: boolean
  deliveredAt?: string
  verifiedAt?: string
  callbackVerifiedAt?: string
  lastInboundAt?: string
  lastOutboundAt?: string
}
const base = '/admin/v1/reception-channels'
export const listChannels = () => request<{ items: ChannelAccount[] }>(base)
export const saveChannel = (id: string | undefined, draft: ChannelDraft & { version?: number; appSecret?: string; callbackToken?: string }) =>
  request<ChannelAccount>(id ? base + '/' + encodeURIComponent(id) : base, { method: id ? 'PATCH' : 'POST', body: JSON.stringify(draft) })
export const changeChannel = (row: ChannelAccount, action: 'verify' | 'enable' | 'disable') =>
  request<ChannelAccount>(base + '/' + encodeURIComponent(row.id) + '/' + action, { method: 'POST', body: JSON.stringify({ version: row.version }) })

export const confirmDelivery = (row: ChannelAccount, messageId: string) => request<ChannelAccount>(base + '/' + encodeURIComponent(row.id) + '/confirm-delivery', { method:'POST', body:JSON.stringify({version:row.version,messageId}) })
