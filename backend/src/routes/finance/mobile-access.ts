import type { FastifyInstance, FastifyRequest } from 'fastify'
import { ensurePlatformStaffPermission } from '../admin-helpers.js'
export async function requireFinanceAccess(
  app: FastifyInstance,
  request: FastifyRequest,
  _mobile: boolean,
  action: string
) {
  return ensurePlatformStaffPermission(app, request, action)
}
