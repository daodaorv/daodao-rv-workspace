import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { withIsolatedDatabase } from './rental-fixture'

test.beforeEach(async ({ page }) => {
  await page.route('**/v1/auth/login', route => route.continue({
    headers: { ...route.request().headers(), 'x-contract-test': 'pc-e2e-hosting-rental-distribution' }
  }))
})

test('托管方案从创建批准到订单分账和结算总表', async ({ page }) => {
  test.setTimeout(120000)
  const planNo = '托管浏览器验收-' + randomUUID().slice(0, 8)
  await page.goto('/login')
  await page.getByPlaceholder('请输入手机号').fill('13900000000')
  await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page.locator('.sidebar')).toBeVisible({ timeout: 30000 })
  await page.goto('/finance/rental-settlements/plans')
  await page.getByRole('button', { name: '新建方案' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('方案名称').fill(planNo)
  await form.locator('.el-select').first().click()
  await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').filter({ hasText: /^托管$/ }).click()
  await expect(form.getByText('经营方', { exact: true })).toHaveCount(0)
  await expect(form.getByText('车主分润比例由实际交车时的托管合同锁定', { exact: false })).toBeVisible()
  await form.getByRole('spinbutton').first().fill('10')
  await form.getByRole('button', { name: '保存方案' }).click()
  const row = page.getByRole('row').filter({ hasText: planNo })
  await row.getByRole('button', { name: '批准', exact: true }).click()
  await expect(row).toContainText('已批准')
  const orderNo = '托管验收订单-' + randomUUID().slice(0, 8)
  await withIsolatedDatabase(async tx => {
    const plan = await tx.commissionPlan.findFirstOrThrow({ where: { planNo, status: 'approved' } })
    const store = await tx.store.findFirstOrThrow({ where: { storeType: 'direct' }, select: { id: true, name: true, storeType: true, ownerPartnerId: true } })
    const vehicle = await tx.vehicle.findFirstOrThrow()
    const [owner, sharer] = await tx.account.findMany({ where: { userType: 'customer' }, take: 2 })
    const now = new Date()
    await tx.order.create({ data: {
      orderNo, accountId: owner.id, vehicleId: vehicle.id, pickupStoreId: store.id, returnStoreId: store.id,
      pickupTime: now, returnTime: now, status: 'completed', actualAmount: 100000, totalAmount: 100000, contactName: '验收租客', contactPhone: '',
      commissionPlanId: plan.id, commissionPlanVersion: plan.version,
      commissionFeeSnapshot: [{ id: 'rent', feeType: 'rental_fee', name: '租金', amountCents: 100000 }],
      attributionSnapshot: { rentalSource: { sourceType: 'hosting' }, hostingPickup: { vehicleId: vehicle.id, capturedAt: now.toISOString(), pickup: store, dropoff: store }, sharerAccountId: sharer.id, rentalShareReward: { ruleId: '验收推广规则', basisPoints: 500, sharerAccountId: sharer.id, ruleUpdatedAt: now.toISOString() } },
      hostingCompletionSnapshot: { create: { capturedAt: now, vehicleId: vehicle.id, status: 'eligible', ownerAccountId: owner.id, revenueSharePercent: 70, contractNo: '验收托管合同' } }
    } })
  })
  await page.goto('/finance/rental-settlements/orders')
  await page.getByPlaceholder('平台订单号').fill(orderNo)
  await page.getByRole('button', { name: '查询', exact: true }).click()
  await page.getByRole('row').filter({ hasText: orderNo }).getByRole('button', { name: '查看该单明细' }).click()
  const detail = page.getByRole('dialog', { name: '订单分账明细' })
  await detail.getByRole('button', { name: '复核并重试分账' }).click()
  const prompt = page.locator('.el-message-box')
  await prompt.getByRole('textbox').fill('核对本单交车凭证')
  await prompt.locator('.el-button--primary').click()
  await expect(detail).toContainText('已入账')
  for (const [role, amount] of [['托管车主', '700.00 元'], ['履约门店', '100.00 元'], ['分享用户', '50.00 元'], ['平台', '150.00 元']]) {
    await expect(detail.getByRole('row').filter({ hasText: role })).toContainText(amount)
  }
  await detail.getByRole('link', { name: '查看结算总表' }).click()
  await expect(page.getByRole('row').filter({ hasText: '托管应付' })).toContainText('700.00 元')
})

for (const source of ['直营', '合作供车']) {
  test(`${source}方案按执行车辆取值，管理员可以删除未引用的版本`, async ({ page }) => {
    const name = `${source}验收-${randomUUID().slice(0, 8)}`
    await page.goto('/login')
    await page.getByPlaceholder('请输入手机号').fill('13900000000')
    await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
    await page.getByRole('button', { name: '进入工作台' }).click()
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 30000 })
    await page.goto('/finance/rental-settlements/plans')
    await page.getByRole('button', { name: '新建方案' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('方案名称').fill(name)
    if (source === '合作供车') {
      await dialog.locator('.el-select').first().click()
      await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').filter({ hasText: /^合作供车$/ }).click()
    }
    await expect(dialog.getByText('经营方', { exact: true })).toHaveCount(0)
    await dialog.getByRole('spinbutton').first().fill('10')
    await dialog.getByRole('button', { name: '保存方案' }).click()
    const row = page.getByRole('row').filter({ hasText: name })
    await expect(row).toContainText('草稿')
    await row.getByRole('button', { name: '删除', exact: true }).click()
    await page.getByRole('button', { name: '确认删除' }).click()
    await expect(row).toHaveCount(0)
  })
}
