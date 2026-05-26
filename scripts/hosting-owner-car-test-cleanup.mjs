import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const SEED_APPLICATION_IDS = [
  'owner_car_seed_pending',
  'owner_car_seed_verify_pending',
  'owner_car_seed_verified'
]

function parseEnvFile(filePath) {
  const env = {}

  if (!fs.existsSync(filePath)) {
    return env
  }

  const source = fs.readFileSync(filePath, 'utf8')

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) {
      continue
    }

    const separatorIndex = line.indexOf('=')
    if (separatorIndex === -1) {
      continue
    }

    const key = line.slice(0, separatorIndex).trim()
    const value = line.slice(separatorIndex + 1).trim()
    env[key] = value
  }

  return env
}

async function createPrismaClient() {
  if (!process.env.DATABASE_URL) {
    const backendEnvPath = path.resolve(__dirname, '../backend/.env')
    const backendEnv = parseEnvFile(backendEnvPath)

    if (backendEnv.DATABASE_URL) {
      process.env.DATABASE_URL = backendEnv.DATABASE_URL
    }
  }

  const prismaModuleUrl = new URL('../backend/node_modules/@prisma/client/index.js', import.meta.url)
  const { PrismaClient } = await import(prismaModuleUrl.href)
  return new PrismaClient()
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export async function cleanupOwnerCarTestArtifacts(options = {}) {
  const customerPhone = options.customerPhone ?? '13800000000'
  const prisma = await createPrismaClient()

  try {
    const applications = await prisma.hostingOwnerCarApplication.findMany({
      where: {
        id: {
          notIn: SEED_APPLICATION_IDS
        },
        OR: [
          {
            ownerName: {
              startsWith: 'Playwright Owner '
            }
          },
          {
            ownerName: 'mobile admin smoke owner'
          },
          {
            ownerName: {
              startsWith: 'admin-console owner car '
            }
          },
          {
            contractNo: {
              startsWith: 'PW-CONTRACT-'
            }
          },
          {
            contractNo: {
              startsWith: 'ADMIN-SMOKE-'
            }
          },
          {
            contractNo: {
              startsWith: 'SMOKE-'
            }
          },
          {
            phone: customerPhone,
            reviewRemark: {
              contains: 'playwright'
            }
          },
          {
            phone: customerPhone,
            reviewRemark: {
              contains: 'mobile-admin smoke'
            }
          }
        ]
      },
      select: {
        id: true,
        vehicleId: true,
        bindingId: true
      }
    })

    const orphanVehicles = await prisma.vehicle.findMany({
      where: {
        OR: [
          {
            name: {
              startsWith: 'Playwright Owner RV '
            }
          },
          {
            name: {
              startsWith: 'Admin Console Owner RV '
            }
          },
          {
            vin: 'LFV3A24G9P3000001'
          },
          {
            vin: {
              startsWith: 'ADMINHOC'
            }
          },
          {
            licensePlate: 'ZJ-SMOKE-001'
          },
          {
            licensePlate: {
              startsWith: 'AC-HOC'
            }
          },
          {
            sourceType: 'owner_hosted',
            description: {
              contains: 'owner-car hosting application'
            }
          }
        ]
      },
      select: {
        id: true
      }
    })

    const applicationIds = applications.map((item) => item.id)
    const bindingIds = applications
      .map((item) => item.bindingId)
      .filter(isNonEmptyString)
    const vehicleIds = [...new Set([
      ...applications.map((item) => item.vehicleId).filter(isNonEmptyString),
      ...orphanVehicles.map((item) => item.id).filter(isNonEmptyString)
    ])]

    if (applicationIds.length === 0 && bindingIds.length === 0 && vehicleIds.length === 0) {
      return {
        applications: 0,
        bindings: 0,
        vehicles: 0
      }
    }

    await prisma.$transaction(async (tx) => {
      if (applicationIds.length > 0) {
        await tx.hostingOwnerCarApplication.deleteMany({
          where: {
            id: {
              in: applicationIds
            }
          }
        })
      }

      if (vehicleIds.length > 0) {
        await tx.hostingSelfUseRequest.deleteMany({
          where: {
            vehicleId: {
              in: vehicleIds
            }
          }
        })
      }

      if (bindingIds.length > 0 || vehicleIds.length > 0) {
        await tx.hostingVehicleBinding.deleteMany({
          where: {
            OR: [
              ...(bindingIds.length > 0
                ? [
                    {
                      id: {
                        in: bindingIds
                      }
                    }
                  ]
                : []),
              ...(vehicleIds.length > 0
                ? [
                    {
                      vehicleId: {
                        in: vehicleIds
                      }
                    }
                  ]
                : [])
            ]
          }
        })
      }

      if (vehicleIds.length > 0) {
        await tx.vehicle.deleteMany({
          where: {
            id: {
              in: vehicleIds
            }
          }
        })
      }
    })

    return {
      applications: applicationIds.length,
      bindings: bindingIds.length,
      vehicles: vehicleIds.length
    }
  } finally {
    await prisma.$disconnect()
  }
}
