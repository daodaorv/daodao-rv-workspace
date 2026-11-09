import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser, getAdminDataScope } from './admin-helpers.js'
import { syncHolidayYear } from '../services/holiday-calendar.js'

export async function registerAdminHolidayRoutes(app: FastifyInstance) {
  app.post('/v1/holidays/sync', { preHandler: [app.authenticate] }, async request => {
    ensurePcAdminUser(request)
    if ((await getAdminDataScope(app, request)).type !== 'platform') throw createHttpError(403, '仅平台管理员可同步节假日')
    const { year } = z.object({ year: z.coerce.number().int().min(2000).max(2100) }).strict().parse(request.query)
    return success(await syncHolidayYear(app.prisma, year))
  })
}
