import type { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { reviewHostingPickupEvidence } from '../src/services/hosting-pickup-review.js'

function fixture() {
  const at = new Date('2026-08-01T10:00:00Z')
  const contract = { vehicleId: 'v', bindingId: 'b', contractNo: 'C', contractSignedAt: '2026-06-01', contractStartDate: '2026-06-01', contractEndDate: '2026-12-31', onboardedAt: '2026-06-01', contractFileAssetId: 'f', signatureAssetId: 's', revenueSharePercent: 70 }
  const original = { id: 'o', vehicleId: 'v', status: 'completed', hostingCompletionSnapshot: null, attributionSnapshot: { hostingPickup: { pickup: { id: 'store' } } } }
  const db = { $queryRaw: vi.fn(), order: { findUniqueOrThrow: vi.fn().mockResolvedValue(original), update: vi.fn() },
    walletTransaction: { findFirst: vi.fn() }, commissionAllocation: { findFirst: vi.fn() },
    fulfillmentTask: { findMany: vi.fn().mockResolvedValue([{ id: 'task', completedAt: at, acceptance: { status: 'completed', id: 'proof', version: 1, contentHash: 'h' }, completionResult: { metrics: { vehicleId: 'v', acceptanceId: 'proof', version: 1, contentHash: 'h' } } }]) },
    hostingOwnerCarApplication: { findUnique: vi.fn().mockResolvedValue({ id: 'app', accountId: 'owner', status: 'verified', assetStatus: 'onboarded', bindingId: 'b', vehicleId: 'v', assetSnapshot: contract }) },
    hostingVehicleBinding: { findUniqueOrThrow: vi.fn().mockResolvedValue({ terminatedAt: new Date('2026-10-01'), vehicleId: 'v' }) },
    fileAssetReference: { count: vi.fn().mockResolvedValue(2) }, hostingOrderCompletionSnapshot: { upsert: vi.fn() }, adminAuditLog: { create: vi.fn() } }
  const review = () => reviewHostingPickupEvidence(db as unknown as Prisma.TransactionClient, 'o', '申请001', 'reviewer', '核对双方签署证据')
  return { db, at, review }
}

describe('复核托管交车归档', () => {
  it('从原始签约申请恢复交车日快照，保留门店与审计证据', async () => {
    const { db, at, review } = fixture()
    await review()
    expect(db.hostingOrderCompletionSnapshot.upsert).toHaveBeenCalledWith(expect.objectContaining({ update: expect.objectContaining({ capturedAt: at, ownerAccountId: 'owner', revenueSharePercent: 70 }) }))
    expect(db.order.update).toHaveBeenCalledWith(expect.objectContaining({ data: { attributionSnapshot: { hostingPickup: expect.objectContaining({ pickup: { id: 'store' }, pickupTaskId: 'task' }) } } }))
    expect(db.adminAuditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ actorId: 'reviewer', targetId: 'o', reason: '核对双方签署证据' }) })
  })
  it.each(['posted', 'missing_delivery', 'missing_file', 'terminated'])('拒绝证据不足或已入账情况 %s', async scenario => {
    const { db, review } = fixture()
    if (scenario === 'posted') db.commissionAllocation.findFirst.mockResolvedValue({ id: 'allocation' })
    if (scenario === 'missing_delivery') db.fulfillmentTask.findMany.mockResolvedValue([])
    if (scenario === 'missing_file') db.fileAssetReference.count.mockResolvedValue(1)
    if (scenario === 'terminated') db.hostingVehicleBinding.findUniqueOrThrow.mockResolvedValue({ vehicleId: 'v', terminatedAt: new Date('2026-07-01') })
    await expect(review()).rejects.toThrow()
    expect(db.hostingOrderCompletionSnapshot.upsert).not.toHaveBeenCalled()
  })
})
