import type { FastifyInstance } from 'fastify'
import { success } from '../lib/response.js'
import { getAdminAuthorizationContext, ensurePlatformStaffPermission } from './admin-helpers.js'
import { junziqianConfigFromEnv, probeJunziqian } from '../services/junziqian-client.js'

/** No create/sign/callback endpoint until durable contract workflow is enabled. */
export async function registerJunziqianReadinessRoutes(app: FastifyInstance, mobile = false) {
  let running = false
  let lastResult: unknown = null
  let checkedAt = 0
  app.post('/v1/system/settings/contract/junziqian-check', { preHandler: [app.authenticate] }, async request => {
    if (mobile) await ensurePlatformStaffPermission(app, request, 'system.settings.manage')
    else await getAdminAuthorizationContext(app, request, 'system.settings.manage')
    if (lastResult && Date.now() - checkedAt < 30_000) return success(lastResult)
    if (running) return success({ connectivity: 'unchecked', organization: 'unchecked', signingEnabled: false, errorCode: 'CHECK_IN_PROGRESS' })
    running = true
    try {
      const result = await probeJunziqian(junziqianConfigFromEnv(), process.env.JUNZIQIAN_ORGANIZATION_EMAIL?.trim() || '')
      checkedAt = Date.now()
      lastResult = { ...result, environment: 'sandbox', checkedAt: new Date(checkedAt).toISOString() }
      return success(lastResult)
    } catch {
      return success({ connectivity: 'unchecked', organization: 'unchecked', signingEnabled: false, errorCode: 'MISSING_OR_INVALID_CONFIGURATION', environment: 'sandbox' })
    } finally { running = false }
  })
}
