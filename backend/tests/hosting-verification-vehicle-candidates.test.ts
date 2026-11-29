import { describe, expect, it } from 'vitest'
import { listHostingVerificationVehicleCandidates } from '../src/services/fulfillment-service.js'

describe('hosting verification vehicle candidates', () => {
  it('limits candidates to the application store and hosting vehicles without another owner binding', async () => {
    const calls: unknown[] = []
    const fakePrisma = {
      vehicle: {
        findMany: async (input: unknown) => {
          calls.push(input)
          return [
            {
              id: 'vehicle-1',
              name: '自有托管房车',
              brand: '品牌',
              model: '型号',
              licensePlate: '浙A12345',
              status: 'offline',
              storeId: 'store-1',
              store: { name: '杭州门店' }
            }
          ]
        }
      }
    }

    const result = await listHostingVerificationVehicleCandidates(fakePrisma as never, {
      storeId: 'store-1',
      accountId: 'owner-1'
    })

    expect(result).toEqual([
      {
        id: 'vehicle-1',
        name: '自有托管房车',
        brand: '品牌',
        model: '型号',
        licensePlate: '浙A12345',
        status: 'offline',
        storeId: 'store-1',
        storeName: '杭州门店'
      }
    ])
    expect(calls[0]).toEqual({
      where: {
        storeId: 'store-1',
        status: { not: 'retired' },
        licensePlate: { not: null },
        businessForms: { array_contains: ['hosting'] },
        hostingBindings: {
          none: {
            status: { not: 'terminated' },
            accountId: { not: 'owner-1' }
          }
        }
      },
      include: {
        store: {
          select: { name: true }
        }
      },
      orderBy: [{ licensePlate: 'asc' }, { createdAt: 'asc' }]
    })
  })
})
