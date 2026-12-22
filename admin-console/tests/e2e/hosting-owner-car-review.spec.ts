import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
// @ts-ignore shared workspace test helper is authored in plain ESM .mjs
import { cleanupOwnerCarTestArtifacts } from '../../../scripts/hosting-owner-car-test-cleanup.mjs'

const API_BASE_URL = process.env.ADMIN_CONSOLE_E2E_API_BASE_URL ?? 'http://127.0.0.1:3201/api'
const ADMIN_PHONE = '13900000000'
const CUSTOMER_PHONE = '13800000000'
const MOBILE_ADMIN_PHONE = '13700000000'
const DEFAULT_PASSWORD = 'Passw0rd!'
const AUTH_STORAGE_KEY = 'daodao-admin-auth'
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
)

interface LoginPayload {
  token: string
  refreshToken: string
  user: {
    id: string
    nickname: string
    phone: string
  }
}

interface OwnerCarApplicationPayload {
  id: string
  applicationNo: string
  status: string
  ownerName: string
  phone: string
  licenseAssetId: string
  photoAssetIds: string[]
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
    headers: { 'x-contract-test': 'pc-e2e-hosting-owner-review' },
    body: JSON.stringify({
      phone,
      password: DEFAULT_PASSWORD
    })
  })
}

async function fetchMobileAdminAssignee(adminToken: string) {
  const payload = await requestJson<
    Array<{
      id: string
      nickname: string
      phone: string
    }>
  >(`${API_BASE_URL}/admin/v1/fulfillment/assignees`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.find((item) => item.phone === MOBILE_ADMIN_PHONE) ?? null
}

async function fetchAdminTaskById(adminToken: string, taskId: string) {
  const payload = await requestJson<{
    tasks: Array<{
      id: string
      taskType: string
      applicationNo?: string | null
      assigneeId?: string | null
      assigneePhone?: string | null
      status: {
        code: string
      }
    }>
  }>(`${API_BASE_URL}/admin/v1/fulfillment/tasks?page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  })

  return payload.tasks.find((item) => item.id === taskId) ?? null
}

async function fetchOpsWorkbenchTask(mobileAdminToken: string, taskId: string) {
  const payload = await requestJson<{
    recentTasks: Array<{
      id: string
      taskType: string
      applicationNo?: string | null
    }>
  }>(`${API_BASE_URL}/ops/v1/workbench`, {
    headers: {
      Authorization: `Bearer ${mobileAdminToken}`
    }
  })

  return payload.recentTasks.find((item) => item.id === taskId) ?? null
}

async function fetchOpsTaskById(mobileAdminToken: string, taskId: string) {
  const payload = await requestJson<{
    tasks: Array<{
      id: string
      taskType: string
      applicationNo?: string | null
      remarks?: string | null
    }>
  }>(`${API_BASE_URL}/ops/v1/tasks?taskType=hosting_verify&status=pending&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${mobileAdminToken}`
    }
  })

  return payload.tasks.find((item) => item.id === taskId) ?? null
}

async function updateOpsTaskStatus(
  mobileAdminToken: string,
  taskId: string,
  note: string,
  completionPayload: Record<string, unknown> = {}
) {
  return requestJson<{
    id: string
    taskType: string
    status: {
      code: string
    }
    note?: string | null
  }>(`${API_BASE_URL}/ops/v1/tasks/${taskId}/status`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${mobileAdminToken}`
    },
    body: JSON.stringify({
      status: 'completed',
      note,
      ...completionPayload
    })
  })
}

async function uploadTaskEvidence(token: string, taskId: string, filename: string) {
  const formData = new FormData()
  formData.set('file', new Blob([VALID_PNG], { type: 'image/png' }), filename)

  const response = await fetch(
    `${API_BASE_URL}/admin/v1/fulfillment/tasks/${encodeURIComponent(taskId)}/evidence/upload`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`
      },
      body: formData
    }
  )
  const payload = await response.json().catch(() => null)

  if (!response.ok || payload?.code !== 0 || typeof payload?.data?.id !== 'string') {
    const message = payload?.message ?? `upload failed: ${response.status}`
    throw new Error(message)
  }

  return payload.data.id as string
}

async function createHostingVehicle(adminToken: string, storeId: string, sourceOwnerId: string) {
  const suffix = randomUUID().slice(0, 10)
  const vehicleId = `vehicle_pw_owner_${suffix}`
  const licensePlate = `PW-OWNER-${suffix.toUpperCase()}`
  const vehicle = await requestJson<{
    id: string
    licensePlate: string
    businessForms: string[]
    storeId: string
  }>(`${API_BASE_URL}/admin/v1/vehicles`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({
      id: vehicleId,
      storeId,
      name: `Playwright 托管车辆 ${suffix}`,
      brandModelProfileId: 'seed-brand-price-1',
      brand: '依维柯',
      model: '欧胜 C 型',
      vehicleType: 'motorhome_c',
      businessForms: ['hosting'],
      sourceType: 'hosting',
      sourceOwnerId,
      licensePlate,
      status: 'offline',
      reason: '隔离浏览器核验测试创建车辆'
    })
  })
  expect(vehicle).toMatchObject({ id: vehicleId, licensePlate, storeId, businessForms: ['hosting'] })
  return vehicle
}

async function createHostingUploadSession(token: string, purpose: 'driver-license' | 'gallery') {
  return requestJson<{ sessionId: string }>(`${API_BASE_URL}/v1/media-upload-sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      domain: 'hosting',
      purpose,
      visibility: 'private'
    })
  })
}

async function uploadPrivateAsset(token: string, sessionId: string, filename: string) {
  const formData = new FormData()
  formData.set('file', new Blob([VALID_PNG], { type: 'image/png' }), filename.replace(/\.[^.]+$/u, '.png'))
  const response = await fetch(
    `${API_BASE_URL}/v1/media-upload-sessions/${encodeURIComponent(sessionId)}/assets`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    }
  )
  const payload = await response.json().catch(() => null)
  if (!response.ok || payload?.code !== 0 || typeof payload?.data?.assetId !== 'string') {
    throw new Error(payload?.message ?? `upload failed: ${response.status}`)
  }
  return payload.data as { assetId: string; url?: string | null }
}

async function createOwnerCarApplication(customerToken: string) {
  const suffix = Date.now().toString().slice(-6)
  const licenseUploadSession = await createHostingUploadSession(customerToken, 'driver-license')
  const licenseAsset = await uploadPrivateAsset(
    customerToken,
    licenseUploadSession.sessionId,
    `pw-owner-license-${suffix}.png`
  )
  const photoUploadSession = await createHostingUploadSession(customerToken, 'gallery')
  const photo1 = await uploadPrivateAsset(
    customerToken,
    photoUploadSession.sessionId,
    `pw-owner-photo-1-${suffix}.png`
  )
  const photo2 = await uploadPrivateAsset(
    customerToken,
    photoUploadSession.sessionId,
    `pw-owner-photo-2-${suffix}.png`
  )

  return requestJson<OwnerCarApplicationPayload>(`${API_BASE_URL}/v1/hosting/old-car/apply`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      licenseAssetId: licenseAsset.assetId,
      photoAssetIds: [photo1.assetId, photo2.assetId],
      licenseUploadSessionId: licenseUploadSession.sessionId,
      photoUploadSessionId: photoUploadSession.sessionId,
      revenueSharePercent: 30,
      ownerName: `Playwright Owner ${suffix}`,
      phone: CUSTOMER_PHONE,
      cityId: '330100',
      storeId: 'store_hz_001'
    })
  })
}

async function cleanupPendingOwnerCarApplications(adminToken: string) {
  const payload = await requestJson<{
    applications: Array<{
      id: string
      phone?: string
      status: string
    }>
  }>(`${API_BASE_URL}/admin/v1/hosting/owner-car-applications?status=pending&page=1&pageSize=50`, {
    headers: {
      Authorization: `Bearer ${adminToken}`
    }
  }).catch(() => ({ applications: [] }))

  for (const application of payload.applications) {
    if (application.phone !== CUSTOMER_PHONE) {
      continue
    }

    await requestJson(`${API_BASE_URL}/admin/v1/hosting/owner-car-applications/${application.id}/review`, {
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

async function cleanupOwnerCarE2eArtifacts(adminToken: string, vehicleId?: string) {
  await cleanupPendingOwnerCarApplications(adminToken)
  await cleanupOwnerCarTestArtifacts({
    customerPhone: CUSTOMER_PHONE,
    testVehicleId: vehicleId
  })
}

async function seedAdminSession(page: Page, adminSession: LoginPayload) {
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
}

async function switchStatusFilter(page: Page, label: string) {
  await page.locator('.toolbar .el-select').click()
  await page
    .locator('.el-select-dropdown:visible .el-select-dropdown__item')
    .filter({ hasText: label })
    .click()
}

async function fillFieldByTestId(page: Page, testId: string, value: string) {
  const field = page.getByTestId(testId)
  await expect(field).toBeVisible()
  const nestedInput = field.locator('input, textarea').first()
  if ((await nestedInput.count()) > 0) {
    await nestedInput.fill(value)
    return
  }

  await field.fill(value)
}

test('owner-car review approval creates a verification task and keeps verified traceability after reload', async ({
  page
}) => {
  test.setTimeout(90_000)
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)
  const mobileAdminSession = await login(MOBILE_ADMIN_PHONE)
  await requestJson(`${API_BASE_URL}/v1/auth/workspace`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${mobileAdminSession.token}` },
    body: JSON.stringify({ storeId: 'store_hz_001' })
  })
  const mobileAdminAssignee = await fetchMobileAdminAssignee(adminSession.token)

  const application = await createOwnerCarApplication(customerSession.token)
  await seedAdminSession(page, adminSession)
  let testVehicleId: string | undefined

  if (!mobileAdminAssignee?.id) {
    throw new Error('missing seeded mobile admin assignee')
  }

  try {
    await page.goto('/hosting/owner-car-applications')

    const row = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/hosting/owner-car-applications/${application.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.getByRole('button', { name: '通过并生成核验任务' }).click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.id).toBe(application.id)
    expect(reviewPayload?.data?.status).toBe('verify_pending')
    expect(typeof reviewPayload?.data?.fulfillmentTaskId).toBe('string')
    expect(typeof reviewPayload?.data?.fulfillmentTaskNo).toBe('string')
    const taskId = reviewPayload?.data?.fulfillmentTaskId as string | undefined
    const taskNo = reviewPayload?.data?.fulfillmentTaskNo as string | undefined

    if (!taskId || !taskNo) {
      throw new Error('owner-car review response missing fulfillment task handoff identifiers')
    }

    await expect(page).toHaveURL(/\/hosting\/owner-car-applications/)
    await expect(page.locator('.el-message').last()).toContainText('请在托管中心继续指派现场核验人')

    const verifyPendingRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(verifyPendingRow).toContainText(taskNo)
    await expect(verifyPendingRow).toContainText('待现场核验')
    const assignDialog = page.getByRole('dialog', { name: '指派现场核验人' })
    await expect(assignDialog).toBeVisible()

    const assigneeField = assignDialog.locator('.el-form-item').nth(0)
    const assigneeInput = assigneeField.locator('input').first()
    await expect(assigneeInput).toHaveValue('')

    const assignRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/fulfillment/tasks/${taskId}/assign`) &&
        response.request().method() === 'PUT'
      )
    })

    await assigneeField.locator('.el-select').click()
    await page
      .locator('.el-select-dropdown__item')
      .filter({ hasText: mobileAdminAssignee.phone })
      .first()
      .click()
    await page.getByRole('button', { name: '保存指派' }).click()

    const assignResponse = await assignRequest
    const assignPayload = await assignResponse.json()
    expect(assignPayload?.data?.id).toBe(taskId)
    expect(assignPayload?.data?.assigneeId).toBe(mobileAdminAssignee.id)
    expect(assignPayload?.data?.taskType).toBe('hosting_verify')

    const assignedTaskRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(assignedTaskRow).toContainText(mobileAdminAssignee.nickname)
    await expect(assignedTaskRow).toContainText(MOBILE_ADMIN_PHONE)

    const verifyPendingList = await requestJson<{
      applications: Array<{
        id: string
        status: string
        fulfillmentTaskId?: string | null
        fulfillmentTaskNo?: string | null
        fulfillmentTaskStatus?: string | null
      }>
    }>(`${API_BASE_URL}/admin/v1/hosting/owner-car-applications?status=verify_pending&page=1&pageSize=20`, {
      headers: {
        Authorization: `Bearer ${adminSession.token}`
      }
    })

    expect(
      verifyPendingList.applications.some(
        (item) =>
          item.id === application.id &&
          item.status === 'verify_pending' &&
          item.fulfillmentTaskId === taskId &&
          item.fulfillmentTaskNo === taskNo &&
          item.fulfillmentTaskStatus === 'pending'
      )
    ).toBe(true)

    const adminTask = await fetchAdminTaskById(adminSession.token, taskId)
    expect(adminTask?.taskType).toBe('hosting_verify')
    expect(adminTask?.applicationNo).toBe(application.applicationNo)
    expect(adminTask?.assigneeId).toBe(mobileAdminAssignee.id)
    expect(adminTask?.assigneePhone).toBe(MOBILE_ADMIN_PHONE)
    expect(adminTask?.status?.code).toBe('pending')

    const opsWorkbenchTask = await fetchOpsWorkbenchTask(mobileAdminSession.token, taskId)
    expect(opsWorkbenchTask?.taskType).toBe('hosting_verify')
    expect(opsWorkbenchTask?.applicationNo).toBe(application.applicationNo)

    const opsTask = await fetchOpsTaskById(mobileAdminSession.token, taskId)
    expect(opsTask?.taskType).toBe('hosting_verify')
    expect(opsTask?.applicationNo).toBe(application.applicationNo)
    expect(opsTask?.remarks).toBe(`hosting-owner-car:${application.applicationNo}`)

    await page.goto('/hosting/owner-car-applications')
    await switchStatusFilter(page, '待现场核验')

    const verifyPendingStatusRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(verifyPendingStatusRow).toBeVisible()
    await expect(verifyPendingStatusRow).toContainText(taskNo)
    await expect(verifyPendingStatusRow).toContainText('待现场核验')
    await expect(verifyPendingStatusRow).toContainText(mobileAdminAssignee.nickname)
    await expect(verifyPendingStatusRow).toContainText('已处理')

    await page.reload()
    await switchStatusFilter(page, '待现场核验')

    const reloadedVerifyPendingRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(reloadedVerifyPendingRow).toBeVisible()
    await expect(reloadedVerifyPendingRow).toContainText(taskNo)
    await expect(reloadedVerifyPendingRow).toContainText('待现场核验')
    await expect(reloadedVerifyPendingRow).toContainText(mobileAdminAssignee.nickname)
    await expect(reloadedVerifyPendingRow).toContainText('已处理')

    const mobileAdminCompletionResponse = await fetch(
      `${API_BASE_URL}/admin/v1/fulfillment/tasks/${taskId}/status`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${mobileAdminSession.token}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          status: 'completed',
          note: 'mobile admin should not use pc admin fulfillment endpoint'
        })
      }
    )
    const mobileAdminCompletionPayload = await mobileAdminCompletionResponse.json()
    expect(mobileAdminCompletionResponse.status).toBe(403)
    expect(mobileAdminCompletionPayload).toMatchObject({
      code: 403,
      message: 'admin action permission required',
      data: null
    })

    const completionNote = 'playwright owner-car verification completed through pc console'
    const vehicle = await createHostingVehicle(adminSession.token, 'store_hz_001', customerSession.user.id)
    testVehicleId = vehicle.id
    await expect(reloadedVerifyPendingRow.getByTestId('owner-car-pc-verification-button')).toHaveCount(0)
    await reloadedVerifyPendingRow.getByRole('button', { name: '托管接收入库' }).click()
    const intakeDialog = page.getByRole('dialog', { name: '车辆入场验收' })
    await intakeDialog.getByLabel('已有车辆档案编号').fill(vehicle.id)
    const intakeRequest = page.waitForResponse(response => response.url().endsWith('/api/admin/v1/vehicle-intakes') && response.request().method() === 'POST')
    await intakeDialog.getByRole('button', { name: '建立或继续验收单' }).click()
    const intakeResponse = await intakeRequest
    expect(intakeResponse.status(), await intakeResponse.text()).toBe(200)
    expect((await intakeResponse.json()).data).toMatchObject({ taskId, sourceId: application.id, vehicleId: vehicle.id })
    await intakeDialog.getByRole('button', { name: '打开验收单' }).click()
    const editor = page.getByRole('dialog', { name: '订单节点验收资料' })
    await editor.getByRole('button', { name: '钥匙证件与工具', exact: true }).click()
    await editor.getByPlaceholder('实物状态').first().fill('接车时已核对钥匙')
    const acceptancePath = `/tasks/${encodeURIComponent(taskId)}/acceptance`
    const draftSaved = page.waitForResponse(response => response.url().endsWith(acceptancePath) && response.request().method() === 'PUT')
    await editor.getByRole('button', { name: '保存验收草稿' }).click()
    const savedResponse = await draftSaved
    expect(savedResponse.status(), await savedResponse.text()).toBe(200)
    const storedDraft = await page.request.get(savedResponse.url(), { headers: { Authorization: `Bearer ${adminSession.token}` } })
    expect(storedDraft.ok()).toBe(true)
    const draft = (await storedDraft.json()).data
    const content = draft.record.content
    expect(content.inventory[0].state).toBe('接车时已核对钥匙')
    const staffHeaders = { Authorization: `Bearer ${adminSession.token}` }
    const ownerHeaders = { Authorization: `Bearer ${customerSession.token}` }
    Object.assign(content, { mileage: 12, fuelPercent: 60, urea: 'full', handoverAt: new Date().toISOString(), decision: 'accepted', remark: '现场双方核对记录' })
    content.acknowledgements.inspection = content.acknowledgements.terms = true
    for (const item of content.inventory) { item.quantity = 1; item.state ||= '完好' }
    for (const check of content.checks) check.result = 'normal'
    for (const position of ['front', 'rear', 'left', 'right', 'interior', 'dashboard']) {
      const query = new URLSearchParams({ source: 'pc', label: '车况', requestKey: `${taskId}-${position}` })
      const photo = await page.request.post(`${savedResponse.url()}/photos?${query}`, { headers: staffHeaders, multipart: { file: { name: `${position}.png`, mimeType: 'image/png', buffer: VALID_PNG } } })
      expect(photo.ok(), await photo.text()).toBe(true)
      content.photos.push({ position, assetId: (await photo.json()).data.id, label: '车况', remark: '' })
    }
    const completedDraft = await page.request.put(savedResponse.url(), { headers: staffHeaders, data: { expectedVersion: draft.record.version, expectedContextToken: draft.contextToken, content } })
    expect(completedDraft.ok(), await completedDraft.text()).toBe(true)
    const expectedVersion = (await completedDraft.json()).data.version
    const freeze = await page.request.post(`${savedResponse.url()}/freeze`, { headers: staffHeaders, data: { expectedVersion } })
    expect(freeze.ok(), await freeze.text()).toBe(true)
    const ownerUrl = `${API_BASE_URL}/v1/vehicle-acceptances/${taskId}`
    const ownerView = await page.request.get(ownerUrl, { headers: ownerHeaders })
    expect(ownerView.ok()).toBe(true)
    const { contentHash } = (await freeze.json()).data
    expect((await ownerView.json()).data).toMatchObject({ version: expectedVersion, contentHash })
    const signature = { expectedVersion, contentHash, confirmed: true, strokes: [Array.from({ length: 20 }, (_, i) => ({ x: i / 20, y: (i % 3) / 3 }))] }
    const ownerSign = await page.request.post(`${ownerUrl}/sign`, { headers: ownerHeaders, data: signature })
    expect(ownerSign.ok(), await ownerSign.text()).toBe(true)
    expect((await ownerSign.json()).data.status).toBe('awaiting_signatures')
    const staffSign = await page.request.post(`${savedResponse.url()}/sign`, { headers: staffHeaders, data: signature })
    expect(staffSign.ok(), await staffSign.text()).toBe(true)
    expect((await staffSign.json()).data.status).toBe('completed')
    await page.reload()
    await switchStatusFilter(page, '已核验')
    const evidenceIds = await Promise.all([
      uploadTaskEvidence(adminSession.token, taskId, 'owner-photo-1.png'),
      uploadTaskEvidence(adminSession.token, taskId, 'owner-photo-2.png'),
      uploadTaskEvidence(adminSession.token, taskId, 'owner-signature.png'),
      uploadTaskEvidence(adminSession.token, taskId, 'owner-contract.png')
    ])
    const pcVerificationButton = reloadedVerifyPendingRow.getByTestId('owner-car-pc-verification-button')
    await expect(pcVerificationButton).toBeVisible()
    await pcVerificationButton.click()
    await expect(page.getByTestId('owner-car-pc-verification-dialog')).toBeVisible()
    const vehicleSelect = page
      .getByTestId('owner-car-pc-verification-dialog')
      .locator('.vehicle-library-select .el-select')
      .nth(1)
    await expect(vehicleSelect).toBeEnabled()
    await vehicleSelect.click()
    await page
      .locator('.el-select-dropdown:visible .el-select-dropdown__item')
      .filter({ hasText: vehicle.licensePlate })
      .click()
    await expect(page.getByTestId('owner-car-verification-license-plate')).toHaveValue(
      vehicle.licensePlate
    )
    await fillFieldByTestId(
      page,
      'owner-car-verification-photo-asset-ids',
      evidenceIds.slice(0, 2).join('\n')
    )
    await fillFieldByTestId(page, 'owner-car-verification-signature-asset-id', evidenceIds[2])
    await fillFieldByTestId(
      page,
      'owner-car-verification-contract-no',
      `PW-CONTRACT-${application.applicationNo}`
    )
    await fillFieldByTestId(page, 'owner-car-verification-contract-file-asset-id', evidenceIds[3])
    await fillFieldByTestId(page, 'owner-car-verification-summary', completionNote)
    const pcCompletionRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/fulfillment/tasks/${taskId}/status`) &&
        response.request().method() === 'PUT'
      )
    })
    await page.getByTestId('owner-car-pc-verification-submit').click()
    const pcCompletionResponse = await pcCompletionRequest
    const completionRequestPayload = pcCompletionResponse.request().postDataJSON()
    const completePayload = (await pcCompletionResponse.json()).data
    expect(pcCompletionResponse.status()).toBe(200)
    expect(completePayload.id).toBe(taskId)
    expect(completePayload.taskType).toBe('hosting_verify')
    expect(completePayload.status.code).toBe('completed')
    expect(completePayload.note).toBe(completionNote)
    expect(completionRequestPayload).toMatchObject({
      assetIntake: {
        vehicleId: vehicle.id,
        licensePlate: vehicle.licensePlate
      }
    })
    expect(completePayload.completionResult).toMatchObject({
      resultType: 'unified_vehicle_acceptance',
      summary: content.remark,
      metrics: { contentHash, version: expectedVersion }
    })
    expect(completePayload.completionResult.assetIntake).toMatchObject({
      revenueSharePercent: 30,
      vehicleId: vehicle.id,
      licensePlate: vehicle.licensePlate,
      signatureAssetId: evidenceIds[2],
      contractFileAssetId: evidenceIds[3]
    })

    const verifiedList = await requestJson<{
      applications: Array<{
        id: string
        applicationNo: string
        status: string
        assetStatus?: string | null
        vehicleId?: string | null
        bindingId?: string | null
        contractNo?: string | null
        fulfillmentTaskId?: string | null
        fulfillmentTaskNo?: string | null
        fulfillmentTaskStatus?: string | null
      }>
    }>(`${API_BASE_URL}/admin/v1/hosting/owner-car-applications?status=verified&page=1&pageSize=20`, {
      headers: {
        Authorization: `Bearer ${adminSession.token}`
      }
    })

    expect(
      verifiedList.applications.some(
        (item) =>
          item.id === application.id &&
          item.applicationNo === application.applicationNo &&
          item.status === 'verified' &&
          item.assetStatus === 'onboarded' &&
          item.vehicleId === vehicle.id &&
          typeof item.bindingId === 'string' &&
          item.bindingId.length > 0 &&
          item.contractNo === `PW-CONTRACT-${application.applicationNo}` &&
          item.fulfillmentTaskId === taskId &&
          item.fulfillmentTaskNo === taskNo &&
          item.fulfillmentTaskStatus === 'completed'
      )
    ).toBe(true)

    await page.goto('/hosting/owner-car-applications')
    await switchStatusFilter(page, '已核验')

    const verifiedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(verifiedRow).toBeVisible()
    await expect(verifiedRow).toContainText(taskNo)
    await expect(verifiedRow).toContainText('已核验')
    await expect(verifiedRow).toContainText('已完成')
    await expect(verifiedRow).toContainText('已处理')

    await page.reload()
    await switchStatusFilter(page, '已核验')

    const reloadedVerifiedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(reloadedVerifiedRow).toBeVisible()
    await expect(reloadedVerifiedRow).toContainText(taskNo)
    await expect(reloadedVerifiedRow).toContainText('已核验')
    await expect(reloadedVerifiedRow).toContainText('已完成')
    await expect(reloadedVerifiedRow).toContainText('已处理')
  } finally {
    await cleanupOwnerCarE2eArtifacts(adminSession.token, testVehicleId)
    if (testVehicleId) {
      const response = await fetch(`${API_BASE_URL}/admin/v1/vehicles/${encodeURIComponent(testVehicleId)}`, {
        headers: { Authorization: `Bearer ${adminSession.token}` }
      })
      expect(response.status).toBe(404)
    }
  }
})

test('owner-car review rejection keeps the remark in rejected list', async ({ page }) => {
  test.setTimeout(60_000)
  const rejectRemark = 'playwright reject owner-car application'
  const adminSession = await login(ADMIN_PHONE)
  const customerSession = await login(CUSTOMER_PHONE)

  const application = await createOwnerCarApplication(customerSession.token)
  await seedAdminSession(page, adminSession)

  try {
    await page.goto('/hosting/owner-car-applications')

    const row = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(row).toBeVisible()

    const reviewRequest = page.waitForResponse((response) => {
      return (
        response.url().endsWith(`/api/admin/v1/hosting/owner-car-applications/${application.id}/review`) &&
        response.request().method() === 'POST'
      )
    })

    await row.getByRole('button', { name: '驳回' }).click()
    await expect(page.locator('.el-message-box')).toBeVisible()
    await page.locator('.el-message-box__input input').fill(rejectRemark)
    await page.locator('.el-message-box__btns .el-button--primary').click()

    const reviewResponse = await reviewRequest
    const reviewPayload = await reviewResponse.json()

    expect(reviewPayload?.data?.id).toBe(application.id)
    expect(reviewPayload?.data?.status).toBe('rejected')
    expect(reviewPayload?.data?.reviewRemark).toBe(rejectRemark)
    await expect(row).toHaveCount(0)

    await switchStatusFilter(page, '已驳回')

    const rejectedRow = page.locator('tr').filter({ hasText: application.applicationNo }).first()
    await expect(rejectedRow).toBeVisible()
    await expect(rejectedRow).toContainText(rejectRemark)
    await expect(rejectedRow).toContainText('已驳回')
    await expect(rejectedRow).toContainText('已处理')
  } finally {
    await cleanupOwnerCarE2eArtifacts(adminSession.token)
  }
})
