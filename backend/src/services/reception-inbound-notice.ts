/** Operator-side data contract. Contains no channel transport or notification credentials. */
export type ReceptionInboundNotice = {
  channel: string
  messageId: string
  conversationId: string
  customerIdentityId: string
  content: string
  createdAt: Date
}

export type AttentionLogger = { warn: (fields: Record<string, unknown>, message: string) => void }
