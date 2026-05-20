import { expect, test } from '@playwright/test'

const BACKEND_PORT = process.env.ADMIN_CONSOLE_E2E_BACKEND_PORT ?? process.env.PORT ?? '3001'
const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? `http://127.0.0.1:${BACKEND_PORT}/api`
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
    body: JSON.stringify({
      phone: ADMIN_PHONE,
      password: DEFAULT_PASSWORD
    })
  })
}

test('system account operations page shows approval, invitation, password, and bulk review flows', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login()
  const uniquePhone = `138${String(Date.now()).slice(-8)}`

  await requestJson(`${API_BASE_URL}/admin/v1/system/approval-flows/store_operator`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${adminSession.token}`
    },
    body: JSON.stringify({
      enabled: true,
      steps: [
        { stepCode: 'store_binding_review', stepName: '门店绑定复核', approverRoleCode: 'pc_admin', required: true },
        { stepCode: 'permission_review', stepName: '权限模板复核', approverRoleCode: 'pc_admin', required: true }
      ],
      reason: 'playwright 系统账号审批流配置'
    })
  })

  const invitation = await requestJson<InviteSystemAccountResult>(`${API_BASE_URL}/admin/v1/system/account-invitations`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminSession.token}`
    },
    body: JSON.stringify({
      phone: uniquePhone,
      nickname: 'Playwright 门店运营',
      targetUserType: 'pc_admin',
      roleCode: 'store_operator',
      storeId: 'store_hz_001',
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

  await page.goto('/system/accounts')

  await expect(page.getByRole('heading', { name: '账号状态与角色绑定' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '审批流配置与展示' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '节点会签与 SLA 看板' })).toBeVisible()
  await expect(page.getByRole('button', { name: '邀请未注册手机号' })).toBeVisible()
  await expect(page.getByRole('button', { name: '配置双节点审批' }).first()).toBeVisible()
  await expect(page.getByText('暂无审批实例，员工账号申请提交后会自动生成真实审批链路')).toBeVisible()
  await expect(page.getByRole('button', { name: '批量通过' })).toBeVisible()
  await expect(page.getByRole('button', { name: '批量驳回' })).toBeVisible()

  const invitedRow = page.locator('tr').filter({ hasText: uniquePhone }).first()
  await expect(invitedRow).toBeVisible()
  await expect(invitedRow).toContainText('门店运营')
  await expect(invitedRow.getByRole('button', { name: '重置密码' })).toBeVisible()
})
