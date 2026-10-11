import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { success } from '../../lib/response.js'
import { createBusinessHttpError } from '../../lib/http-error.js'
import { matchesMediaObjectKey } from '../../lib/media-key.js'
import { resolveOssConfig } from '../../services/oss-config-service.js'

const phoneSchema = z.string().trim().regex(/^1\d{10}$/, '手机号格式不正确')
const idCardSchema = z.string().trim().max(32).optional()

const createContactSchema = z.object({
  name: z.string().trim().min(1).max(30),
  phone: phoneSchema,
  idCard: idCardSchema,
  driverLicenseNo: z.string().trim().min(6).max(20),
  driverLicenseFront: z.string().trim().min(1).refine((value) => !/^https?:\/\//iu.test(value), '驾驶证正面必须使用私有媒体资产编号'),
  driverLicenseBack: z.string().trim().min(1).refine((value) => !/^https?:\/\//iu.test(value), '驾驶证反面必须使用私有媒体资产编号'),
  isDefault: z.boolean().optional()
})

const updateContactSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(1).max(30).optional(),
  phone: phoneSchema.optional(),
  idCard: idCardSchema,
  driverLicenseNo: z.string().trim().min(6).max(20).optional(),
  driverLicenseFront: z.string().trim().min(1).refine((value) => !/^https?:\/\//iu.test(value), '驾驶证正面必须使用私有媒体资产编号').optional(),
  driverLicenseBack: z.string().trim().min(1).refine((value) => !/^https?:\/\//iu.test(value), '驾驶证反面必须使用私有媒体资产编号').optional(),
  isDefault: z.boolean().optional()
})

function toOptionalString(value: string | null | undefined) {
  return value?.trim() ? value.trim() : null
}

function toAssetId(value: string | null | undefined) {
  const normalized = value?.trim() ?? ''
  return /^https?:\/\//iu.test(normalized) ? '' : normalized
}

async function assertPrivateDriverLicenseAssets(tx: any, accountId: string, assetIds: readonly string[]) {
  const ids = [...new Set(assetIds.map((value) => value.trim()).filter(Boolean))]
  if (!ids.length) throw createBusinessHttpError(400, '驾驶证照片必须使用私有媒体资产')
  const assets = await tx.fileAsset.findMany({
    where: {
      id: { in: ids },
      uploadedBy: accountId,
      storageProvider: 'oss',
      objectKey: { not: null },
      mimeType: { startsWith: 'image/' }
    },
    select: { id: true, objectKey: true }
  })
  const config = await resolveOssConfig(tx)
  if (assets.length !== ids.length || assets.some((asset: { objectKey: string | null }) => !matchesMediaObjectKey(asset.objectKey, { domain: 'users', entityId: accountId, purpose: 'driver-license', visibility: 'private' }, config.pathPrefix))) throw createBusinessHttpError(400, '驾驶证照片无效，必须使用当前账号上传的私有 OSS 资产')
  return ids
}

async function bindContactDriverLicenseAssets(tx: any, accountId: string, contactId: string, frontAssetId: string, backAssetId: string) {
  await assertPrivateDriverLicenseAssets(tx, accountId, [frontAssetId, backAssetId])
  await tx.fileAssetReference.deleteMany({ where: { ownerType: 'contact', ownerId: contactId, field: { in: ['driverLicenseFront', 'driverLicenseBack'] } } })
  await tx.fileAssetReference.createMany({
    data: [
      { assetId: frontAssetId.trim(), ownerType: 'contact', ownerId: contactId, field: 'driverLicenseFront', purpose: 'driver-license', visibility: 'private', sort: 0 },
      { assetId: backAssetId.trim(), ownerType: 'contact', ownerId: contactId, field: 'driverLicenseBack', purpose: 'driver-license', visibility: 'private', sort: 1 }
    ],
    skipDuplicates: true
  })
}

function toContactPayload(contact: {
  id: string
  name: string
  phone: string
  idCard: string | null
  driverLicenseNo: string
  driverLicenseFront: string
  driverLicenseBack: string
  isDefault: boolean
  status: string
  createdAt: Date
  updatedAt: Date
}) {
  return {
    id: contact.id,
    name: contact.name,
    phone: contact.phone,
    idCard: contact.idCard ?? '',
    driverLicenseNo: contact.driverLicenseNo,
    driverLicenseFront: toAssetId(contact.driverLicenseFront),
    driverLicenseBack: toAssetId(contact.driverLicenseBack),
    isDefault: contact.isDefault,
    status: contact.status,
    createdAt: contact.createdAt.toISOString(),
    updatedAt: contact.updatedAt.toISOString()
  }
}

export async function registerContactRoutes(app: FastifyInstance) {
  app.get('/v1/contacts', { preHandler: [app.authenticate] }, async (request) => {
    const contacts = await prisma.contact.findMany({
      where: { accountId: request.user.sub },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }]
    })

    return success(contacts.map((contact) => toContactPayload(contact)))
  })

  app.get('/v1/contacts/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const contact = await prisma.contact.findFirst({
      where: {
        id: params.id,
        accountId: request.user.sub
      }
    })

    if (!contact) {
      return reply.status(404).send({ code: 404, message: '联系人不存在', data: null })
    }

    return success(toContactPayload(contact))
  })

  app.post('/v1/contacts', { preHandler: [app.authenticate] }, async (request) => {
    const body = createContactSchema.parse(request.body)
    const contactCount = await prisma.contact.count({
      where: { accountId: request.user.sub }
    })
    const nextIsDefault = body.isDefault ?? contactCount === 0

    const created = await prisma.$transaction(async (tx) => {
      if (nextIsDefault) {
        await tx.contact.updateMany({
          where: {
            accountId: request.user.sub,
            isDefault: true
          },
          data: {
            isDefault: false
          }
        })
      }

      const contact = await tx.contact.create({
        data: {
          accountId: request.user.sub,
          name: body.name.trim(),
          phone: body.phone.trim(),
          idCard: toOptionalString(body.idCard),
          driverLicenseNo: body.driverLicenseNo.trim(),
          driverLicenseFront: body.driverLicenseFront.trim(),
          driverLicenseBack: body.driverLicenseBack.trim(),
          isDefault: nextIsDefault
        }
      })
      await bindContactDriverLicenseAssets(tx, request.user.sub, contact.id, body.driverLicenseFront, body.driverLicenseBack)
      return contact
    })

    return success(toContactPayload(created))
  })

  app.put('/v1/contacts/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const body = updateContactSchema.parse(request.body)
    const existing = await prisma.contact.findFirst({
      where: {
        id: params.id,
        accountId: request.user.sub
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '联系人不存在', data: null })
    }

    const nextIsDefault = body.isDefault ?? existing.isDefault

    const updated = await prisma.$transaction(async (tx) => {
      if (nextIsDefault) {
        await tx.contact.updateMany({
          where: {
            accountId: request.user.sub,
            isDefault: true,
            NOT: { id: params.id }
          },
          data: {
            isDefault: false
          }
        })
      }

      const contact = await tx.contact.update({
        where: { id: params.id },
        data: {
          name: body.name?.trim() ?? existing.name,
          phone: body.phone?.trim() ?? existing.phone,
          idCard: typeof body.idCard === 'undefined' ? existing.idCard : toOptionalString(body.idCard),
          driverLicenseNo: body.driverLicenseNo?.trim() ?? existing.driverLicenseNo,
          driverLicenseFront: body.driverLicenseFront?.trim() ?? existing.driverLicenseFront,
          driverLicenseBack: body.driverLicenseBack?.trim() ?? existing.driverLicenseBack,
          isDefault: nextIsDefault
        }
      })
      await bindContactDriverLicenseAssets(tx, request.user.sub, contact.id, contact.driverLicenseFront, contact.driverLicenseBack)
      return contact
    })

    return success(toContactPayload(updated))
  })

  app.delete('/v1/contacts/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const params = request.params as { id: string }
    const existing = await prisma.contact.findFirst({
      where: {
        id: params.id,
        accountId: request.user.sub
      }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '联系人不存在', data: null })
    }

    await prisma.$transaction(async (tx) => {
      await tx.fileAssetReference.deleteMany({ where: { ownerType: 'contact', ownerId: params.id } })
      await tx.contact.delete({
        where: { id: params.id }
      })

      if (existing.isDefault) {
        const fallback = await tx.contact.findFirst({
          where: { accountId: request.user.sub },
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }]
        })

        if (fallback) {
          await tx.contact.update({
            where: { id: fallback.id },
            data: { isDefault: true }
          })
        }
      }
    })

    return success({
      success: true,
      id: params.id
    })
  })
}
