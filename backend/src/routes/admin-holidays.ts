import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { createHttpError, ensurePcAdminUser, getAdminDataScope } from './admin-helpers.js'
import { syncHolidayYear } from '../services/holiday-calendar.js'
import { vehicleStaffScope } from '../services/vehicle-staff-scope.js'

export async function registerAdminHolidayRoutes(app: FastifyInstance, client: 'pc' | 'mobile' = 'pc') {
  app.post('/v1/holidays/sync', { preHandler: [app.authenticate] }, async request => {
    if (client === 'mobile') {
      if ((await vehicleStaffScope(app, request, true)).scopeType !== 'platform') throw createHttpError(403, '仅平台管理员可同步节假日')
    } else {
      ensurePcAdminUser(request)
      if ((await getAdminDataScope(app, request)).type !== 'platform') throw createHttpError(403, '仅平台管理员可同步节假日')
    }
    const { year } = z.object({ year: z.coerce.number().int().min(2000).max(2100) }).strict().parse(request.query)
    return success(await syncHolidayYear(app.prisma, year))
  })
}
