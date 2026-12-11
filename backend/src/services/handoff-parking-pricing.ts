import { createHttpError } from '../routes/admin-helpers.js'

export function quoteHandoffParking(enteredAt: Date, until: Date, externalDayCents: number, storeDayCents: number) {
  const hour = 3_600_000
  const elapsed = until.getTime() - enteredAt.getTime()
  if (!Number.isSafeInteger(elapsed) || elapsed < 0) throw createHttpError(400, '出场时间不能早于入场时间')
  const remainder = elapsed % (24 * hour)
  const tailHours = remainder <= 8 * hour ? Math.ceil(remainder / hour) : remainder <= 12 * hour ? 12 : 24
  const units = BigInt(Math.floor(elapsed / (24 * hour)) * 24 + tailHours)
  function price(dayCents: number) {
    const cents = (units * BigInt(dayCents) + 12n) / 24n
    if (cents > 2147483647n) throw createHttpError(422, '停车费用超出金额范围，请人工核对')
    return Number(cents)
  }
  return { externalCents: price(externalDayCents), storeCents: price(storeDayCents) }
}
