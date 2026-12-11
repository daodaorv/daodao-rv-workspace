import { afterAll, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { prisma } from '../src/lib/prisma.js'
import { recoverMissingPlatformPlans } from '../src/services/handoff-plan-recovery.js'
import { createPlatformHandoffPlan } from '../src/services/handoff-platform-plan.js'

afterAll(() => vi.unstubAllEnvs())

it('切换后仅补派未取消的待交付新单，并发重扫保持单一服务明细', async () => {
  const store = await prisma.store.findFirstOrThrow()
  const account = await prisma.account.findFirstOrThrow()
  const vehicle = await prisma.vehicle.findFirstOrThrow()
  const cutover = new Date(Date.now() + 3600000)
  const createOrder = (name: string, createdAt: Date, status = 'ready', cancellationRequestStatus: string | null = null) => prisma.order.create({data:{
    accountId: account.id, vehicleId: vehicle.id, pickupStoreId: store.id, returnStoreId: store.id,
    orderNo: 'RECOVERY-' + name, pickupTime: new Date(+cutover+10000), returnTime: new Date(+cutover+86400000),
    totalAmount: 1000, actualAmount: 1000, contactName: '测试', contactPhone: '测试', status, createdAt, cancellationRequestStatus
  }})
  const old = await createOrder('OLD',new Date(+cutover-1))
  const cancelled = await createOrder('CANCELLED',cutover,'cancelled')
  const cancelling = await createOrder('CANCELLING',cutover,'ready','pending')
  const eligible = await createOrder('READY',cutover)
  const code = 'recovery_pickup'
  await prisma.handoffProject.create({data:{code,currentVersion:1,revisions:{create:{
    version:1,name:'发车',acceptance:'验收',unit:'occurrence',trigger:'pickup',externalCents:100,storeCents:50,actorId:account.id
  }}}})
  const where = {platformOrderId:{in:[old.id,cancelled.id,cancelling.id,eligible.id]}}
  try {
    vi.stubEnv('HANDOFF_SERVICES_ENABLED','true')
    vi.stubEnv('HANDOFF_SERVICES_CUTOVER_AT','')
    await recoverMissingPlatformPlans(prisma)
    expect(await prisma.handoffServiceOrder.count({where})).toBe(0)
    vi.stubEnv('HANDOFF_SERVICES_CUTOVER_AT',cutover.toISOString())
    vi.stubEnv('HANDOFF_SERVICES_PAUSE_INTAKE','true')
    await prisma.$transaction(tx => createPlatformHandoffPlan(tx, eligible))
    await recoverMissingPlatformPlans(prisma)
    expect(await prisma.handoffServiceOrder.count({where})).toBe(0)
    vi.stubEnv('HANDOFF_SERVICES_PAUSE_INTAKE','false')
    await prisma.$transaction(tx => createPlatformHandoffPlan(tx, old))
    expect(await prisma.handoffServiceOrder.count({where:{platformOrderId:old.id}})).toBe(0)
    const otherStore=await prisma.store.findFirstOrThrow({where:{id:{not:store.id}}})
    vi.stubEnv('HANDOFF_PLATFORM_PILOT_STORE_ID',store.id)
    const cross=await prisma.order.update({where:{id:eligible.id},data:{returnStoreId:otherStore.id}})
    const query=readFileSync(new URL('../../docs/handoff-service-review/rollout-inspection.sql',import.meta.url),'utf8').match(/SELECT o\.id, o\.pickupStoreId[^;]+;/)?.[0]
    if (!query) throw new Error('缺少漏建计划巡检查询')
    const missing=(scope:string|null)=>prisma.$transaction(async tx=>{
      await tx.$executeRaw`SET @handoff_cutover_utc = ${cutover}, @handoff_pilot_store_id = ${scope}`
      return (await tx.$queryRawUnsafe<{id:string}[]>(query)).map(row=>row.id)
    })
    expect(await missing(null)).toContain(eligible.id)
    expect(await missing(store.id)).not.toContain(eligible.id)
    await prisma.$transaction(tx=>createPlatformHandoffPlan(tx,cross))
    await recoverMissingPlatformPlans(prisma)
    expect(await prisma.handoffServiceOrder.count({where})).toBe(0)
    await prisma.order.update({where:{id:eligible.id},data:{returnStoreId:store.id}})
    expect(await missing('')).not.toContain(eligible.id)
    expect(await missing(store.id)).toContain(eligible.id)
    const attempts = await Promise.all([recoverMissingPlatformPlans(prisma),recoverMissingPlatformPlans(prisma)])
    for (const result of attempts) expect(result.failures).toEqual([])
    const plans = await prisma.handoffServiceOrder.findMany({where,include:{lines:{where:{projectCode:code}}}})
    expect(plans).toHaveLength(1)
    expect(plans[0].platformOrderId).toBe(eligible.id)
    expect(plans[0].lines).toHaveLength(1)
  } finally {
    await prisma.handoffServiceLine.deleteMany({where:{serviceOrder:where}})
    await prisma.handoffServiceOrder.deleteMany({where})
    await prisma.handoffProjectRevision.deleteMany({where:{projectCode:code}})
    await prisma.handoffProject.delete({where:{code}})
    await prisma.order.deleteMany({where:{id:{in:[old.id,cancelled.id,cancelling.id,eligible.id]}}})
  }
})
