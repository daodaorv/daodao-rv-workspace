import type { FastifyInstance } from 'fastify'
import { z } from "zod";
import { success } from "../../lib/response.js";
import { retryChannelCallbackJob } from "../../services/channel-callback-job-service.js";
import { centsToYuan, ensurePcAdminUser } from ".././admin-helpers.js";

const channelCallbackJobParamsSchema = z.object({
  id: z.string().trim().min(1)
})

export function registerFinancePostV1FinanceChannelCallbackJobsByIdRetryRoute(app: FastifyInstance) {


  app.post('/v1/finance/channel-callback-jobs/:id/retry', { preHandler: [app.authenticate] }, async (request) => {
    ensurePcAdminUser(request)
    const { id } = channelCallbackJobParamsSchema.parse(request.params)
    const result = await retryChannelCallbackJob(app.prisma, {
      jobId: id,
      operatorId: request.user.sub
    })

    return success({
      id: result.settlement.id,
      status: result.settlement.status,
      paidAmount: result.settlement.paidAmount === null ? null : centsToYuan(result.settlement.paidAmount),
      paymentReferenceNo: result.settlement.paymentReferenceNo ?? '',
      channelCallback: {
        jobId: result.job.id,
        processingStatus: result.job.processingStatus,
        signatureStatus: result.job.signatureStatus,
        idempotentReplay: result.idempotentReplay
      }
    })
  })
}
