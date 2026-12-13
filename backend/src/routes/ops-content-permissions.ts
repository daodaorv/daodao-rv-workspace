import type { FastifyInstance, FastifyRequest } from 'fastify'
import { ensurePlatformStaffPermission } from './admin-helpers.js'

export function authorizeOpsContent(app: FastifyInstance, request: FastifyRequest, action: string) {
  return ensurePlatformStaffPermission(app, request, action)
}
