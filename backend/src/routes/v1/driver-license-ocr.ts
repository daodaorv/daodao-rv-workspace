import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { recognizeDriverLicense } from '../../services/driver-license-ocr.js'
import { success } from '../../lib/response.js'

const inputSchema = z.object({ frontAssetId: z.string().min(1), backAssetId: z.string().min(1) }).strict()

export async function registerDriverLicenseOcrRoutes(app: FastifyInstance) {
  const cleanup = setInterval(() => {
    void app.prisma.driverLicenseOcrSession.deleteMany({ where: { expiresAt: { lt: new Date() } } }).catch(() => {
      app.log.warn('驾驶证 OCR 临时资料清理失败')
    })
  }, 15 * 60 * 1000)
  cleanup.unref()
  app.addHook('onClose', async () => clearInterval(cleanup))
  app.post('/v1/driver-license/ocr', { preHandler: [app.authenticate], config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async request => {
    const input = inputSchema.parse(request.body)
    return success(await recognizeDriverLicense(app.prisma, request.user.sub, input.frontAssetId, input.backAssetId))
  })
}
