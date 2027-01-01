import { assertIsolatedContractApp } from './helpers/isolated-contract-app.js'
import bcrypt from 'bcryptjs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { vi } from 'vitest'
vi.mock('../src/services/oss-config-service.js', () => import('./fixtures/oss-config-mock.js'))
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'
import { memoryOss } from './fixtures/oss-config-mock.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''
let mobileAdminToken = ''
let otherMobileAdminToken = ''
let primaryMobileAdminId = ''
let otherMobileAdminId = ''
let customerAccountId = ''

const TEST_OWNER_CAR_PHONE = '13800007777'

async function login(phone: string) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    payload: {
      phone,
      password: 'Passw0rd!'
    }
  })

  expect(response.statusCode).toBe(200)
  expect(response.json()).toMatchObject({
    code: 0,
    data: {
      token: expect.any(String)
    }
  })

  return response.json().data.token as string
}

const HOSTING_TEST_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

async function createHostingMediaFixture() {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const createSession = async (purpose: 'driver-license' | 'gallery') => {
    const id = `test-hosting-guard-${purpose}-${suffix}`
    await prisma.mediaUploadSession.create({ data: { id, domain: 'hosting', purpose, visibility: 'private', createdBy: customerAccountId, expiresAt: new Date(Date.now() + 60 * 60_000) } })
    return id
  }
  const createAsset = async (sessionId: string, purpose: 'driver-license' | 'gallery', filename: string) => {
    const objectKey = `private/draft/${sessionId}/${purpose}/${filename}`
    await memoryOss.put(objectKey, HOSTING_TEST_PNG, { mime: 'image/png', headers: { 'x-oss-object-acl': 'private', 'x-oss-forbid-overwrite': 'true' } })
    return prisma.fileAsset.create({ data: { kind: 'test-hosting-guard', url: '', path: objectKey, objectKey, filename, mimeType: 'image/png', size: HOSTING_TEST_PNG.length, uploadedBy: customerAccountId, storageProvider: 'oss', mirrorStatus: 'synced', uploadSessionId: sessionId } })
  }
  const licenseUploadSessionId = await createSession('driver-license')
  const photoUploadSessionId = await createSession('gallery')
  const license = await createAsset(licenseUploadSessionId, 'driver-license', 'license.png')
  const photoOne = await createAsset(photoUploadSessionId, 'gallery', 'photo-one.png')
  const photoTwo = await createAsset(photoUploadSessionId, 'gallery', 'photo-two.png')
  return { licenseUploadSessionId, photoUploadSessionId, licenseAssetId: license.id, photoAssetIds: [photoOne.id, photoTwo.id] }
}

async function ensureOtherMobileAdmin() {
  const passwordHash = await bcrypt.hash('Passw0rd!', 10)
  const account = await prisma.account.upsert({
    where: {
      phone: '13700009999'
    },
    update: {
      passwordHash,
      nickname: 'other mobile admin',
      userType: 'staff', staffScope: 'store',
      roles: [{ id: 31, code: 'mobile_admin', name: 'Other mobile admin', type: 'admin' }],
      status: 'active'
    },
    create: {
      phone: '13700009999',
      passwordHash,
      nickname: 'other mobile admin',
      userType: 'staff', staffScope: 'store',
      roles: [{ id: 31, code: 'mobile_admin', name: 'Other mobile admin', type: 'admin' }],
      status: 'active'
    },
    select: {
      id: true
    }
  })

  await prisma.staffStoreBinding.upsert({ where: { accountId_storeId: { accountId: account.id, storeId: 'store_hz_001' } }, update: {}, create: { accountId: account.id, storeId: 'store_hz_001' } })
  return account.id
}

async function cleanupOwnerCarGuardArtifacts() {
  await prisma.mediaPromotionJob.deleteMany({ where: { ownerType: 'hosting_owner_car_application' } }).catch(() => undefined)
  await prisma.hostingOwnerCarApplication.deleteMany({
    where: {
      phone: TEST_OWNER_CAR_PHONE
    }
  })
  await prisma.fileAsset.deleteMany({ where: { uploadedBy: customerAccountId, kind: 'test-hosting-guard' } }).catch(() => undefined)
  await prisma.mediaUploadSession.deleteMany({ where: { createdBy: customerAccountId, domain: 'hosting' } }).catch(() => undefined)
}

async function createOwnerCarApplication() {
  const hostingMedia = await createHostingMediaFixture()
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/hosting/old-car/apply',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      ...hostingMedia,
      ownerName: 'owner car guard applicant', revenueSharePercent: 30,
      phone: TEST_OWNER_CAR_PHONE,
      cityId: '330100',
      storeId: 'store_hz_001'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data as {
    id: string
    applicationNo: string
  }
}

async function approveOwnerCarApplication(applicationId: string) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/admin/v1/hosting/owner-car-applications/${applicationId}/review`,
    headers: {
      authorization: `Bearer ${adminToken}`
    },
    payload: {
      action: 'approve',
      remark: 'guard approve'
    }
  })

  expect(response.statusCode).toBe(200)
  return response.json().data as {
    fulfillmentTaskId: string
    fulfillmentTaskNo: string
  }
}

beforeAll(async () => {
  app = await createApp()
  await assertIsolatedContractApp(app)
  await app.ready()

  const primaryMobileAdmin = await prisma.account.findUnique({
    where: {
      phone: '13700000000'
    },
    select: {
      id: true
    }
  })

  if (!primaryMobileAdmin) {
    throw new Error('seeded mobile admin missing')
  }

  primaryMobileAdminId = primaryMobileAdmin.id
  otherMobileAdminId = await ensureOtherMobileAdmin()
  customerToken = await login('13800000000')
  customerAccountId = (await prisma.account.findUniqueOrThrow({ where: { phone: '13800000000' }, select: { id: true } })).id
  adminToken = await login('13900000000')
  mobileAdminToken = await login('13700000000')
  otherMobileAdminToken = await login('13700009999')
})

beforeEach(async () => {
  await cleanupOwnerCarGuardArtifacts()
})

afterEach(async () => {
  await cleanupOwnerCarGuardArtifacts()
})

afterAll(async () => {
  await cleanupOwnerCarGuardArtifacts()
  await prisma.account.updateMany({
    where: {
      phone: '13700009999'
    },
    data: {
      status: 'inactive'
    }
  })
  await app.close()
})

describe('owner-car hosting guard regressions', () => {
  it('dispatches an owner-car verification from mobile and rejects stale assignments and revoked access', async () => {
    const application = await createOwnerCarApplication()
    const { fulfillmentTaskId: id } = await approveOwnerCarApplication(application.id)
    const task = await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id } })
    const employee = await prisma.account.findUniqueOrThrow({ where: { id: primaryMobileAdminId } })
    const base = `/api/ops/v1/hosting/owner-car-applications/${application.id}/verification-task/${id}`
    const headers = { authorization: `Bearer ${mobileAdminToken}` }
    const candidates = () => app.inject({ method: 'GET', url: `${base}/assignees`, headers })
    const assign = (assigneeId: string) => app.inject({ method: 'PUT', url: `${base}/assign`, headers, payload: { assigneeId, expectedUpdatedAt: task.updatedAt.toISOString(), dueAt: '2026-12-01T10:00:00+08:00' } })
    try {
      await prisma.account.update({ where: { id: employee.id }, data: { staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }] } })
      const list = await candidates()
      expect(list.statusCode, list.body).toBe(200)
      expect(list.json().data).toMatchObject({ updatedAt: task.updatedAt.toISOString(), assignees: expect.arrayContaining([expect.objectContaining({ id: otherMobileAdminId })]) })
      const assigned = await assign(otherMobileAdminId)
      expect(assigned.statusCode, assigned.body).toBe(200)
      expect((await assign(primaryMobileAdminId)).statusCode).toBe(409)
      expect(await prisma.fulfillmentTask.findUnique({ where: { id } })).toMatchObject({ assigneeId: otherMobileAdminId, dueAt: new Date('2026-12-01T02:00:00Z') })
      expect(await prisma.fulfillmentTaskLog.count({ where: { taskId: id, action: 'assigned', operatorId: employee.id } })).toBe(1)
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await candidates()).statusCode).toBe(403)
      expect((await assign(primaryMobileAdminId)).statusCode).toBe(403)
    } finally {
      await prisma.account.update({ where: { id: employee.id }, data: { staffScope: employee.staffScope, roles: employee.roles ?? [] } })
    }
  })

  it('总部员工移动端独立审核自有车并创建唯一验车任务', async () => {
    const { id } = await createOwnerCarApplication()
    const employee = await prisma.account.findUniqueOrThrow({ where: { id: primaryMobileAdminId } })
    try {
      await prisma.account.update({ where: { id: employee.id }, data: {
        staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
      } })
      const result = await app.inject({ method: 'POST', url: `/api/ops/v1/hosting/owner-car-applications/${id}/review`,
        headers: { authorization: `Bearer ${mobileAdminToken}` }, payload: { action: 'approve', remark: '审核通过' } })
      expect(result.statusCode, result.body).toBe(200)
      const tasks = await prisma.fulfillmentTask.findMany({ where: { hostingOwnerCarApplicationId: id, taskType: 'hosting_verify' } })
      expect(tasks).toHaveLength(1)
      expect(result.json().data.fulfillmentTaskId).toBe(tasks[0].id)
      expect(await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'verify_pending', reviewedById: employee.id })
      expect(await prisma.adminAuditLog.count({ where: { actorId: employee.id, targetId: id, action: 'hosting.owner_car.review' } })).toBe(1)
    } finally {
      await prisma.account.update({ where: { id: employee.id }, data: { staffScope: employee.staffScope, roles: employee.roles ?? [] } })
    }
  })

  it('only lets live platform staff review and read attachments, and creates one task across both admin clients', async () => {
    const application = await createOwnerCarApplication()
    const row = await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: application.id } })
    const employee = await prisma.account.findUniqueOrThrow({ where: { id: primaryMobileAdminId } })
    const mobileBase = '/api/ops/v1/hosting/owner-car-applications'
    const mobileHeaders = { authorization: `Bearer ${mobileAdminToken}` }
    const list = () => app.inject({ method: 'GET', url: `${mobileBase}?status=pending`, headers: mobileHeaders })
    const attachment = () => app.inject({ method: 'GET', url: `/api/v1/media-assets/${row.licenseAssetId}/content`, headers: mobileHeaders })
    const review = (mobile: boolean) => app.inject({
      method: 'POST',
      url: `/api/${mobile ? 'ops' : 'admin'}/v1/hosting/owner-car-applications/${application.id}/review`,
      headers: mobile ? mobileHeaders : { authorization: `Bearer ${adminToken}` },
      payload: { action: 'approve', remark: '审核通过' }
    })
    try {
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await list()).statusCode).toBe(403)
      expect((await attachment()).statusCode).toBe(403)
      expect((await review(true)).statusCode).toBe(403)
      await prisma.account.update({ where: { id: employee.id }, data: {
        staffScope: 'headquarters', roles: [{ id: 2, code: 'pc_admin', name: '平台管理员', type: 'admin' }]
      } })
      const authorized = await list()
      expect(authorized.statusCode, authorized.body).toBe(200)
      expect(authorized.json().data.applications).toContainEqual(expect.objectContaining({ id: application.id, status: 'pending' }))
      const file = await attachment()
      expect(file.statusCode, file.body).toBe(200)
      expect(file.headers['cache-control']).toBe('private, no-store')
      expect(file.rawPayload.equals(HOSTING_TEST_PNG)).toBe(true)
      await prisma.hostingOwnerCarApplication.update({ where: { id: application.id }, data: { mediaStatus: 'failed' } })
      expect((await review(true)).statusCode).toBe(409)
      await prisma.hostingOwnerCarApplication.update({ where: { id: application.id }, data: { mediaStatus: 'ready' } })
      const responses = await Promise.all([review(true), review(false)])
      expect(responses.map(response => response.statusCode).sort(), responses.map(response => response.body).join('\n')).toEqual([200, 409])
      expect(await prisma.fulfillmentTask.count({ where: { hostingOwnerCarApplicationId: application.id, taskType: 'hosting_verify' } })).toBe(1)
      const actorId = responses[0].statusCode === 200 ? employee.id : app.jwt.decode<{ sub: string }>(adminToken)?.sub
      expect(await prisma.hostingOwnerCarApplication.findUnique({ where: { id: application.id } })).toMatchObject({
        status: 'verify_pending', reviewedById: actorId
      })
      expect(await prisma.adminAuditLog.findMany({ where: { action: 'hosting.owner_car.review', targetId: application.id } })).toEqual([
        expect.objectContaining({ actorId, before: { status: 'pending' }, after: { status: 'verify_pending' } })
      ])
      await prisma.account.update({ where: { id: employee.id }, data: { roles: [] } })
      expect((await list()).statusCode).toBe(403)
      expect((await attachment()).statusCode).toBe(403)
    } finally {
      await prisma.account.update({ where: { id: employee.id }, data: { staffScope: employee.staffScope, roles: employee.roles ?? [] } })
    }
  })

  it('serializes concurrent identical owner-car submissions', async () => {
    const hostingMedia = await createHostingMediaFixture()
    const payload = {
      ...hostingMedia,
      ownerName: 'concurrent owner car applicant', revenueSharePercent: 30,
      phone: TEST_OWNER_CAR_PHONE,
      cityId: '330100',
      storeId: 'store_hz_001'
    }

    const responses = await Promise.all([
      app.inject({ method: 'POST', url: '/api/v1/hosting/old-car/apply', headers: { authorization: `Bearer ${customerToken}` }, payload }),
      app.inject({ method: 'POST', url: '/api/v1/hosting/old-car/apply', headers: { authorization: `Bearer ${customerToken}` }, payload })
    ])

    expect(responses.map(response => response.statusCode)).toEqual([200, 200])
    const ids = responses.map(response => response.json().data.id)
    expect(new Set(ids).size).toBe(1)
    expect(await prisma.hostingOwnerCarApplication.count({ where: { id: ids[0] } })).toBe(1)
    expect(await prisma.mediaPromotionJob.count({ where: { operationKey: `hosting-owner-car:${customerAccountId}:${hostingMedia.licenseUploadSessionId}:${hostingMedia.photoUploadSessionId}` } })).toBe(1)
  })

  it('blocks PC approval until owner-car media is ready', async () => {
    const application = await createOwnerCarApplication()

    for (const mediaStatus of ['pending', 'failed'] as const) {
      await prisma.hostingOwnerCarApplication.update({
        where: { id: application.id },
        data: { mediaStatus }
      })

      const response = await app.inject({
        method: 'POST',
        url: `/api/admin/v1/hosting/owner-car-applications/${application.id}/review`,
        headers: {
          authorization: `Bearer ${adminToken}`
        },
        payload: {
          action: 'approve',
          remark: `media ${mediaStatus} should block approval`
        }
      })

      expect(response.statusCode).toBe(409)
      expect(response.json()).toMatchObject({
        code: 409,
        message: '托管申请媒体尚未完成，暂不能审核通过',
        data: null
      })
      expect((await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: application.id } })).status).toBe('pending')
    }
  })

  it('rejects owner-car review from store staff without headquarters authority', async () => {
    const application = await createOwnerCarApplication()

    const response = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/hosting/owner-car-applications/${application.id}/review`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'store staff cannot approve headquarters applications'
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({
      code: 403,
      message: 'admin action permission required',
      data: null
    })
    expect(await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: application.id } })).toMatchObject({ status: 'pending', reviewedById: null })
  })

  it.each([null, 60, 70])('does not approve or rewrite unresolved owner share %s', async revenueSharePercent => {
    const { id } = await createOwnerCarApplication()
    await prisma.hostingOwnerCarApplication.update({ where: { id }, data: { revenueSharePercent } })
    const review = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/owner-car-applications/' + id + '/review',
      headers: { authorization: 'Bearer ' + adminToken }, payload: { action: 'approve' } })
    expect(review.statusCode, review.body).toBe(409)
    expect(await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'pending', revenueSharePercent })
    expect(await prisma.fulfillmentTask.count({ where: { hostingOwnerCarApplicationId: id } })).toBe(0)
  })

  it.each([['pending', null], ['verify_pending', 60], ['verified', 70]] as const)('returns only unsigned legacy %s and requires a fresh review', async (status, revenueSharePercent) => {
    const { id } = await createOwnerCarApplication()
    const oldTask = status === 'pending' ? null : await approveOwnerCarApplication(id)
    if (oldTask) await prisma.fulfillmentTask.update({ where: { id: oldTask.fulfillmentTaskId }, data: {
      status: status === 'verified' ? 'completed' : 'in_progress', assigneeId: primaryMobileAdminId
    } })
    await prisma.hostingOwnerCarApplication.update({ where: { id }, data: { status, revenueSharePercent } })
    const reject = (remark: string) => app.inject({ method: 'POST', url: '/api/admin/v1/hosting/owner-car-applications/' + id + '/review',
      headers: { authorization: 'Bearer ' + adminToken }, payload: { action: 'reject', remark } })
    expect((await reject(' ')).statusCode).toBe(400)
    expect((await reject('请按新版协议重新选方案')).statusCode).toBe(200)
    expect((await reject('覆盖原因')).statusCode).toBe(409)
    expect(await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'rejected', revenueSharePercent, reviewRemark: '请按新版协议重新选方案' })
    if (oldTask) expect(await prisma.fulfillmentTask.findUniqueOrThrow({ where: { id: oldTask.fulfillmentTaskId } })).toMatchObject({ status: status === 'verified' ? 'completed' : 'cancelled' })
    if (oldTask) {
      const sign = await app.inject({ method: 'PUT', url: '/api/ops/v1/tasks/' + oldTask.fulfillmentTaskId + '/status',
        headers: { authorization: 'Bearer ' + mobileAdminToken }, payload: { status: 'completed', assetIntake: {
          vehicleId: 'vehicle_001', licensePlate: '浙A12345', signatureAssetId: 'expired-signature', contractFileAssetId: 'expired-contract', contractNo: 'OLD-UNSIGNED', revenueSharePercent: 30
        } } })
      expect(sign.statusCode, sign.body).toBe(409)
      expect(sign.json().message).toContain('原申请已退回')
    }
    const fresh = await createOwnerCarApplication()
    expect(fresh.id).not.toBe(id)
    expect(await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id: fresh.id } })).toMatchObject({ status: 'pending', revenueSharePercent: 30, reviewedAt: null, reviewRemark: null })
    expect((await approveOwnerCarApplication(fresh.id)).fulfillmentTaskId).not.toBe(oldTask?.fulfillmentTaskId)
  })

  it('preserves a signed legacy application even when its share is missing', async () => {
    const { id } = await createOwnerCarApplication()
    const before = await prisma.hostingOwnerCarApplication.update({ where: { id }, data: {
      status: 'verified', assetStatus: 'onboarded', contractNo: 'SIGNED-LEGACY', revenueSharePercent: null,
      assetSnapshot: { contractNo: 'SIGNED-LEGACY', revenueSharePercent: 70 }, onboardedAt: new Date()
    } })
    const response = await app.inject({ method: 'POST', url: '/api/admin/v1/hosting/owner-car-applications/' + id + '/review',
      headers: { authorization: 'Bearer ' + adminToken }, payload: { action: 'reject', remark: '不应改写' } })
    expect(response.statusCode).toBe(409)
    expect(await prisma.hostingOwnerCarApplication.findUniqueOrThrow({ where: { id } })).toEqual(before)
  })

  it('does not create a verification task for an owner-car rejection', async () => {
    const application = await createOwnerCarApplication()
    const review = (action: string) => app.inject({
      method: 'POST',
      url: `/api/admin/v1/hosting/owner-car-applications/${application.id}/review`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { action, remark: '核验资料不足' }
    })
    expect((await review('reject')).statusCode).toBe(200)
    const progress = await app.inject({ url: '/api/v1/hosting/applications/progress', headers: { authorization: 'Bearer ' + customerToken } })
    expect(progress.json().data.ownerCar).toContainEqual({ id: application.id, applicationNo: application.applicationNo,
      status: 'rejected', createdAt: expect.any(String), rejectionReason: '核验资料不足', fulfillmentTaskStatus: null, assetStatus: 'pending', revenueSharePercent: 30 })
    expect((await review('approve')).statusCode).toBe(409)
    expect(await prisma.hostingOwnerCarApplication.findUnique({ where: { id: application.id } }))
      .toMatchObject({ status: 'rejected' })
    expect(await prisma.fulfillmentTask.count({ where: { hostingOwnerCarApplicationId: application.id } })).toBe(0)
  })

  it('rejects duplicate owner-car review and keeps one verification task', async () => {
    const application = await createOwnerCarApplication()
    await approveOwnerCarApplication(application.id)

    const duplicateResponse = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/hosting/owner-car-applications/${application.id}/review`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'duplicate approve'
      }
    })

    expect(duplicateResponse.statusCode).toBe(409)
    expect(duplicateResponse.json()).toMatchObject({
      code: 409,
      message: '申请已处理或已签约，请刷新后查看',
      data: null
    })

    const taskCount = await prisma.fulfillmentTask.count({
      where: {
        hostingOwnerCarApplicationId: application.id,
        taskType: 'hosting_verify'
      }
    })

    expect(taskCount).toBe(1)
  })

  it('hides tasks before store selection and does not let a same-store employee who is not assigned complete verification', async () => {
    const application = await createOwnerCarApplication()
    const approved = await approveOwnerCarApplication(application.id)

    const assignResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/fulfillment/tasks/${approved.fulfillmentTaskId}/assign`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        assigneeId: primaryMobileAdminId
      }
    })

    expect(assignResponse.statusCode).toBe(200)

    const otherListResponse = await app.inject({
      method: 'GET',
      url: '/api/ops/v1/tasks?taskType=hosting_verify&page=1&pageSize=50',
      headers: {
        authorization: `Bearer ${otherMobileAdminToken}`
      }
    })

    expect(otherListResponse.statusCode).toBe(200)
    const otherTasks = otherListResponse.json().data.tasks as Array<{ id: string }>
    expect(otherTasks.some((task) => task.id === approved.fulfillmentTaskId)).toBe(false)

    const otherHeaders = { authorization: `Bearer ${otherMobileAdminToken}` }
    const selected = await app.inject({ method: 'PUT', url: '/api/v1/auth/workspace', headers: otherHeaders, payload: { storeId: 'store_hz_001' } })
    expect(selected.statusCode, selected.body).toBe(200)
    const sharedList = await app.inject({ method: 'GET', url: '/api/ops/v1/tasks?taskType=hosting_verify&page=1&pageSize=50', headers: otherHeaders })
    expect(sharedList.statusCode).toBe(200)
    expect(sharedList.json().data.tasks).toContainEqual(expect.objectContaining({ id: approved.fulfillmentTaskId }))

    const otherUpdateResponse = await app.inject({
      method: 'PUT',
      url: `/api/ops/v1/tasks/${approved.fulfillmentTaskId}/status`,
      headers: {
        authorization: `Bearer ${otherMobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'other assignee should not complete'
      }
    })

    expect(otherUpdateResponse.statusCode).toBe(403)
    expect(otherUpdateResponse.json()).toMatchObject({
      code: 403,
      message: '当前账号无权办理此任务',
      data: null
    })

    const task = await prisma.fulfillmentTask.findUniqueOrThrow({
      where: {
        id: approved.fulfillmentTaskId
      }
    })

    expect(task.assigneeId).toBe(primaryMobileAdminId)
    expect(task.assigneeId).not.toBe(otherMobileAdminId)
    expect(task.status).toBe('pending')
  })

  it('does not grant the PC dispatch action merely because the employee is assigned', async () => {
    const application = await createOwnerCarApplication()
    const approved = await approveOwnerCarApplication(application.id)

    const assignResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/fulfillment/tasks/${approved.fulfillmentTaskId}/assign`,
      headers: {
        authorization: `Bearer ${adminToken}`
      },
      payload: {
        assigneeId: primaryMobileAdminId
      }
    })

    expect(assignResponse.statusCode).toBe(200)

    const mobileAdminResponse = await app.inject({
      method: 'PUT',
      url: `/api/admin/v1/fulfillment/tasks/${approved.fulfillmentTaskId}/status`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        status: 'completed',
        note: 'mobile admin should use the ops fulfillment endpoint'
      }
    })

    expect(mobileAdminResponse.statusCode).toBe(403)
    expect(mobileAdminResponse.json()).toMatchObject({
      code: 403,
      message: 'admin action permission required',
      data: null
    })

    const [task, guardedApplication] = await Promise.all([
      prisma.fulfillmentTask.findUniqueOrThrow({
        where: {
          id: approved.fulfillmentTaskId
        }
      }),
      prisma.hostingOwnerCarApplication.findUniqueOrThrow({
        where: {
          id: application.id
        }
      })
    ])

    expect(task.assigneeId).toBe(primaryMobileAdminId)
    expect(task.status).toBe('pending')
    expect(guardedApplication.status).toBe('verify_pending')
    expect(guardedApplication.assetStatus).toBe('pending')
  })

  it('rejects an idempotency-key retry when the media or application payload changes', async () => {
    const hostingMedia = await createHostingMediaFixture()
    const payload = {
      ...hostingMedia,
      ownerName: 'owner car guard applicant', revenueSharePercent: 30,
      phone: TEST_OWNER_CAR_PHONE,
      cityId: '330100',
      storeId: 'store_hz_001'
    }

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/old-car/apply',
      headers: { authorization: `Bearer ${customerToken}` },
      payload
    })

    expect(firstResponse.statusCode).toBe(200)

    const changedResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/old-car/apply',
      headers: { authorization: `Bearer ${customerToken}` },
      payload: { ...payload, licenseAssetId: 'different-license-asset' }
    })

    expect(changedResponse.statusCode).toBe(409)
    expect(changedResponse.json()).toMatchObject({
      code: 409,
      message: '媒体晋升操作键已绑定不同的申请参数',
      data: null
    })

    expect(await prisma.hostingOwnerCarApplication.count({ where: { phone: TEST_OWNER_CAR_PHONE } })).toBe(1)
  })

  it('returns the original owner-car application for an identical operation-key retry', async () => {
    const hostingMedia = await createHostingMediaFixture()
    const payload = {
      ...hostingMedia,
      ownerName: 'owner car guard applicant', revenueSharePercent: 30,
      phone: TEST_OWNER_CAR_PHONE,
      cityId: '330100',
      storeId: 'store_hz_001'
    }

    const firstResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/old-car/apply',
      headers: { authorization: `Bearer ${customerToken}` },
      payload
    })
    expect(firstResponse.statusCode).toBe(200)

    const retryResponse = await app.inject({
      method: 'POST',
      url: '/api/v1/hosting/old-car/apply',
      headers: { authorization: `Bearer ${customerToken}` },
      payload
    })
    expect(retryResponse.statusCode).toBe(200)
    expect(retryResponse.json().data.id).toBe(firstResponse.json().data.id)
    expect(await prisma.hostingOwnerCarApplication.count({ where: { phone: TEST_OWNER_CAR_PHONE } })).toBe(1)
    expect(await prisma.mediaPromotionJob.count({ where: { ownerType: 'hosting_owner_car_application' } })).toBe(1)
  })
})
