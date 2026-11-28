import { describe, expect, it } from 'vitest'
import {
  buildCampsiteBookingStatusUpdatePlan,
  buildCampsiteRefundCreatePlan,
  buildCampsiteRefundReviewPlan,
  evaluateCampsiteBookingsLoad,
  formatCampsiteBookingExtras,
  getNextCampsiteBookingStatus,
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
              insurancePlan: {
                id: 'basic',
                name: '基础意外险',
                fee: 40
              },
              additionalServices: [
                {
                  id: 'bbq',
                  name: '营地BBQ套餐',
                  quantity: 1,
                  perPerson: false,
                  price: 188,
                  totalPrice: 188
                }
              ],
              siteFee: 368,
              cleaningFee: 50,
              insuranceFee: 40,
              servicesFee: 188,
              couponDiscount: 0,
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
          insurancePlan: {
            id: 'basic',
            name: '基础意外险',
            fee: 40
          },
          insurancePlanId: null,
          insurancePlanName: null,
          additionalServices: [
            {
              id: 'bbq',
              name: '营地BBQ套餐',
              quantity: 1,
              perPerson: false,
              price: 188,
              totalPrice: 188
            }
          ],
          siteFee: 368,
          cleaningFee: 50,
          insuranceFee: 40,
          servicesFee: 188,
          couponDiscount: 0,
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
        insurancePlan: { id: 123, name: ' 基础险 ', fee: 40 },
        insurancePlanId: 456,
        insurancePlanName: null,
        additionalServices: [
          {
            id: ' bbq ',
            name: ' BBQ ',
            quantity: 1,
            perPerson: true,
            price: 188,
            totalPrice: 188
          },
          {
            id: '',
            name: '无效服务',
            quantity: 1
          }
        ],
        siteFee: 280,
        cleaningFee: 50,
        insuranceFee: 40,
        servicesFee: 188,
        couponDiscount: 0,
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
      insurancePlan: {
        id: '',
        name: '基础险',
        fee: 40
      },
      insurancePlanId: null,
      insurancePlanName: null,
      additionalServices: [
        {
          id: 'bbq',
          name: 'BBQ',
          quantity: 1,
          perPerson: true,
          price: 188,
          totalPrice: 188
        }
      ],
      siteFee: 280,
      cleaningFee: 50,
      insuranceFee: 40,
      servicesFee: 188,
      couponDiscount: 0,
      totalAmount: 0,
      actualAmount: 588,
      paymentStatus: '',
      paymentMethod: undefined,
      createdAt: ''
    })
  })

  it('formats campsite booking insurance and additional service summaries', () => {
    expect(
      formatCampsiteBookingExtras({
        id: 'booking_001',
        orderNo: 'CS202604300001',
        status: 'paid',
        campsiteId: 'campsite_001',
        campsiteName: '千岛湖房车营地',
        siteTypeId: 'site_001',
        siteTypeName: '湖景营位',
        checkInDate: '2026-05-01T14:00:00.000Z',
        checkOutDate: '2026-05-02T12:00:00.000Z',
        guests: 2,
        contactName: '营地用户',
        contactPhone: '13800000000',
        insurancePlan: { id: 'basic', name: '基础意外险', fee: 40 },
        additionalServices: [
          { id: 'bbq', name: '营地BBQ套餐', quantity: 1, perPerson: false, price: 188, totalPrice: 188 }
        ],
        totalAmount: 558,
        actualAmount: 558,
        paymentStatus: 'success',
        createdAt: '2026-04-30T08:00:00.000Z'
      })
    ).toEqual({
      insuranceLabel: '基础意外险 ¥40.00',
      servicesLabel: '营地BBQ套餐 x1',
      servicesCount: 1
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

  it('builds guarded campsite refund create and review plans', () => {
    const allowed = new Set(['campsite.resources.manage'])
    const denied = new Set(['campsite.bookings.view'])
    const booking = normalizeCampsiteBookingPayload({
      id: 'booking_001',
      orderNo: ' CS202605100001 ',
      status: 'paid',
      paymentStatus: 'success',
      actualAmount: 588
    })

    expect(buildCampsiteRefundCreatePlan({ activeOrderNo: 'CS202605100001', booking, amount: 1, reason: 'r', permissionSet: allowed })).toEqual({ status: 'busy' })
    expect(buildCampsiteRefundCreatePlan({ activeOrderNo: '', booking, amount: 1, reason: 'r', permissionSet: denied })).toEqual({
      status: 'forbidden',
      actionCode: 'campsite.resources.manage',
      message: '暂无营地退款发起权限'
    })
    expect(buildCampsiteRefundCreatePlan({ activeOrderNo: '', booking: { ...booking, status: 'cancelled' }, amount: 1, reason: 'r', permissionSet: allowed })).toEqual({
      status: 'invalid',
      message: '仅已支付营地订单可发起退款'
    })
    expect(buildCampsiteRefundCreatePlan({ activeOrderNo: '', booking, amount: 999, reason: 'r', permissionSet: allowed })).toEqual({
      status: 'invalid',
      message: '退款金额不能超过订单实付金额'
    })
    expect(buildCampsiteRefundCreatePlan({ activeOrderNo: '', booking, amount: '120.5', reason: ' 用户取消 ', permissionSet: allowed })).toEqual({
      status: 'ready',
      orderNo: 'CS202605100001',
      payload: { orderNo: 'CS202605100001', amount: 120.5, reason: '用户取消' }
    })

    expect(buildCampsiteRefundReviewPlan({ activeRefundNo: 'CR202605100001', refundNo: 'CR202605100001', action: 'approve', permissionSet: allowed })).toEqual({ status: 'busy' })
    expect(buildCampsiteRefundReviewPlan({ activeRefundNo: '', refundNo: '', action: 'approve', permissionSet: allowed })).toEqual({ status: 'invalid', message: 'missing refund no' })
    expect(buildCampsiteRefundReviewPlan({ activeRefundNo: '', refundNo: 'CR202605100001', action: 'cancel', permissionSet: allowed })).toEqual({ status: 'invalid', message: '请选择审核动作' })
    expect(buildCampsiteRefundReviewPlan({ activeRefundNo: '', refundNo: ' CR202605100001 ', action: 'approve', remark: ' 通过 ', permissionSet: allowed })).toEqual({
      status: 'ready',
      refundNo: 'CR202605100001',
      payload: { refundNo: 'CR202605100001', action: 'approve', remark: '通过' }
    })
  })

  it('builds guarded campsite status update plans', () => {
    const allowed = new Set(['campsite.bookings.operate'])
    const booking = normalizeCampsiteBookingPayload({
      id: 'booking_001',
      orderNo: ' CS202605100001 ',
      status: 'paid',
      paymentStatus: 'success'
    })

    expect(getNextCampsiteBookingStatus({ ...booking, status: 'paid' })).toBe('confirmed')
    expect(getNextCampsiteBookingStatus({ ...booking, status: 'paid', paymentStatus: 'pending' })).toBe('')
    expect(getNextCampsiteBookingStatus({ ...booking, status: 'completed' })).toBe('')
    expect(buildCampsiteBookingStatusUpdatePlan({ booking: { ...booking, status: 'completed' }, permissionSet: allowed })).toEqual({
      status: 'invalid',
      message: '当前预订没有待处理业务节点'
    })
    expect(
      buildCampsiteBookingStatusUpdatePlan({
        booking,
        activeOrderNo: 'CS202605100001',
        permissionSet: allowed
      })
    ).toEqual({ status: 'busy' })
    expect(
      buildCampsiteBookingStatusUpdatePlan({
        booking,
        remark: ' 现场已交接 ',
        permissionSet: allowed
      })
    ).toEqual({
      status: 'ready',
      orderNo: 'CS202605100001',
      nextStatus: 'confirmed',
      payload: {
        orderNo: 'CS202605100001',
        status: 'confirmed',
        remark: '现场已交接'
      }
    })
  })
})
