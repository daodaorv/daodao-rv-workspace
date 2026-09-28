import { describe, expect, it } from 'vitest'
import { calculateTourBookingAmounts, isTourFeeActiveAt, resolveCatalogServiceItems } from '../src/services/tour-service.js'

describe('tour fee catalog pricing', () => {
  const fees = [
    { id: 'insurance-1', tourId: 'tour-1', code: 'safe', feeType: 'insurance_fee', name: '安心保险', description: null, pricingUnit: 'per_person', priceCents: 12000, supplierProductId: null, excludeFromCommission: true, status: 'active', effectiveFrom: null, effectiveTo: null, createdAt: new Date(), updatedAt: new Date() },
    { id: 'service-1', tourId: 'tour-1', code: 'gear', feeType: 'services_fee', name: '装备包', description: null, pricingUnit: 'per_order', priceCents: 16800, supplierProductId: null, excludeFromCommission: false, status: 'active', effectiveFrom: null, effectiveTo: null, createdAt: new Date(), updatedAt: new Date() }
  ] as never

  it('uses catalog prices and ignores client supplied names/prices', () => {
    const services = resolveCatalogServiceItems([{ id: 'gear', name: '客户端篡改', quantity: 1, price: 0 }], fees)
    const amount = calculateTourBookingAmounts({ pricePerPerson: 10000, childPrice: 5000, adults: 1, children: 1, insurancePlanId: 'safe', additionalServices: services, feeItems: fees })
    expect(amount.insuranceFee).toBe(24000)
    expect(amount.servicesFee).toBe(16800)
    expect(amount.totalAmount).toBe(55800)
    expect(services[0]).toMatchObject({ name: '装备包', price: 168 })
  })

  it('returns no catalog service when the submitted id is not listed', () => {
    expect(resolveCatalogServiceItems([{ id: 'unknown', name: '未知', quantity: 1, price: 1 }], fees)).toEqual([])
  })

  it('honors effective dates and inactive status when pricing a new order', () => {
    const now = new Date('2026-09-26T00:00:00.000Z')
    expect(isTourFeeActiveAt({ status: 'active', effectiveFrom: new Date('2026-09-25T00:00:00.000Z'), effectiveTo: new Date('2026-09-27T00:00:00.000Z') }, now)).toBe(true)
    expect(isTourFeeActiveAt({ status: 'active', effectiveFrom: new Date('2026-09-27T00:00:00.000Z'), effectiveTo: null }, now)).toBe(false)
    expect(isTourFeeActiveAt({ status: 'active', effectiveFrom: null, effectiveTo: new Date('2026-09-25T00:00:00.000Z') }, now)).toBe(false)
    expect(isTourFeeActiveAt({ status: 'inactive', effectiveFrom: null, effectiveTo: null }, now)).toBe(false)
  })
})
