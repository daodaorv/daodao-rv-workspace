import type { Prisma } from '@prisma/client'
import { resolveRolePermissions } from './system-role-service.js'

export async function notifyRentalTaskCreated(tx: Prisma.TransactionClient, task: { id: string; orderId: string; taskType: 'pickup' | 'return' }) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: task.orderId }, select: { orderNo: true, pickupStoreId: true, returnStoreId: true } })
  const pickup = task.taskType === 'pickup'
  const storeId = pickup ? order.pickupStoreId : order.returnStoreId
  const staff = await tx.account.findMany({
    where: { userType: 'staff', status: 'active', staffScope: 'store', staffStores: { some: { storeId } } },
    select: { id: true, roles: true }
  })
  const recipients: string[] = []
  for (const employee of staff) {
    if ((await resolveRolePermissions(tx, employee.roles)).includes('rental.handoff.operate')) recipients.push(employee.id)
  }
  const action = pickup ? '取车' : '还车'
  const metadata = { orderId: task.orderId, taskId: task.id, storeId, taskType: task.taskType }
  if (!recipients.length) {
    const coordinators = await tx.account.findMany({ where: { userType: 'staff', status: 'active', staffScope: 'headquarters' }, select: { id: true, roles: true } })
    for (const coordinator of coordinators) {
      if ((await resolveRolePermissions(tx, coordinator.roles)).includes('fulfillment.dispatch')) recipients.push(coordinator.id)
    }
    if (recipients.length) await tx.notificationMessage.createMany({ data: recipients.map(recipientAccountId => ({ recipientAccountId, type: 'rental_task_needs_staff', title: '门店缺少可办理员工', content: `订单 ${order.orderNo} 的${action}任务需要安排门店人员。`, metadata, sentAt: new Date() })) })
    return
  }
  await tx.notificationMessage.createMany({ data: recipients.map(recipientAccountId => ({ recipientAccountId, storeId, type: 'rental_task_created', title: `新增${action}任务`, content: `订单 ${order.orderNo} 已进入本店${action}待办。`, metadata, sentAt: new Date() })) })
}
