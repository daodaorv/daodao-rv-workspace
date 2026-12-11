import { getConfig } from './config.js'
import { buildApp } from './app.js'
import { prisma } from './lib/prisma.js'
import { verifyMySqlDatabase } from './lib/mysql-database-readiness.js'
import { startContractWorker } from './services/electronic-contract-worker.js'
import { startMallReservationWorker } from './services/mall-reservation-worker.js'
import { startNotificationWorker } from './services/notification-worker.js'
import { startMapKeyWorker } from './services/map-key-worker.js'
import { startHolidayCalendarWorker } from './services/holiday-calendar-worker.js'
import { startOrderTimeoutWorker } from './services/order-timeout-worker.js'
import { startOnlinePaymentReconciliationWorker } from './services/online-payment-reconciliation-worker.js'
import { startMediaUploadSessionCleanupWorker } from './services/media-upload-session-worker.js'
import { startMediaPromotionWorker } from './services/media-promotion-worker.js'
import { startHandoffScheduleWorker } from './services/handoff-schedule-worker.js'

const config = getConfig()
await verifyMySqlDatabase(prisma, config.databaseUrl)
const app = await buildApp(config)
const isTest = config.nodeEnv === 'test'
if (!isTest) {
  startContractWorker(app)
  startMallReservationWorker(app)
  startNotificationWorker(app)
  startMapKeyWorker(app)
  startHolidayCalendarWorker(app)
  startOrderTimeoutWorker(app)
  startOnlinePaymentReconciliationWorker(app)
  startMediaUploadSessionCleanupWorker(app)
  startMediaPromotionWorker(app)
  if (process.env.HANDOFF_SERVICES_ENABLED === 'true') startHandoffScheduleWorker(app)
}

try {
  await app.listen({ host: isTest ? '127.0.0.1' : '0.0.0.0', port: config.port })
} catch (error) {
  app.log.error(error)
  process.exit(1)
}
