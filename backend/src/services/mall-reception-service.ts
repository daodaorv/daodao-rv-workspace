import { acquireTransactionLock } from '../lib/transaction-lock.js'
import type { Prisma, PrismaClient } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'

export async function createMallInquiry(prisma: PrismaClient, input: { accountId: string; listingId?: string; message?: string }) {
  return prisma.$transaction(tx => createMallInquiryInTransaction(tx, input))
}

export async function createMallInquiryInTransaction(tx: Prisma.TransactionClient, input: { accountId: string; listingId?: string; message?: string }) {
    await acquireTransactionLock(tx, `mall-customer:${input.accountId}`)
    const account = await tx.account.findUnique({ where: { id: input.accountId }, select: { id: true, nickname: true, status: true } })
    if (!account || account.status !== 'active') throw createHttpError(403, '客户账号不存在或不可用')
    const listing = input.listingId ? await tx.salesListing.findFirst({ where: { id: input.listingId, status: 'published' }, select: { id: true, title: true } }) : null
    if (input.listingId && !listing) throw createHttpError(404, '商城车源不存在或已下架')
    const existingIdentity = await tx.customerIdentity.findFirst({ where: { accountId: account.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] })
    const identity = existingIdentity ?? await tx.customerIdentity.upsert({ where: { channel_externalId: { channel: 'account', externalId: account.id } }, create: { channel: 'account', externalId: account.id, accountId: account.id, displayName: account.nickname }, update: {} })
    if (identity.accountId !== account.id) throw createHttpError(409, '客户身份关联冲突，请联系接待人员核对')
    const conversation = await tx.conversation.create({ data: { customerIdentityId: identity.id, subject: listing ? `商城咨询：${listing.title}` : '商城购车咨询', lastMessageAt: new Date() } })
    const inquiry = await tx.inquiry.create({ data: { conversationId: conversation.id, type: 'vehicle_sale', summary: input.message ?? '客户发起商城购车咨询', details: { source: 'mall', listingId: listing?.id ?? null } } })
    await tx.conversationMessage.create({ data: { conversationId: conversation.id, direction: 'inbound', authorType: 'customer', authorAccountId: account.id, content: input.message || '客户发起商城购车咨询', metadata: { source: 'mall', listingId: listing?.id ?? null } } })
    return tx.salesLead.create({ data: { accountId: account.id, listingId: listing?.id, customerIdentityId: identity.id, inquiryId: inquiry.id, message: input.message ?? null } })
}
