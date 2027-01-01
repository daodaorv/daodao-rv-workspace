import type { FastifyInstance } from 'fastify'
import { checkUnhealthyMapKeys } from './map-key-pool.js'

export function startMapKeyWorker(app: FastifyInstance) {
  const timer = setInterval(() => { void checkUnhealthyMapKeys(app.prisma).catch(() => app.log.error('地图 Key 健康检查失败')) }, 60_000)
  timer.unref()
  return timer
}
