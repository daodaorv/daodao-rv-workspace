import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHttpError, ensurePcAdminUser } from '../admin-helpers.js'
import { normalizeRoleValues, resolveRolePermissions } from '../../services/system-role-service.js'
export async function requireFinanceAccess(
  app: FastifyInstance,
  request: FastifyRequest,
  mobile: boolean,
  action: string
) {
  if (!mobile) return ensurePcAdminUser(request)
  if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
  const account = await app.prisma.account.findFirst({
    where: { id: request.user.sub, status: 'active', userType: 'mobile_admin' },
    select: { roles: true, adminStoreId: true }
  })
  const roles = normalizeRoleValues(account?.roles)
  if (
    !account ||
    account.adminStoreId ||
    roles.some((r) => r.code === 'store_operator') ||
    !(await resolveRolePermissions(app.prisma, roles)).includes(action)
  )
    throw createHttpError(403, '当前员工没有该平台财务权限')
}
