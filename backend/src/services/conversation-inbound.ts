import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { FastifyInstance } from 'fastify'
import { notifyInboundAttention } from './operator-attention.js'
import type { ReceptionInboundNotice } from './reception-inbound-notice.js'

/** Validated real customer text supplied by a channel adapter. IDs are channel-local. */
type InboundText = {
  channel: string
  channelAccountId?: string
  externalCustomerId: string
  externalMessageId: string
  subject: string
  content: string
}

export async function receiveConversationInbound(app: FastifyInstance, input: InboundText) {
  const namespace = input.channelAccountId ? input.channel + ':' + input.channelAccountId : input.channel
  const externalMessageId = namespace + ':' + input.externalMessageId
  const replyMode = input.channelAccountId ? 'native' : 'legacy_wechat'
  const result = await app.prisma.$transaction(async (tx) => {
    await acquireTransactionLock(tx, `${namespace}:${input.externalCustomerId}`)
    const duplicate = await tx.conversationMessage.findUnique({ where: { externalMessageId } })
    if (duplicate) return { duplicate: true as const, messageId: duplicate.id }
    const identity = await tx.customerIdentity.upsert({
      where: { channel_externalId: { channel: namespace, externalId: input.externalCustomerId } },
      create: { channel: namespace, externalId: input.externalCustomerId }, update: {}
    })
    const open = await tx.conversation.findFirst({
      where: { customerIdentityId: identity.id, status: 'open', replyMode, channelAccountId: input.channelAccountId ?? null }, orderBy: { createdAt: 'desc' }
    })
    const now = new Date()
    // Lock the open row by condition so a concurrent close routes the next message to a fresh thread.
    const claimed = open && await tx.conversation.updateMany({where:{id:open.id,status:'open'},data:{lastMessageAt:now}})
    const conversation = open && claimed?.count ? open : await tx.conversation.create({
      data: { customerIdentityId: identity.id, subject: input.subject, source: input.channel, replyMode, channelAccountId: input.channelAccountId, lastMessageAt:now }
    })
    const message = await tx.conversationMessage.create({
      data: {
        conversationId: conversation.id, direction: 'inbound', authorType: 'customer',
        content: input.content, externalMessageId, metadata: { channel: input.channel }
      }
    })
    if (input.channelAccountId) await tx.receptionChannelAccount.update({where:{id:input.channelAccountId},data:{lastInboundAt:new Date()}})
    const notice: ReceptionInboundNotice = {
      channel: input.channel, messageId: message.id, conversationId: conversation.id,
      customerIdentityId: identity.id, content: message.content, createdAt: message.createdAt
    }
    return { duplicate: false as const, messageId: message.id, notice }
  }, { timeout: 4000 })
  // Commit first; never wait for an operator notification in the channel callback.
  // Duplicate deliveries do not retry attention even if the first notification failed.
  if (!result.duplicate) void notifyInboundAttention(result.notice, app.log)
  return { duplicate: result.duplicate, messageId: result.messageId }
}
