import { z } from 'zod'

const date = z.string().date()
const period = { startsAt: date, endsAt: date }
export const vehicleCooperationTermsSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('points'), platformBasisPoints: z.number().int().min(0).max(10000), ...period }).strict(),
  z.object({ mode: z.literal('floor'), dailyCents: z.number().int().min(0).max(100_000_000), ...period }).strict()
]).refine(terms => terms.startsAt <= terms.endsAt, { message: '生效结束日期不得早于开始日期', path: ['endsAt'] })

export const vehicleCooperationTermsEnabled = () =>
  process.env.COOPERATION_MANAGEMENT_ENABLED === 'true' && process.env.COMMISSION_MANAGEMENT_ENABLED === 'true'
