import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { buildPagination, createHttpError, ensurePcAdminUser } from './admin-helpers.js'
import { sendFailureMetadata, sendWechatText, WechatCustomerError } from '../services/wechat-customer-channel.js'
import { analyzeAIShadow, getAIShadow } from '../services/ai-shadow.js'

const listSchema = z.object({
  status: z.enum(['open', 'closed']).optional(),
  channel: z.string().trim().min(1).max(40).optional(),
  keyword: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const idSchema = z.object({ id: z.string().trim().min(1) })
const replySchema = z.object({ content: z.string().trim().min(1).max(5000) })
const closeSchema = z.object({ reason: z.string().trim().max(500).optional() })
const inquirySchema = z.object({
  type: z.string().trim().min(1).max(40).optional(),
  status: z.enum(['collecting', 'confirmed', 'cancelled']).optional(),
  summary: z.string().trim().max(1000).nullable().optional(),
  details: z.record(z.string(), z.unknown()).optional()
}).refine((value) => Object.keys(value).length > 0, { message: 'at least one inquiry field is required' })

function parseInput<S extends z.ZodTypeAny>(schema: S, input: unknown): z.infer<S> {
  const result = schema.safeParse(input)
  if (!result.success) throw createHttpError(400, result.error.issues[0]?.message ?? 'invalid request')
  return result.data
}

const conversationInclude = {
  customerIdentity: { include: { account: { select: { id: true, phone: true, nickname: true, status: true } } } },
  linkedOrder: { select: { id: true, orderNo: true, status: true, contactName: true, contactPhone: true, createdAt: true } },
  inquiry: true
} satisfies Prisma.ConversationInclude

function toConversationSummary(conversation: Prisma.ConversationGetPayload<{ include: typeof conversationInclude }>) {
  return {
    id: conversation.id,
    subject: conversation.subject,
    status: conversation.status,
    lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    closedAt: conversation.closedAt?.toISOString() ?? null,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
    customerIdentity: {
      id: conversation.customerIdentity.id,
      channel: conversation.customerIdentity.channel,
      externalId: conversation.customerIdentity.externalId,
      displayName: conversation.customerIdentity.displayName,
      phone: conversation.customerIdentity.phone,
      account: conversation.customerIdentity.account
    },
    linkedOrder: conversation.linkedOrder
      ? { ...conversation.linkedOrder, createdAt: conversation.linkedOrder.createdAt.toISOString() }
      : null,
    inquiry: conversation.inquiry
  }
}

async function requireConversation(app: FastifyInstance, id: string) {
  const conversation = await app.prisma.conversation.findUnique({ where: { id }, include: conversationInclude })
  if (!conversation) throw createHttpError(404, 'conversation not found')
  return conversation
}

export async function registerAdminConversationRoutes(app: FastifyInstance) {
  app.get('/v1/conversations/:id/ai-shadow', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = parseInput(idSchema, request.params)
    await requireConversation(app, id)
    return success(await getAIShadow(app.prisma, id))
  })

  app.post('/v1/conversations/:id/ai-shadow/analyze', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = parseInput(idSchema, request.params)
    await requireConversation(app, id)
    return success(await analyzeAIShadow(app.prisma, id))
  })

  app.get('/v1/conversations', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = parseInput(listSchema, request.query)
    const where: Prisma.ConversationWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.channel ? { customerIdentity: { channel: query.channel } } : {}),
      ...(query.keyword ? {
        OR: [
          { subject: { contains: query.keyword, mode: 'insensitive' } },
          { customerIdentity: { displayName: { contains: query.keyword, mode: 'insensitive' } } },
          { customerIdentity: { phone: { contains: query.keyword } } },
          { linkedOrder: { orderNo: { contains: query.keyword, mode: 'insensitive' } } },
          { messages: { some: { content: { contains: query.keyword, mode: 'insensitive' } } } }
        ]
      } : {})
    }
    const [total, conversations] = await Promise.all([
      app.prisma.conversation.count({ where }),
      app.prisma.conversation.findMany({
        where,
        include: conversationInclude,
        orderBy: [{ lastMessageAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize
      })
    ])
    return success({
      conversations: conversations.map(toConversationSummary),
      pagination: buildPagination({ page: query.page, pageSize: query.pageSize, total })
    })
  })

  app.get('/v1/conversations/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = parseInput(idSchema, request.params)
    const [conversation, messages] = await Promise.all([
      requireConversation(app, id),
      app.prisma.conversationMessage.findMany({
        where: { conversationId: id },
        include: { authorAccount: { select: { id: true, phone: true, nickname: true } } },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]
      })
    ])
    return success({ ...toConversationSummary(conversation), messages })
  })

  app.get('/v1/conversations/:id/context', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = parseInput(idSchema, request.params)
    const conversation = await requireConversation(app, id)
    return success({
      conversationId: id,
      customerIdentity: toConversationSummary(conversation).customerIdentity,
      linkedOrder: toConversationSummary(conversation).linkedOrder,
      inquiry: conversation.inquiry
    })
  })

  app.post('/v1/conversations/:id/replies', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = parseInput(idSchema, request.params)
    const body = parseInput(replySchema, request.body)
    const existing = await requireConversation(app, id)
    if (existing.status === 'closed') throw createHttpError(409, 'closed conversation cannot be replied to')
    const now = new Date()
    const isWechat = existing.customerIdentity.channel === 'wechat'
    const message = await app.prisma.$transaction(async (tx) => {
      const created = await tx.conversationMessage.create({
        data: {
          conversationId: id, direction: 'outbound', authorType: 'admin',
          authorAccountId: request.user.sub, content: body.content,
          ...(isWechat ? { sendStatus: 'pending', metadata: { channel: 'wechat' } } : {})
        }
      })
      await tx.conversation.update({ where: { id }, data: { lastMessageAt: now } })
      await tx.adminAuditLog.create({ data: {
        module: 'customer_service', action: 'conversation.reply', actorId: request.user.sub,
        actorPhone: request.user.phone, actorName: request.user.phone,
        targetType: 'conversation', targetId: id, after: { messageId: created.id, direction: created.direction }
      } })
      return created
    })
    if (!isWechat) return success(message)
    try {
      await sendWechatText(existing.customerIdentity.externalId, body.content)
      const sent = await app.prisma.conversationMessage.update({
        where: { id: message.id }, data: { sendStatus: 'sent' }
      })
      return success(sent)
    } catch (error) {
      await app.prisma.conversationMessage.update({
        where: { id: message.id },
        data: { sendStatus: error instanceof WechatCustomerError ? 'failed' : 'pending', metadata: sendFailureMetadata(error) }
      })
      request.log.error({ err: error, messageId: message.id }, 'WeChat customer reply failed')
      throw createHttpError(502, '微信发送未确认成功，请查看消息状态，勿直接重复发送')
    }
  })

  app.post('/v1/conversations/:id/close', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = parseInput(idSchema, request.params)
    const body = parseInput(closeSchema, request.body ?? {})
    const existing = await requireConversation(app, id)
    if (existing.status === 'closed') return success(toConversationSummary(existing))
    const closed = await app.prisma.$transaction(async (tx) => {
      const updated = await tx.conversation.update({
        where: { id }, data: { status: 'closed', closedAt: new Date(), closedById: request.user.sub }, include: conversationInclude
      })
      await tx.adminAuditLog.create({ data: {
        module: 'customer_service', action: 'conversation.close', actorId: request.user.sub,
        actorPhone: request.user.phone, actorName: request.user.phone,
        targetType: 'conversation', targetId: id, reason: body.reason,
        before: { status: existing.status }, after: { status: updated.status, closedAt: updated.closedAt?.toISOString() }
      } })
      return updated
    })
    return success(toConversationSummary(closed))
  })

  app.patch('/v1/conversations/:id/inquiry', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = parseInput(idSchema, request.params)
    const body = parseInput(inquirySchema, request.body)
    const existingConversation = await requireConversation(app, id)
    const before = existingConversation.inquiry
    const inquiry = await app.prisma.$transaction(async (tx) => {
      const updated = await tx.inquiry.upsert({
        where: { conversationId: id },
        create: { conversationId: id, type: body.type, status: body.status, summary: body.summary, details: body.details as Prisma.InputJsonValue | undefined, updatedById: request.user.sub },
        update: { type: body.type, status: body.status, summary: body.summary, details: body.details as Prisma.InputJsonValue | undefined, updatedById: request.user.sub }
      })
      await tx.adminAuditLog.create({ data: {
        module: 'customer_service', action: 'inquiry.update', actorId: request.user.sub,
        actorPhone: request.user.phone, actorName: request.user.phone,
        targetType: 'inquiry', targetId: updated.id,
        before: before ? { type: before.type, status: before.status, summary: before.summary, details: before.details } : undefined,
        after: { type: updated.type, status: updated.status, summary: updated.summary, details: updated.details },
        metadata: { conversationId: id }
      } })
      return updated
    })
    return success(inquiry)
  })
}
