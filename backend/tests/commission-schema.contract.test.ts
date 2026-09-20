import { describe, expect, it } from 'vitest'
import { prisma } from '../src/lib/prisma.js'

describe('commission settlement schema', () => {
  it('exposes versioned plans, allocations, supplier settlements and service work orders', () => {
    expect(typeof prisma.commissionPlan.findMany).toBe('function')
    expect(typeof prisma.commissionAllocation.findMany).toBe('function')
    expect(typeof prisma.supplierSettlement.findMany).toBe('function')
    expect(typeof prisma.serviceWorkOrder.findMany).toBe('function')
  })
})
