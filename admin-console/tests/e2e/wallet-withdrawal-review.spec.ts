import { fundWalletFixture } from './rental-fixture'
import { expect, test, type Page } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT = '确认驳回提现审核'

interface LoginPayload {
  token: string
  refreshToken: string
  user: {
    id: string
    nickname: string
    phone: string
  }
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

async function login(phone: string) {
  return requestJson<LoginPayload>(`${API_BASE_URL}/v1/auth/login`, {
    method: 'POST',
    headers: { 'x-contract-test': 'pc-e2e-wallet-withdrawal' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function cleanupPendingWithdrawals(adminToken: string) {
  const payload = await requestJson<{
    withdrawals: Array<{
      id: string
      applicant?: {
        phone?: string
      } | null
    }>
  }>(`${API_BASE_URL}/admin/v1/wallet/withdrawals?status=pending&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => ({ withdrawals: [] }))

  for (const withdrawal of payload.withdrawals) {
    if (withdrawal.applicant?.phone !== CUSTOMER_PHONE) {
      continue
    }

    await requestJson(`${API_BASE_URL}/admin/v1/wallet/withdrawals/${withdrawal.id}/review`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        action: 'reject',
        secondConfirmText: WALLET_WITHDRAWAL_REJECT_SECOND_CONFIRM_TEXT,
        remark: 'playwright cleanup reject'
      })
    }).catch(() => null)
  }
}

async function createWithdrawal(customerToken: string) {
  const paymentPassword = '482615'
  const headers = { Authorization: `Bearer ${customerToken}` }
  await requestJson(`${API_BASE_URL}/v1/auth/payment-password`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ oldPassword: paymentPassword, newPassword: paymentPassword })
  })
  return requestJson<{
    id: string
    withdrawalNo: string
    status: string
  }>(`${API_BASE_URL}/v1/wallet/withdraw`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      amount: 100,
      accountType: 'wechat',
      accountInfo: 'wechat-13800000000',
      paymentPassword
    })
  })
}

async function fetchWalletSummary(customerToken: string) {
  return requestJson<{
    balance: number
    frozenAmount: number
    totalIncome: number
    totalExpense: number
  }>(`${API_BASE_URL}/v1/users/wallet`, {
    headers: {
      Authorization: `Bearer ${customerToken}`
    }
  })
}

async function fetchWalletTransactions(customerToken: string) {
  return requestJson<{
    list: Array<{
      id: string
      source: string
      status: string
      amount: number
      relatedId?: string | null
    }>
  }>(`${API_BASE_URL}/v1/wallet/transactions?page=1&pageSize=20`, {
    headers: {
      Authorization: `Bearer ${customerToken}`
    }
  })
}

async function fetchApprovedWithdrawal(adminToken: string, withdrawalId: string) {
  const payload = await requestJson<{
    withdrawals: Array<{
      id: string
      withdrawalNo: string
      status: string
      reviewRemark?: string | null
    }>
  }>(`${API_BASE_URL}/admin/v1/wallet/withdrawals?status=approved&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.withdrawals.find((item) => item.id === withdrawalId) ?? null
}

async function switchStatusFilter(page: Page, label: '待审核' | '已通过' | '已驳回') {
  await page.locator('.toolbar .el-select').click()
  await page.locator('.el-select-dropdown:visible .el-select-dropdown__item').filter({ hasText: label }).click()
}

test('wallet withdrawal review page keeps rejected withdrawal visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const rejectRemark = 'playwright reject wallet withdrawal'
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)

  await cleanupPendingWithdrawals(adminSession.token)
  await fundWalletFixture(CUSTOMER_PHONE, 10000, true)
  const withdrawal = await createWithdrawal(customerSession.token)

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

  try {
    await page.goto('/wallet/withdrawals')

    const row = page.locator('tr').filter({ hasText: withdrawal.withdrawalNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return response.url().endsWith(`/api/admin/v1/wallet/withdrawals/${withdrawal.id}/review`) && response.request().method() === 'POST'
    })

    await row.getByRole('button', { name: '驳回' }).click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__input input').fill(rejectRemark)
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.status).toBe('rejected')
    expect(reviewPayload?.data?.restoredAmount).toBe(100)

    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, '已驳回')

    const rejectedRow = page.locator('tr').filter({ hasText: withdrawal.withdrawalNo }).first()
    await expect(rejectedRow).toBeVisible()
    await expect(rejectedRow).toContainText(rejectRemark)
    await expect(rejectedRow).toContainText('已驳回')
    await expect(rejectedRow).toContainText('已处理')
    await expect(rejectedRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(rejectedRow.getByRole('button', { name: '驳回' })).toHaveCount(0)

    await page.reload()
    await switchStatusFilter(page, '已驳回')

    const reloadedRejectedRow = page.locator('tr').filter({ hasText: withdrawal.withdrawalNo }).first()
    await expect(reloadedRejectedRow).toBeVisible()
    await expect(reloadedRejectedRow).toContainText(rejectRemark)
    await expect(reloadedRejectedRow).toContainText('已驳回')
    await expect(reloadedRejectedRow).toContainText('已处理')
    await expect(reloadedRejectedRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(reloadedRejectedRow.getByRole('button', { name: '驳回' })).toHaveCount(0)
  } finally {
    await cleanupPendingWithdrawals(adminSession.token)
  }
})

test('wallet withdrawal review page keeps approved withdrawal visible after reload and keeps user wallet settled', async ({
  page
}) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)

  await cleanupPendingWithdrawals(adminSession.token)
  await fundWalletFixture(CUSTOMER_PHONE, 10000, true)
  const walletSummaryBeforeWithdrawal = await fetchWalletSummary(customerSession.token)
  const withdrawal = await createWithdrawal(customerSession.token)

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

  try {
    await page.goto('/wallet/withdrawals')

    const row = page.locator('tr').filter({ hasText: withdrawal.withdrawalNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/wallet/withdrawals/${withdrawal.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.getByRole('button', { name: '审核通过' }).click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.status).toBe('approved')
    expect(reviewPayload?.data?.restoredAmount).toBe(0)

    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, '已通过')

    const approvedRow = page.locator('tr').filter({ hasText: withdrawal.withdrawalNo }).first()
    await expect(approvedRow).toBeVisible()
    await expect(approvedRow).toContainText('已通过')
    await expect(approvedRow.getByRole('button', { name: '提交微信转账' })).toBeVisible()
    await expect(approvedRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(approvedRow.getByRole('button', { name: '驳回' })).toHaveCount(0)

    await page.reload()
    await switchStatusFilter(page, '已通过')

    const reloadedApprovedRow = page.locator('tr').filter({ hasText: withdrawal.withdrawalNo }).first()
    await expect(reloadedApprovedRow).toBeVisible()
    await expect(reloadedApprovedRow).toContainText('已通过')
    await expect(reloadedApprovedRow.getByRole('button', { name: '提交微信转账' })).toBeVisible()
    await expect(reloadedApprovedRow.getByRole('button', { name: '审核通过' })).toHaveCount(0)
    await expect(reloadedApprovedRow.getByRole('button', { name: '驳回' })).toHaveCount(0)

    const approvedWithdrawal = await fetchApprovedWithdrawal(adminSession.token, withdrawal.id)
    expect(approvedWithdrawal?.status).toBe('approved')

    const walletSummary = await fetchWalletSummary(customerSession.token)
    expect(walletSummary.balance).toBe(walletSummaryBeforeWithdrawal.balance - 100)
    expect(walletSummary.frozenAmount).toBe(0)

    const walletTransactions = await fetchWalletTransactions(customerSession.token)
    const withdrawalTransaction = walletTransactions.list.find(
      (item) => item.relatedId === withdrawal.id && item.source === 'WITHDRAWAL'
    )

    expect(withdrawalTransaction?.amount).toBe(100)
    expect(withdrawalTransaction?.status).toBe('success')
  } finally {
    await cleanupPendingWithdrawals(adminSession.token)
  }
})
