import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseSimpleEnvSource } from './docker-backend.lib.mjs'
import { assertTestDataMutationAllowed } from '../backend/src/lib/test-data-mutation-guard.js'

const SMOKE_PLATE = 'ZJ-SMOKE-001'

function loadBackendDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL?.trim()) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL.trim()
    return
  }

  const scriptDir = path.dirname(fileURLToPath(import.meta.url))
  const backendEnvPath = path.resolve(scriptDir, '../backend/.env')

  if (!process.env.DATABASE_URL && fs.existsSync(backendEnvPath)) {
    const env = parseSimpleEnvSource(fs.readFileSync(backendEnvPath, 'utf8'))
    if (env.DATABASE_URL) {
      process.env.DATABASE_URL = env.DATABASE_URL
    }
  }
}

export async function cleanupOwnerCarTestArtifacts({ customerPhone, testVehicleId } = {}) {
  loadBackendDatabaseUrl()
  assertTestDataMutationAllowed()

  const { PrismaClient } = await import('../backend/node_modules/@prisma/client/index.js')
  const prisma = new PrismaClient()

  try {
    const applications = await prisma.hostingOwnerCarApplication.findMany({
      where: {
        OR: [
          customerPhone ? { phone: customerPhone } : undefined,
          { ownerName: { contains: 'mobile admin smoke owner' } },
          { contractNo: { startsWith: 'SMOKE-' } }
        ].filter(Boolean)
      },
      select: {
        id: true,
        bindingId: true,
        vehicleId: true
      }
    })

    const applicationIds = applications.map((application) => application.id)
    const bindingIds = applications.map((application) => application.bindingId).filter(Boolean)
    const vehicleIds = applications.map((application) => application.vehicleId).filter(Boolean)

    const smokeBindings = await prisma.hostingVehicleBinding.findMany({
      where: {
        OR: [
          bindingIds.length ? { id: { in: bindingIds } } : undefined,
          { contractNo: { startsWith: 'SMOKE-' } },
          { plateNumber: SMOKE_PLATE },
          { vehicle: { licensePlate: SMOKE_PLATE } },
          testVehicleId ? { vehicleId: testVehicleId } : undefined
        ].filter(Boolean)
      },
      select: {
        id: true,
        vehicleId: true
      }
    })

    for (const binding of smokeBindings) {
      bindingIds.push(binding.id)
      if (binding.vehicleId) vehicleIds.push(binding.vehicleId)
    }

    const smokeVehicles = await prisma.vehicle.findMany({
      where: {
        OR: [{ id: { in: vehicleIds } }, { licensePlate: SMOKE_PLATE }, testVehicleId ? { id: testVehicleId } : undefined].filter(Boolean)
      },
      select: {
        id: true
      }
    })

    const uniqueApplicationIds = [...new Set(applicationIds)]
    const uniqueBindingIds = [...new Set(bindingIds)]
    const uniqueVehicleIds = [...new Set([...vehicleIds, ...smokeVehicles.map((vehicle) => vehicle.id)])]

    await prisma.$transaction(async (tx) => {
      if (uniqueApplicationIds.length) {
        const tasks = await tx.fulfillmentTask.findMany({
          where: { hostingOwnerCarApplicationId: { in: uniqueApplicationIds }, taskType: 'hosting_verify' },
          select: { id: true }
        })
        const taskId = { in: tasks.map(task => task.id) }
        await tx.vehicleAcceptanceSignature.deleteMany({ where: { acceptance: { taskId } } })
        await tx.vehicleAcceptanceRevision.deleteMany({ where: { acceptance: { taskId } } })
        await tx.vehicleAcceptance.deleteMany({ where: { taskId } })
        await tx.vehicleIntake.deleteMany({ where: { taskId, scene: 'hosting_owner', sourceId: { in: uniqueApplicationIds } } })
        await tx.hostingOwnerCarApplication.deleteMany({
          where: {
            id: { in: uniqueApplicationIds }
          }
        })
      }

      if (uniqueBindingIds.length) {
        await tx.hostingVehicleBinding.deleteMany({
          where: {
            id: { in: uniqueBindingIds }
          }
        })
      }

      if (uniqueVehicleIds.length) {
        await tx.vehicleLock.deleteMany({
          where: {
            vehicleId: { in: uniqueVehicleIds }
          }
        })
        await tx.vehicleFavorite.deleteMany({
          where: {
            vehicleId: { in: uniqueVehicleIds }
          }
        })
        await tx.vehicleOperationRecord.deleteMany({
          where: {
            vehicleId: { in: uniqueVehicleIds }
          }
        })
        await tx.vehicle.deleteMany({
          where: {
            id: { in: uniqueVehicleIds },
            OR: [
              { licensePlate: SMOKE_PLATE },
              ...(testVehicleId ? [{ id: testVehicleId, licensePlate: { startsWith: 'PW-OWNER-' } }] : [])
            ]
          }
        })
      }
    })

    return {
      applications: uniqueApplicationIds.length,
      bindings: uniqueBindingIds.length,
      vehicles: uniqueVehicleIds.length
    }
  } finally {
    await prisma.$disconnect()
  }
}

const isDirectRun = process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectRun) {
  const result = await cleanupOwnerCarTestArtifacts({
    customerPhone: process.argv[2]
  })
  console.log(JSON.stringify(result, null, 2))
}
