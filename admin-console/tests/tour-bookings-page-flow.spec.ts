import { describe, expect, it } from 'vitest'
import {
  evaluateTourBookingsLoad,
  normalizeTourBookingFilter,
  normalizeTourBookingPagination,
  normalizeTourBookingPayload,
  normalizeTourBookingsPagePayload,
  normalizeTourPayload
} from '@/modules/tour/tour-bookings-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('tour bookings page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateTourBookingsLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateTourBookingsLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes tour booking filters before requests', () => {
    expect(normalizeTourBookingFilter(' paid ')).toBe('paid')
    expect(normalizeTourBookingFilter(' all ')).toBeUndefined()
    expect(normalizeTourBookingFilter('   ')).toBeUndefined()
    expect(normalizeTourBookingFilter(123)).toBeUndefined()
    expect(normalizeTourBookingFilter(null)).toBeUndefined()
  })

  it('normalizes tour booking page payload into renderable state', () => {
    expect(
      normalizeTourBookingsPagePayload(
        {
          tours: [
            {
              id: 'tour_001',
              title: '川西环线',
              destination: '稻城亚丁',
              days: 6,
              minPeople: 5,
              maxPeople: 12,
              minPrice: 4980,
              childPrice: 2490,
              isHot: true,
              status: 'active',
              batchCount: 5,
              activeBatchCount: 2,
              bookingCount: 12
            }
          ],
          bookings: [
            {
              id: 'tour_booking_001',
              orderNo: 'TR202604300001',
              status: 'paid',
              statusText: '已支付',
              batchStatus: 'recruiting',
              batchStatusText: '招募中',
              tourId: 'tour_001',
              tourTitle: '川西环线',
              destination: '稻城亚丁',
              batchId: 'batch_001',
              batchDate: '2026-06-18',
              adults: 2,
              children: 1,
              guests: 3,
              contactName: '旅游用户',
              contactPhone: '13800000000',
              totalAmount: 12840,
              actualAmount: 12840,
              paymentStatus: 'success',
              paymentMethod: 'balance',
              createdAt: '2026-04-30T08:00:00.000Z'
            }
          ],
          pagination: {
            current: 2,
            pageSize: 10,
            total: 21,
            pages: 3
          }
        },
        fallbackPagination
      )
    ).toEqual({
      tours: [
        {
          id: 'tour_001',
          title: '川西环线',
          destination: '稻城亚丁',
          days: 6,
          minPeople: 5,
          maxPeople: 12,
          minPrice: 4980,
          childPrice: 2490,
          isHot: true,
          status: 'active',
          batchCount: 5,
          activeBatchCount: 2,
          bookingCount: 12,
          createdAt: '',
          updatedAt: ''
        }
      ],
      bookings: [
        {
          id: 'tour_booking_001',
          orderNo: 'TR202604300001',
          status: 'paid',
          statusText: '已支付',
          batchStatus: 'recruiting',
          batchStatusText: '招募中',
          tourId: 'tour_001',
          tourTitle: '川西环线',
          destination: '稻城亚丁',
          batchId: 'batch_001',
          batchDate: '2026-06-18',
          adults: 2,
          children: 1,
          guests: 3,
          contactName: '旅游用户',
          contactPhone: '13800000000',
          totalAmount: 12840,
          actualAmount: 12840,
          paymentStatus: 'success',
          paymentMethod: 'balance',
          createdAt: '2026-04-30T08:00:00.000Z'
        }
      ],
      pagination: {
        current: 2,
        pageSize: 10,
        total: 21,
        pages: 3
      }
    })
  })

  it('defaults malformed tour and booking lists to empty arrays', () => {
    expect(
      normalizeTourBookingsPagePayload(
        {
          tours: null,
          bookings: 'not-bookings',
          pagination: {}
        },
        fallbackPagination
      )
    ).toEqual({
      tours: [],
      bookings: [],
      pagination: fallbackPagination
    })
  })

  it('normalizes malformed tour items before writing page state', () => {
    expect(
      normalizeTourPayload({
        id: 123,
        title: '路线',
        destination: null,
        days: '6',
        minPeople: '5',
        maxPeople: undefined,
        minPrice: Number.NaN,
        childPrice: [],
        isHot: 'yes',
        status: null,
        batchCount: Infinity,
        activeBatchCount: undefined,
        bookingCount: 7
      })
    ).toEqual({
      id: '',
      title: '路线',
      destination: '',
      days: 0,
      minPeople: 0,
      maxPeople: 0,
      minPrice: 0,
      childPrice: 0,
      isHot: false,
      status: '',
      batchCount: 0,
      activeBatchCount: 0,
      bookingCount: 7,
      createdAt: '',
      updatedAt: ''
    })
  })

  it('normalizes malformed tour booking items before writing page state', () => {
    expect(
      normalizeTourBookingPayload({
        id: 123,
        orderNo: null,
        status: 'paid',
        statusText: undefined,
        batchStatus: [],
        batchStatusText: 123,
        tourId: {},
        tourTitle: '路线',
        destination: null,
        batchId: undefined,
        batchDate: '2026-06-18',
        adults: '2',
        children: 1,
        guests: Number.NaN,
        contactName: '用户',
        contactPhone: 138,
        totalAmount: Infinity,
        actualAmount: 12840,
        paymentStatus: null,
        paymentMethod: 123,
        createdAt: []
      })
    ).toEqual({
      id: '',
      orderNo: '',
      status: 'paid',
      statusText: undefined,
      batchStatus: '',
      batchStatusText: undefined,
      tourId: '',
      tourTitle: '路线',
      destination: '',
      batchId: '',
      batchDate: '2026-06-18',
      adults: 0,
      children: 1,
      guests: 0,
      contactName: '用户',
      contactPhone: '',
      totalAmount: 0,
      actualAmount: 12840,
      paymentStatus: '',
      paymentMethod: undefined,
      createdAt: ''
    })
  })

  it('normalizes malformed pagination before writing page state', () => {
    expect(
      normalizeTourBookingPagination(
        {
          current: '2',
          pageSize: Infinity,
          total: '3',
          pages: Number.NaN
        },
        {
          current: 4,
          pageSize: 30,
          total: 99,
          pages: 8
        },
        2
      )
    ).toEqual({
      current: 4,
      pageSize: 30,
      total: 2,
      pages: 8
    })
  })
})
