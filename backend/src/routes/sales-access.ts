import type { Prisma } from '@prisma/client'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { BusinessHttpError } from '../lib/http-error.js'
import { salesReadPermissions } from '../services/system-role-service.js'
import { createPermissionDeniedAuditLog, ensurePlatformStaffPermission } from './admin-helpers.js'

async function deny(app: FastifyInstance, request: FastifyRequest, actionCode: string, error: BusinessHttpError, orderId?: string): Promise<never> {
  await createPermissionDeniedAuditLog(app, request, {
    reason: error.message, targetType: orderId ? 'sales_transaction_order' : 'admin_action', targetId: orderId ?? actionCode,
    metadata: { actionCode, method: request.method, path: request.url.split('?')[0], errorCode: error.errorCode ?? null }
  })
  throw error
}

export async function ensureSalesAccess(app: FastifyInstance, request: FastifyRequest, actionCode: string) {
  try {
    await ensurePlatformStaffPermission(app, request, actionCode === 'sales_orders.view' ? salesReadPermissions : actionCode)
  } catch (error) {
    if (!(error instanceof BusinessHttpError) || error.statusCode !== 403) throw error
    await deny(app, request, actionCode, new BusinessHttpError(403, error.message, 'SALES_ORDER_PERMISSION_DENIED'))
  }
}

class SalesConflict extends BusinessHttpError {
  constructor(readonly orderId: string, readonly actionCode: string, message: string, code: string) {
    super(403, message, code)
  }
}

// 先释放订单行锁和事务连接，再记录拒绝，避免审计随业务回滚或等待同一连接池。
export function auditSalesConflict(app: FastifyInstance, request: FastifyRequest, error: unknown): Promise<never> {
  if (!(error instanceof SalesConflict)) throw error
  return deny(app, request, error.actionCode, error, error.orderId)
}

export async function ensureIndependentOperator(tx: Prisma.TransactionClient, request: FastifyRequest,
  order: { id: string; createdById: string }, actionCode: string) {
  const actorId = request.user.sub
  const refund = actionCode === 'sales_orders.refund'
  const involved = order.createdById === actorId || await tx.adminAuditLog.findFirst({
    where: { actorId, targetType: 'sales_transaction_order', targetId: order.id, action: { in: [
      'sales_order.create', 'sales_order.status.change', 'sales_order.vehicle.reserve', 'sales_order.vehicle.release',
      'sales_order.preorder.vehicle.link', 'sales_order.transfer_evidence.upload', 'sales_order.transfer_evidence.record', 'sales_order.delivery.record'
    ] } }, select: { id: true }
  }) || await tx.salesTransactionFinancialEvent.findFirst({
    where: { orderId: order.id, createdById: actorId, eventType: { in: ['delivery', 'transfer_evidence'] } }, select: { id: true }
  }) || await tx.fileAssetReference.findFirst({
    where: { ownerType: 'sales_transaction_order', ownerId: order.id, field: 'transferEvidence', asset: { uploadedBy: actorId } }, select: { id: true }
  })
  if (involved) throw new SalesConflict(order.id, actionCode, '建单人或销售履约经办人不能办理本单收款、退款或完结', 'SALES_ORDER_OPERATOR_CONFLICT')
  if (refund && await tx.salesTransactionFinancialEvent.findFirst({ where: { orderId: order.id, createdById: actorId, eventType: 'payment' }, select: { id: true } })) {
    throw new SalesConflict(order.id, actionCode, '收款人不能办理本单退款', 'SALES_ORDER_SELF_REFUND')
  }
}
