import type { PrismaClient, Prisma } from '@prisma/client'
import { renderNotificationText, normalizeNotificationMetadata } from './notification-service.js'

/**
 * Notification delivery status state machine:
 *   pending -> sending -> sent (terminal success)
 *   pending -> sending -> failed
 *   failed  -> sending -> sent (via retry)
 *   failed  -> sending -> failed (retry failed again)
 *
 * Valid statuses: pending, sending, sent, failed, read
 */

export type DeliveryStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'read'

const MAX_RETRY_COUNT = 5

export interface DeliveryResult {
  success: boolean
  failureReason?: string
}

export interface DeliveryProvider {
  deliver(message: {
    id: string
    channel: string
    recipientAccountId?: string | null
    storeId?: string | null
    title: string
    content: string
    metadata?: unknown
  }): Promise<DeliveryResult>
}

/**
 * Default in-app delivery provider: always succeeds since in-app messages
 * are stored directly in the database and read by the client.
 */
export class InAppDeliveryProvider implements DeliveryProvider {
  async deliver(): Promise<DeliveryResult> {
    return { success: true }
  }
}

const providers: Record<string, DeliveryProvider> = {
  in_app: new InAppDeliveryProvider()
}

export function registerDeliveryProvider(channel: string, provider: DeliveryProvider) {
  providers[channel] = provider
}

export function getDeliveryProvider(channel: string): DeliveryProvider {
  return providers[channel] ?? providers.in_app
}

/**
 * Attempt delivery of a notification message through the appropriate channel provider.
 * Transitions: pending/failed -> sending -> sent/failed
 */
export async function deliverNotificationMessage(
  prisma: PrismaClient,
  messageId: string
): Promise<{ status: DeliveryStatus; failureReason?: string }> {
  const message = await prisma.notificationMessage.findUnique({ where: { id: messageId } })
  if (!message) {
    throw new Error(`notification message not found: ${messageId}`)
  }

  if (message.status !== 'pending' && message.status !== 'failed') {
    throw new Error(`cannot deliver message in status: ${message.status}`)
  }

  // Mark as sending
  await prisma.notificationMessage.update({
    where: { id: messageId },
    data: { status: 'sending' }
  })

  const provider = getDeliveryProvider(message.channel)
  const result = await provider.deliver({
    id: message.id,
    channel: message.channel,
    recipientAccountId: message.recipientAccountId,
    storeId: message.storeId,
    title: message.title,
    content: message.content,
    metadata: message.metadata
  })

  if (result.success) {
    await prisma.notificationMessage.update({
      where: { id: messageId },
      data: {
        status: 'sent',
        sentAt: new Date(),
        failureReason: null
      }
    })
    return { status: 'sent' }
  }

  await prisma.notificationMessage.update({
    where: { id: messageId },
    data: {
      status: 'failed',
      failureReason: result.failureReason ?? 'unknown delivery failure'
    }
  })
  return { status: 'failed', failureReason: result.failureReason }
}

/**
 * Retry a failed notification message: re-render template with updated metadata,
 * increment retry count, and attempt delivery again.
 */
export async function retryNotificationMessage(
  prisma: PrismaClient,
  messageId: string,
  options: {
    metadata?: Record<string, unknown>
    titleTemplate?: string
    contentTemplate?: string
  } = {}
): Promise<{
  status: DeliveryStatus
  failureReason?: string
  message: Awaited<ReturnType<typeof prisma.notificationMessage.findUniqueOrThrow>>
}> {
  const existing = await prisma.notificationMessage.findUnique({ where: { id: messageId } })
  if (!existing) {
    throw new Error(`notification message not found: ${messageId}`)
  }
  if (existing.status !== 'failed') {
    throw new Error('only failed notification messages can be retried')
  }
  if (existing.retryCount >= MAX_RETRY_COUNT) {
    throw new Error(`max retry count (${MAX_RETRY_COUNT}) exceeded`)
  }

  const mergedMetadata = normalizeNotificationMetadata({
    ...(existing.metadata && typeof existing.metadata === 'object' ? existing.metadata as Record<string, unknown> : {}),
    ...(options.metadata ?? {})
  })

  const titleTemplate = options.titleTemplate ?? existing.title
  const contentTemplate = options.contentTemplate ?? existing.content
  const renderedTitle = renderNotificationText(titleTemplate, mergedMetadata)
  const renderedContent = renderNotificationText(contentTemplate, mergedMetadata)

  // Update message with new content and increment retry count
  await prisma.notificationMessage.update({
    where: { id: messageId },
    data: {
      title: renderedTitle,
      content: renderedContent,
      metadata: mergedMetadata,
      retryCount: { increment: 1 },
      lastRetriedAt: new Date(),
      status: 'sending'
    }
  })

  // Attempt delivery
  const provider = getDeliveryProvider(existing.channel)
  const result = await provider.deliver({
    id: existing.id,
    channel: existing.channel,
    recipientAccountId: existing.recipientAccountId,
    storeId: existing.storeId,
    title: renderedTitle,
    content: renderedContent,
    metadata: mergedMetadata
  })

  const finalStatus: DeliveryStatus = result.success ? 'sent' : 'failed'
  const updated = await prisma.notificationMessage.update({
    where: { id: messageId },
    data: {
      status: finalStatus,
      sentAt: result.success ? new Date() : undefined,
      failureReason: result.success ? null : (result.failureReason ?? 'delivery failed on retry')
    }
  })

  return {
    status: finalStatus,
    failureReason: result.success ? undefined : updated.failureReason ?? undefined,
    message: updated
  }
}
