/** Prices are rental-only cents in chronological billing-day order. */
export function calculateDailyRentalRedemption(dailyRentalCents: readonly number[], availableCoupons: number) {
  if (!Number.isSafeInteger(availableCoupons) || availableCoupons < 0 ||
      dailyRentalCents.some(amount => !Number.isSafeInteger(amount) || amount < 0)) {
    throw new Error('日租券数量与每日租金必须为非负整数')
  }
  const redeemedDays = Math.min(dailyRentalCents.length, availableCoupons)
  const total = dailyRentalCents.reduce((sum, amount) => sum + amount, 0)
  if (!Number.isSafeInteger(total)) throw new Error('租金超出可计算范围')
  const discountCents = dailyRentalCents.slice(0, redeemedDays).reduce((sum, amount) => sum + amount, 0)
  return { redeemedDays, discountCents, remainingRentalCents: total - discountCents }
}
