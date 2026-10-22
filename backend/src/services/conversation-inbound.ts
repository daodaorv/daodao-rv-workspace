import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { FastifyInstance } from 'fastify'
import { notifyInboundAttention } from './operator-attention.js'
import type { ReceptionInboundNotice } from './reception-inbound-notice.js'

/** Validated real customer text supplied by a channel adapter. IDs are channel-local. */
type InboundText = {
  channel: string
  externalCustomerId: string
  externalMessageId: string
  subject: string
  content: string
}

export async function receiveConversationInbound(app: FastifyInstance, input: InboundText) {
  const externalMessageId = `${input.channel}:${input.externalMessageId}`
  const result = await app.prisma.$transaction(async (tx) => {
    await acquireTransactionLock(tx, `${input.channel}:${input.externalCustomerId}`)
    const duplicate = await tx.conversationMessage.findUnique({ where: { externalMessageId } })
    if (duplicate) return { duplicate: true as const, messageId: duplicate.id }
    const identity = await tx.customerIdentity.upsert({
      where: { channel_externalId: { channel: input.channel, externalId: input.externalCustomerId } },
      create: { channel: input.channel, externalId: input.externalCustomerId }, update: {}
    })
    const open = await tx.conversation.findFirst({
      where: { customerIdentityId: identity.id, status: 'open' }, orderBy: { createdAt: 'desc' }
    })
    const conversation = open ?? await tx.conversation.create({
      data: { customerIdentityId: identity.id, subject: input.subject }
    })
    const message = await tx.conversationMessage.create({
      data: {
        conversationId: conversation.id, direction: 'inbound', authorType: 'customer',
        content: input.content, externalMessageId, metadata: { channel: input.channel }
      }
    })
    await tx.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: new Date() } })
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
