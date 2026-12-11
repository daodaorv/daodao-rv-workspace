import { scanHandoffAccruals } from './handoff-finance.js'
import { recoverMissingPlatformPlans } from './handoff-plan-recovery.js'
import type { FastifyInstance } from 'fastify'
import { notifyHandoffStore } from './handoff-store-notification.js'

export async function activateDueHandoffLines(db: FastifyInstance['prisma'], now = new Date()) {
  const due = await db.handoffServiceLine.findMany({
    where: { status: 'scheduled', dueAt: { lte: now } },
    orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: 100,
    select: { id: true, storeId: true, version: true, serviceOrderId: true, revision: { select: { name: true } } }
  })
  let count = 0
  for (const line of due) {
    count += await db.$transaction(async tx => {
      const updated = await tx.handoffServiceLine.updateMany({
        where: { id: line.id, storeId: line.storeId, version: line.version, status: 'scheduled', dueAt: { lte: now } },
        data: { status: 'pending', version: { increment: 1 } }
      })
      if (!updated.count) return 0
      await notifyHandoffStore(tx, line.storeId, {
        type: 'handoff_service_due', title: '取还车服务待办理', content: line.revision.name + '已进入本店待办。', sentAt: now,
        metadata: { orderId: line.serviceOrderId, lineId: line.id, storeId: line.storeId }
      })
      return updated.count
    })
  }
  return { count }
}

export async function reconcileReturnStores(db: FastifyInstance['prisma'], after?: string) {
  const openReturn = {status: {in: ['scheduled', 'pending']}, revision: {trigger: 'return'}}
  const orders = await db.handoffServiceOrder.findMany({
    where: {id: {gt: after}, source: 'platform', lines: {some: openReturn}},
    select: {id: true, platformOrder: {select: {returnStoreId: true}}, lines: {where: openReturn, select: {id:true, storeId:true, version:true}}},
    orderBy: {id: 'asc'}, take: 100
  })
  for (const order of orders) {
    const destination = order.platformOrder?.returnStoreId
    if (!destination) continue
    const moved = order.lines.filter(line => line.storeId !== destination)
    if (!moved.length) continue
    await db.$transaction(async tx => {
      const oldStores = new Set<string>()
      for (const line of moved) {
        const result = await tx.handoffServiceLine.updateMany({
          where: {id:line.id, version:line.version, ...openReturn, serviceOrder:{platformOrder:{returnStoreId:destination}}},
          data: {storeId:destination, version:{increment:1}}
        })
        if (result.count) oldStores.add(line.storeId)
      }
      if (!oldStores.size) return
      for (const storeId of [...oldStores, destination]) await notifyHandoffStore(tx, storeId, {
        type:'handoff_return_store_changed', title:'还车门店已调整', sentAt:new Date(),
        content:storeId === destination ? '收车任务已转入本店，请查看服务单。' : '收车任务已转出本店。',
        metadata:{orderId:order.id, storeId}
      })
    })
  }
  return orders.length === 100 ? orders[orders.length-1].id : undefined
}

export function startHandoffScheduleWorker(app: FastifyInstance) {
  let after: string | undefined
  let storeCursor: string | undefined
  let recoveryCursor: string | undefined
  let running = false
  async function tick() {
    if (running) return
    running = true
    try {
      const recovery = await recoverMissingPlatformPlans(app.prisma, recoveryCursor)
      recoveryCursor = recovery.after
      if (recovery.failures.length) app.log.warn({orderIds:recovery.failures}, '平台订单服务计划补派失败，将重试')
      storeCursor = await reconcileReturnStores(app.prisma, storeCursor)
      await activateDueHandoffLines(app.prisma)
      const batch = await scanHandoffAccruals(app.prisma, after)
      after = batch.after
      if (batch.failures.length) app.log.warn({failures:batch.failures}, '取还车服务记账有待重试记录')
    } catch (error) {
      app.log.warn({ err: error }, '取还车服务到期待办更新失败，将在下一周期重试')
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => { void tick() }, 30_000)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
  void tick()
}
