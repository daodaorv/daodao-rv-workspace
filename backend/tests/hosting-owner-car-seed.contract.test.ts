import { spawnSync } from 'node:child_process'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'

function reseedDatabase() {
  const command = process.platform === 'win32' ? 'cmd.exe' : 'npm'
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', 'npm run prisma:seed'] : ['run', 'prisma:seed']
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: 'inherit',
    env: process.env
  })

  if (result.error) {
    throw result.error
  }

  if (typeof result.status === 'number' && result.status !== 0) {
    throw new Error(`prisma:seed failed with status ${result.status}`)
  }
}

beforeAll(() => {
  reseedDatabase()
  reseedDatabase()
}, 30000)

afterAll(async () => {
  await prisma.$disconnect()
})

describe('owner-car hosting seed fixtures', () => {
  it('creates deterministic pending, verify-pending, and verified owner-car fixtures', async () => {
    const applications = await prisma.hostingOwnerCarApplication.findMany({
      where: {
        id: {
          in: ['owner_car_seed_pending', 'owner_car_seed_verify_pending', 'owner_car_seed_verified']
        }
      },
      include: {
        fulfillmentTasks: {
          where: {
            taskType: 'hosting_verify'
          },
          orderBy: {
            createdAt: 'asc'
          }
        }
      },
      orderBy: {
        id: 'asc'
      }
    })

    const pendingApplication = applications.find((application) => application.id === 'owner_car_seed_pending')
    const verifyPendingApplication = applications.find((application) => application.id === 'owner_car_seed_verify_pending')
    const verifiedApplication = applications.find((application) => application.id === 'owner_car_seed_verified')

    expect(pendingApplication).toMatchObject({
      applicationNo: 'HOCSEEDPENDING',
      status: 'pending',
      phone: '13800009991',
      storeId: 'store_hz_001'
    })
    expect(pendingApplication?.fulfillmentTasks).toHaveLength(0)

    expect(verifyPendingApplication).toMatchObject({
      applicationNo: 'HOCSEEDVERIFY',
      status: 'verify_pending',
      phone: '13800009992',
      storeId: 'store_hz_001'
    })
    expect(verifyPendingApplication?.fulfillmentTasks).toHaveLength(1)
    expect(verifyPendingApplication?.fulfillmentTasks[0]).toMatchObject({
      id: 'task_seed_hosting_verify_pending',
      taskNo: 'TKSEEDVERIFY1',
      taskType: 'hosting_verify',
      status: 'pending',
      assigneeId: expect.any(String)
    })

    expect(verifiedApplication).toMatchObject({
      applicationNo: 'HOCSEEDVERIFIED',
      status: 'verified',
      phone: '13800009993',
      storeId: 'store_hz_001'
    })
    expect(verifiedApplication?.fulfillmentTasks).toHaveLength(1)
    expect(verifiedApplication?.fulfillmentTasks[0]).toMatchObject({
      id: 'task_seed_hosting_verify_completed',
      taskNo: 'TKSEEDVERIFIED',
      taskType: 'hosting_verify',
      status: 'completed',
      assigneeId: expect.any(String),
      completedAt: expect.any(Date)
    })
  })

  it('keeps the seeded pc admin role aligned with current PC route permissions', async () => {
    const pcAdminRole = await prisma.adminRolePermission.findUnique({
      where: { roleCode: 'pc_admin' }
    })

    expect(pcAdminRole).toMatchObject({
      roleCode: 'pc_admin',
      roleType: 'admin'
    })
    expect(pcAdminRole?.permissions).toEqual(
      expect.arrayContaining([
        'dashboard.view',
        'campsite.bookings.view',
        'tour.bookings.view',
        'crowdfunding.operations.manage',
        'hosting.purchase.review',
        'hosting.owner_car.review',
        'hosting.self_use.review',
        'payment.review',
        'wallet.withdrawals.review',
        'system.accounts.manage',
        'system.settings.manage',
        'system.roles.manage',
        'system.audit.view'
      ])
    )
  })
})
