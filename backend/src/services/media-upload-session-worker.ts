import type { FastifyInstance } from 'fastify'
import { cleanupExpiredMediaUploadSessions, createOssAssetMover } from './media-asset-service.js'

/**
 * Removes expired upload-session objects only after checking that no business
 * reference points at them. A failed object or database deletion remains in
 * the returned failure list and is retried on the next cycle.
 */
export async function runMediaUploadSessionCleanup(app: FastifyInstance, options?: { now?: Date; dryRun?: boolean; limit?: number }) {
  const storage = options?.dryRun
    ? { delete: async (_key: string) => undefined }
    : await createOssAssetMover(app.prisma)
  return cleanupExpiredMediaUploadSessions(app.prisma, { ...options, storage })
}

export function startMediaUploadSessionCleanupWorker(app: FastifyInstance, intervalMs = 60_000) {
  let busy = false
  const run = async () => {
    if (busy) return
    busy = true
    try {
      const result = await runMediaUploadSessionCleanup(app)
      if (result.retryable > 0) app.log.warn({ count: result.retryable }, '媒体上传会话过期清理存在可重试失败，将在下一周期重试')
    } catch (error) {
      app.log.warn({ err: error }, '媒体上传会话过期清理未完成，将在下一周期重试')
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
