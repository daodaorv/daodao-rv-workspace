import { expect, it } from 'vitest'
import { calculatePlatformCommissionBalance } from '../src/services/platform-commission-balance.js'

const platform = { orderId: 'order', partyId: 'platform', partyRole: 'platform', amountCents: 30000, adjustmentCents: 0,
  attributionSnapshot: { partners: [{ partnerId: 'source', relationRole: 'vehicle_source', basisPoints: 1000 }] } }
const source = { ...platform, partyId: 'source', partyRole: 'vehicle_source', amountCents: 10000 }

it('retains 200 from 300 operating revenue after an extra 100 source commission', () => {
  expect(calculatePlatformCommissionBalance(platform, [source])).toEqual({ operatingCents: 30000, extraCommissionCents: 10000, retainedCents: 20000 })
})
it('applies refunds to both sides', () => {
  expect(calculatePlatformCommissionBalance({ ...platform, adjustmentCents: 15000 }, [{ ...source, adjustmentCents: 5000 }]))
    .toEqual({ operatingCents: 15000, extraCommissionCents: 5000, retainedCents: 10000 })
})
it('supports frozen service sources and shows losses without clamping', () => {
  expect(calculatePlatformCommissionBalance({ ...platform, attributionSnapshot: { sourcePartners: [{ partnerId: 'source', basisPoints: 4000 }] } }, [{ ...source, amountCents: 40000 }])?.retainedCents).toBe(-10000)
})
it('deducts source and channel together but ignores regular operating participants', () => {
  const channel = { ...source, partyId: 'channel', partyRole: 'distributor', amountCents: 5000 }
  const snapshot = { ...platform.attributionSnapshot, partners: [...platform.attributionSnapshot.partners,
    { partnerId: 'channel', relationRole: 'distributor', basisPoints: 500 },
    { partnerId: 'operator', relationRole: 'supplier', basisPoints: 7000 }] }
  expect(calculatePlatformCommissionBalance({ ...platform, attributionSnapshot: snapshot }, [source, channel,
    { ...source, partyId: 'operator', partyRole: 'supplier', amountCents: 70000 }])?.retainedCents).toBe(15000)
  expect(calculatePlatformCommissionBalance({ ...platform, attributionSnapshot: { partners: [] } }, [])?.retainedCents).toBe(30000)
})
it('returns unknown for incomplete attribution or missing matching entries', () => {
  expect(calculatePlatformCommissionBalance(platform, [])).toBeNull()
  expect(calculatePlatformCommissionBalance({ ...platform, attributionSnapshot: {} }, [source])).toBeNull()
  expect(calculatePlatformCommissionBalance({ ...platform, attributionSnapshot: {} }, [source])).toBeNull()
})
it('保留合作供车统一分账后的平台余额，退款按平台自身调整额扣减', () => {
  const planSnapshot = { rentalTerms: { sourceType: 'partner', distributionBasis: 'order_distributable' } }
  expect(calculatePlatformCommissionBalance({ ...platform, amountCents: 15000, adjustmentCents: 1500, planSnapshot }, [source]))
    .toEqual({ operatingCents: 13500, extraCommissionCents: 0, retainedCents: 13500 })
})
