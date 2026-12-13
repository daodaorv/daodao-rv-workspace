import { Prisma, type PrismaClient, type MapKey } from '@prisma/client'
import { resolveRolePermissions } from './system-role-service.js'

export type MapErrorType = 'invalid' | 'permission' | 'rate_limit' | 'network' | 'upstream'
type Db = PrismaClient

export function classifyMapError(status: number | undefined, message: string | undefined, network = false): MapErrorType {
  if (network) return 'network'
  const value = `${status ?? ''} ${message ?? ''}`.toLowerCase()
  if (/频率|限流|并发|上限|qps|rate|too many/.test(value)) return 'rate_limit'
  if (/配额|额度|超量|quota|daily/.test(value)) return 'rate_limit'
  if (/无效|不存在|invalid key|key error/.test(value)) return 'invalid'
  if (/权限|未授权|白名单|授权|permission|unauthorized/.test(value)) return 'permission'
  return 'upstream'
}

export function shuffleMapKeys<T>(values: T[], random = Math.random): T[] {
  const result = [...values]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1))
    ;[result[index], result[other]] = [result[other]!, result[index]!]
  }
  return result
}

export async function healthyMapKeys(db: Pick<PrismaClient, 'mapKey'>) {
  return shuffleMapKeys(await db.mapKey.findMany({ where: { enabled: true, status: 'healthy' } }))
}

export function maskedMapKey(row: Pick<MapKey, 'key'>) {
  return `****${row.key.slice(-4)}`
}

async function notifyMapAdmins(db: Db, title: string, content: string, metadata: Record<string, string>) {
  const admins = await db.account.findMany({ where: { userType: 'staff', staffScope: 'headquarters', status: 'active' }, select: { id: true, roles: true } })
  for (const admin of admins) {
    const permissions = await resolveRolePermissions(db, admin.roles)
    if (!permissions.includes('system.settings.manage')) continue
    await db.notificationMessage.create({ data: {
      recipientAccountId: admin.id, type: 'map_key_alert', channel: 'in_app',
      title, content, status: 'sent', sentAt: new Date(), metadata
    } })
  }
}

export async function recordMapKeySuccess(db: Db, id: string, checked = false) {
  await db.mapKey.updateMany({ where: { id, enabled: true, ...(checked ? {} : { status: 'healthy' }) }, data: {
    status: 'healthy', consecutiveFailures: 0, errorType: null,
    notifiedErrorType: null, ...(checked ? { lastCheckedAt: new Date() } : {})
  } })
}

export async function recordMapKeyFailure(db: Db, id: string, errorType: MapErrorType, checked = false) {
  const outcome = await db.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`SELECT id FROM MapKey WHERE id = ${id} FOR UPDATE`)
    const row = await tx.mapKey.findUnique({ where: { id } })
    if (!row) return null
    const count = row.consecutiveFailures + 1
    const unhealthy = count >= 5 || checked
    const notifyError = (errorType === 'invalid' || errorType === 'permission' || errorType === 'rate_limit') && row.notifiedErrorType !== errorType
    await tx.mapKey.update({ where: { id }, data: {
      consecutiveFailures: count, status: unhealthy ? 'unhealthy' : row.status,
      errorType, lastErrorAt: new Date(), ...(checked ? { lastCheckedAt: new Date() } : {}),
      ...(notifyError ? { notifiedErrorType: errorType } : {})
    } })
    const allUnhealthy = unhealthy && (row.status !== 'unhealthy' || (checked && count === 1)) && await tx.mapKey.count({ where: { enabled: true, status: 'healthy' } }) === 0
    return { name: row.name, notifyError, allUnhealthy }
  })
  if (!outcome) return
  if (outcome.notifyError) await notifyMapAdmins(db, '腾讯地图 Key 异常', `${outcome.name} 出现${errorType === 'rate_limit' ? '调用受限' : '凭证或权限错误'}，请检查腾讯地图配置。`, { keyId: id, errorType })
  if (outcome.allUnhealthy) await notifyMapAdmins(db, '腾讯地图全部 Key 不可用', '地图服务当前无可用 Key，请检查地图服务配置。', { keyId: id, errorType: 'all_unhealthy' })
}

export async function tryTencentMapKeys<T>(db: Db, operation: (key: string) => Promise<T>) {
  const keys = await healthyMapKeys(db)
  if (keys.length === 0) throw new Error('地图服务暂不可用')
  for (const row of keys) {
    try {
      const value = await operation(row.key)
      await recordMapKeySuccess(db, row.id)
      return value
    } catch (error) {
      const category = error instanceof MapUpstreamError ? error.type : 'network'
      await recordMapKeyFailure(db, row.id, category)
    }
  }
  throw new Error('地图服务暂不可用')
}

export class MapUpstreamError extends Error {
  constructor(public readonly type: MapErrorType, message = '腾讯地图服务异常') { super(message) }
}

export async function testMapKey(db: Db, row: Pick<MapKey, 'id' | 'key'>, fetcher: typeof fetch = fetch) {
  try {
    const url = new URL('https://apis.map.qq.com/ws/geocoder/v1/')
    url.searchParams.set('key', row.key)
    url.searchParams.set('address', '北京市天安门')
    const response = await fetcher(url, { signal: AbortSignal.timeout(10000) })
    const payload = await response.json() as { status?: number; message?: string }
    if (!response.ok || payload.status !== 0) throw new MapUpstreamError(classifyMapError(payload.status, payload.message), payload.message)
    await recordMapKeySuccess(db, row.id, true)
    return true
  } catch (error) {
    await recordMapKeyFailure(db, row.id, error instanceof MapUpstreamError ? error.type : 'network', true)
    return false
  }
}

export async function checkUnhealthyMapKeys(db: Db, fetcher: typeof fetch = fetch, now = new Date()) {
  const cutoff = new Date(now.getTime() - 30 * 60_000)
  const rows = await db.mapKey.findMany({ where: { enabled: true, status: 'unhealthy', OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lte: cutoff } }] } })
  for (const row of rows) await testMapKey(db, row, fetcher)
}
