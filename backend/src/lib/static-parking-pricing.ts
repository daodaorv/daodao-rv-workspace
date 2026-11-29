import type { Prisma } from '@prisma/client'

export const staticParkingMonthlyFee = { outdoor: 59_800, indoor: 99_800 } as const

export const sellableStaticParkingPlan: Prisma.StaticParkingPlanWhereInput = {
  active: true,
  packageFee: { gt: 0 },
  OR: [
    { months: { in: [3, 12] } },
    { months: 1, parkingType: 'outdoor', packageFee: staticParkingMonthlyFee.outdoor },
    { months: 1, parkingType: 'indoor', packageFee: staticParkingMonthlyFee.indoor }
  ]
}
