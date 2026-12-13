import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHttpError, getAdminAuthorizationContext } from './admin-helpers.js'
import { resolveAdminActionCode } from './admin-action-permissions.js'

export async function getMallOfficeScope(app: FastifyInstance, request: FastifyRequest, action?: string) {
  const needed = action ?? resolveAdminActionCode(request.method, request.url.replace(/^\/api\/(?:ops|admin)/, ''), request.body)
  if (!needed) throw createHttpError(403, '当前操作缺少商城权限配置')
  const { dataScope: scope } = await getAdminAuthorizationContext(app, request, needed)
  if (scope.type === 'store' && (needed.startsWith('mall.consignments.') || needed.startsWith('mall.settlements.'))) throw createHttpError(403, '寄售委托与结算由平台办理')
  return scope
}
