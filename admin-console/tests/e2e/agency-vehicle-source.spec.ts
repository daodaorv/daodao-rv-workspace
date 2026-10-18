import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('代理商自供车保持唯一来源，PC仅维护该来源的分成条款', async ({ page }, testInfo) => {
  const base = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL!
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  const login = await page.request.post(`${base}/v1/auth/login`, { data: { phone: '13900000000', password: 'Passw0rd!' } })
  expect(login.status()).toBe(200)
  const headers = { authorization: `Bearer ${(await login.json()).data.token}` }
  const post = async (path: string, data: unknown) => {
    const response = await page.request.post(`${base}/admin/v1/cooperation/${path}`, { headers, data })
    expect(response.status(), await response.text()).toBe(200)
    return (await response.json()).data
  }
  const name = `代理商供车验收-${randomUUID().slice(0, 8)}`
  const partner = await post('partners', { requestId: randomUUID(), name, entityType: 'company', entityName: name, contactName: '验收人员', contactPhone: '13800000000', storeScopeMode: 'all_stores', storeIds: [], remark: '隔离浏览器验收' })
  await post(`partners/${partner.id}/status`, { expectedVersion: 1, status: 'pending', reason: '提交隔离测试档案' })
  await post(`partners/${partner.id}/status`, { expectedVersion: 2, status: 'active', reason: '核对隔离测试档案' })
  for (const role of ['agency', 'vehicle_source']) await post(`partners/${partner.id}/roles`, { role })
  const vehicleUrl = `${base}/admin/v1/vehicles/vehicle_001`
  const originalResponse = await page.request.get(vehicleUrl, { headers })
  expect(originalResponse.status()).toBe(200)
  const original = (await originalResponse.json()).data
  try {
    const saved = await page.request.patch(`${vehicleUrl}/profile`, { headers, data: { sourceType: 'agency', sourceOwnerId: partner.id, reason: '核验代理商自供车辆' } })
    expect(saved.status(), await saved.text()).toBe(200)
    expect((await saved.json()).data).toMatchObject({ sourceType: 'agency', sourceOwnerId: partner.id })
    await page.goto('/login')
    await page.getByPlaceholder('13900000000').fill('13900000000')
    await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
    await page.getByRole('button', { name: '进入工作台' }).click()
    await expect(page.locator('.sidebar')).toBeVisible()
    await page.goto('/cooperation/partners')
    await page.getByPlaceholder('名称、编号或联系电话').fill(name)
    await page.getByRole('button', { name: '查询', exact: true }).click()
    await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: '查看详情', exact: true }).click()
    const profile = page.getByRole('dialog', { name: '合作方详情', exact: true })
    await profile.getByRole('tab', { name: '身份与账号', exact: true }).click()
    await expect(profile.getByRole('checkbox', { name: '代理商', exact: true })).toBeChecked()
    await expect(profile.getByRole('checkbox', { name: '分销商', exact: true })).not.toBeChecked()
    await profile.getByRole('tab', { name: '分润与渠道', exact: true }).click()
    const sourceRow = profile.getByRole('row').filter({ hasText: 'vehicle_source' }).filter({ hasText: 'vehicle_001' })
    await expect(sourceRow.getByRole('button', { name: '解除', exact: true })).toHaveCount(0)
    await sourceRow.getByRole('button', { name: '维护来源分成', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '维护来源分成', exact: true })
    await dialog.getByRole('spinbutton').fill('1200')
    await dialog.getByPlaceholder('填写2至200字的修改原因').fill('核实代理商自供车辆的来源分成')
    const response = page.waitForResponse(item => item.url().endsWith('/source-terms') && item.request().method() === 'PATCH')
    await dialog.getByRole('button', { name: '保存来源分成', exact: true }).click()
    const result = await response
    expect(result.status(), await result.text()).toBe(200)
    expect((await result.json()).data).toMatchObject({ partnerId: partner.id, resourceId: 'vehicle_001', basisPoints: 1200 })
    await expect(dialog).not.toBeVisible()
    await expect(sourceRow).toContainText('1200')
    const current = await page.request.get(vehicleUrl, { headers })
    expect((await current.json()).data).toMatchObject({ sourceType: 'agency', sourceOwnerId: partner.id })
    await page.screenshot({ path: testInfo.outputPath('agency-source-terms.png'), fullPage: true })
    expect(errors).toEqual([])
  } finally {
    const restored = await page.request.patch(`${vehicleUrl}/profile`, { headers, data: { sourceType: original.sourceType, sourceOwnerId: original.sourceOwnerId ?? null, reason: '恢复本次隔离验收前的车辆来源' } })
    expect(restored.status(), await restored.text()).toBe(200)
  }
})
