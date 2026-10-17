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

export type SupportedServiceFlow = 'appointment' | 'inquiry' | 'work_order' | 'fixed_package'
type ExecutionStandard = { serviceCode: string; category: string; status: string; customerVisible: boolean }

/** Handler capabilities, not partner authorization or a promise of available supply.
 * Appointment: cooperation-service-orders / v1/cooperation-partner-services.
 * Inquiry: cooperation-service-inquiries (repair/maintenance only; campsite/tour use supplier products).
 * Work orders: admin-service-work-orders, cooperation-service-orders, aftersale/incidents.
 * Fixed packages: admin-service-work-orders accepts cleaning packages only.
 */
export function supportedServiceFlows(item: ExecutionStandard): SupportedServiceFlow[] {
  if (item.status !== 'active') return []
  const flows: SupportedServiceFlow[] = []
  const cooperation = ['parking', 'handover'].includes(item.serviceCode) && item.category === 'cooperation'
  if (cooperation && item.customerVisible) flows.push('appointment')
  if (['repair', 'maintenance'].includes(item.serviceCode)) flows.push('inquiry')
  if (cooperation || item.serviceCode === 'incident_followup' ||
    (['cleaning', 'repair', 'maintenance', 'inspection'].includes(item.serviceCode) && ['fulfillment', 'aftersale'].includes(item.category))) flows.push('work_order')
  if (item.serviceCode === 'cleaning' && flows.includes('work_order')) flows.push('fixed_package')
  return flows
}

export function withSupportedServiceFlows<T extends ExecutionStandard>(item: T) {
  return { ...item, supportedFlows: supportedServiceFlows(item) }
}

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
  const items = await prisma.serviceCatalogItem.findMany({
    where: {
      status: 'active',
      ...(options.category ? { category: options.category } : {}),
      ...(options.customerVisible === undefined ? {} : { customerVisible: options.customerVisible }),
    },
    orderBy: [{ category: 'asc' }, { serviceCode: 'asc' }],
  })
  return items.map(withSupportedServiceFlows)
}

export async function requireActiveServiceCatalogItem(prisma: CatalogReader, serviceCode: string) {
  const item = await prisma.serviceCatalogItem.findUnique({ where: { serviceCode } })
  if (!item || item.status !== 'active') return null
  return item
}
