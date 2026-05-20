import type { Prisma, PrismaClient } from '@prisma/client'

export type NotificationTemplateSnapshot = {
  id: string
  type: string
  channel: string
  title: string
  content: string
  active: boolean
}

export type NotificationVariablePreview = {
  key: string
  sampleValue: string
  required: boolean
  missing: boolean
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

export function extractNotificationVariableKeys(...texts: string[]) {
  const keys = new Set<string>()

  for (const text of texts) {
    for (const match of text.matchAll(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g)) {
      const key = match[1]?.trim()
      if (key) {
        keys.add(key)
      }
    }
  }

  return [...keys]
}

export function buildNotificationTemplatePreview(
  template: Pick<NotificationTemplateSnapshot, 'id' | 'title' | 'content'>,
  variables: Prisma.InputJsonValue,
  version = 1
) {
  const variableKeys = extractNotificationVariableKeys(template.title, template.content)
  const variableRecords: NotificationVariablePreview[] = variableKeys.map((key) => {
    const value = getMetadataToken(variables, key)
    return {
      key,
      sampleValue: value,
      required: true,
      missing: !value
    }
  })

  return {
    templateId: template.id,
    version,
    variables: variableRecords,
    rendered: {
      title: renderNotificationText(template.title, variables),
      content: renderNotificationText(template.content, variables)
    }
  }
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
    status?: string
    sentAt?: Date | null
  }
) {
  const metadata = input.metadata ?? {}
  const template = input.template ?? null
  const status = input.status ?? 'sent'

  return prisma.notificationMessage.create({
    data: {
      templateId: template?.id ?? input.templateId ?? null,
      recipientAccountId: input.recipientAccountId ?? null,
      storeId: input.storeId ?? null,
      type: template?.type ?? input.type,
      channel: template?.channel ?? input.channel ?? 'in_app',
      title: renderNotificationText(template?.title ?? input.title, metadata),
      content: renderNotificationText(template?.content ?? input.content, metadata),
      status,
      sentAt: status === 'sent' ? (input.sentAt ?? new Date()) : null,
      metadata
    }
  })
}
