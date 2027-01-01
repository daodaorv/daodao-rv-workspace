import { resolveOssConfig } from '../services/oss-config-service.js'
import { publicLibraryPrefixes } from '../lib/media-library-selection.js'
import { isDeepStrictEqual } from 'node:util'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Prisma } from '@prisma/client'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { previousRichContentSchema, richContentSchema } from '../lib/rich-content.js'
import { vehicleParametersSchema } from '../lib/vehicle-spec-schema.js'
import { businessFormSchema } from '../services/vehicle-library-query.js'
import { saveVehicleRichContentMedia } from '../services/vehicle-rich-content-media.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'
import { syncVehicleSourceBinding } from './admin-vehicles.js'
import { createHttpError } from './admin-helpers.js'

export function registerOpsVehicleProfileRoutes(app: FastifyInstance) {
  async function target(request: FastifyRequest) {
    const scope = await vehicleStaffScope(app, request)
    const { id } = z.object({ id: z.string().min(1).max(191) }).parse(request.params)
    return { id, where: { id, ...scope.where } }
  }
  const registrationPath = '/v1/vehicles/:id/registration'
  const registrationFields = { updatedAt: true, brandModelProfileId: true, brand: true, model: true, businessForms: true, sourceType: true, sourceOwnerId: true, operationCertificateNo: true, licensePlate: true } as const
  app.get(registrationPath, { preHandler: app.authenticate }, async request => {
    const { where } = await target(request)
    const vehicle = await app.prisma.vehicle.findFirst({ where, select: registrationFields })
    if (!vehicle) throw createHttpError(404, '未找到可办理的车辆')
    return success(vehicle)
  })
  app.patch(registrationPath, { preHandler: app.authenticate }, async request => {
    const { id, where } = await target(request)
    const body = z.object({ previousUpdatedAt: z.string().datetime(), businessForms: z.array(businessFormSchema).min(1).max(6).optional(), brandModelProfileId: z.string().min(1).optional(), licensePlate: z.string().trim().min(1).max(191).nullable().optional(), operationCertificateNo: z.string().trim().max(500).nullable().optional(), source: z.object({ type: z.enum(['self_operated', 'hosting', 'agency', 'partner']), ownerId: z.string().min(1).max(191).nullable() }).strict().optional() }).strict().parse(request.body)
    if (Object.keys(body).length === 1) throw createHttpError(400, '请提交已修改的登记资料')
    try {
      return await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`
        const current = await tx.vehicle.findFirst({ where, select: { ...registrationFields, store: { select: { name: true } } } })
        if (!current) throw createHttpError(404, '未找到可办理的车辆')
        if (current.updatedAt.toISOString() !== body.previousUpdatedAt) throw createHttpError(409, '车辆登记资料已更新，请重新核对')
        const data: Prisma.VehicleUncheckedUpdateInput = { licensePlate: body.licensePlate, operationCertificateNo: body.operationCertificateNo, businessForms: body.businessForms && [...new Set(body.businessForms)] }
        if (body.brandModelProfileId) {
          const profile = await tx.brandModelProfile.findFirst({ where: { id: body.brandModelProfileId, status: 'active' }, select: { id: true, brand: true, model: true, vehicleType: true } })
          if (!profile) throw createHttpError(409, '请选择已启用的品牌型号')
          Object.assign(data, { brandModelProfileId: profile.id, brand: profile.brand, model: profile.model, vehicleType: profile.vehicleType })
        }
        if (body.source) Object.assign(data, { sourceType: body.source.type, sourceOwnerId: body.source.ownerId })
        const updated = await tx.vehicle.update({ where: { id }, data, select: registrationFields })
        if (updated.sourceType !== current.sourceType || updated.sourceOwnerId !== current.sourceOwnerId) {
          await syncVehicleSourceBinding(tx, { vehicleId: id, sourceType: updated.sourceType, sourceOwnerId: updated.sourceOwnerId ?? undefined, plateNumber: updated.licensePlate ?? '', storeName: current.store.name })
        } else if (updated.licensePlate !== current.licensePlate) {
          await tx.hostingVehicleBinding.updateMany({ where: { vehicleId: id, status: { not: 'terminated' } }, data: { plateNumber: updated.licensePlate ?? '' } })
        }
        await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.profile.update', actorId: request.user.sub, targetType: 'vehicle', targetId: id, metadata: { field: 'registration', changedFields: Object.keys(body).filter(key => key !== 'previousUpdatedAt') } } })
        return success({ id })
      })
    } catch (cause) {
      if (cause && typeof cause === 'object' && 'code' in cause && cause.code === 'P2002') throw createHttpError(409, '车牌或车辆绑定已被占用，请重新核对')
      throw cause
    }
  })
  const specificationFields = { dimensions: true, parameters: true, features: true, tags: true } as const
  app.patch('/v1/vehicles/:id/gallery', { preHandler: app.authenticate }, async request => {
    const { id, where } = await target(request)
    const gallery = z.object({ image: z.string(), images: z.array(z.string()) }).strict()
    const { previous, changes } = z.object({ previous: gallery, changes: gallery.extend({ images: z.array(z.string().min(1)).max(5) }) }).strict().parse(request.body)
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`
      const current = await tx.vehicle.findFirst({ where, select: { image: true, images: true } })
      if (!current) throw createHttpError(404, '未找到可办理的车辆')
      if (!isDeepStrictEqual(current, previous)) throw createHttpError(409, '车辆图片已更新，请重新核对后保存')
      const allowed = new Set([previous.image, ...previous.images])
      const additions = [...new Set([changes.image, ...changes.images].filter(url => url && !allowed.has(url)))]
      const publicAssets = additions.length ? await tx.fileAsset.findMany({ where: { url: { in: additions }, mimeType: { startsWith: 'image/' }, OR: publicLibraryPrefixes((await resolveOssConfig(tx)).pathPrefix).map(prefix => ({ objectKey: { startsWith: prefix } })) }, select: { id: true, url: true } }) : []
      for (const asset of publicAssets) allowed.add(asset.url)
      if (new Set(changes.images).size !== changes.images.length || [...changes.images, changes.image].some(url => url && !allowed.has(url))) throw createHttpError(400, '请选择车辆已有图片或公开素材库图片')
      const refs = await tx.fileAssetReference.findMany({ where: { ownerType: 'vehicle', ownerId: id, field: 'images', purpose: { in: ['cover', 'gallery'] } }, select: { id: true, assetId: true, asset: { select: { url: true } } } })
      if (refs.length || publicAssets.length) {
        await tx.fileAssetReference.deleteMany({ where: { id: { in: refs.map(ref => ref.id) } } })
        const data = []
        for (const [assetId, url] of new Map([...refs.map(ref => [ref.assetId, ref.asset.url] as const), ...publicAssets.map(asset => [asset.id, asset.url] as const)])) {
          const ref = { ownerType: 'vehicle', ownerId: id, field: 'images', assetId, visibility: 'public' }
          if (changes.image && changes.image === url) data.push({ ...ref, purpose: 'cover', sort: 0 })
          const sort = changes.images.indexOf(url)
          if (sort >= 0) data.push({ ...ref, purpose: 'gallery', sort })
        }
        if (data.length) await tx.fileAssetReference.createMany({ data })
      }
      await tx.vehicle.update({ where: { id }, data: changes })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.profile.update', actorId: request.user.sub, targetType: 'vehicle', targetId: id, before: previous, after: changes } })
      return success({ id })
    })
  })
  const specificationPath = '/v1/vehicles/:id/specification'
  app.get(specificationPath, { preHandler: app.authenticate }, async request => {
    const { where } = await target(request)
    const vehicle = await app.prisma.vehicle.findFirst({ where, select: specificationFields })
    if (!vehicle) throw createHttpError(404, '未找到可办理的车辆')
    return success(vehicle)
  })
  app.patch(specificationPath, { preHandler: app.authenticate }, async request => {
    const { id, where } = await target(request)
    const dimension = z.number().int().positive().optional()
    const strings = z.array(z.string().trim().min(1))
    const updated = z.object({ dimensions: z.object({ lengthMm: dimension, widthMm: dimension, heightMm: dimension }).strict(), parameters: vehicleParametersSchema, tags: strings, features: strings }).strict()
    const { previous, changes } = z.object({ previous: z.object({ dimensions: z.unknown(), parameters: z.unknown(), tags: z.unknown(), features: z.unknown() }).strict(), changes: updated }).strict().parse(request.body)
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`
      const current = await tx.vehicle.findFirst({ where, select: specificationFields })
      if (!current) throw createHttpError(404, '未找到可办理的车辆')
      if (!isDeepStrictEqual(current, previous)) throw createHttpError(409, '车辆规格已更新，请重新核对后保存')
      await tx.vehicle.update({ where: { id }, data: { ...changes, parameters: changes.parameters as Prisma.InputJsonObject } })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.profile.update', actorId: request.user.sub, targetType: 'vehicle', targetId: id, metadata: { field: 'specification' } } })
      return success({ id })
    })
  })
  app.patch('/v1/vehicles/:id/description', { preHandler: app.authenticate }, async request => {
    const { id, where } = await target(request)
    const body = z.object({ previous: previousRichContentSchema, richContent: richContentSchema, mediaUploadSessionIds: z.array(z.string().min(1)).max(4).optional() }).strict().parse(request.body)
    const vehicle = await app.prisma.vehicle.findFirst({ where, select: { model: true, brandModelProfileId: true } })
    if (!vehicle) throw createHttpError(404, '未找到可办理的车辆')
    return saveVehicleRichContentMedia({ app, actorId: request.user.sub, ownerType: 'vehicle', ownerId: id,
      archiveTitle: vehicle.model, archiveModelId: vehicle.brandModelProfileId,
      richContent: body.richContent, sessionIds: body.mediaUploadSessionIds, save: async (tx, content) => {
        // Earlier media reads can establish a repeatable-read snapshot. Compare the locked row itself.
        const [current] = await tx.$queryRaw<Array<{ id: string; storeId: string; richContent: Prisma.JsonValue }>>`
          SELECT id, storeId, richContent FROM Vehicle WHERE id = ${id} FOR UPDATE
        `
        if (!current || current.id !== where.id || ('storeId' in where && current.storeId !== where.storeId)) throw createHttpError(404, '未找到可办理的车辆')
        if (!isDeepStrictEqual(current.richContent, body.previous)) throw createHttpError(409, '车辆详情已更新，请重新核对后保存')
        const saved = await tx.vehicle.updateMany({ where, data: { richContent: content } })
        if (saved.count !== 1) throw createHttpError(404, '未找到可办理的车辆')
        await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.profile.update', actorId: request.user.sub, targetType: 'vehicle', targetId: id, metadata: { field: 'richContent', nodeCount: content.nodes.length } } })
        return success({ id })
      } })
  })
  app.patch('/v1/vehicles/:id/basic-profile', { preHandler: app.authenticate }, async request => {
    const { id, where } = await target(request)
    const quantity = z.number().int().nonnegative().max(2147483647)
    const profile = z.object({ name: z.string(), seats: quantity, beds: quantity, transmission: z.string(), fuelType: z.string() }).strict()
    const text = z.string().trim().max(500)
    const { previous, changes } = z.object({ previous: profile.partial(), changes: profile.extend({ name: text.min(1), transmission: text, fuelType: text }).partial() }).strict().parse(request.body)
    const keys = Object.keys(changes) as Array<keyof typeof changes>
    if (!keys.length || keys.length !== Object.keys(previous).length || keys.some(key => !Object.hasOwn(previous, key))) throw createHttpError(400, '请提交已修改的资料及原值')
    return app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM Vehicle WHERE id = ${id} FOR UPDATE`
      const current = await tx.vehicle.findFirst({ where, select: { name: true, seats: true, beds: true, transmission: true, fuelType: true } })
      if (!current) throw createHttpError(404, '未找到可办理的车辆')
      if (keys.some(key => current[key] !== previous[key])) throw createHttpError(409, '车辆资料已更新，请重新核对后保存')
      await tx.vehicle.update({ where: { id }, data: changes })
      await tx.adminAuditLog.create({ data: { module: 'vehicles', action: 'vehicles.profile.update', actorId: request.user.sub, targetType: 'vehicle', targetId: id, before: previous, after: changes } })
      return success({ id })
    })
  })
}
