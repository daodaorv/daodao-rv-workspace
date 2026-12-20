import type { Prisma } from '@prisma/client'

export const sellableStaticParkingPlan: Prisma.StaticParkingPlanWhereInput = {
  active: true,
  packageFee: { gt: 0 },
  months: { in: [1, 3, 12] }
}
