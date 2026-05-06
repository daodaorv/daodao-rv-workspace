import { describe, expect, it } from 'vitest'
import {
  evaluateCampsiteBookingsLoad,
  normalizeCampsiteBookingFilter,
  normalizeCampsiteBookingPagination,
  normalizeCampsiteBookingPayload,
  normalizeCampsiteBookingsPagePayload,
  normalizeCampsitePayload
} from '@/modules/campsite/campsite-bookings-page-logic'

const fallbackPagination = {
  current: 1,
  pageSize: 20,
  total: 0,
  pages: 0
}

describe('campsite bookings page flow guards', () => {
  it('returns busy before loading side effects when the page is already loading', () => {
    expect(evaluateCampsiteBookingsLoad({ loading: true })).toEqual({
      status: 'busy'
    })
  })

  it('allows loading when the page is idle', () => {
    expect(evaluateCampsiteBookingsLoad({ loading: false })).toEqual({
      status: 'ready'
    })
  })

  it('normalizes campsite booking filters before requests', () => {
    expect(normalizeCampsiteBookingFilter(' paid ')).toBe('paid')
    expect(normalizeCampsiteBookingFilter(' all ')).toBeUndefined()
    expect(normalizeCampsiteBookingFilter('   ')).toBeUndefined()
    expect(normalizeCampsiteBookingFilter(123)).toBeUndefined()
    expect(normalizeCampsiteBookingFilter(null)).toBeUndefined()
  })

  it('normalizes campsite booking page payload into renderable state', () => {
    expect(
      normalizeCampsiteBookingsPagePayload(
        {
          campsites: [
            {
              id: 'campsite_001',
              cityId: 'city_hz',
              cityName: '杭州',
              name: '千岛湖房车营地',
              type: 'lake',
              minPrice: 368,
              isHot: true,
              address: '千岛湖',
              rating: 4.8,
              reviewCount: 12,
              siteTypeCount: 3,
              totalStock: 20,
              bookingCount: 5
            }
          ],
          bookings: [
            {
              id: 'booking_001',
              orderNo: 'CS202604300001',
              status: 'paid',
              statusText: '已支付',
              campsiteId: 'campsite_001',
              campsiteName: '千岛湖房车营地',
              siteTypeId: 'site_001',
              siteTypeName: '湖景营位',
              checkInDate: '2026-05-01T14:00:00.000Z',
              checkOutDate: '2026-05-02T12:00:00.000Z',
              guests: 2,
              contactName: '营地用户',
              contactPhone: '13800000000',
              totalAmount: 588,
              actualAmount: 588,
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
      campsites: [
        {
          id: 'campsite_001',
          cityId: 'city_hz',
          cityName: '杭州',
          name: '千岛湖房车营地',
          type: 'lake',
          minPrice: 368,
          isHot: true,
          address: '千岛湖',
          rating: 4.8,
          reviewCount: 12,
          siteTypeCount: 3,
          totalStock: 20,
          bookingCount: 5
        }
      ],
      bookings: [
        {
          id: 'booking_001',
          orderNo: 'CS202604300001',
          status: 'paid',
          statusText: '已支付',
          campsiteId: 'campsite_001',
          campsiteName: '千岛湖房车营地',
          siteTypeId: 'site_001',
          siteTypeName: '湖景营位',
          checkInDate: '2026-05-01T14:00:00.000Z',
          checkOutDate: '2026-05-02T12:00:00.000Z',
          guests: 2,
          contactName: '营地用户',
          contactPhone: '13800000000',
          totalAmount: 588,
          actualAmount: 588,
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

  it('defaults malformed campsite and booking lists to empty arrays', () => {
    expect(
      normalizeCampsiteBookingsPagePayload(
        {
          campsites: null,
          bookings: 'not-bookings',
          pagination: {}
        },
        fallbackPagination
      )
    ).toEqual({
      campsites: [],
      bookings: [],
      pagination: fallbackPagination
    })
  })

  it('normalizes malformed campsite items before writing page state', () => {
    expect(
      normalizeCampsitePayload({
        id: 123,
        cityId: null,
        cityName: undefined,
        name: '营地',
        type: {},
        minPrice: '368',
        isHot: 'yes',
        address: [],
        rating: Number.NaN,
        reviewCount: Infinity,
        siteTypeCount: null,
        totalStock: undefined,
        bookingCount: 7
      })
    ).toEqual({
      id: '',
      cityId: '',
      cityName: '',
      name: '营地',
      type: '',
      minPrice: 0,
      isHot: false,
      address: '',
      rating: 0,
      reviewCount: 0,
      siteTypeCount: 0,
      totalStock: 0,
      bookingCount: 7
    })
  })

  it('normalizes malformed campsite booking items before writing page state', () => {
    expect(
      normalizeCampsiteBookingPayload({
        id: 123,
        orderNo: null,
        status: 'paid',
        statusText: undefined,
        campsiteId: [],
        campsiteName: '营地',
        siteTypeId: {},
        siteTypeName: null,
        checkInDate: '2026-05-01',
        checkOutDate: undefined,
        guests: '2',
        contactName: '用户',
        contactPhone: 138,
        totalAmount: Number.NaN,
        actualAmount: 588,
        paymentStatus: null,
        paymentMethod: 123,
        createdAt: []
      })
    ).toEqual({
      id: '',
      orderNo: '',
      status: 'paid',
      statusText: undefined,
      campsiteId: '',
      campsiteName: '营地',
      siteTypeId: '',
      siteTypeName: '',
      checkInDate: '2026-05-01',
      checkOutDate: '',
      guests: 0,
      contactName: '用户',
      contactPhone: '',
      totalAmount: 0,
      actualAmount: 588,
      paymentStatus: '',
      paymentMethod: undefined,
      createdAt: ''
    })
  })

  it('normalizes malformed pagination before writing page state', () => {
    expect(
      normalizeCampsiteBookingPagination(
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
