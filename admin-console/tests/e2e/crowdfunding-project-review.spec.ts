import { expect, test, type Page } from '@playwright/test'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3001/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const PLAYWRIGHT_PROJECT_TITLE = 'Playwright crowdfunding project'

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
    headers: { 'x-contract-test': 'pc-e2e-crowdfunding-review' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function fetchFirstModelId() {
  const payload = await requestJson<{
    list: Array<{ id: string }>
  }>(`${API_BASE_URL}/v1/crowdfunding/models?page=1&pageSize=10`)

  return payload.list[0]?.id
}

async function createProject(customerToken: string, modelId: string) {
  return requestJson<{
    id: string
    projectNo: string
    status: string
  }>(`${API_BASE_URL}/v1/crowdfunding/projects`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      modelId,
      title: PLAYWRIGHT_PROJECT_TITLE,
      description: 'created by playwright crowdfunding review test',
      totalShares: 10,
      pricePerShare: 2.5,
      durationDays: 30,
      contactName: 'Playwright sponsor',
      contactPhone: CUSTOMER_PHONE
    })
  })
}

async function cleanupPendingProjects(adminToken: string) {
  const payload = await requestJson<{
    projects: Array<{
      id: string
      title?: string
      status: string
    }>
  }>(`${API_BASE_URL}/admin/v1/crowdfunding/projects?status=pending&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => ({ projects: [] }))

  for (const project of payload.projects) {
    if (project.title !== PLAYWRIGHT_PROJECT_TITLE) {
      continue
    }

    await requestJson(`${API_BASE_URL}/admin/v1/crowdfunding/projects/${project.id}/review`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        action: 'reject',
        remark: 'playwright cleanup reject'
      })
    }).catch(() => null)
  }
}

async function fetchProjectByStatus(adminToken: string, status: 'funding' | 'rejected', projectId: string) {
  const payload = await requestJson<{
    projects: Array<{
      id: string
      projectNo: string
      status: string
      reviewRemark?: string | null
    }>
  }>(`${API_BASE_URL}/admin/v1/crowdfunding/projects?status=${status}&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.projects.find((item) => item.id === projectId) ?? null
}

async function switchStatusFilter(page: Page, status: 'funding' | 'rejected') {
  await page.locator('.toolbar .el-select').click()
  const options = page.locator('.el-select-dropdown:visible .el-select-dropdown__item')

  if (status === 'funding') {
    await options.nth(1).click()
    return
  }

  await options.nth(3).click()
}

test('crowdfunding project review page keeps approved project visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const modelId = await fetchFirstModelId()

  if (!modelId) {
    throw new Error('missing seeded crowdfunding model')
  }

  await cleanupPendingProjects(adminSession.token)
  const project = await createProject(customerSession.token, modelId)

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
    await page.goto('/hosting/crowdfunding')

    const row = page.locator('tr').filter({ hasText: project.projectNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/crowdfunding/projects/${project.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.locator('button').first().click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.status).toBe('funding')
    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, 'funding')

    const fundingRow = page.locator('tr').filter({ hasText: project.projectNo }).first()
    await expect(fundingRow).toBeVisible()
    await expect(fundingRow.getByRole('button')).toHaveCount(0)

    await page.reload()
    await switchStatusFilter(page, 'funding')

    const reloadedFundingRow = page.locator('tr').filter({ hasText: project.projectNo }).first()
    await expect(reloadedFundingRow).toBeVisible()
    await expect(reloadedFundingRow.getByRole('button')).toHaveCount(0)

    const fundingProject = await fetchProjectByStatus(adminSession.token, 'funding', project.id)
    expect(fundingProject?.status).toBe('funding')
  } finally {
    await cleanupPendingProjects(adminSession.token)
  }
})

test('crowdfunding project review page keeps rejected project visible after reload', async ({ page }) => {
  test.setTimeout(60_000)
  const rejectRemark = 'playwright reject crowdfunding project'
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const modelId = await fetchFirstModelId()

  if (!modelId) {
    throw new Error('missing seeded crowdfunding model')
  }

  await cleanupPendingProjects(adminSession.token)
  const project = await createProject(customerSession.token, modelId)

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
    await page.goto('/hosting/crowdfunding')

    const row = page.locator('tr').filter({ hasText: project.projectNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/crowdfunding/projects/${project.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.locator('button').last().click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__input input').fill(rejectRemark)
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.status).toBe('rejected')
    expect(reviewPayload?.data?.reviewRemark).toBe(rejectRemark)
    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, 'rejected')

    const rejectedRow = page.locator('tr').filter({ hasText: project.projectNo }).first()
    await expect(rejectedRow).toBeVisible()
    await expect(rejectedRow).toContainText(rejectRemark)
    await expect(rejectedRow.getByRole('button')).toHaveCount(0)

    await page.reload()
    await switchStatusFilter(page, 'rejected')

    const reloadedRejectedRow = page.locator('tr').filter({ hasText: project.projectNo }).first()
    await expect(reloadedRejectedRow).toBeVisible()
    await expect(reloadedRejectedRow).toContainText(rejectRemark)
    await expect(reloadedRejectedRow.getByRole('button')).toHaveCount(0)

    const rejectedProject = await fetchProjectByStatus(adminSession.token, 'rejected', project.id)
    expect(rejectedProject?.status).toBe('rejected')
    expect(rejectedProject?.reviewRemark).toBe(rejectRemark)
  } finally {
    await cleanupPendingProjects(adminSession.token)
  }
})
