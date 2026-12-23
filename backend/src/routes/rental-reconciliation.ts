import { directStoreShare } from '../services/rental-store-settlement.js'
import { readRentalUserBatches } from '../services/rental-reconciliation-batches.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { success } from '../lib/response.js'
import { readExcludedCommissionFees } from '../services/commission-fee-snapshot.js'
import { cooperationBillTotals } from '../services/cooperation-finance.js'
import { readHostingOrderPayables } from '../services/hosting-order-payables.js'
import { calculateHostingOwnerShare } from '../services/hosting-commission-basis.js'
import { createHttpError, getAdminDataScope } from './admin-helpers.js'

type ReconciliationRow = {
  id: string
  referenceNo: string
  partyId: string | null
  partyName: string
  vehicleName: string
  orderNo: string
  subject: string
  subjectLabel: string
  amountCents: number
  direction: string
  inPool: boolean
  status: string
  statusLabel: string
  serviceId: string | null
  billId: string | null
  settlementBatchId?: string | null
  internal?: boolean
  basisCents?: number
  basisPoints?: number
  contractNo?: string | null
  planVersion?: number | null
}

const allocationSubjects: Record<string, [string, string]> = {
  vehicle_source: ['partner_points', '合作商分润应付'],
  vehicle_source_floor: ['partner_floor', '底价应付'],
  user: ['promotion', '订单推广分润'],
  distributor: ['channel', '渠道剩余分润'],
  store: ['store_commission', '履约门店分润'],
  operator: ['operator', '经营方剩余分润'],
  platform: ['platform', '平台最终所得']
}
const statusLabels: Record<string, string> = {
  estimated: '未入账', pending_review: '待审核', approved: '待打款', settled: '已结算', adjusted: '已冲减',
  posted: '已入账', pending: '待入账', reference: '费用对照', unbilled: '待出账', unpaid: '待核销',
  partial: '部分核销', paid: '已核销', no_payment_due: '无待收金额', disputed: '待核查'
}

function hasRentalPosting(snapshot: unknown) {
  return Boolean(snapshot && typeof snapshot === 'object' && 'rentalCommissionPostedAt' in snapshot &&
    typeof snapshot.rentalCommissionPostedAt === 'string')
}

function excludedSubject(id: string, feeType: string) {
  if (id === 'store_service_fee') return 'excluded_store_service_fee'
  return `excluded_${feeType}`
}

function reconciliationScope() {
  const partners = process.env.COOPERATION_MANAGEMENT_ENABLED === 'true'
  return {
    partners,
    services: partners && process.env.UNIFIED_ACCEPTANCE_ENABLED === 'true',
    includesAllocation: (row: Parameters<typeof directStoreShare>[0]) => partners ||
      ['user', 'platform', 'hosting_owner'].includes(row.partyRole) || Boolean(directStoreShare(row))
  }
}

async function buildRows(app: FastifyInstance, keyword: string, scope: ReturnType<typeof reconciliationScope>) {
  const batchOrders = !keyword ? [] : scope.partners
    ? await app.prisma.commissionAllocation.findMany({
      where: { settlementBatch: { statementNo: { contains: keyword } } }, distinct: ['orderId'], select: { orderId: true }
    })
    : (await readRentalUserBatches(app.prisma, { statementNo: { contains: keyword } })).flatMap(batch => batch.allocations)
  const [orders, services] = await Promise.all([
    app.prisma.order.findMany({
      where: {
        ...(keyword ? { OR: [{ orderNo: { contains: keyword } }, { vehicle: { name: { contains: keyword } } }, { id: { in: batchOrders.map(item => item.orderId) } }] } : {})
      },
      include: { vehicle: { select: { name: true } }, hostingCompletionSnapshot: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
    }),
    scope.services
      ? app.prisma.cooperationServiceOrder.findMany({
        where: {
          status: 'completed',
          ...(keyword ? { OR: [
            { serviceNo: { contains: keyword } }, { externalOrderNo: { contains: keyword } }, { bill: { billNo: { contains: keyword } } },
            { vehicleName: { contains: keyword } }, { order: { orderNo: { contains: keyword } } }
          ] } : {})
        },
        include: { order: { select: { orderNo: true } }, parking: true, bill: true, partner: { select: { name: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }]
      })
      : []
  ])
  const postedOrders = new Set(orders.filter(order => hasRentalPosting(order.attributionSnapshot)).map(order => order.id))
  const orderIds = orders.map(order => order.id)
  const [orderAllocations, postings] = await Promise.all([
    app.prisma.commissionAllocation.findMany({
      where: { orderId: { in: [...postedOrders] }, status: { in: ['pending_review', 'approved', 'settled', 'adjusted'] } },
      include: { settlementBatch: { select: { statementNo: true } } }
    }),
    app.prisma.walletTransaction.findMany({
      where: { relatedId: { in: orderIds }, relatedType: 'hosting_order_income', type: 'INCOME', status: 'success' },
      select: { relatedId: true, accountId: true, amount: true }
    })
  ])
  const allocations = orderAllocations.filter(scope.includesAllocation)
  const batchIds = [...new Set(allocations.flatMap(row => row.settlementBatchId ? [row.settlementBatchId] : []))]
  const visibleBatches = !scope.partners && batchIds.length
    ? new Set((await readRentalUserBatches(app.prisma, { id: { in: batchIds } })).map(batch => batch.id))
    : null
  const partyIds = [...new Set([
    ...allocations.map(row => row.partyId), ...postings.map(row => row.accountId),
    ...orders.flatMap(row => row.hostingCompletionSnapshot?.ownerAccountId ? [row.hostingCompletionSnapshot.ownerAccountId] : [])
  ])]
  const [partners, accounts] = await Promise.all([
    scope.partners ? app.prisma.cooperationPartner.findMany({ where: { id: { in: partyIds } }, select: { id: true, name: true } }) : [],
    app.prisma.account.findMany({ where: { id: { in: partyIds } }, select: { id: true, nickname: true } })
  ])
  const names = new Map([...partners.map(p => [p.id, p.name] as const), ...accounts.map(a => [a.id, a.nickname ?? a.id] as const)])
  const ordersById = new Map(orders.map(order => [order.id, order]))
  const postedByOrder = new Map(postings.map(posting => [posting.relatedId, posting]))
  // 租客费用和托管应付仍取原订单快照，不因可见参与方变化而重算。
  const frozenFeesByOrder = new Map(orderAllocations.map(row => [row.orderId, row.feeSnapshot]))
  const hostingPayables = await readHostingOrderPayables(app.prisma, orders)
  const rows: ReconciliationRow[] = []
  function add(row: Omit<ReconciliationRow, 'statusLabel'>) {
    rows.push({ ...row, statusLabel: statusLabels[row.status] ?? '待核对' })
  }
  for (const allocation of allocations) {
    const order = ordersById.get(allocation.orderId)
    const segments = (allocation.feeSnapshot as { segments?: Array<{ partyId?: string; role?: string; vehicleId: string; contractNo?: string }> } | null)?.segments
    const ownedSegments = segments?.filter(segment => segment.role === allocation.partyRole && segment.partyId === allocation.partyId)
    const subject = allocation.partyRole === 'hosting_owner' && ownedSegments?.length ? ['hosting', '托管应付'] : allocationSubjects[allocation.partyRole]
    const direct = directStoreShare(allocation)
    if (!order || !subject) continue
    const settlementBatchId = allocation.settlementBatchId && (!visibleBatches || visibleBatches.has(allocation.settlementBatchId))
      ? allocation.settlementBatchId : null
    add({
      id: allocation.id, referenceNo: (settlementBatchId && allocation.settlementBatch?.statementNo) || order.orderNo, orderNo: order.orderNo,
      vehicleName: ownedSegments?.length ? [...new Set(ownedSegments.map(row => row.vehicleId))].join('、') : order.vehicle.name, partyId: allocation.partyId,
      partyName: allocation.partyRole === 'platform' ? '平台' : direct?.name ?? names.get(allocation.partyId) ?? allocation.partyId,
      internal: Boolean(direct), basisCents: allocation.basisCents, basisPoints: allocation.basisPoints, planVersion: allocation.planVersion,
      contractNo: ownedSegments?.length ? [...new Set(ownedSegments.flatMap(row => row.contractNo ? [row.contractNo] : []))].join('、') : order.hostingCompletionSnapshot?.contractNo,
      subject: subject[0], subjectLabel: subject[1], amountCents: Math.max(0, allocation.amountCents - allocation.adjustmentCents),
      direction: allocation.partyRole === 'platform' ? '留存' : direct ? '内部分配' : '应付', inPool: true, status: allocation.status,
      serviceId: null, billId: null, settlementBatchId
    })
  }
  for (const order of orders) {
    if (!postedOrders.has(order.id) && !postedByOrder.has(order.id) && !['completed', 'settled'].includes(order.status)) continue
    const base = { referenceNo: order.orderNo, orderNo: order.orderNo, vehicleName: order.vehicle.name, serviceId: null, billId: null }
    for (const fee of readExcludedCommissionFees(frozenFeesByOrder.get(order.id) ?? order.commissionFeeSnapshot)) {
      add({ ...base, id: `${order.id}:${fee.id}`, partyId: null, partyName: '租客',
        subject: excludedSubject(fee.id, fee.feeType), subjectLabel: fee.feeType === 'insurance_fee' ? '保险费' : fee.name, amountCents: fee.amountCents,
        direction: '对照', inPool: false, status: 'reference' })
    }
    if (Array.isArray((order.attributionSnapshot as { rentalCommissionSegments?: unknown } | null)?.rentalCommissionSegments)) continue
    const snapshot = order.hostingCompletionSnapshot
    const posting = postedByOrder.get(order.id)
    const partyId = posting?.accountId ?? snapshot?.ownerAccountId
    const frozen = frozenFeesByOrder.get(order.id) as { sourceCents?: number; distributableCents?: number } | undefined
    const payable = hostingPayables.get(order.id)
    const amountCents = hostingPayables.has(order.id)
      ? payable ? Math.max(0, payable.amountCents - payable.adjustmentCents) : null
      : posting?.amount ?? frozen?.sourceCents ?? (snapshot?.status === 'eligible' ? calculateHostingOwnerShare(order, snapshot.revenueSharePercent) : null)
    if (partyId && amountCents !== null) {
      add({ ...base, id: `${order.id}:hosting`, partyId, partyName: names.get(partyId) ?? partyId,
        basisPoints: snapshot?.revenueSharePercent == null ? undefined : snapshot.revenueSharePercent * 100,
        basisCents: payable?.basisCents ?? frozen?.distributableCents, planVersion: order.commissionPlanVersion, contractNo: snapshot?.contractNo,
        subject: 'hosting', subjectLabel: '托管应付', amountCents, direction: '应付', inPool: true,
        status: posting ? 'posted' : 'pending' })
    }
  }
  for (const service of services) {
    const status = service.bill ? cooperationBillTotals(service.bill).status : 'unbilled'
    const fees = [
      { subject: 'handover', subjectLabel: '取还服务费', amount: service.handoverAmountCents },
      { subject: 'parking', subjectLabel: '停车费', amount: service.parking?.amountCents }
    ]
    for (const fee of fees) {
      if (fee.amount == null) continue
      add({
        id: `${service.id}:${fee.subject}`, referenceNo: service.bill?.billNo ?? service.serviceNo,
        partyId: service.partnerId, partyName: service.partner.name, vehicleName: service.vehicleName,
        orderNo: service.order?.orderNo ?? service.externalOrderNo ?? '', subject: fee.subject,
        subjectLabel: fee.subjectLabel, amountCents: fee.amount, direction: '应收', inPool: false, status,
        serviceId: service.id, billId: service.bill?.id ?? null
      })
    }
  }
  return rows
}

function csvCell(value: string | number) {
  const text = String(value)
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text
  return '"' + safe.replaceAll('"', '""') + '"'
}

export async function registerRentalReconciliationRoutes(app: FastifyInstance) {
  const prefix = '/v1/commission/rental-reconciliation'
  async function authorize(request: FastifyRequest) {
    if (process.env.COMMISSION_MANAGEMENT_ENABLED !== 'true') throw createHttpError(503, '分润与结算尚未开放')
    if ((await getAdminDataScope(app, request)).type !== 'platform') throw createHttpError(403, '请使用平台授权账号')
  }
  const schema = z.object({
    keyword: z.string().trim().max(120).default(''), subject: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50)
  })
  app.get(prefix + '/batches/:id', async request => {
    await authorize(request)
    const { id } = z.object({ id: z.string().min(1) }).parse(request.params)
    const [batch] = await readRentalUserBatches(app.prisma, { id })
    if (!batch) throw createHttpError(404, '租赁结算单不存在')
    return success(batch)
  })
  app.get(prefix, async request => {
    await authorize(request)
    const query = schema.parse(request.query)
    const rows = (await buildRows(app, query.keyword, reconciliationScope())).filter(row => !query.subject || row.subject === query.subject)
    const start = (query.page - 1) * query.pageSize
    return success({ items: rows.slice(start, start + query.pageSize), total: rows.length })
  })
  app.get(prefix + '/export', async (request, reply) => {
    await authorize(request)
    const { keyword } = schema.parse(request.query)
    const scope = reconciliationScope()
    const rows = await buildRows(app, keyword, scope)
    const subjects = [...new Set([
      '托管应付', ...(scope.partners ? ['合作商分润应付', '底价应付'] : []), '订单推广分润',
      ...(scope.partners ? ['渠道剩余分润'] : []), '履约门店分润',
      ...(scope.services ? ['取还服务费', '停车费'] : []), '门店服务费', '异地还车费', '保险费', ...rows.map(row => row.subjectLabel)
    ])]
    const header = ['对账单号或服务单号', '收付主体', '车辆', '关联订单', '科目', '金额（元）', '方向', '是否进租金分润池', '状态', '分润基数（元）', '比例（%）', '托管合同号', '方案版本', ...subjects]
    const data = rows.map(row => {
      const money = (row.amountCents / 100).toFixed(2)
      return [row.referenceNo, row.partyName, row.vehicleName, row.orderNo, row.subjectLabel, money, row.direction,
        row.inPool ? '是' : '否', row.statusLabel, row.basisCents == null ? '' : (row.basisCents / 100).toFixed(2),
        row.basisPoints == null ? '' : (row.basisPoints / 100).toFixed(2), row.contractNo ?? '', row.planVersion ?? '', ...subjects.map(subject => row.subjectLabel === subject ? money : '')]
    })
    return reply.type('text/csv; charset=utf-8')
      .header('Content-Disposition', "attachment; filename*=UTF-8''" + encodeURIComponent('租赁结算总表.csv'))
      .send('\uFEFF' + [header, ...data].map(row => row.map(csvCell).join(',')).join('\r\n'))
  })
}
