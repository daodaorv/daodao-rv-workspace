import type { FastifyInstance, FastifyRequest } from 'fastify'
import { channelDiffManage } from '../../services/system-role-service.js'
import { ensureAdminActionPermission, ensurePlatformStaffPermission } from '../admin-helpers.js'

export const reconciliationHistoryActions = [channelDiffManage, 'finance.reconciliation.export'] as const

export async function requireFinanceAccess(
  app: FastifyInstance,
  request: FastifyRequest,
  mobile: boolean,
  action: string | readonly string[]
) {
  // 管理端已由动作钩子记录拒绝，员工端仅为渠道差异写入复用同一检查。
  if (mobile && action === channelDiffManage) await ensureAdminActionPermission(app, request, action)
  return ensurePlatformStaffPermission(app, request, action)
}
