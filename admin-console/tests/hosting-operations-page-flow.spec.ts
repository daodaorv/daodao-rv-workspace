import { describe, expect, it } from 'vitest'
import {
  buildHostingBindingSubmitPlan,
  evaluateHostingOperationsLoad,
  normalizeHostingBindingListPayload,
  normalizeHostingIncomeLedgerPayload
} from '@/modules/hosting/hosting-operations-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('hosting operations page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateHostingOperationsLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateHostingOperationsLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes hosting binding list payload for page state', () => {
    expect(
      normalizeHostingBindingListPayload(
        {
          bindings: [
            {
              id: ' binding-1 ',
              accountId: ' account-1 ',
              vehicleId: ' vehicle_002 ',
              status: ' active ',
              plateNumber: ' 沪A-HOST2 ',
              contractNo: ' HC-2026-OPS-001 ',
              revenueSharePercent: '70',
              incomeSummary: {
                totalIncome: '2000',
                todayPending: 1200,
                monthEstimate: 2000
              }
            }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        fallbackPagination
      )
    ).toEqual({
      bindings: [
        expect.objectContaining({
          id: 'binding-1',
          accountId: 'account-1',
          vehicleId: 'vehicle_002',
          status: 'active',
          plateNumber: '沪A-HOST2',
          contractNo: 'HC-2026-OPS-001',
          revenueSharePercent: 70,
          incomeSummary: {
            totalIncome: 2000,
            todayPending: 1200,
            monthEstimate: 2000
          }
        })
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 1,
        pages: 1
      }
    })
  })

  it('normalizes hosting income ledger payload for page state', () => {
    expect(
      normalizeHostingIncomeLedgerPayload(
        {
          summary: {
            totalIncome: '2000',
            todayPending: 1200,
            monthEstimate: 2000
          },
          incomeRecords: [
            {
              id: ' order-1 ',
              orderNo: ' AHOP001 ',
              vehicleId: ' vehicle_002 ',
              amount: '1200',
              status: ' in_use '
            }
          ],
          withdrawRecords: null,
          pagination: {
            current: 'bad',
            pageSize: 10,
            total: 1,
            pages: 1
          }
        },
        fallbackPagination
      )
    ).toEqual({
      summary: {
        totalIncome: 2000,
        todayPending: 1200,
        monthEstimate: 2000
      },
      incomeRecords: [
        expect.objectContaining({
          id: 'order-1',
          orderNo: 'AHOP001',
          vehicleId: 'vehicle_002',
          amount: 1200,
          status: 'in_use'
        })
      ],
      withdrawRecords: [],
      pagination: {
        current: 1,
        pageSize: 10,
        total: 1,
        pages: 1
      }
    })
  })

  it('guards hosting binding submit before side effects', () => {
    expect(
      buildHostingBindingSubmitPlan({
        activeBindingId: 'binding-active',
        form: {
          accountId: 'account-1',
          vehicleId: 'vehicle_002',
          plateNumber: '沪A-HOST2',
          sourceType: 'owner_car'
        }
      })
    ).toEqual({
      status: 'busy'
    })

    expect(
      buildHostingBindingSubmitPlan({
        activeBindingId: '',
        form: {
          accountId: ' ',
          vehicleId: 'vehicle_002',
          plateNumber: '沪A-HOST2',
          sourceType: 'owner_car'
        }
      })
    ).toEqual({
      status: 'invalid',
      message: 'missing owner account'
    })

    expect(
      buildHostingBindingSubmitPlan({
        activeBindingId: '',
        form: {
          id: ' binding-1 ',
          accountId: ' account-1 ',
          vehicleId: ' vehicle_002 ',
          plateNumber: ' 沪A-HOST2 ',
          sourceType: ' owner_car ',
          contractStartDate: '2027-01-01T00:00:00.000Z',
          contractEndDate: '2026-01-01T00:00:00.000Z'
        }
      })
    ).toEqual({
      status: 'invalid',
      message: 'contract end date must be after start date'
    })

    expect(
      buildHostingBindingSubmitPlan({
        activeBindingId: '',
        form: {
          id: ' binding-1 ',
          accountId: ' account-1 ',
          vehicleId: ' vehicle_002 ',
          status: ' active ',
          sourceType: ' owner_car ',
          plateNumber: ' 沪A-HOST2 ',
          contractNo: ' HC-2026-OPS-001 ',
          revenueSharePercent: '70'
        } as any
      })
    ).toEqual({
      status: 'ready',
      bindingId: 'binding-1',
      payload: {
        id: 'binding-1',
        accountId: 'account-1',
        vehicleId: 'vehicle_002',
        status: 'active',
        sourceType: 'owner_car',
        plateNumber: '沪A-HOST2',
        contractNo: 'HC-2026-OPS-001',
        revenueSharePercent: 70
      }
    })
  })
})
