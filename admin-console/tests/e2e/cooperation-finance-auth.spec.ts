import { expect, test } from '@playwright/test'

test('合作财务账单按真实登录账号授权', async ({ request }) => {
  test.skip(process.env.ADMIN_CONSOLE_E2E_ISOLATED !== '1', '仅使用临时库种子账号')
  const api = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL!
  for (const [phone, expected] of [['13900000000', 200], ['13800000000', 403]] as const) {
    const login = await request.post(`${api}/v1/auth/login`, { data: { phone, password: 'Passw0rd!' } })
    expect(login.status()).toBe(200)
    const { data } = await login.json()
    const bills = await request.get(`${api}/admin/v1/finance/cooperation/bills`, {
      headers: { authorization: `Bearer ${data.token}` }
    })
    expect(bills.status()).toBe(expected)
    if (expected === 200) expect((await bills.json()).data.items).toEqual(expect.any(Array))
  }
})
