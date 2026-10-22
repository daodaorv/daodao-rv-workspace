import { getConfig } from './config.js'
import { buildApp } from './app.js'
import { prisma } from './lib/prisma.js'
import { verifyMySqlDatabase } from './lib/mysql-database-readiness.js'
import { startContractWorker } from './services/electronic-contract-worker.js'
import { startMallReservationWorker } from './services/mall-reservation-worker.js'
import { startNotificationWorker } from './services/notification-worker.js'
import { startOrderTimeoutWorker } from './services/order-timeout-worker.js'
import { startMediaUploadSessionCleanupWorker } from './services/media-upload-session-worker.js'
import { startMediaPromotionWorker } from './services/media-promotion-worker.js'

const config = getConfig()
await verifyMySqlDatabase(prisma, config.databaseUrl)
const app = await buildApp(config)
startContractWorker(app)
startMallReservationWorker(app)
startNotificationWorker(app)
startOrderTimeoutWorker(app)
startMediaUploadSessionCleanupWorker(app)
startMediaPromotionWorker(app)

try {
  await app.listen({ host: '0.0.0.0', port: config.port })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
