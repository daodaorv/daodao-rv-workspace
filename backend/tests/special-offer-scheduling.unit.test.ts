import { expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { specialOfferSchedule } from '../src/services/special-offer-schedule.js'
import { startOrderTimeoutWorker } from '../src/services/order-timeout-worker.js'
import { checkRentalInventory, checkRentalWindowOccupancy } from '../src/services/rental-inventory.js'

const at = (hour: number) => new Date(Date.UTC(2032, 3, 1, hour))
const empty = { findMany: async () => [] }
it('提前调拨、延后调拨与未完成整备分别使用有序端点和独立截止时间', async () => {
  const store = { name: '门店' }
  const db = {
    specialOfferProduct: { findUnique: async () => ({ vehicle: { id: 'v', status: 'available', store } }) },
    order: empty, vehicleLock: empty,
    vehicleTransferRecord: { findMany: async () => [2, 6].map(hour => ({
      scheduledAt: at(4), transferredAt: at(hour), fromStore: store, toStore: store
    })) },
    fulfillmentTask: { findMany: async () => [{ createdAt: at(7), status: 'pending', dueAt: at(9) }] }
  } as unknown as Prisma.TransactionClient
  expect((await specialOfferSchedule(db, 'offer')).items).toMatchObject([
    { start: at(7), end: null, dueAt: at(9) }, { start: at(4), end: at(6) }, { start: at(2), end: at(4) }
  ])
})

it('风险扫描占用多个周期、失败后重试，其他任务独立运行', async () => {
  vi.useFakeTimers()
  let rejectScan!: (error: Error) => void
  const scan = vi.fn().mockImplementationOnce(() => new Promise((_, reject) => { rejectScan = reject })).mockResolvedValue([])
  const cancel = vi.fn().mockResolvedValue([])
  const renewal = vi.fn().mockResolvedValue([])
  const finance = vi.fn().mockResolvedValue([])
  const warn = vi.fn()
  const app = { log: { warn }, addHook: vi.fn(), prisma: {
    order: { findMany: ({ where }: { where: { status: { in: string[] } } }) => where.status.in.includes('ready') ? scan() : cancel() },
    notificationMessage: empty, orderExtensionRequest: { findMany: renewal }, orderGuaranteeLedger: { findMany: finance },
    orderIncidentTopUp: empty, rentalAdditionalCharge: empty, $queryRaw: async () => []
  } }
  try {
    startOrderTimeoutWorker(app as unknown as FastifyInstance)
    await vi.advanceTimersByTimeAsync(120000)
    expect(scan).toHaveBeenCalledTimes(1)
    for (const job of [cancel, renewal, finance]) expect(job).toHaveBeenCalledTimes(2)
    rejectScan(new Error('扫描失败'))
    await vi.advanceTimersByTimeAsync(60000)
    expect(warn).toHaveBeenCalledOnce()
    expect(scan).toHaveBeenCalledTimes(2)
    expect(finance).toHaveBeenCalledTimes(3)
  } finally { vi.clearAllTimers(); vi.useRealTimers() }
})

it('待取车的预计归还必须衔接门店，实还冷却至整备边界且不占工单', async () => {
  const input = { vehicleId: 'v', pickupStoreId: 'B', returnStoreId: 'B', now: at(1), pickupTime: at(10), returnTime: at(12) }
  const previous = { ...input, id: 'o', status: 'ready', pickupTime: at(2), returnTime: at(8) }
  let status = 'rented'
  const orders = [previous]
  const db = {
    vehicle: { findFirst: async () => ({ status, storeId: 'A' }) },
    vehicleLock: { findFirst: async () => null },
    fulfillmentTask: { findFirst: async ({ where }: { where: { taskType: unknown } }) => where.taskType === 'return' && status === 'available' ? { completedAt: at(8), orderId: 'o' } : null },
    order: { findMany: async () => orders }, specialOfferTemplate: { findFirst: async () => ({ turnaroundMinutes: 120 }) }
  } as unknown as Prisma.TransactionClient
  expect((await checkRentalInventory(db, input)).available).toBe(true)
  expect((await checkRentalInventory(db, { ...input, pickupStoreId: 'A' })).available).toBe(false)
  orders.pop()
  expect((await checkRentalInventory(db, input)).available).toBe(false)
  status = 'available'
  const returned = { ...input, now: at(8), pickupStoreId: 'A' }
  expect((await checkRentalInventory(db, { ...returned, pickupTime: at(9) })).reason).toBe('turnaround')
  expect((await checkRentalInventory(db, returned)).available).toBe(true)
  expect(await checkRentalWindowOccupancy(db, 'v', at(9), at(12))).toBe(true)
  orders.push({ ...previous, status: 'suspended' })
  expect(await checkRentalWindowOccupancy(db, 'v', at(9), at(12), at(8), true)).toBe(true)
  orders.push({ ...previous, status: 'paid', returnTime: at(11) })
  expect(await checkRentalWindowOccupancy(db, 'v', at(9), at(12), at(8), true)).toBe(false)
})
