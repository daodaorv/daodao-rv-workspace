import bcrypt from 'bcryptjs'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../src/app.js'
import { prisma } from '../src/lib/prisma.js'

let app: Awaited<ReturnType<typeof createApp>>
let customerToken = ''
let adminToken = ''
let mobileAdminToken = ''
let otherMobileAdminToken = ''
let primaryMobileAdminId = ''
let otherMobileAdminId = ''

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

async function ensureOtherMobileAdmin() {
  const passwordHash = await bcrypt.hash('Passw0rd!', 10)
  const account = await prisma.account.upsert({
    where: {
      phone: '13700009999'
    },
    update: {
      passwordHash,
      nickname: 'other mobile admin',
      userType: 'mobile_admin',
      roles: [{ id: 31, code: 'mobile_admin', name: 'Other mobile admin', type: 'admin' }],
      status: 'active'
    },
    create: {
      phone: '13700009999',
      passwordHash,
      nickname: 'other mobile admin',
      avatar: 'https://example.com/avatar/default.png',
      userType: 'mobile_admin',
      roles: [{ id: 31, code: 'mobile_admin', name: 'Other mobile admin', type: 'admin' }],
      status: 'active'
    },
    select: {
      id: true
    }
  })

  return account.id
}

async function cleanupOwnerCarGuardArtifacts() {
  await prisma.hostingOwnerCarApplication.deleteMany({
    where: {
      phone: TEST_OWNER_CAR_PHONE
    }
  })
}

async function createOwnerCarApplication() {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/hosting/old-car/apply',
    headers: {
      authorization: `Bearer ${customerToken}`
    },
    payload: {
      licenseImage: 'https://example.com/uploads/guard-owner-car-license.jpg',
      photos: [
        'https://example.com/uploads/guard-owner-car-photo-1.jpg',
        'https://example.com/uploads/guard-owner-car-photo-2.jpg'
      ],
      ownerName: 'owner car guard applicant',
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
  it('rejects owner-car review from non-PC admin users', async () => {
    const application = await createOwnerCarApplication()

    const response = await app.inject({
      method: 'POST',
      url: `/api/admin/v1/hosting/owner-car-applications/${application.id}/review`,
      headers: {
        authorization: `Bearer ${mobileAdminToken}`
      },
      payload: {
        action: 'approve',
        remark: 'mobile admin should not review'
      }
    })

    expect(response.statusCode).toBe(403)
    expect(response.json()).toMatchObject({
      code: 403,
      message: 'pc admin permission required',
      data: null
    })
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
      message: 'owner-car application already reviewed',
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

  it('prevents a different mobile admin from seeing or updating an assigned hosting verification task', async () => {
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

    expect(otherUpdateResponse.statusCode).toBe(404)
    expect(otherUpdateResponse.json()).toMatchObject({
      code: 404,
      message: 'task not found',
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

  it('rejects mobile admin users from the PC fulfillment status endpoint even when assigned', async () => {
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
      message: 'pc admin permission required',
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
})
