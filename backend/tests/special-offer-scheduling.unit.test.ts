import { expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import type { Prisma } from '@prisma/client'
import { startOrderTimeoutWorker } from '../src/services/order-timeout-worker.js'
import { checkRentalInventory, checkRentalWindowOccupancy, hasSpecialOfferRentalWindow } from '../src/services/rental-inventory.js'

const at = (hour: number) => new Date(Date.UTC(2032, 3, 1, hour))
const empty = { findMany: async () => [] }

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

const input = { vehicleId: 'v', pickupStoreId: 'B', returnStoreId: 'B', now: at(1), pickupTime: at(10), returnTime: at(12) }
const previous = { ...input, id: 'o', status: 'ready', pickupTime: at(2), returnTime: at(8) }
function inventory(status: string, orders: typeof previous[]) {
  return {
    vehicle: { findFirst: async () => ({ status, storeId: 'A' }) },
    vehicleLock: { ...empty, findFirst: async () => null },
    fulfillmentTask: { findFirst: async ({ where }: { where: { taskType: unknown } }) => where.taskType === 'return' && status === 'available' ? { completedAt: at(8), orderId: 'o' } : null },
    order: { findMany: async () => orders }, specialOfferTemplate: { findFirst: async () => ({ turnaroundMinutes: 120 }) }
  } as unknown as Prisma.TransactionClient
}

const canPublish = (db: Prisma.TransactionClient, storeId: string, minute: number) => {
  const store = { id: storeId, open: minute, close: minute }
  return hasSpecialOfferRentalWindow(db, {
    vehicleId: 'v', pickupMidnight: at(0), lastPickupMidnight: at(0), rentalDays: 1,
    pickup: store, destinations: [store], turnaroundMinutes: 120
  })
}

it('待取车的已知未来归还可衔接原还车店，缺少节点、错店和缓冲不足均拒绝', async () => {
  const orders = [previous]
  const db = inventory('rented', orders)
  expect((await checkRentalInventory(db, input)).available).toBe(true)
  expect((await checkRentalInventory(db, { ...input, pickupStoreId: 'A' })).available).toBe(false)
  expect((await checkRentalInventory(db, { ...input, pickupTime: at(9) })).reason).toBe('turnaround')
  expect(await canPublish(db, 'B', 600)).toBe(true)
  expect(await canPublish(db, 'A', 600)).toBe(false)
  orders.pop()
  expect((await checkRentalInventory(db, input)).available).toBe(false)
  expect(await canPublish(db, 'B', 600)).toBe(false)
})

it('实还保留冷却至整备边界，期间不占用工单', async () => {
  const db = inventory('available', [])
  const returned = { ...input, now: at(8), pickupStoreId: 'A' }
  expect((await checkRentalInventory(db, { ...returned, pickupTime: at(9) })).reason).toBe('turnaround')
  expect((await checkRentalInventory(db, returned)).available).toBe(true)
  expect(await canPublish(db, 'A', 599)).toBe(false)
  expect(await canPublish(db, 'A', 600)).toBe(true)
  expect(await checkRentalWindowOccupancy(db, 'v', at(9), at(12))).toBe(true)
})

it('维修例外仅跳过挂起订单，其他重叠租赁仍占用工单时段', async () => {
  const orders = [{ ...previous, status: 'suspended' }]
  const db = inventory('available', orders)
  expect(await checkRentalWindowOccupancy(db, 'v', at(9), at(12), at(8), true)).toBe(true)
  orders.push({ ...previous, status: 'paid', returnTime: at(11) })
  expect(await checkRentalWindowOccupancy(db, 'v', at(9), at(12), at(8), true)).toBe(false)
})
