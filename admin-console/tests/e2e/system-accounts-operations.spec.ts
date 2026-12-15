import { expect, test } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? process.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'

interface LoginPayload {
  token: string
  refreshToken: string
  user: {
    id: string
    nickname: string
    phone: string
  }
}

interface InviteSystemAccountResult {
  account: {
    id: string
    phone: string
    userType: string
  }
  issuedPassword: string
}

async function requestJson<T>(
  url: string,
  options: RequestInit & {
    headers?: Record<string, string>
  } = {}
): Promise<T> {
  const headers = {
    ...(options.headers ?? {})
  }

  if (typeof options.body !== 'undefined' && !headers['content-type']) {
    headers['content-type'] = 'application/json'
  }

  const response = await fetch(url, {
    ...options,
    headers
  })
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0) {
    const message = payload?.message ?? `request failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data as T
}

async function login() {
  return requestJson<LoginPayload>(`${API_BASE_URL}/v1/auth/login`, {
    method: 'POST',
    headers: { 'x-contract-test': 'pc-e2e-system-accounts' },
    body: JSON.stringify({
      phone: ADMIN_PHONE,
      password: DEFAULT_PASSWORD
    })
  })
}

test('system account operations page shows invitation and password reset flows', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login()
  const uniquePhone = `138${String(Date.now()).slice(-8)}`
  const customName = `接待兼岗${uniquePhone.slice(-6)}`

  const invitation = await requestJson<InviteSystemAccountResult>(`${API_BASE_URL}/admin/v1/system/account-invitations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminSession.token}`
    },
    body: JSON.stringify({
      phone: uniquePhone,
      nickname: 'Playwright 门店运营',
      staffScope: 'store',
      roleCode: 'store_operator',
      storeIds: ['store_hz_001'],
      password: 'IssuePass9!',
      reason: 'playwright 未注册手机号邀请'
    })
  })

  await requestJson(`${API_BASE_URL}/admin/v1/system/accounts/${encodeURIComponent(invitation.account.id)}/password-reset`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminSession.token}`
    },
    body: JSON.stringify({
      password: 'ResetPass9!',
      reason: 'playwright 密码重置验证'
    })
  })

  await page.addInitScript(
    ({ session, storageKey }) => {
      localStorage.setItem(storageKey, JSON.stringify(session))
    },
    {
      storageKey: AUTH_STORAGE_KEY,
      session: {
        token: adminSession.token,
        refreshToken: adminSession.refreshToken,
        profile: adminSession.user
      }
    }
  )

  await page.goto('/system/roles')
  await page.getByRole('button', { name: '新建自定义角色' }).click()
  const createDrawer = page.getByRole('dialog', { name: '新建自定义角色' })
  await createDrawer.getByPlaceholder('角色名称').fill(customName)
  await createDrawer.getByText('搜索并选择操作权限', { exact: true }).click()
  await page.getByRole('option', { name: /订单列表查看 · orders\.view/ }).click()
  await createDrawer.getByPlaceholder('变更原因').fill('验证自定义职能回显')
  await createDrawer.getByRole('button', { name: '保存权限' }).click()
  await expect(createDrawer).not.toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: customName })).toBeVisible()
  await page.goto('/system/accounts')

  await expect(page.getByRole('heading', { name: '账号状态与角色绑定' })).toBeVisible()
  await page.getByRole('button', { name: '新增系统账号' }).click()
  const invitationDrawer = page.getByRole('dialog', { name: '新增系统账号' })
  const invitationPhone = invitationDrawer.getByRole('textbox', { name: '手机号', exact: true })
  await expect(invitationPhone).toHaveAttribute('placeholder', '请输入11位有效手机号')
  await expect(invitationPhone).toHaveAttribute('maxlength', '11')
  await invitationPhone.fill('12900000000')
  await invitationDrawer.getByRole('button', { name: '发送邀请并发放密码' }).click()
  await expect(invitationDrawer.getByRole('alert')).toContainText('请输入11位有效手机号')

  const invitedRow = page.locator('tr').filter({ hasText: uniquePhone }).first()
  await expect(invitedRow).toBeVisible()
  await expect(invitedRow).toContainText('门店运营')
  await expect(invitedRow.getByRole('button', { name: '重置密码' })).toBeVisible()
  await page.keyboard.press('Escape')
  await invitedRow.getByRole('button', { name: '编辑授权', exact: true }).click()
  const drawer = page.getByRole('dialog', { name: '编辑平台与门店授权' })
  await drawer.getByText('选择平台职能或自定义角色', { exact: true }).click()
  await expect(page.getByRole('option', { name: '门店财务', exact: true })).toHaveCount(0)
  await page.getByRole('option', { name: '平台客服', exact: true }).click()
  await drawer.getByPlaceholder('变更原因').click()
  await drawer.getByRole('combobox', { name: '调整门店职能：store_hz_001' }).press('Enter')
  await page.getByRole('listbox', {name:'调整门店职能：store_hz_001'}).getByRole('option', { name: customName, exact: true }).click()
  await drawer.getByPlaceholder('变更原因').fill('保留本店运营，兼任平台客服')
  await drawer.getByRole('button', { name: '保存授权' }).click()
  await expect(drawer).not.toBeVisible()
  await invitedRow.getByRole('button', { name: '编辑授权', exact: true }).click()
  await expect(drawer.getByText('平台客服', {exact:true})).toBeVisible()
  await expect(drawer.locator('.store-row').getByText('门店运营', {exact:true})).toBeVisible()
  await expect(drawer.locator('.store-row').getByText(customName, {exact:true})).toBeVisible()
})
