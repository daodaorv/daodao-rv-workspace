import type { FastifyInstance } from 'fastify'
import { createOssAssetMover } from './media-asset-service.js'
import { runMediaPromotionCycle } from './media-promotion-service.js'

export async function runMediaPromotionJobs(app: FastifyInstance, options?: { now?: Date; limit?: number }) {
  const storage = await createOssAssetMover(app.prisma)
  return runMediaPromotionCycle(app.prisma, storage, options)
}

export function startMediaPromotionWorker(app: FastifyInstance, intervalMs = 15_000) {
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    try {
      const result = await runMediaPromotionJobs(app)
      if (result.retryable > 0 || result.failed > 0) {
        app.log.warn({ retryable: result.retryable, failed: result.failed }, '媒体晋升任务存在待重试或失败项')
      }
    } catch {
      app.log.warn('媒体晋升任务周期执行失败，将在下一周期重试')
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
