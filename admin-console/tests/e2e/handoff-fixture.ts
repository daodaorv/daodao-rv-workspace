import { withIsolatedDatabase } from './rental-fixture'

export async function createHandoffProject(
  code: string, name: string, trigger: 'parking_entry' | 'return' | 'before_pickup_48h'
) {
  const parking = trigger === 'parking_entry'
  await withIsolatedDatabase(async tx => {
    const staff = await tx.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    await tx.handoffProject.create({
      data: {
        code, currentVersion: 1,
        revisions: { create: {
          version: 1, actorId: staff.id, name, trigger, acceptance: '核实车辆并签收',
          unit: parking ? 'day' : 'occurrence',
          externalCents: parking ? 24000 : 100, storeCents: parking ? 12000 : 50
        } }
      }
    })
  })
}
