const day = 24 * 60 * 60 * 1000

export function couponValidity(now = Date.now()) {
  return { validFrom: new Date(now - 7 * day), validTo: new Date(now + 30 * day) }
}

export function exportDates(start: number, ...timestamps: number[]) {
  return {
    from: new Date(Math.min(start, ...timestamps)).toISOString().slice(0, 10),
    to: new Date(Math.max(start, ...timestamps)).toISOString().slice(0, 10)
  }
}
