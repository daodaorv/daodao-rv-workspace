import type { Prisma, PrismaClient } from '@prisma/client'
type CatalogReader = Pick<PrismaClient, 'serviceCatalogItem'> | Pick<Prisma.TransactionClient, 'serviceCatalogItem'>

export const SERVICE_CATALOG = [
  { serviceCode: 'cleaning', name: '整备清洁', category: 'fulfillment', businessLines: ['rental', 'cooperation', 'aftersale'], customerVisible: false },
  { serviceCode: 'repair', name: '维修', category: 'fulfillment', businessLines: ['rental', 'cooperation', 'aftersale'], customerVisible: false },
  { serviceCode: 'maintenance', name: '维护', category: 'fulfillment', businessLines: ['rental', 'cooperation', 'aftersale'], customerVisible: false },
  { serviceCode: 'inspection', name: '检查', category: 'fulfillment', businessLines: ['rental', 'cooperation', 'aftersale'], customerVisible: false },
  { serviceCode: 'parking', name: '停车', category: 'cooperation', businessLines: ['cooperation'], customerVisible: true },
  { serviceCode: 'handover', name: '取还车一组', category: 'cooperation', businessLines: ['cooperation'], customerVisible: true },
  { serviceCode: 'rescue', name: '道路救援', category: 'aftersale', businessLines: ['rental', 'aftersale'], customerVisible: false },
  { serviceCode: 'incident_followup', name: '异常跟进', category: 'aftersale', businessLines: ['rental', 'aftersale'], customerVisible: false },
] as const

export type ServiceCode = typeof SERVICE_CATALOG[number]['serviceCode']

/** 将尚未升级的合作预约明细转换为统一服务事实；原始值应另存于来源快照。 */
export function normalizeCooperationServiceCodes(values: readonly string[]) {
  return [...new Set(values.map(value => value === 'pickup' || value === 'return' ? 'handover' : value))] as ServiceCode[]
}

export function serviceCodeFromLegacyType(serviceType: string): ServiceCode | null {
  if (serviceType === 'pickup' || serviceType === 'return') return 'handover'
  return SERVICE_CATALOG.some(item => item.serviceCode === serviceType)
    ? serviceType as ServiceCode
    : null
}

export async function listActiveServiceCatalog(prisma: PrismaClient, options: { category?: string; customerVisible?: boolean } = {}) {
  return prisma.serviceCatalogItem.findMany({
    where: {
      status: 'active',
      ...(options.category ? { category: options.category } : {}),
      ...(options.customerVisible === undefined ? {} : { customerVisible: options.customerVisible }),
    },
    orderBy: [{ category: 'asc' }, { serviceCode: 'asc' }],
  })
}

export async function requireActiveServiceCatalogItem(prisma: CatalogReader, serviceCode: string) {
  const item = await prisma.serviceCatalogItem.findUnique({ where: { serviceCode } })
  if (!item || item.status !== 'active') return null
  return item
}
