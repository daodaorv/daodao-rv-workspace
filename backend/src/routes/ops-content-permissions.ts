import type { FastifyInstance, FastifyRequest } from 'fastify'
import { createHttpError } from './admin-helpers.js'
import { normalizeRoleValues, resolveRolePermissions } from '../services/system-role-service.js'

export async function authorizeOpsContent(app: FastifyInstance, request: FastifyRequest, action: string) {
  if (request.user.userType !== 'mobile_admin') throw createHttpError(403, '请使用员工账号')
  const staff = await app.prisma.account.findFirst({
    where: { id: request.user.sub, userType: 'mobile_admin', status: 'active' },
    select: { roles: true }
  })
  const roles = normalizeRoleValues(staff?.roles)
  if (
    !roles.some((role) => role.code === 'pc_admin') ||
    !(await resolveRolePermissions(app.prisma, roles)).includes(action)
  )
    throw createHttpError(403, '无平台内容管理权限')
}
