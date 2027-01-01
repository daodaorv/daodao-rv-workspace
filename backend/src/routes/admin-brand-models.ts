import { richContentSchema, emptyRichContent, richContentFromText } from '../lib/rich-content.js'
import { vehicleTypeSchema } from '../lib/vehicle-type-schema.js'
import { vehicleParametersSchema } from '../lib/vehicle-spec-schema.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import * as XLSX from '@e965/xlsx'
import { success } from '../lib/response.js'
import { createHttpError } from './admin-helpers.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'
import { persistMultipartUpload } from '../lib/upload-asset.js'
import { saveVehicleRichContentMedia } from '../services/vehicle-rich-content-media.js'

export const profileSchema = z.object({
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  vehicleType: vehicleTypeSchema,
  rentalBasePriceCents: z.number().int().min(0).max(2147483647),
  images: z.array(z.string().trim()).max(5, '车辆主轮播图最多 5 张').default([]),
  seats: z.coerce.number().int().min(0).default(0),
  beds: z.coerce.number().int().min(0).default(0),
  dimensions: z.object({
    lengthMm: z.number().int().positive().optional(),
    widthMm: z.number().int().positive().optional(),
    heightMm: z.number().int().positive().optional()
  }).strict().default({}),
  fuelType: z.string().trim().max(40).default(''),
  transmission: z.string().trim().max(40).default(''),
  features: z.array(z.string().trim()).default([]),
  parameters: vehicleParametersSchema.default({}),
  source: z.record(z.string(), z.unknown()).default({}),
  richContent: richContentSchema.optional(),
  mediaUploadSessionIds: z.array(z.string().trim().min(1)).max(4).optional(),
  status: z.enum(['active', 'disabled']).default('active')
})

export const profilePatchSchema = profileSchema.extend({
  images: profileSchema.shape.images.removeDefault(),
  seats: profileSchema.shape.seats.removeDefault(),
  beds: profileSchema.shape.beds.removeDefault(),
  dimensions: profileSchema.shape.dimensions.removeDefault(),
  fuelType: profileSchema.shape.fuelType.removeDefault(),
  transmission: profileSchema.shape.transmission.removeDefault(),
  features: profileSchema.shape.features.removeDefault(),
  parameters: profileSchema.shape.parameters.removeDefault(),
  source: profileSchema.shape.source.removeDefault(),
  status: profileSchema.shape.status.removeDefault()
}).partial()

const listSchema = z.object({
  keyword: z.string().trim().optional(),
  vehicleType: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const MAX_IMPORT_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_ROWS = 10_000

export async function registerAdminBrandModelRoutes(
  app: FastifyInstance,
  authorize: (request: FastifyRequest, write: boolean) => void | Promise<boolean> = async (request, write) => {
    const scope = await vehicleStaffScope(app, request)
    if (write && scope.scopeType !== 'platform') throw createHttpError(403, '只有平台车辆管理员可以维护品牌型号')
    return scope.scopeType === 'platform'
  }
) {
  app.get('/v1/brand-models', { preHandler: [app.authenticate] }, async (request) => {
    const canManage = await authorize(request, false)
    const query = listSchema.parse(request.query)
    const where = {
      ...(query.vehicleType ? { vehicleType: query.vehicleType } : {}),
      ...(query.keyword ? { OR: [{ brand: { contains: query.keyword } }, { model: { contains: query.keyword } }] } : {})
    }
    const [total, items] = await Promise.all([
      app.prisma.brandModelProfile.count({ where }),
      app.prisma.brandModelProfile.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize })
    ])
    return success({ items, ...(typeof canManage === 'boolean' ? { canManage } : {}), pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.delete('/v1/brand-models/:id', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, true)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const deleted = await app.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT \`id\` FROM \`BrandModelProfile\` WHERE \`id\` = ${id} FOR UPDATE`
      const profile = await tx.brandModelProfile.findUnique({ where: { id }, select: { id: true } })
      if (!profile) throw createHttpError(404, '品牌车型不存在')
      const [vehicleCount, listingCount, orderCount] = await Promise.all([
        tx.vehicle.count({ where: { brandModelProfileId: id } }),
        tx.salesListing.count({ where: { brandModelProfileId: id } }),
        tx.salesTransactionOrder.count({ where: { brandModelProfileId: id } })
      ])
      if (vehicleCount + listingCount + orderCount > 0) {
        throw createHttpError(409, '品牌车型已被车辆、销售车源或销售订单引用，无法删除')
      }
      await tx.fileAssetReference.deleteMany({ where: { ownerId: id, ownerType: { in: ['brand_model_profile', 'vehicle_model'] } } })
      await tx.brandModelProfile.delete({ where: { id } })
      return { id }
    })
    return success(deleted)
  })

  app.post('/v1/brand-models', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, true)
    const body = profileSchema.parse(request.body)
    const { mediaUploadSessionIds, ...profile } = body
    const id = randomUUID()
    const item = await saveVehicleRichContentMedia({
      app, actorId: request.user.sub, ownerType: 'vehicle_model', ownerId: id,
      galleryUrls: profile.images, archiveTitle: profile.model, sessionIds: mediaUploadSessionIds, richContent: profile.richContent ?? emptyRichContent(),
      save: (tx, content, images) => tx.brandModelProfile.create({ data: {
        ...profile, id, images, richContent: content as Prisma.InputJsonValue,
        parameters: profile.parameters as Prisma.InputJsonValue, source: profile.source as Prisma.InputJsonValue
      } })
    })
    return success(item)
  })

  app.patch('/v1/brand-models/:id', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, true)
    const body = profilePatchSchema.parse(request.body)
    const { parameters, source, richContent, mediaUploadSessionIds, ...rest } = body
    const id = (request.params as { id: string }).id
    const before = await app.prisma.brandModelProfile.findUniqueOrThrow({ where: { id } })
    const item = await saveVehicleRichContentMedia({
      app, actorId: request.user.sub, ownerType: 'vehicle_model', ownerId: id,
      galleryUrls: rest.images, archiveTitle: rest.model ?? before.model, sessionIds: mediaUploadSessionIds, richContent: (richContent ?? before.richContent ?? emptyRichContent()) as z.infer<typeof richContentSchema>,
      save: (tx, content, images) => tx.brandModelProfile.update({ where: { id }, data: {
        ...rest, ...(rest.images ? { images } : {}), ...(richContent !== undefined || mediaUploadSessionIds?.length ? { richContent: content as Prisma.InputJsonValue } : {}),
        ...(parameters ? { parameters: parameters as Prisma.InputJsonValue } : {}), ...(source ? { source: source as Prisma.InputJsonValue } : {})
      } })
    })
    return success(item)
  })

  app.post('/v1/brand-models/:id/assets/upload', { preHandler: [app.authenticate] }, async (request) => {
    await authorize(request, true)
    const { id } = z.object({ id: z.string().trim().min(1) }).parse(request.params)
    const purpose = z.object({ purpose: z.enum(['cover', 'gallery', 'detail', 'video']).default('gallery') }).parse(request.query).purpose
    const profile = await app.prisma.brandModelProfile.findUnique({ where: { id }, select: { id: true, model: true, images: true } })
    if (!profile) throw createHttpError(404, '品牌车型不存在')
    const uploaded = await persistMultipartUpload(app, request, `vehicle-model-${id}`, {
      allowLibrarySelection: true,
      archive: { domain: 'vehicle-models', ownerId: id, title: profile.model },
      mediaOnly: true, maxBytes: 100 * 1024 * 1024, imageOnly: purpose !== 'video',
      mediaDescriptor: { domain: 'vehicle-models', entityId: id, purpose, visibility: 'public' }
    })
    if (purpose === 'video' && !uploaded.mimeType.startsWith('video/')) {
      await uploaded.cleanup?.()
      throw createHttpError(400, '视频用途仅支持 MP4 或 MOV 视频')
    }
    try {
      const result = await app.prisma.$transaction(async tx => {
        await tx.$queryRaw`SELECT \`id\` FROM \`BrandModelProfile\` WHERE \`id\` = ${id} FOR UPDATE`
        const current = await tx.brandModelProfile.findUniqueOrThrow({ where: { id }, select: { images: true } })
        const images = Array.isArray(current.images) ? current.images.filter((item): item is string => typeof item === 'string') : []
        const nextImages = buildBrandModelImages(images, uploaded.url, purpose)
        const saved = ['cover', 'gallery'].includes(purpose)
          ? await tx.brandModelProfile.update({ where: { id }, data: { images: nextImages }, select: { images: true } })
          : current
        await tx.fileAssetReference.createMany({ data: [{
          assetId: uploaded.id, ownerType: 'brand_model_profile', ownerId: id,
          field: ['detail', 'video'].includes(purpose) ? 'richContent' : 'images', purpose,
          sort: ['detail', 'video'].includes(purpose) ? 0 : Math.max(0, nextImages.indexOf(uploaded.url)), visibility: 'public'
        }], skipDuplicates: true })
        return saved
      })
      return success({ assetId: uploaded.id, url: uploaded.url, purpose, profile: result })
    } catch (error) {
      try { await uploaded.cleanup?.() } catch (cleanupError) { throw new AggregateError([error, cleanupError], '品牌车型媒体保存失败且 OSS 补偿清理失败') }
      throw error
    }
  })

  app.post('/v1/brand-models/import-csv', { preHandler: [app.authenticate], config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    await authorize(request, true)
    const upload = await request.file()
    if (!upload) throw createHttpError(400, '请上传 CSV 或 XLSX 文件')
    const buffer = await upload.toBuffer()
    if (buffer.byteLength > MAX_IMPORT_BYTES) throw createHttpError(413, '导入文件不能超过 10MB')
    const { filename: originalName } = z.object({ filename: z.string().min(1).max(255).optional() }).parse(request.query)
    const filename = (originalName ?? upload.filename).toLowerCase()
    if (!/\.(csv|xlsx|xls)$/.test(filename)) throw createHttpError(400, '仅支持 CSV、XLSX 或 XLS 文件')
    const rows = filename.endsWith('.xlsx') || filename.endsWith('.xls')
      ? parseWorkbook(buffer)
      : parseCsv(buffer.toString('utf8').replace(/^\uFEFF/, ''))
    if (rows.length < 2) throw createHttpError(400, 'CSV 至少需要表头和一行数据')
    if (rows.length > MAX_IMPORT_ROWS + 1) throw createHttpError(413, '导入数据不能超过 10000 行')
    const headers = rows[0]
    const required = ['品牌', '型号', '车型', '日租基础价（元/日）']
    for (const key of required) if (!headers.includes(key)) throw createHttpError(400, `CSV 缺少列：${key}`)
    const result = { created: 0, updated: 0, errors: [] as Array<{ row: number; message: string }> }
    for (let index = 1; index < rows.length; index += 1) {
      const values = rows[index]; const record = Object.fromEntries(headers.map((key, i) => [key, values[i] ?? '']))
      try {
        if (!record['日租基础价（元/日）']?.trim()) throw new Error('请填写日租基础价')
        const parsed = profileSchema.parse({
          brand: record['品牌'], model: record['型号'], vehicleType: record['车型'],
          rentalBasePriceCents: Math.round(Number(record['日租基础价（元/日）']) * 100),
          images: record['图片'] ? record['图片'].split('|').map(value => value.trim()).filter(Boolean) : [],
          seats: record['座位数'] || 0, beds: record['卧位数'] || 0,
          fuelType: record['燃料类型'] || '', transmission: record['变速箱'] || '',
          dimensions: { lengthMm: numberOrUndefined(record['车长毫米']), widthMm: numberOrUndefined(record['车宽毫米']), heightMm: numberOrUndefined(record['车高毫米']) },
          features: record['配置'] ? record['配置'].split('|').map(value => value.trim()).filter(Boolean) : [],
          parameters: record['参数JSON'] ? JSON.parse(record['参数JSON']) : {}, source: { import: 'csv' },
          richContent: richContentFromText(record['说明'] || ''), status: 'active'
        })
        const existing = await app.prisma.brandModelProfile.findFirst({ where: { brand: parsed.brand, model: parsed.model } })
        const data = { ...parsed, richContent: parsed.richContent ?? emptyRichContent(), parameters: parsed.parameters as Prisma.InputJsonValue, source: parsed.source as Prisma.InputJsonValue }
        await app.prisma.brandModelProfile.upsert({ where: { id: existing?.id ?? `missing-${index}` }, create: data, update: data })
        if (existing) result.updated += 1; else result.created += 1
      } catch (error) { result.errors.push({ row: index + 1, message: error instanceof Error ? error.message : '导入失败' }) }
    }
    return success(result)
  })
}

export function buildBrandModelImages(images: string[], uploadedUrl: string, purpose: 'cover' | 'gallery' | 'detail' | 'video') {
  if (purpose === 'gallery' && images.includes(uploadedUrl)) return images
  if (purpose === 'gallery' && images.length >= 5) throw createHttpError(409, '品牌车型图片最多 5 张，请先删除图片后再上传')
  if (purpose === 'cover') return [uploadedUrl, ...images.filter(image => image !== uploadedUrl)].slice(0, 5)
  return ['cover', 'gallery'].includes(purpose) ? [...images, uploadedUrl] : images
}

function numberOrUndefined(value: string) { const number = Number(value); return Number.isFinite(number) && number > 0 ? number : undefined }

function parseCsv(input: string) {
  return input.split(/\r?\n/).filter(line => line.trim()).map(line => {
    const result: string[] = []; let current = ''; let quoted = false
    for (let i = 0; i < line.length; i += 1) { const char = line[i]; if (char === '"' && line[i + 1] === '"') { current += '"'; i += 1 } else if (char === '"') quoted = !quoted; else if (char === ',' && !quoted) { result.push(current.trim()); current = '' } else current += char }
    result.push(current.trim()); return result
  })
}

export function parseWorkbook(input: Buffer) {
  const workbook = XLSX.read(input, { type: 'buffer', cellDates: false })
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet) return []
  return XLSX.utils.sheet_to_json<string[]>(sheet, { header: 1, raw: false, defval: '' })
    .map(row => row.map(value => String(value ?? '').trim()))
    .filter(row => row.some(value => value !== ''))
}
