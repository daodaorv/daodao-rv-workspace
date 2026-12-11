import type { Prisma } from '@prisma/client'
import { staffScopeRoles } from './staff-scope-roles.js'
import { resolveRolePermissions } from './system-role-service.js'

export async function notifyNewPendingLines(tx: Prisma.TransactionClient, orderId: string) {
  const lines = await tx.handoffServiceLine.findMany({where:{serviceOrderId:orderId,status:'pending'},select:{id:true,storeId:true,revision:{select:{name:true}}}})
  for (const line of lines) await notifyHandoffStore(tx, line.storeId, {
    type:'handoff_service_due', title:'取还车服务待办理', content:`${line.revision.name}已进入本店待办。`, sentAt:new Date(),
    metadata:{orderId,lineId:line.id,storeId:line.storeId}
  })
}

export async function notifyHandoffStore(tx: Prisma.TransactionClient, storeId: string, message: {
  type: string; title: string; content: string; sentAt: Date; metadata: Prisma.InputJsonObject
}) {
  const staff = await tx.account.findMany({
    where: { userType: 'staff', status: 'active', staffStores: { some: { storeId: storeId } } },
    select: { id: true, roles: true, usesScopedRoleGrants: true, staffScope: true }
  })
  const recipients = []
  for (const employee of staff) {
    if (!employee.usesScopedRoleGrants && employee.staffScope !== 'store') continue
    const roles = await staffScopeRoles(tx, employee.id, employee, 'store', storeId)
    if ((await resolveRolePermissions(tx, roles, 'store')).includes('handoff.orders.execute')) recipients.push(employee.id)
  }
  if (recipients.length) await tx.notificationMessage.createMany({ data: recipients.map(recipientAccountId => ({
    recipientAccountId, storeId: storeId, type: message.type, title: message.title,
    content: message.content, sentAt: message.sentAt,
    metadata: message.metadata
  })) })
}
