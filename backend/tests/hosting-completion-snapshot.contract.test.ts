import { expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'
import { captureHostingContractAtCompletion } from '../src/services/hosting-completion-snapshot.js'

it('完成时固化唯一有效合同；不回填旧单，冲突及资料缺失不猜测，事务回滚不留下快照', async () => {
  const vehicleId = `snapshot-${crypto.randomUUID()}`
  const [a, b] = await prisma.account.findMany({ take: 2, orderBy: { id: 'asc' }, select: { id: true } })
  await prisma.vehicle.create({ data: { id: vehicleId, storeId: 'store_sh_001', name: '托管快照测试车辆', brand: '测试', model: '测试', status: 'available', seats: 2, beds: 1, transmission: 'automatic', fuelType: 'diesel', image: '', images: [], features: [], tags: [] } })
  const order = (status = 'in_use') => prisma.order.create({ data: { orderNo: crypto.randomUUID(), accountId: a.id, vehicleId, pickupStoreId: 'store_sh_001', returnStoreId: 'store_sh_001', pickupTime: new Date(), returnTime: new Date(), status, actualAmount: 10000, totalAmount: 10000, contactName: '测试', contactPhone: '13800000000' } })
  const update = (id: string, status = 'completed') => prisma.order.update({ where: { id }, data: { status } })
  const complete = (id: string, status = 'completed') => prisma.$transaction(async tx => {
    await tx.order.update({ where: { id }, data: { status } })
    await captureHostingContractAtCompletion(tx, id)
  })
  const read = (orderId: string) => prisma.hostingOrderCompletionSnapshot.findUnique({ where: { orderId } })
  try {
    const historical = await order('completed')
    await update(historical.id, 'settled'); expect(await read(historical.id)).toBeNull()
    const binding = await prisma.hostingVehicleBinding.create({ data: { accountId: a.id, vehicleId, sourceType: 'test', plateNumber: 'TEST', contractNo: 'C-1', revenueSharePercent: 35, contractEndDate: new Date('2000-01-01') } })
    const expired = await order(); await complete(expired.id)
    expect(await read(expired.id)).toMatchObject({ status: 'no_effective_contract', ownerAccountId: null })
    await prisma.hostingVehicleBinding.update({ where: { id: binding.id }, data: { contractEndDate: null } })
    const valid = await order()
    await expect(prisma.$transaction(async tx => {
      await tx.order.update({ where: { id: valid.id }, data: { status: 'completed' } })
      await captureHostingContractAtCompletion(tx, valid.id)
      throw new Error('验证回滚')
    })).rejects.toThrow('验证回滚')
    expect(await read(valid.id)).toBeNull(); await complete(valid.id)
    const snapshot = await read(valid.id)
    expect(snapshot).toMatchObject({ status: 'eligible', vehicleId, bindingId: binding.id, ownerAccountId: a.id, revenueSharePercent: 35, contractNo: 'C-1' })
    await prisma.hostingVehicleBinding.update({ where: { id: binding.id }, data: { accountId: b.id, contractNo: 'C-2', revenueSharePercent: null } })
    await update(valid.id, 'in_use'); await complete(valid.id, 'settled'); expect(await read(valid.id)).toEqual(snapshot)
    await prisma.hostingVehicleBinding.update({ where: { id: binding.id }, data: { terminatedAt: new Date() } })
    const afterTermination = await order(); await complete(afterTermination.id)
    expect(await read(afterTermination.id)).toMatchObject({ status: 'no_effective_contract', ownerAccountId: null })
    await prisma.hostingVehicleBinding.update({ where: { id: binding.id }, data: { terminatedAt: null } })
    const missing = await order(); await complete(missing.id)
    expect(await read(missing.id)).toMatchObject({ status: 'missing_share_percent', ownerAccountId: b.id, revenueSharePercent: null })
    await prisma.hostingVehicleBinding.create({ data: { accountId: a.id, vehicleId, sourceType: 'test', plateNumber: 'TEST', revenueSharePercent: 50 } })
    const conflict = await order(); await complete(conflict.id)
    expect(await read(conflict.id)).toMatchObject({ status: 'ambiguous_contract', ownerAccountId: null, revenueSharePercent: null })
  } finally {
    await prisma.order.deleteMany({ where: { vehicleId } })
    await prisma.hostingVehicleBinding.deleteMany({ where: { vehicleId } })
    await prisma.vehicle.delete({ where: { id: vehicleId } })
  }
})
