import { vehicleTypeSchema } from '../lib/vehicle-type-schema.js'
import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import * as XLSX from '@e965/xlsx'
import { success } from '../lib/response.js'
import { ensurePcAdminUser, createHttpError } from './admin-helpers.js'

const profileSchema = z.object({
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(120),
  vehicleType: vehicleTypeSchema,
  images: z.array(z.string().trim()).default([]),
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
  parameters: z.record(z.string(), z.unknown()).default({}),
  configurations: z.array(z.string().trim()).default([]),
  source: z.record(z.string(), z.unknown()).default({}),
  description: z.string().trim().max(20000).default(''),
  status: z.enum(['active', 'disabled']).default('active')
})

const listSchema = z.object({
  keyword: z.string().trim().optional(),
  vehicleType: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20)
})

const MAX_IMPORT_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_ROWS = 10_000

export async function registerAdminBrandModelRoutes(app: FastifyInstance) {
  app.get('/v1/brand-models', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const query = listSchema.parse(request.query)
    const where = {
      ...(query.vehicleType ? { vehicleType: query.vehicleType } : {}),
      ...(query.keyword ? { OR: [{ brand: { contains: query.keyword } }, { model: { contains: query.keyword } }] } : {})
    }
    const [total, items] = await Promise.all([
      app.prisma.brandModelProfile.count({ where }),
      app.prisma.brandModelProfile.findMany({ where, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], skip: (query.page - 1) * query.pageSize, take: query.pageSize })
    ])
    return success({ items, pagination: { page: query.page, pageSize: query.pageSize, total, pages: Math.ceil(total / query.pageSize) } })
  })

  app.post('/v1/brand-models', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = profileSchema.parse(request.body)
    const item = await app.prisma.brandModelProfile.create({ data: { ...body, parameters: body.parameters as Prisma.InputJsonValue, source: body.source as Prisma.InputJsonValue } })
    return success(item)
  })

  app.patch('/v1/brand-models/:id', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const body = profileSchema.partial().parse(request.body)
    const { parameters, source, ...rest } = body
    const item = await app.prisma.brandModelProfile.update({ where: { id: (request.params as { id: string }).id }, data: { ...rest, ...(parameters ? { parameters: parameters as Prisma.InputJsonValue } : {}), ...(source ? { source: source as Prisma.InputJsonValue } : {}) } })
    return success(item)
  })

  app.post('/v1/brand-models/import-csv', { preHandler: [app.authenticate], config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request) => {
    ensurePcAdminUser(request)
    const upload = await request.file()
    if (!upload) throw createHttpError(400, '请上传 CSV 或 XLSX 文件')
    const buffer = await upload.toBuffer()
    if (buffer.byteLength > MAX_IMPORT_BYTES) throw createHttpError(413, '导入文件不能超过 10MB')
    const filename = upload.filename.toLowerCase()
    if (!/\.(csv|xlsx|xls)$/.test(filename)) throw createHttpError(400, '仅支持 CSV、XLSX 或 XLS 文件')
    const rows = filename.endsWith('.xlsx') || filename.endsWith('.xls')
      ? parseWorkbook(buffer)
      : parseCsv(buffer.toString('utf8').replace(/^\uFEFF/, ''))
    if (rows.length < 2) throw createHttpError(400, 'CSV 至少需要表头和一行数据')
    if (rows.length > MAX_IMPORT_ROWS + 1) throw createHttpError(413, '导入数据不能超过 10000 行')
    const headers = rows[0]
    const required = ['品牌', '型号', '车型']
    for (const key of required) if (!headers.includes(key)) throw createHttpError(400, `CSV 缺少列：${key}`)
    const result = { created: 0, updated: 0, errors: [] as Array<{ row: number; message: string }> }
    for (let index = 1; index < rows.length; index += 1) {
      const values = rows[index]; const record = Object.fromEntries(headers.map((key, i) => [key, values[i] ?? '']))
      try {
        const parsed = profileSchema.parse({
          brand: record['品牌'], model: record['型号'], vehicleType: record['车型'],
          images: record['图片'] ? record['图片'].split('|').map(value => value.trim()).filter(Boolean) : [],
          seats: record['座位数'] || 0, beds: record['卧位数'] || 0,
          fuelType: record['燃料类型'] || '', transmission: record['变速箱'] || '',
          dimensions: { lengthMm: numberOrUndefined(record['车长毫米']), widthMm: numberOrUndefined(record['车宽毫米']), heightMm: numberOrUndefined(record['车高毫米']) },
          configurations: record['配置'] ? record['配置'].split('|').map(value => value.trim()).filter(Boolean) : [],
          features: record['配置'] ? record['配置'].split('|').map(value => value.trim()).filter(Boolean) : [],
          parameters: record['参数JSON'] ? JSON.parse(record['参数JSON']) : {}, source: { import: 'csv' },
          description: record['说明'] || '', status: 'active'
        })
        const existing = await app.prisma.brandModelProfile.findFirst({ where: { brand: parsed.brand, model: parsed.model } })
        const data = { ...parsed, parameters: parsed.parameters as Prisma.InputJsonValue, source: parsed.source as Prisma.InputJsonValue }
        await app.prisma.brandModelProfile.upsert({ where: { id: existing?.id ?? `missing-${index}` }, create: data, update: data })
        if (existing) result.updated += 1; else result.created += 1
      } catch (error) { result.errors.push({ row: index + 1, message: error instanceof Error ? error.message : '导入失败' }) }
    }
    return success(result)
  })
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
