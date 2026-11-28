import { expect, test } from '@playwright/test'
import { withIsolatedDatabase } from './rental-fixture'

const api = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL

test('托管收益台账按完成时合同向原车主入账并展示流水', async ({ page, request }) => {
  const fixture = await withIsolatedDatabase(async tx => {
    const owner = await tx.account.findUniqueOrThrow({ where: { phone: '13800000000' } })
    const admin = await tx.account.findUniqueOrThrow({ where: { phone: '13900000000' } })
    const vehicle = await tx.vehicle.findUniqueOrThrow({ where: { id: 'vehicle_002' } })
    const binding = await tx.hostingVehicleBinding.create({ data: {
      accountId: admin.id, vehicleId: vehicle.id, status: 'active', sourceType: 'owner_car',
      plateNumber: vehicle.licensePlate ?? '测试托管车', contractStatus: 'active', revenueSharePercent: 25
    } })
    const order = await tx.order.create({ data: {
      orderNo: `HOST${crypto.randomUUID().slice(0, 8)}`, accountId: owner.id, vehicleId: vehicle.id,
      pickupStoreId: vehicle.storeId, returnStoreId: vehicle.storeId, status: 'completed',
      pickupTime: new Date(Date.now() - 172800000), returnTime: new Date(Date.now() - 86400000),
      totalAmount: 80000, actualAmount: 80000, insuranceType: 'basic', contactName: '测试租车人', contactPhone: owner.phone
    } })
    await tx.hostingOrderCompletionSnapshot.create({ data: {
      orderId: order.id, capturedAt: order.returnTime, vehicleId: vehicle.id, bindingId: binding.id,
      ownerAccountId: owner.id, revenueSharePercent: 70, contractNo: '托管测试合同', status: 'eligible'
    } })
    return { order, ownerId: owner.id, ownerBalance: owner.balance, adminId: admin.id, adminBalance: admin.balance }
  })

  const login = await request.post(`${api}/v1/auth/login`, {
    data: { phone: '13900000000', password: 'Passw0rd!' }
  })
  expect(login.ok()).toBe(true)
  const session = (await login.json()).data
  await page.addInitScript(auth => localStorage.setItem('daodao-admin-auth', JSON.stringify(auth)), {
    token: session.token, refreshToken: session.refreshToken, profile: session.user
  })
  await page.goto('/hosting/operations')
  await page.getByRole('tab', { name: '收益台账' }).click()
  const row = page.getByRole('row').filter({ hasText: fixture.order.orderNo })
  await row.getByRole('button', { name: '核对收益' }).click()
  const confirmation = page.getByRole('dialog').filter({ hasText: '确认向车主钱包入账' })
  await expect(confirmation).toContainText('70%')
  await expect(confirmation).toContainText(/车主应得.*560\.00/)
  await confirmation.getByRole('button', { name: '确认入账' }).click()
  await expect(page.getByText(/已入账.*560\.00/)).toBeVisible()
  await row.getByRole('button', { name: '核对收益' }).click()
  const posted = page.getByRole('dialog').filter({ hasText: '结算核对' })
  await expect(posted).toContainText(/已入账.*560\.00/)
  await expect(posted.getByRole('button', { name: '确认入账' })).toHaveCount(0)

  await withIsolatedDatabase(async tx => {
    const events = await tx.walletTransaction.findMany({ where: { relatedType: 'hosting_order_income', relatedId: fixture.order.id } })
    expect(events).toEqual([expect.objectContaining({ accountId: fixture.ownerId, amount: 56000 })])
    for (const [id, balance] of [[fixture.ownerId, fixture.ownerBalance + 56000], [fixture.adminId, fixture.adminBalance]] as const) {
      expect(await tx.account.findUnique({ where: { id }, select: { balance: true } })).toEqual({ balance })
    }
  })
})
