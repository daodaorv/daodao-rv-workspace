import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'

const phoneSchema = z.string().trim().regex(/^1[3-9]\d{9}$/, '手机号格式不正确')

const createAddressSchema = z.object({
  name: z.string().trim().min(1).max(30),
  phone: phoneSchema,
  province: z.string().trim().min(1).max(30),
  city: z.string().trim().min(1).max(30),
  district: z.string().trim().min(1).max(30),
  detail: z.string().trim().min(1).max(200),
  tag: z.string().trim().max(8).optional(),
  isDefault: z.boolean().optional()
}).strict()

const updateAddressSchema = z.object({
  name: z.string().trim().min(1).max(30).optional(),
  phone: phoneSchema.optional(),
  province: z.string().trim().min(1).max(30).optional(),
  city: z.string().trim().min(1).max(30).optional(),
  district: z.string().trim().min(1).max(30).optional(),
  detail: z.string().trim().min(1).max(200).optional(),
  tag: z.string().trim().max(8).optional(),
  isDefault: z.boolean().optional()
}).strict().refine((body) => Object.keys(body).length > 0, '至少提供一个更新字段')

type AddressRecord = {
  id: string
  name: string
  phone: string
  province: string
  city: string
  district: string
  detail: string
  tag: string | null
  isDefault: boolean
  createdAt: Date
  updatedAt: Date
}

function toAddressPayload(address: AddressRecord) {
  return {
    id: address.id,
    name: address.name,
    phone: address.phone,
    province: address.province,
    city: address.city,
    district: address.district,
    detail: address.detail,
    tag: address.tag ?? '',
    isDefault: address.isDefault,
    createdAt: address.createdAt.toISOString(),
    updatedAt: address.updatedAt.toISOString()
  }
}

export async function registerAddressRoutes(app: FastifyInstance) {
  app.get('/v1/addresses', { preHandler: [app.authenticate] }, async (request) => {
    const addresses = await app.prisma.accountAddress.findMany({
      where: { accountId: request.user.sub },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }, { createdAt: 'desc' }]
    })

    return success(addresses.map(toAddressPayload))
  })

  app.get('/v1/addresses/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const address = await app.prisma.accountAddress.findFirst({
      where: { id, accountId: request.user.sub }
    })

    if (!address) {
      return reply.status(404).send({ code: 404, message: '收货地址不存在', data: null })
    }

    return success(toAddressPayload(address))
  })

  app.post('/v1/addresses', { preHandler: [app.authenticate] }, async (request) => {
    const body = createAddressSchema.parse(request.body)
    const created = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Account\` WHERE \`id\` = ${request.user.sub} FOR UPDATE`
      const count = await tx.accountAddress.count({ where: { accountId: request.user.sub } })
      const isDefault = count === 0 || body.isDefault === true

      if (isDefault) {
        await tx.accountAddress.updateMany({
          where: { accountId: request.user.sub, isDefault: true },
          data: { isDefault: false }
        })
      }

      return tx.accountAddress.create({
        data: {
          accountId: request.user.sub,
          name: body.name,
          phone: body.phone,
          province: body.province,
          city: body.city,
          district: body.district,
          detail: body.detail,
          tag: body.tag || null,
          isDefault
        }
      })
    })

    return success(toAddressPayload(created))
  })

  app.put('/v1/addresses/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const body = updateAddressSchema.parse(request.body)
    const existing = await app.prisma.accountAddress.findFirst({
      where: { id, accountId: request.user.sub }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '收货地址不存在', data: null })
    }

    const updateResult = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Account\` WHERE \`id\` = ${request.user.sub} FOR UPDATE`
      const current = await tx.accountAddress.findFirst({
        where: { id, accountId: request.user.sub }
      })

      if (!current) {
        return null
      }

      if (current.isDefault && body.isDefault === false) {
        return { conflict: true as const }
      }

      const isDefault = body.isDefault ?? current.isDefault
      if (isDefault) {
        await tx.accountAddress.updateMany({
          where: { accountId: request.user.sub, isDefault: true, NOT: { id } },
          data: { isDefault: false }
        })
      }

      return tx.accountAddress.update({
        where: { id },
        data: {
          name: body.name ?? current.name,
          phone: body.phone ?? current.phone,
          province: body.province ?? current.province,
          city: body.city ?? current.city,
          district: body.district ?? current.district,
          detail: body.detail ?? current.detail,
          tag: typeof body.tag === 'undefined' ? current.tag : body.tag || null,
          isDefault
        }
      })
    })

    if (!updateResult) {
      return reply.status(404).send({ code: 404, message: '收货地址不存在', data: null })
    }

    if ('conflict' in updateResult) {
      return reply.status(409).send({ code: 409, message: '请先将其他地址设为默认地址', data: null })
    }

    return success(toAddressPayload(updateResult))
  })

  app.delete('/v1/addresses/:id', { preHandler: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string }
    const existing = await app.prisma.accountAddress.findFirst({
      where: { id, accountId: request.user.sub }
    })

    if (!existing) {
      return reply.status(404).send({ code: 404, message: '收货地址不存在', data: null })
    }

    const deleteResult = await app.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT \`id\` FROM \`Account\` WHERE \`id\` = ${request.user.sub} FOR UPDATE`
      const current = await tx.accountAddress.findFirst({
        where: { id, accountId: request.user.sub }
      })

      if (!current) {
        return false
      }

      await tx.accountAddress.delete({ where: { id } })

      if (current.isDefault) {
        const fallback = await tx.accountAddress.findFirst({
          where: { accountId: request.user.sub },
          orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }]
        })
        if (fallback) {
          await tx.accountAddress.update({ where: { id: fallback.id }, data: { isDefault: true } })
        }
      }

      return true
    })

    if (!deleteResult) {
      return reply.status(404).send({ code: 404, message: '收货地址不存在', data: null })
    }

    return success({ success: true, id })
  })
}
