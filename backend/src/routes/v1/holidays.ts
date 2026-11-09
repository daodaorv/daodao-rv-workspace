import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { success } from '../../lib/response.js'
import { getHolidayDays } from '../../services/holiday-calendar.js'

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
})

export async function registerHolidayRoutes(app: FastifyInstance) {
  app.get('/v1/holidays', async request => {
    const query = z.object({ startDate: date, endDate: date }).strict().parse(request.query)
    return success(await getHolidayDays(app.prisma, query.startDate, query.endDate))
  })
}
