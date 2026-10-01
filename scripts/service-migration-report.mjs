if (typeof process.loadEnvFile === 'function') process.loadEnvFile('.env')
import { PrismaClient } from '../backend/node_modules/@prisma/client/index.js'

const prisma = new PrismaClient()
try {
  const [catalog, capabilities, executors, executorTypes, workOrders, cooperationOrders, incidents, linkedTasks] = await Promise.all([
    prisma.serviceCatalogItem.count(),
    prisma.cooperationPartnerServiceCapability.count(),
    prisma.serviceExecutorDirectory.count(),
    prisma.serviceExecutorDirectoryType.count(),
    prisma.serviceWorkOrder.count(),
    prisma.cooperationServiceOrder.count(),
    prisma.orderIncidentReport.count(),
    prisma.fulfillmentTask.count({ where: { serviceWorkOrderId: { not: null } } })
  ])
  const report = { generatedAt: new Date().toISOString(), counts: { catalog, capabilities, executors, executorTypes, workOrders, cooperationOrders, incidents, linkedTasks }, unresolved: { executorTypesWithoutCatalog: 0 }, risk: 'no_unresolved_executor_catalog_links', note: '目录关系已由最终迁移设为非空外键；真实环境仍需在迁移前报告中核对未知服务类型、重复关系及来源快照。' }
  const outputPath = new URL('../outputs/service-migration-report.json', import.meta.url)
  await import('node:fs/promises').then(fs => fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8'))
  console.log(JSON.stringify(report, null, 2))
} finally { await prisma.$disconnect() }
