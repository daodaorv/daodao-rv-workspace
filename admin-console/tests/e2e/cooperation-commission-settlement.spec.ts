import { preparePendingSalesFixture } from './rental-fixture'
import { expect } from '@playwright/test'
import { loginSession, test } from './admin-session'
import { mockSessionRestore } from './session-restore'
import type { Page } from '@playwright/test'

async function login(page: Page) {
  await page.goto('/login')
  await page.getByPlaceholder('请输入手机号').fill('13900000000')
  await page.getByPlaceholder('请输入密码').fill('Passw0rd!')
  await page.getByRole('button', { name: '进入工作台' }).click()
  await expect(page.locator('.sidebar')).toBeVisible()
}

test('商城现行交易分类无请求错误', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.url().includes('/api/') && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`)
  })
  await login(page)
  await page.goto('/mall')
  for (const name of ['新车销售', '二手车销售', '寄售成交', '全部交易']) {
    await page.getByRole('tab', { name, exact: true }).click()
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.el-alert--error')).toHaveCount(0)
  }
  await expect(page.getByText('配件库存、物流和维修服务仍未开放。', { exact: false })).toBeVisible()
  expect(errors).toEqual([])
})

test('商城待支付单部分收款后可登记退款，退清后不再显示登记入口', async ({ page, browser, request, adminSession, baseURL }) => {
  test.setTimeout(240_000) // 两次员工登录均可能触发 loginSession 的限流重试
  const { orderNo } = await preparePendingSalesFixture()
  const system = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL + '/admin/v1/system'
  const headers = { authorization: 'Bearer ' + adminSession.token }
  const reason = '商城收退款分权验收'

  async function operator(action: 'payment' | 'refund') {
    const permissions = ['sales_orders.view', 'sales_orders.' + action]
    const role = await request.post(system + '/roles', {
      headers, data: { name: action + '-' + orderNo, permissions, reason }
    })
    await expect(role).toBeOK()
    const { code } = (await role.json()).data
    for (let attempt = 0; attempt < 3; attempt++) {
      const phone = (action === 'payment' ? '186' : '187') + String(crypto.getRandomValues(new Uint32Array(1))[0] % 100000000).padStart(8, '0')
      const invitation = await request.post(system + '/account-invitations', {
        headers, data: {
          phone, nickname: action === 'payment' ? '商城收款员' : '商城退款员', password: 'Passw0rd!', reason,
          assignments: { headquartersRoleCodes: [code], stores: [] }
        }
      })
      if (invitation.status() === 409) continue
      await expect(invitation).toBeOK()
      return loginSession(request, phone)
    }
    throw new Error('商城财务测试手机号连续冲突')
  }

  async function findOrder(target: Page) {
    await target.goto('/mall')
    await target.getByPlaceholder('订单号或资源编号').fill(orderNo)
    await target.getByRole('button', { name: '查询', exact: true }).click()
    const row = target.getByRole('row').filter({ hasText: orderNo })
    await expect(row).toContainText('待支付')
    return row
  }

  const payer = await operator('payment')
  const refunder = await operator('refund')
  const paymentPage = await browser.newPage({ baseURL })
  try {
    await mockSessionRestore(page, refunder.token)
    await mockSessionRestore(paymentPage, payer.token)
    const row = await findOrder(page)
    const refund = row.getByRole('button', { name: '登记退款' })
    await expect(refund).toHaveCount(0)
    const paymentRow = await findOrder(paymentPage)
    function trackPrompts(target: Page, reference: string) {
      const answers = [reference, '12.34']
      const messages: string[] = []
      target.on('dialog', async dialog => {
        messages.push(dialog.message())
        const answer = answers.shift()
        if (answer === undefined) {
          await dialog.dismiss()
          expect(messages, '出现额外的财务弹窗').toHaveLength(2)
          return
        }
        await dialog.accept(answer)
      })
      return (expected: string[]) => {
        expect(messages).toHaveLength(2)
        expect(messages).toEqual(expected)
        expect(answers).toHaveLength(0)
      }
    }
    const checkPayment = trackPrompts(paymentPage, `PAY-${orderNo}`)
    const checkRefund = trackPrompts(page, `REF-${orderNo}`)
    await paymentRow.getByRole('button', { name: '登记支付' }).click()
    await expect(paymentRow).toContainText('¥12.34 / ¥0.00')
    await expect(paymentRow).toContainText('待支付')
    await expect(paymentRow.getByRole('button', { name: '取消', exact: true })).toHaveCount(0)

    // 由有管理权的建单人复核，避免仅因收款员没有取消权限而通过。
    const creatorPage = await browser.newPage({ baseURL })
    try {
      await mockSessionRestore(creatorPage, adminSession.token)
      const creatorRow = await findOrder(creatorPage)
      await expect(creatorRow).toContainText('¥12.34 / ¥0.00')
      await expect(creatorRow.getByRole('button', { name: '取消', exact: true })).toHaveCount(0)
    } finally {
      await creatorPage.close()
    }

    await page.getByRole('button', { name: '查询', exact: true }).click()
    await expect(row).toContainText('¥12.34 / ¥0.00')
    await refund.click()
    await expect(row).toContainText('¥12.34 / ¥12.34')
    await expect(row).toContainText('已退款')
    await expect(refund).toHaveCount(0)

    await paymentPage.getByRole('button', { name: '查询', exact: true }).click()
    await expect(paymentRow).toContainText('已退款')
    await expect(paymentRow).toContainText('¥12.34 / ¥12.34')
    await expect(paymentRow.getByRole('button', { name: '登记支付' })).toHaveCount(0)
    checkPayment(['请输入支付流水号', '请输入本次支付金额（元），剩余 50'])
    checkRefund(['请输入退款流水号', '请输入本次退款金额（元），可退 12.34'])
  } finally {
    await paymentPage.close()
  }
})
