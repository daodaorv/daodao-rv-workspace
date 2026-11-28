import type { FastifyInstance } from 'fastify'
import { syncContract } from './electronic-contract-service.js'

export function startContractWorker(app: FastifyInstance) {
  let busy = false
  const timer = setInterval(async () => {
    if (busy || !process.env.JUNZIQIAN_APP_KEY) return
    busy = true
    try {
      // A process can die between sending and recording the result: never silently retry it.
      await app.prisma.electronicContract.updateMany({ where: { status: 'sending', updatedAt: { lt: new Date(Date.now() - 180000) } },
        data: { status: 'uncertain', errorCode: 'SEND_REQUIRES_RECONCILIATION' } })
      const pending = await app.prisma.electronicContract.findMany({ where: { applyNo: { not: null }, OR: [
        { status: { in: ['pending', 'signed'] } }, { status: { in: ['preserved', 'superseded'] }, archiveStatus: { not: 'archived' } },
        { events: { some: { processed: false } } }
      ] }, take: 5, orderBy: { updatedAt: 'asc' } })
      for (const record of pending) {
        try { await syncContract(app.prisma, record.id) } catch { /* Persisted record will be retried next tick. */ }
      }
    } catch { app.log.warn('电子合同同步未完成，请检查数据库和供应商配置') }
    finally { busy = false }
  }, 30000)
  timer.unref()
  app.addHook('onClose', async () => { clearInterval(timer) })
}
