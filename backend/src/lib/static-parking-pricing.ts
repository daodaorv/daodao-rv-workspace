import type { Prisma } from '@prisma/client'

export const sellableStaticParkingPlan: Prisma.StaticParkingPlanWhereInput = {
  active: true,
  parkingType: { in: ['outdoor', 'indoor'] },
  packageFee: { gt: 0, lte: 100_000_000 },
  months: { in: [1, 3, 12] }
}
