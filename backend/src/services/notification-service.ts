import type { Prisma, PrismaClient } from '@prisma/client'

export type NotificationTemplateSnapshot = {
  id: string
  type: string
  channel: string
  title: string
  content: string
  active: boolean
}

export function normalizeNotificationMetadata(value: unknown): Prisma.InputJsonValue {
  if (value && typeof value === 'object') {
    return value as Prisma.InputJsonValue
  }

  return {}
}

function getMetadataToken(metadata: Prisma.InputJsonValue, key: string) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return ''
  }

  const value = (metadata as Record<string, unknown>)[key]
  if (value === null || value === undefined) {
    return ''
  }

  return String(value)
}

export function renderNotificationText(text: string, metadata: Prisma.InputJsonValue) {
  return text.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_token, key: string) =>
    getMetadataToken(metadata, key)
  )
}

export async function createNotificationMessage(
  prisma: PrismaClient,
  input: {
    template?: NotificationTemplateSnapshot | null
    templateId?: string | null
    recipientAccountId?: string | null
    storeId?: string | null
    type: string
    channel?: string
    title: string
    content: string
    metadata?: Prisma.InputJsonValue
  }
) {
  const metadata = input.metadata ?? {}
  const template = input.template ?? null
  const channel = template?.channel ?? input.channel ?? 'in_app'

  const message = await prisma.notificationMessage.create({
    data: {
      templateId: template?.id ?? input.templateId ?? null,
      recipientAccountId: input.recipientAccountId ?? null,
      storeId: input.storeId ?? null,
      type: template?.type ?? input.type,
      channel,
      title: renderNotificationText(template?.title ?? input.title, metadata),
      content: renderNotificationText(template?.content ?? input.content, metadata),
      status: 'sent',
      sentAt: new Date(),
      failureReason: null,
      retryCount: 0,
      metadata
    }
  })

  return message
}
