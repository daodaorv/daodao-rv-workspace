import type { Prisma } from '@prisma/client'
import { acceptanceContentSchema, acceptanceDefinitions } from './vehicle-acceptance-content.js'

type ContextTask = {
  id: string
  assigneeId: string | null
  taskType: string
  orderId: string | null
  order: { accountId: string; vehicleId: string; orderNo: string; pickupStoreId: string; returnStoreId: string } | null
  cooperationService: {
    vehicleId: string | null
    signerAccountId: string | null
    serviceNo: string
    licensePlate: string | null
    storeId: string
  } | null
}

const publicIntakeLabels = {
  handoverName: '移交人',
  documents: '随车证件与权属材料',
  configuration: '实际配置与选装件',
  disclosure: '车况披露与缺件',
  deliveryList: '交货清单'
}
const visibleDetailLabels = new Set(Object.values(publicIntakeLabels))

export function customerAcceptanceContext(context: Prisma.JsonValue) {
  if (!context || typeof context !== 'object' || Array.isArray(context)) return null
  const details = Array.isArray(context.intakeDetails) ? context.intakeDetails : []
  return {
    ...context,
    intakeDetails: details.filter(item =>
      item && typeof item === 'object' && !Array.isArray(item) &&
      typeof item.label === 'string' && visibleDetailLabels.has(item.label)
    )
  }
}

export async function readVehicleContext(db: Prisma.TransactionClient, task: ContextTask) {
  const intake = ['vehicle_intake', 'hosting_verify'].includes(task.taskType)
    ? await db.vehicleIntake.findUnique({
        where: { taskId: task.id },
        select: {
          vehicleId: true,
          licensePlate: true,
          vin: true,
          storeId: true,
          scene: true,
          sourceId: true,
          signerAccountId: true,
          details: true
        }
      })
    : null
  const vehicleId = intake?.vehicleId ?? task.order?.vehicleId ?? task.cooperationService?.vehicleId
  const vehicle = vehicleId
    ? await db.vehicle.findUnique({
        where: { id: vehicleId },
        select: { name: true, image: true, licensePlate: true, intakeVin: true }
      })
    : null
  const storeId =
    intake?.storeId ??
    task.cooperationService?.storeId ??
    (task.taskType === 'return' ? task.order?.returnStoreId : task.order?.pickupStoreId)
  const store = storeId ? await db.store.findUnique({ where: { id: storeId }, select: { name: true } }) : null
  const contract = task.orderId ? await db.electronicContract.findFirst({
    where: { businessType: 'rental', businessId: task.orderId },
    orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
    select: { id: true, version: true }
  }) : null
  const labels = { ...publicIntakeLabels, location: '接收位置／库位' }
  const data = intake?.details
  const intakeDetails = Object.entries(labels).flatMap(([key, label]) => {
    const value = data && typeof data === 'object' && !Array.isArray(data) ? data[key] : null
    return typeof value === 'string' && value ? [{ label, value }] : []
  })
  return {
    intakeDetails,
    vehicleId: vehicleId ?? null,
    vehicleName: vehicle?.name ?? null,
    vehicleImage: vehicle?.image || null,
    contractNo: contract?.id ?? null,
    contractVersion: contract?.version ?? null,
    licensePlate:
      intake?.licensePlate ?? vehicle?.licensePlate ?? task.cooperationService?.licensePlate ?? null,
    vin: intake?.vin ?? vehicle?.intakeVin ?? null,
    intakeScene: intake?.scene ?? null,
    sourceId: intake?.sourceId ?? null,
    signerAccountId: intake?.signerAccountId ?? task.cooperationService?.signerAccountId ?? task.order?.accountId ?? null,
    assignedStaffId: task.assigneeId,
    storeId: storeId ?? null,
    storeName: store?.name ?? null,
    businessNo: task.order?.orderNo ?? task.cooperationService?.serviceNo ?? null,
    action: task.taskType
  }
}

export async function readHandoverBaseline(db: Prisma.TransactionClient, task: ContextTask) {
  if (task.taskType !== 'return' || !task.orderId || !task.order) return null
  const prior = await db.vehicleAcceptance.findMany({
    where: { status: 'completed', task: { orderId: task.orderId, taskType: 'pickup', status: 'completed' } },
    orderBy: { updatedAt: 'desc' },
    include: { task: { select: { completionResult: { select: { metrics: true } } } } }
  })
  for (const record of prior) {
    const metrics = record.task.completionResult?.metrics
    if (
      !metrics ||
      typeof metrics !== 'object' ||
      Array.isArray(metrics) ||
      metrics.vehicleId !== task.order.vehicleId
    )
      continue
    return {
      taskId: record.taskId,
      version: record.version,
      content: acceptanceContentSchema.parse(record.content)
    }
  }
  return null
}

export async function readAcceptanceSnapshot(db: Prisma.TransactionClient, taskId: string, version: number) {
  const entry = await db.fulfillmentTaskLog.findFirst({
    where: { taskId, action: 'acceptance_frozen', metadata: { path: '$.version', equals: version } },
    orderBy: { createdAt: 'desc' },
    select: { metadata: true }
  })
  if (!entry?.metadata || typeof entry.metadata !== 'object' || Array.isArray(entry.metadata)) return null
  const snapshot = entry.metadata.snapshot
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return null
  return snapshot
}

export async function readAcceptanceFees(db: Prisma.TransactionClient, task: ContextTask) {
  if (!task.orderId || !['pickup', 'return'].includes(task.taskType)) return []
  const charges = await db.rentalAdditionalCharge.findMany({
    where: { orderId: task.orderId, status: { not: 'cancelled' } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, reason: true, amount: true, status: true, feeSnapshot: true }
  })
  return charges.flatMap(({ feeSnapshot, ...charge }) => {
    const evidence = feeSnapshot && typeof feeSnapshot === 'object' && !Array.isArray(feeSnapshot) ? feeSnapshot : null
    if (task.taskType === 'return') {
      if (evidence?.stage !== 'return' || evidence.taskId !== task.id) return []
    } else if (evidence?.stage === 'return') return []
    return [{ ...charge, quantity: typeof evidence?.quantity === 'number' ? evidence.quantity : null,
      differenceKey: typeof evidence?.differenceKey === 'string' ? evidence.differenceKey : null }]
  })
}

export async function buildAcceptanceSnapshot(db: Prisma.TransactionClient, task: ContextTask) {
  const context = await readVehicleContext(db, task)
  const baseline = await readHandoverBaseline(db, task)
  const fees = await readAcceptanceFees(db, task)
  const contract = context.contractNo ? { id: context.contractNo, version: context.contractVersion } : null
  return { context, baseline, fees, contract, definitions: acceptanceDefinitions }
}
