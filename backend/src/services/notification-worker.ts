import type { FastifyInstance } from 'fastify'
import { runNotificationDeliveryCycle } from './notification-service.js'

/**
 * Polls persisted notification messages. The queue is deliberately backed by
 * NotificationMessage.metadata/status so delivery intent survives a process
 * restart without adding a second, competing notification table.
 */
export function startNotificationWorker(app: FastifyInstance, intervalMs = 5000) {
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    try {
      await runNotificationDeliveryCycle(app.prisma)
    } catch (error) {
      app.log.warn({ err: error }, '通知投递周期执行失败，将在下一周期重试')
    } finally {
      busy = false
    }
  }
  const timer = setInterval(() => { void run() }, intervalMs)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
  void run()
  return timer
}
