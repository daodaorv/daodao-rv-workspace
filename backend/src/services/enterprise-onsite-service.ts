import type { Prisma, PrismaClient } from '@prisma/client'
import { createHttpError } from '../routes/admin-helpers.js'

const storeNames = { id: true, name: true } as const
const endpointStores = {
  pickupStore: { select: storeNames },
  returnStore: { select: storeNames }
} as const

function relatedSubOrders(storeId: string): Prisma.EnterpriseRentalSubOrderWhereInput {
  const store = { OR: [{ pickupStoreId: storeId }, { returnStoreId: storeId }] }
  return { OR: [
    { order: { is: store } },
    { orderId: null, masterOrder: { enterpriseRequest: { is: store } } }
  ] }
}

function masterSelect(storeId: string) {
  return {
    id: true, masterOrderNo: true, status: true, paymentStatus: true, createdAt: true,
    enterpriseRequest: { select: endpointStores },
    guaranteeLedgers: { where: { version: { gt: 0 }, poolKey: { not: null }, status: { in: ['held', 'partially_deducted'] } }, select: { guaranteeType: true } },
    subOrders: {
      where: relatedSubOrders(storeId),
      orderBy: { subOrderNo: 'asc' },
      select: { actualReturnedAt: true, id: true, subOrderNo: true, status: true, inventoryStatus: true, order: { select: endpointStores } }
    }
  } as const satisfies Prisma.EnterpriseMasterOrderSelect
}

function onsiteMaster(
  master: Prisma.EnterpriseMasterOrderGetPayload<{ select: ReturnType<typeof masterSelect> }>, storeId: string, allowFulfill: boolean
) {
  const { enterpriseRequest, guaranteeLedgers, subOrders, paymentStatus, ...basic } = master
  return { ...basic, subOrders: subOrders.map(({ order, ...sub }) => {
    const stores = order ?? enterpriseRequest
    const evidenceTypes = allowFulfill && stores?.returnStore?.id === storeId && sub.status === 'fulfilled' ? guaranteeLedgers.map(row => row.guaranteeType) : []
    return {
      ...sub, evidenceTypes, canRecordGuaranteeEvidence: evidenceTypes.length > 0, pickupStoreName: stores?.pickupStore?.name ?? '', returnStoreName: stores?.returnStore?.name ?? '',
      canFulfill: allowFulfill && paymentStatus !== 'proof_pending' && stores?.returnStore?.id === storeId && sub.inventoryStatus === 'confirmed'
        && !['fulfilled', 'cancelled', 'refunded'].includes(sub.status)
    }
  }) }
}

export async function listOnsiteEnterpriseOrders(prisma: PrismaClient, storeId: string, allowFulfill: boolean, page: number, pageSize: number) {
  const where = { subOrders: { some: relatedSubOrders(storeId) } }
  const [masters, total] = await Promise.all([
    prisma.enterpriseMasterOrder.findMany({
      where, select: masterSelect(storeId), orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize, take: pageSize
    }),
    prisma.enterpriseMasterOrder.count({ where })
  ])
  return { items: masters.map(master => onsiteMaster(master, storeId, allowFulfill)), page, pageSize, total }
}

export async function getOnsiteEnterpriseOrder(prisma: PrismaClient, storeId: string, allowFulfill: boolean, id: string) {
  const master = await prisma.enterpriseMasterOrder.findFirst({
    where: { id, subOrders: { some: relatedSubOrders(storeId) } }, select: masterSelect(storeId)
  })
  if (!master) throw createHttpError(404, '本店企业主单不存在')
  return onsiteMaster(master, storeId, allowFulfill)
}

export async function fulfillEnterpriseSubOrder(prisma: PrismaClient, id: string, actorId: string, storeId?: string) {
  return prisma.$transaction(async tx => {
    // Serialize sibling completions before reading their aggregate status.
    const master = await tx.$queryRaw<Array<{ id: string }>>`SELECT m.id FROM EnterpriseMasterOrder m
      JOIN EnterpriseRentalSubOrder s ON s.masterOrderId = m.id WHERE s.id = ${id} FOR UPDATE OF m, s`
    if (!master.length) throw createHttpError(404, '企业租赁子单不存在')
    const sub = await tx.enterpriseRentalSubOrder.findUnique({
      where: { id }, select: { id: true, masterOrderId: true, status: true, inventoryStatus: true,
        order: { select: { returnStoreId: true } },
        masterOrder: { select: { paymentStatus: true, enterpriseRequest: { select: { returnStoreId: true } } } } }
    })
    if (!sub || (storeId !== undefined && (sub.order ?? sub.masterOrder.enterpriseRequest)?.returnStoreId !== storeId)) {
      throw createHttpError(404, '当前门店无可办理的企业子单')
    }
    if (sub.status === 'fulfilled') return { id, status: sub.status }
    if (sub.masterOrder.paymentStatus === 'proof_pending') throw createHttpError(409, '转账凭证审核中，暂不能办理履约')
    if (sub.inventoryStatus !== 'confirmed') throw createHttpError(409, '子订单尚未确认车辆库存')
    if (['cancelled', 'refunded'].includes(sub.status)) throw createHttpError(409, '子订单已取消或退款')
    const updated = await tx.enterpriseRentalSubOrder.update({ where: { id }, data: { status: 'fulfilled' }, select: { id: true, status: true } })
    const outstanding = await tx.enterpriseRentalSubOrder.count({ where: { masterOrderId: sub.masterOrderId, status: { notIn: ['cancelled', 'refunded', 'fulfilled'] } } })
    await tx.enterpriseMasterOrder.update({ where: { id: sub.masterOrderId }, data: { status: outstanding ? 'partially_fulfilled' : 'fulfilled' } })
    await tx.adminAuditLog.create({ data: {
      module: 'enterprise', action: 'enterprise.suborder.fulfill', actorId, targetType: 'enterprise_sub_order', targetId: id,
      before: { status: sub.status }, after: { status: updated.status, masterOrderId: sub.masterOrderId, storeId: storeId ?? null }
    } })
    return updated
  }, { isolationLevel: 'ReadCommitted' })
}
