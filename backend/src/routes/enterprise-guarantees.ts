import type { FastifyInstance } from 'fastify'
import { success } from '../lib/response.js'
import { verifyPaymentPassword } from '../services/payment-password-service.js'
import {
  createPools,
  initializePools,
  mutatePool,
  ownerPayment,
  pcSchemas,
  revoke
} from '../services/enterprise-guarantees.js'
import { ensurePcAdminUser, ensurePlatformStaffPermission } from './admin-helpers.js'

const path = '/v1/enterprise-guarantees/:id/'
type Params = { Params: { id: string } }
export function registerOwnerGuarantees(app: FastifyInstance) {
  for (const action of ['pay-wallet', 'authorize'] as const) {
    app.post<Params>(path + action, { preHandler: app.authenticate }, async (request) => {
      const { paymentPassword, ...body } = ownerPayment.parse(request.body)
      await verifyPaymentPassword(app.prisma, request.user.sub, paymentPassword)
      return success(
        await mutatePool(
          app.prisma,
          { id: request.user.sub },
          request.params.id,
          action === 'pay-wallet' ? 'self' : action,
          body
        )
      )
    })
  }
  app.post<Params>(path + 'revoke', { preHandler: app.authenticate }, async (request) =>
    success(
      await mutatePool(
        app.prisma,
        { id: request.user.sub },
        request.params.id,
        'revoke',
        revoke.parse(request.body)
      )
    )
  )
}

export function registerPcGuarantees(app: FastifyInstance) {
  app.post<Params>(
    '/v1/enterprise-master-orders/:id/guarantees',
    { preHandler: app.authenticate },
    async (request) => {
      ensurePcAdminUser(request)
      await ensurePlatformStaffPermission(app, request, 'enterprise.guarantees.create')
      return success(
        await initializePools(
          app.prisma,
          { id: request.user.sub },
          request.params.id,
          createPools.parse(request.body)
        )
      )
    }
  )
  for (const action of Object.keys(pcSchemas) as Array<keyof typeof pcSchemas>) {
    app.post<Params>(path + action, { preHandler: app.authenticate }, async (request) => {
      ensurePcAdminUser(request)
      return success(
        await mutatePool(
          app.prisma,
          { id: request.user.sub, sessionId: request.user.sessionId },
          request.params.id,
          action,
          pcSchemas[action].parse(request.body)
        )
      )
    })
  }
}
