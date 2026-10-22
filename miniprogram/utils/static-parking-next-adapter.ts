type LooseRecord = Record<string, unknown>

function number(value: unknown, fallback = 0) {
  const result = Number(value)
  return Number.isFinite(result) ? result : fallback
}

function plan(input: LooseRecord) {
  return {
    id: String(input.id ?? ''),
    name: String(input.name ?? ''),
    parkingType: String(input.parkingType ?? 'static'),
    vehicleType: String(input.vehicleType ?? 'all'),
    months: number(input.months),
    packageFee: number(input.packageFee ?? input.price),
    benefits: Array.isArray(input.benefits) ? input.benefits.map(String) : []
  }
}

export function normalizeNextStaticParkingPlans(input: unknown) {
  return Array.isArray(input) ? input.filter((item): item is LooseRecord => Boolean(item && typeof item === 'object')).map(plan) : []
}

export function normalizeNextStaticParkingApplications(input: unknown) {
  const applications = Array.isArray(input) ? input.filter((item): item is LooseRecord => Boolean(item && typeof item === 'object')).map((item) => {
    const itemPlan = plan({ id: item.packageId, name: item.packageName, months: item.months, packageFee: item.amountSnapshot })
    return {
      id: String(item.id ?? ''),
      plan: itemPlan,
      months: number(item.months),
      totalFee: number(item.amountSnapshot),
      status: String(item.status ?? ''),
      paymentStatus: 'unpaid',
      licensePlate: item.licensePlate == null ? null : String(item.licensePlate),
      store: null,
      vehicle: item.vehicleId == null ? null : { id: String(item.vehicleId) },
      endAt: item.endDate == null ? null : String(item.endDate)
    }
  }) : []
  return {
    applications,
    pagination: { current: 1, pageSize: 20, total: applications.length, pages: applications.length ? 1 : 0 }
  }
}

export function buildNextStaticParkingRenewalInput(endAt: string | null | undefined, months: number, amountSnapshot: number) {
  if (!endAt || !Number.isInteger(months) || months <= 0) return null
  const existingEnd = new Date(`${endAt.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(existingEnd.getTime())) return null
  const targetMonth = existingEnd.getUTCMonth() + months
  const targetYear = existingEnd.getUTCFullYear() + Math.floor(targetMonth / 12)
  const normalizedMonth = ((targetMonth % 12) + 12) % 12
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate()
  const renewalEnd = new Date(Date.UTC(targetYear, normalizedMonth, Math.min(existingEnd.getUTCDate(), lastDay)))
  return {
    endDate: renewalEnd.toISOString().slice(0, 10),
    amountSnapshot
  }
}
